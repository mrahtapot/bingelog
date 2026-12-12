import type { ShowStatus, TrackingState } from "./database/trackedShow";

/**
 * Where a show stands for the user: what Library groups by and the show
 * page's badge says. It starts from the tracking state the user picks in the
 * menus; a show they're watching then reads by how far they've got and
 * whether more is coming, so caught up on a running show is "Up-To-Date",
 * not "Watching".
 */
export type ShowState =
  | "watching"
  | "up-to-date-renewed"
  | "up-to-date-pending"
  | "finished"
  | "later"
  | "stopped"
  | "casual"
  | "not-tracking";

export const SHOW_STATE_LABELS: Record<ShowState, string> = {
  watching: "Watching",
  "up-to-date-renewed": "Up-To-Date (Renewed)",
  "up-to-date-pending": "Up-To-Date (Pending)",
  later: "Later",
  finished: "Finished",
  stopped: "Stopped",
  casual: "Casual",
  "not-tracking": "Not Tracking",
};

/** Aired episodes of the regular seasons, and how many of them are watched. */
export type AiredProgress = { airedCount: number; watchedCount: number };

/**
 * `status` is the one shows are read with, the user's "ended" mark applied —
 * so caught up on a show they marked ended is "Finished".
 */
export function showState(
  trackingState: TrackingState,
  status: ShowStatus,
  { airedCount, watchedCount }: AiredProgress,
): ShowState {
  switch (trackingState) {
    case "not_tracking":
      return "not-tracking";
    case "later":
    case "stopped":
    case "casual":
      return trackingState;
  }

  const caughtUp = airedCount > 0 && watchedCount === airedCount;
  if (!caughtUp) return "watching";

  switch (status) {
    case "Running":
    case "In Development":
      return "up-to-date-renewed";
    case "To Be Determined":
      return "up-to-date-pending";
    case "Ended":
      return "finished";
  }
}
