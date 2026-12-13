import { syncShow } from "./database/sync";
import {
  removeFromLibrary,
  setTrackingState,
  type TrackedShow,
  type TrackingState,
} from "./database/trackedShow";
import { offerNotifications } from "./notifications";

/**
 * What a show's menu actions do beyond a single write — shared by the
 * native iOS menus and the ⋯ sheet (see components/show-menu).
 */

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
