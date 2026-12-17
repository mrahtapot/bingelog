import { getUpdates } from "../api/tvmaze";
import { getPreference, setPreference } from "../database/preferences";
import {
  clearSettledEndedMarks,
  getAllTrackedShows,
} from "../database/trackedShow";
import type { SyncError } from "../errors";
import { refreshArtwork } from "./artwork";
import { syncShow } from "./sync-show";

/** The app-wide sync: when it's due, and which shows need it. */

/** Epoch ms of the last app-wide sync. */
export const LAST_SYNC_KEY = "last_sync_at";

/**
 * TVmaze serves everything through a cache that can be up to an hour stale,
 * so syncing more often than this can't return anything new.
 */
const MIN_SYNC_INTERVAL_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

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
