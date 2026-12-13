import { localDayKey, todayKey } from "../airing";
import { findTmdbId, getTmdbArtwork } from "../api/tmdb";
import { getEpisodes, getShow, getUpdates } from "../api/tvmaze";
import type {
  TvmazeEpisode,
  TvmazeShowImage,
  TvmazeShowWithEmbeds,
} from "../api/types/tvmaze";
import { SyncError } from "../errors";
import { tmdbImageUrl } from "../images";
import { db } from "./db";
import {
  type Episode,
  SPECIALS_SEASON,
  upsertEpisodesBulk,
} from "./episodeCache";
import { getPreference, setPreference } from "./preferences";
import {
  type ArtworkRefreshCandidate,
  clearSettledEndedMarks,
  getAllTrackedShows,
  getArtworkRefreshCandidates,
  getDefaultArtwork,
  getShowById,
  getShowByTvmazeId,
  markShowStale,
  setMarkedEnded,
  setShowArtwork,
  setTrackingState,
  type ShowArtwork,
  ShowMetadata,
  updateShowMetadata,
  upsertShowFromApi,
} from "./trackedShow";
import { updateWatchEventEpisodeNumbers } from "./watchEvent";

/** Epoch ms of the last app-wide sync. */
export const LAST_SYNC_KEY = "last_sync_at";

/**
 * TVmaze serves everything through a cache that can be up to an hour stale,
 * so syncing more often than this can't return anything new.
 */
const MIN_SYNC_INTERVAL_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export type EpisodeRow = Omit<Episode, "id" | "show_id">;

// ─── TVmaze → database rows ──────────────────────────────────────────────────

/**
 * TVmaze puts specials in whichever season they aired during, with no
 * episode number. They're refiled as season 0, numbered in air order, so
 * the rest of the app can keep treating specials as their own season.
 * Watch events follow their episode by TVmaze ID, so a new special shifting
 * the numbering can't misattribute a watch (see updateWatchEventEpisodeNumbers).
 */
function toEpisodeRows(
  show: TvmazeShowWithEmbeds,
  episodes: TvmazeEpisode[],
): EpisodeRow[] {
  const seasonNames = new Map(
    show._embedded.seasons.map((s) => [s.number, s.name || null]),
  );

  const toRow = (
    ep: TvmazeEpisode,
    seasonNumber: number,
    episodeNumber: number,
    seasonName: string | null,
  ): EpisodeRow => ({
    tvmaze_id: ep.id,
    season_number: seasonNumber,
    season_name: seasonName,
    episode_number: episodeNumber,
    name: ep.name,
    airs_at: toAirsAt(ep),
    image_url: ep.image?.medium ?? null,
    runtime: ep.runtime,
  });

  const regular = episodes
    .filter((ep) => ep.number !== null)
    .map((ep) =>
      toRow(ep, ep.season, ep.number!, seasonNames.get(ep.season) ?? null),
    );

  const specials = episodes
    .filter((ep) => ep.number === null)
    .map((ep, i) => toRow(ep, SPECIALS_SEASON, i + 1, "Specials"));

  return [...regular, ...specials];
}

/**
 * The exact moment when TVmaze knows the air time. Without one, its
 * `airstamp` is a made-up time of day, so only the date is kept.
 */
function toAirsAt(ep: TvmazeEpisode): string | null {
  if (!ep.airdate) return null;
  if (!ep.airtime || !ep.airstamp) return ep.airdate;
  return ep.airstamp;
}

/**
 * The smallest background image. TVmaze only serves backgrounds at full size
 * (up to 4K), and they double as card thumbnails, so size beats "main".
 */
function pickBackdrop(images: TvmazeShowImage[]): string | null {
  const [smallest] = images
    .filter((img) => img.type === "background")
    .sort(
      (a, b) => a.resolutions.original.width - b.resolutions.original.width,
    );
  return smallest?.resolutions.original.url ?? null;
}

/**
 * TMDB's main poster and backdrop, which come in small sizes (see images.ts).
 * TVmaze's stand in for whatever TMDB lacks, and for all of it when TMDB
 * doesn't have the show — then `tmdb_id` is null, so the artwork refresh
 * looks again (see refreshArtwork). A stored TMDB ID that TMDB no longer
 * knows is looked up afresh, as is `droppedId`, one the caller already found
 * gone. When TMDB can't be reached, `stored` stays as it is if it's TMDB's,
 * rather than giving way to TVmaze's until the next refresh.
 */
