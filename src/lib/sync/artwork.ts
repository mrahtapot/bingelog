import { findTmdbId, getTmdbArtwork } from "../api/tmdb";
import { getShow } from "../api/tvmaze";
import type {
  TvmazeShowImage,
  TvmazeShowWithEmbeds,
} from "../api/types/tvmaze";
import { getPreference, setPreference } from "../database/preferences";
import {
  type ArtworkRefreshCandidate,
  getArtworkRefreshCandidates,
  setShowArtwork,
  type ShowArtwork,
} from "../database/trackedShow";
import { tmdbImageUrl } from "../images";

/** Shows' default artwork: choosing it, and keeping it up to date. */

const DAY_MS = 24 * 60 * 60 * 1000;

// ─── Choosing a show's artwork ───────────────────────────────────────────────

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
export async function fetchArtwork(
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

// ─── Scheduled refresh ───────────────────────────────────────────────────────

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
export async function refreshArtwork(alreadySynced: ReadonlySet<number>) {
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
