import type { ShowStatus } from "./database/trackedShow";

/** "S01E05", or with `separator` between the two: "S01 · E05". */
export function formatEpisodeCode(
  season: number,
  episode: number,
  separator = "",
): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `S${pad(season)}${separator}E${pad(episode)}`;
}

/**
 * The years a show ran: "2013–2016" once it has ended, "2013–" while it is
 * still going, and a bare "2013" when it began and ended in the same year.
 * Returns null when the first air date is unknown, so callers can decide
 * whether to omit the range or label it.
 */
export function formatYearRange(
  firstAirDate: string | null,
  lastAirDate: string | null,
  status: ShowStatus,
): string | null {
  const start = firstAirDate?.slice(0, 4);
  if (!start) return null;

  // A show that hasn't ended has no end year yet — the last aired episode
  // isn't the finale.
  if (status !== "Ended") return `${start}–`;

  const end = lastAirDate?.slice(0, 4);
  return end && end !== start ? `${start}–${end}` : start;
}