async function fetchArtwork(
  show: TvmazeShowWithEmbeds,
  stored: ShowArtwork | null,
  droppedId: number | null = null,
): Promise<ShowArtwork> {
  const fallback: ShowArtwork = {
    tmdb_id: null,
    // ~210×295 — the originals run to megabytes for a thumbnail-sized poster.
    poster_url: show.image?.medium ?? null,
    backdrop_url: pickBackdrop(show._embedded.images),
  };

  try {
    const tmdb = await lookUpTmdbArtwork(
      show,
      stored?.tmdb_id ?? null,
      droppedId,
    );
    if (!tmdb) return fallback;

    return {
      tmdb_id: tmdb.id,
      poster_url: tmdb.poster_path
        ? tmdbImageUrl(tmdb.poster_path)
        : fallback.poster_url,
      backdrop_url: tmdb.backdrop_path
        ? tmdbImageUrl(tmdb.backdrop_path)
        : fallback.backdrop_url,
    };
  } catch (error) {
    console.warn(`TMDB artwork unavailable for ${show.name}:`, error);
    return stored && stored.tmdb_id !== null ? stored : fallback;
  }
}

/**
 * The show's TMDB ID and artwork: the stored ID's, or — with none stored, or
 * one TMDB has since dropped — the ID TMDB finds for it now. Null when TMDB
 * doesn't have the show. TMDB's lookup can go on giving a dropped ID for a
 * while; that counts as not having the show, rather than asking about the
 * ID again.
 */
async function lookUpTmdbArtwork(
  show: TvmazeShowWithEmbeds,
  storedId: number | null,
  droppedId: number | null,
) {
  let dropped = droppedId;
  if (storedId !== null) {
    const artwork = await getTmdbArtwork(storedId);
    if (artwork) return { id: storedId, ...artwork };
    dropped = storedId;
  }

  const foundId = await findTmdbId(show.externals);
  if (foundId === null || foundId === dropped) return null;
  const artwork = await getTmdbArtwork(foundId);
  return artwork && { id: foundId, ...artwork };
}

function toShowMetadata(
  show: TvmazeShowWithEmbeds,
  episodes: EpisodeRow[],
  artwork: ShowArtwork,
): ShowMetadata {
  const regular = episodes.filter((ep) => ep.season_number !== SPECIALS_SEASON);
  const channel = show.network ?? show.webChannel;

  // TVmaze only sets `ended` for shows it considers over. Without it, the
  // newest aired episode stands in, so a show the user marks as ended still
  // gets an end year.
  const today = todayKey();
  const lastAiredDay = regular
    .map((ep) => (ep.airs_at ? localDayKey(ep.airs_at) : null))
    .filter((day): day is string => day !== null && day <= today)
    .reduce<string | null>(
      (latest, day) => (!latest || day > latest ? day : latest),
      null,
    );

  return {
    tvmaze_id: show.id,
    ...artwork,
    name: show.name,
    status: show.status,
    // Every season TVmaze lists — an announced one counts before its episodes
    // exist, so a renewal shows up here (and clears an "ended" mark).
    number_of_seasons: show._embedded.seasons.length,
    number_of_episodes: regular.length,
    first_air_date: show.premiered,
    last_air_date: show.ended ?? lastAiredDay,
    networks: channel ? [channel.name] : [],
    tvmaze_updated: show.updated,
  };
}

/**
 * A show and its episodes as database rows: two TVmaze requests, plus one or
 * two to TMDB for artwork (one when its TMDB ID is already known). `stored`
 * is the show's default artwork, for a show that's stored already.
 */
export async function fetchShowFromApi(
  tvmazeId: number,
  stored: ShowArtwork | null = null,
) {
  const [show, episodes] = await Promise.all([
    getShow(tvmazeId),
    getEpisodes(tvmazeId),
  ]);
  const episodeRows = toEpisodeRows(show, episodes);
  const artwork = await fetchArtwork(show, stored);
  return {
    metadata: toShowMetadata(show, episodeRows, artwork),
    episodes: episodeRows,
  };
}

// ─── Following and syncing ───────────────────────────────────────────────────

export async function followShow(tvmazeId: number): Promise<number> {
  const existingShow = getShowByTvmazeId(tvmazeId);
  if (existingShow) {
    setTrackingState(existingShow.id, "active");
    // App-open syncs skip untracked shows, and a list-only show never stored
    // its episodes, so it's fully synced now.
    await syncShow(existingShow.id);
    return existingShow.id;
  } else {
    return await trackNewShow(tvmazeId);
  }
}

