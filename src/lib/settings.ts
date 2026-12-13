import { getPreference, setPreference } from "./database/preferences";

/** What the Settings screen controls, stored as preferences. */

const INCLUDE_SKIPPED_KEY = "watch_next_include_skipped";

/** Whether Watch Next suggests skipped episodes — see getNextUnwatchedEpisode. */
export function getIncludeSkipped(): boolean {
  return getPreference(INCLUDE_SKIPPED_KEY, false);
}

export function setIncludeSkipped(include: boolean): void {
  setPreference(INCLUDE_SKIPPED_KEY, include);
}
