import type { ShowStatus } from "./database/trackedShow";

/**
 * Air-time rules, shared by the database layer and the screens.
 *
 * `airs_at` comes in two shapes: a full ISO timestamp when the air time is
 * known (most broadcast shows), or a bare `YYYY-MM-DD` when it isn't (most
 * streaming drops). A timestamp is converted to the device's timezone, so a US
 * Thursday-night episode lands on Friday in Europe. A bare date is taken as a
 * date in the device's timezone as-is.
 *
 * An episode with no air date is one announced but not yet scheduled, so it
 * counts as unaired — unless the show has ended, where a missing date is just
 * missing data and the episode stays markable. An episode airing today is
 * upcoming (still listed as "Today") for the whole day, and also aired once
 * its air time has passed.
 */

/** A bare `YYYY-MM-DD` — TVmaze had no air time — rather than a timestamp. */
export const isDateOnly = (airsAt: string) => airsAt.length === 10;

const isDateOnlySql = (column: string) => `length(${column}) = 10`;

/** The local calendar day an episode airs on, as `YYYY-MM-DD`. */
export const localDaySql = (alias: string) =>
  `(CASE WHEN ${isDateOnlySql(`${alias}.airs_at`)} THEN ${alias}.airs_at
     ELSE date(${alias}.airs_at, 'localtime') END)`;

/**
 * Already aired — watchable, and counted toward progress. A show counts as
 * ended when TVmaze says so or the user marked it, as in `hasAired`.
 */
export const airedSql = (alias: string) =>
  `(CASE
     WHEN ${alias}.airs_at IS NULL THEN
       (SELECT status = 'Ended' OR marked_ended = 1
        FROM tracked_shows WHERE id = ${alias}.show_id)
     WHEN ${isDateOnlySql(`${alias}.airs_at`)}
       THEN ${alias}.airs_at <= date('now', 'localtime')
     ELSE datetime(${alias}.airs_at) <= datetime('now') END)`;

/** On the upcoming schedule — airing today or later, in local days. */
export const upcomingSql = (alias: string) =>
  `(${alias}.airs_at IS NOT NULL AND ${localDaySql(alias)} >= date('now', 'localtime'))`;

/** Chronological order across both shapes. */
export const airsAtOrderSql = (alias: string) =>
  `${localDaySql(alias)} ASC, datetime(${alias}.airs_at) ASC`;

/** `localDaySql` for an `airs_at` value already loaded into memory. */
export function localDayKey(airsAt: string): string {
  return isDateOnly(airsAt) ? airsAt : dateKey(new Date(airsAt));
}

/**
 * The local time of day an episode airs, in the device's 12/24-hour style.
 * Null for a date-only `airs_at`, where any time shown would be made up.
 */
export function formatAirTime(airsAt: string | null): string | null {
  if (!airsAt || isDateOnly(airsAt)) return null;
  return new Date(airsAt).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** `airedSql` for an `airs_at` value already loaded into memory. */
export function hasAired(airsAt: string | null, status: ShowStatus): boolean {
  if (!airsAt) return status === "Ended";
  if (isDateOnly(airsAt)) return airsAt <= todayKey();
  return new Date(airsAt).getTime() <= Date.now();
}

/**
 * A local calendar date as `YYYY-MM-DD` — the same shape as a bare `airs_at`,
 * so the two can be compared as plain strings. Built from local parts rather
 * than `toISOString()`, which would shift the date across the UTC boundary.
 */
export function dateKey(date: Date): string {
  const month = (date.getMonth() + 1).toString().padStart(2, "0");
  const day = date.getDate().toString().padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function todayKey(): string {
  return dateKey(new Date());
}

/** Parses a `YYYY-MM-DD` key into a Date at local midnight. */
export function dateFromKey(key: string): Date {
  const [year, month, day] = key.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}