export async function trackNewShow(tvmazeId: number): Promise<number> {
  let showName = "Unknown";

  try {
    const { metadata, episodes } = await fetchShowFromApi(tvmazeId);
    showName = metadata.name;

    let localShowId!: number;
    db.withTransactionSync(() => {
      localShowId = upsertShowFromApi(metadata);
      upsertEpisodesBulk(
        localShowId,
        episodes.map((ep) => ({ ...ep, show_id: localShowId })),
      );
      updateWatchEventEpisodeNumbers(localShowId);
    });
    return localShowId;
  } catch (error) {
    throw new SyncError(`Failed to track show "${showName}"`, error);
  }
}

export async function syncShow(localShowId: number): Promise<void> {
  const existingShow = getShowById(localShowId);

  try {
    const { metadata, episodes } = await fetchShowFromApi(
      existingShow.tvmaze_id,
      getDefaultArtwork(localShowId),
    );

    db.withTransactionSync(() => {
      updateShowMetadata(localShowId, metadata);
      upsertEpisodesBulk(
        localShowId,
        episodes.map((ep) => ({ ...ep, show_id: localShowId })),
      );
      updateWatchEventEpisodeNumbers(localShowId);
      // The user's "ended" mark goes once it has nothing left to say: TVmaze
      // calls the show ended itself, or a new season or episode — even an
      // announced or "TBA" one — means it's coming back.
      const tvmazeAgrees = metadata.status === "Ended";
      const comingBack =
        metadata.number_of_seasons > existingShow.number_of_seasons ||
        metadata.number_of_episodes > existingShow.number_of_episodes;
      if (existingShow.marked_ended && (tvmazeAgrees || comingBack)) {
        setMarkedEnded(localShowId, false);
      }
    });
  } catch (error) {
    // Retried by the next app-wide sync whatever TVmaze's update list says —
    // e.g. a list-only show just tracked, which would otherwise wait with no
    // episodes until TVmaze next changes it.
    markShowStale(localShowId);
    throw new SyncError(`Failed to sync show "${existingShow.name}"`, error);
  }
}

/**
 * The narrowest TVmaze update window that still covers everything since the
 * last sync, or null when it's been too long and every show must be checked.
 * Padded by the cache lag, since changes from just before the last sync may
 * not have reached the update list it read.
 */
function updateWindow(
  msSinceLastSync: number,
): "day" | "week" | "month" | null {
  const span = msSinceLastSync + MIN_SYNC_INTERVAL_MS;
  if (span < DAY_MS) return "day";
  if (span < 7 * DAY_MS) return "week";
  if (span < 28 * DAY_MS) return "month";
  return null;
}

export type SyncResults = {
  successful: number;
  failed: { showId: number; showName: string; error: string }[];
};

let runningSync: Promise<SyncResults | null> | null = null;

/** Resolves once no sync is running — e.g. before replacing all the data. */
export async function syncFinished() {
  await runningSync?.catch(() => {});
}

/**
 * Syncs every tracked show that changed on TVmaze since the last sync —
 * unless that was under an hour ago, which resolves to null. Called on launch,
 * whenever the app comes back to the foreground, and every 15 minutes while
 * it stays open. A call while a sync is running joins it rather than starting
 * another.
 */
export function syncIfDue(): Promise<SyncResults | null> {
  runningSync ??= syncChangedShows().finally(() => {
    runningSync = null;
  });
  return runningSync;
}

async function syncChangedShows(): Promise<SyncResults | null> {
  const results: SyncResults = { successful: 0, failed: [] };

  const startedAt = Date.now();
  const lastSync = getPreference<number | null>(LAST_SYNC_KEY, null);
  const msSinceLastSync = lastSync === null ? Infinity : startedAt - lastSync;
  if (msSinceLastSync < MIN_SYNC_INTERVAL_MS) return null;

  clearSettledEndedMarks();

  const shows = getAllTrackedShows().filter(
    (show) => show.tracking_state !== "not_tracking",
  );

  // One request tells us which shows changed; only those get re-fetched.
  const window = updateWindow(msSinceLastSync);
  const updates = window ? await getUpdates(window) : null;
  const staleShows = updates
    ? shows.filter(
        (show) =>
          show.tvmaze_updated === null ||
          (updates[show.tvmaze_id] ?? 0) > show.tvmaze_updated,
      )
    : shows;

  for (const show of staleShows) {
    try {
      await syncShow(show.id);
      results.successful++;
    } catch (error) {
      const syncError = error as SyncError;
      // SyncError only says which show; the reason is in its cause. The show
      // is marked stale, so it's retried next sync rather than holding the
      // clock back — which would turn every launch into a full sync.
      console.error(
        `Failed to sync show ${show.name} (ID: ${show.id}):`,
        syncError.cause ?? error,
      );
      results.failed.push({
        showId: show.id,
        showName: show.name,
        error: syncError.message,
      });
    }
  }

  await refreshArtwork(new Set(staleShows.map((show) => show.id)));

  setPreference(LAST_SYNC_KEY, startedAt);

  return results;
}

