import { db } from "./db";

/**
 * Small values kept by key, stored as JSON: the app's settings (settings.ts),
 * Library's view preferences (library-preferences.ts) and the sync's own
 * bookkeeping.
 */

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
