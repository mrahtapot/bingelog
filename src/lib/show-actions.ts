import {
  getShowByTvmazeId,
  removeFromLibrary,
  saveShowForList,
  setTrackingState,
  type TrackedShow,
  type TrackingState,
} from "./database/trackedShow";
import { offerNotifications } from "./notifications";
import { fetchShowFromApi, syncShow } from "./sync/sync-show";

/**
 * What can be done with a show beyond a single write — shared by the native
 * iOS menus, the ⋯ sheet (see components/show-menu) and a list's Add screen.
 */

/**
 * Makes sure the show is stored, e.g. before it goes in a list, and returns
 * its local ID. One that isn't stored yet is fetched from TVmaze and saved as
 * not tracked; one that is stays as it is.
 */
export async function ensureShowStored(tvmazeId: number): Promise<number> {
  const stored = getShowByTvmazeId(tvmazeId);
  if (stored) return stored.id;
  const { metadata } = await fetchShowFromApi(tvmazeId);
  return saveShowForList(metadata);
}

export function changeTrackingState(show: TrackedShow, state: TrackingState) {
  if (state === "not_tracking") {
    removeFromLibrary(show.id);
    return;
  }
  setTrackingState(show.id, state);
  if (state === "active") void offerNotifications();
  // App-open syncs skip untracked shows, so it's brought up to date now.
  if (show.tracking_state === "not_tracking") {
    syncShow(show.id).catch((error) =>
      console.error("Failed to sync show:", error),
    );
  }
}

/**
 * Only for shows TVmaze still calls ongoing — one TVmaze lists as ended stays
 * ended. `status` already reflects the mark, so a marked show reads "Ended"
 * and is caught by `marked_ended` instead.
 */
export function canMarkEnded(show: TrackedShow) {
  return (
    show.marked_ended === 1 ||
    show.status === "Running" ||
    show.status === "To Be Determined"
  );
}