// ─── Artwork refresh ─────────────────────────────────────────────────────────

/** When the daily and weekly artwork passes last ran, as epoch ms. */
const ARTWORK_DAILY_KEY = "artwork_refreshed_daily_at";
const ARTWORK_WEEKLY_KEY = "artwork_refreshed_weekly_at";

/**
 * Up to this many shows that haven't ended get their artwork checked on every
 * sync; past it, once a day.
 */
const EVERY_SYNC_ARTWORK_LIMIT = 100;

/** TMDB requests in flight at once (TVmaze ones queue on their own). */
const ARTWORK_CONCURRENCY = 4;

/**
 * Default artwork mostly comes from TMDB, whose changes never put a show on
 * TVmaze's update list — so it's refreshed on a schedule of its own: shows
 * that haven't ended on every sync (once a day past a hundred of them), shows
 * kept only for a list once a day, ended ones once a week. "Ended" is TVmaze's
 * word, not the user's mark, which a renewal can still prove wrong. Shows
 * synced this run already have fresh artwork; custom artwork is a separate
 * column and never touched.
 */
async function refreshArtwork(alreadySynced: ReadonlySet<number>) {
  const now = Date.now();
  const dailyDue = now - getPreference<number>(ARTWORK_DAILY_KEY, 0) >= DAY_MS;
  const weeklyDue =
    now - getPreference<number>(ARTWORK_WEEKLY_KEY, 0) >= 7 * DAY_MS;

  const candidates = getArtworkRefreshCandidates().filter(
    (show) => !alreadySynced.has(show.id),
  );
  const inLibrary = candidates.filter(
    (show) => show.tracking_state !== "not_tracking",
  );
  const notEnded = inLibrary.filter((show) => show.status !== "Ended");

  const due = [
    ...(notEnded.length <= EVERY_SYNC_ARTWORK_LIMIT || dailyDue
      ? notEnded
      : []),
    ...(dailyDue
      ? candidates.filter(
          (show) => show.tracking_state === "not_tracking" && show.in_list,
        )
      : []),
    ...(weeklyDue ? inLibrary.filter((show) => show.status === "Ended") : []),
  ];

  await forEachConcurrently(due, ARTWORK_CONCURRENCY, async (show) => {
    try {
      const artwork = await fetchCurrentArtwork(show);
      const changed =
        artwork.tmdb_id !== show.tmdb_id ||
        artwork.poster_url !== show.poster_url ||
        artwork.backdrop_url !== show.backdrop_url;
      if (changed) setShowArtwork(show.id, artwork);
    } catch (error) {
      console.warn(`Failed to refresh artwork for ${show.name}:`, error);
    }
  });

  if (dailyDue) setPreference(ARTWORK_DAILY_KEY, now);
  if (weeklyDue) setPreference(ARTWORK_WEEKLY_KEY, now);
}

/**
 * The show's default artwork as it is now. With a TMDB ID that's one TMDB
 * request, keeping what's stored for anything TMDB lacks. Without one, or
 * with one TMDB has dropped, the show is looked up on TMDB again through its
 * TVmaze IDs, falling back to TVmaze's artwork.
 */
async function fetchCurrentArtwork(
  show: ArtworkRefreshCandidate,
): Promise<ShowArtwork> {
  const tmdb =
    show.tmdb_id === null ? null : await getTmdbArtwork(show.tmdb_id);
  if (!tmdb) {
    return fetchArtwork(await getShow(show.tvmaze_id), null, show.tmdb_id);
  }

  return {
    tmdb_id: show.tmdb_id,
    poster_url: tmdb.poster_path
      ? tmdbImageUrl(tmdb.poster_path)
      : show.poster_url,
    backdrop_url: tmdb.backdrop_path
      ? tmdbImageUrl(tmdb.backdrop_path)
      : show.backdrop_url,
  };
}

/** Runs `task` over `items`, at most `limit` at a time. */
async function forEachConcurrently<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>,
) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
}
