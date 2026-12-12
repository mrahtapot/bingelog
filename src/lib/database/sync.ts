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
  clearSettledEndedMarks,
  getAllTrackedShows,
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
 * doesn't have the show or can't be reached — then `tmdb_id` stays null, so
 * the next app-open sync tries again.
 */
async function fetchArtwork(
  show: TvmazeShowWithEmbeds,
  knownTmdbId: number | null,
): Promise<ShowArtwork> {
  const fallback: ShowArtwork = {
    tmdb_id: null,
    // ~210×295 — the originals run to megabytes for a thumbnail-sized poster.
    poster_url: show.image?.medium ?? null,
    backdrop_url: pickBackdrop(show._embedded.images),
  };

  try {
    const tmdbId = knownTmdbId ?? (await findTmdbId(show.externals));
    if (tmdbId === null) return fallback;

    const { poster_path, backdrop_path } = await getTmdbArtwork(tmdbId);
    return {
      tmdb_id: tmdbId,
      poster_url: poster_path ? tmdbImageUrl(poster_path) : fallback.poster_url,
      backdrop_url: backdrop_path
        ? tmdbImageUrl(backdrop_path)
        : fallback.backdrop_url,
    };
  } catch (error) {
    console.warn(`TMDB artwork unavailable for ${show.name}:`, error);
    return fallback;
  }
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
 * two to TMDB for artwork (one when its TMDB ID is already known).
 */
export async function fetchShowFromApi(
  tvmazeId: number,
  knownTmdbId: number | null = null,
) {
  const [show, episodes] = await Promise.all([
    getShow(tvmazeId),
    getEpisodes(tvmazeId),
  ]);
  const episodeRows = toEpisodeRows(show, episodes);
  const artwork = await fetchArtwork(show, knownTmdbId);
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

    db.runSync("BEGIN TRANSACTION");
    try {
      const localShowId = upsertShowFromApi(metadata);
      upsertEpisodesBulk(
        localShowId,
        episodes.map((ep) => ({ ...ep, show_id: localShowId })),
      );
      updateWatchEventEpisodeNumbers(localShowId);
      db.runSync("COMMIT");
      return localShowId;
    } catch (error) {
      db.runSync("ROLLBACK");
      throw error;
    }
  } catch (error) {
    throw new SyncError(
      `Failed to track show "${showName}"`,
      tvmazeId,
      showName,
      error,
    );
  }
}

export async function syncShow(localShowId: number): Promise<void> {
  const existingShow = getShowById(localShowId);

  try {
    const { metadata, episodes } = await fetchShowFromApi(
      existingShow.tvmaze_id,
      existingShow.tmdb_id,
    );

    db.runSync("BEGIN TRANSACTION");
    try {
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
      db.runSync("COMMIT");
    } catch (error) {
      db.runSync("ROLLBACK");
      throw error;
    }
  } catch (error) {
    // Retried by the next app-wide sync whatever TVmaze's update list says —
    // e.g. a list-only show just tracked, which would otherwise wait with no
    // episodes until TVmaze next changes it.
    markShowStale(localShowId);
    throw new SyncError(
      `Failed to sync show "${existingShow.name}"`,
      localShowId,
      existingShow.name,
      error,
    );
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

/**
 * Syncs every tracked show that changed on TVmaze since the last sync —
 * unless that was under an hour ago, which resolves to null. Called on launch,
 * whenever the app comes back to the foreground, and hourly while it stays
 * open. A call while a sync is running joins it rather than starting another.
 */
/** Resolves once no sync is running — e.g. before replacing all the data. */
export async function syncFinished() {
  await runningSync?.catch(() => {});
}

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
        showId: syncError.showId,
        showName: syncError.showName,
        error: syncError.message,
      });
    }
  }

  // Shows still on TVmaze artwork — from before TMDB was used, or whose TMDB
  // lookup failed — get TMDB's without re-fetching their episodes. Once a
  // show has a TMDB ID it's never looked up here again.
  const withoutTmdb = shows.filter(
    (show) => show.tmdb_id === null && !staleShows.includes(show),
  );
  for (const show of withoutTmdb) {
    try {
      // For its IMDb/TheTVDB IDs, which is how TMDB finds the show.
      const tvmazeShow = await getShow(show.tvmaze_id);
      setShowArtwork(show.id, await fetchArtwork(tvmazeShow, null));
    } catch (error) {
      console.warn(`Failed to fetch artwork for ${show.name}:`, error);
    }
  }

  setPreference(LAST_SYNC_KEY, startedAt);

  return results;
}
