import { db } from "./db";

export function getPreference<T>(key: string, defaultValue: T): T {
  const row = db.getFirstSync<{ value: string }>(
    `SELECT value FROM user_preferences WHERE key = ?`,
    [key],
  );
  if (!row) return defaultValue;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return defaultValue;
  }
}

export function setPreference<T>(key: string, value: T): void {
  db.runSync(
    `INSERT INTO user_preferences (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, JSON.stringify(value)],
  );
}

const INCLUDE_SKIPPED_KEY = "watch_next_include_skipped";

/** Whether Watch Next suggests skipped episodes — see getNextUnwatchedEpisode. */
export function getIncludeSkipped(): boolean {
  return getPreference(INCLUDE_SKIPPED_KEY, false);
}

export function setIncludeSkipped(include: boolean): void {
  setPreference(INCLUDE_SKIPPED_KEY, include);
}
