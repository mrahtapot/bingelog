import { dateFromKey, dateKey, localDayKey, todayKey } from "./airing";
import type { Episode } from "./database/episodeCache";
import type { TrackedShow } from "./database/trackedShow";

export type UpcomingEpisode = Episode & { show: TrackedShow };

export type DaySection = {
  /** `YYYY-MM-DD` */
  date: string;
  data: UpcomingEpisode[];
};

/**
 * Groups air-time-sorted episodes into one section per local day. Relies on
 * the caller's ordering (`getUpcomingEpisodes` sorts by airs_at), so this is a
 * single linear pass rather than a sort.
 */
export function groupByDay(episodes: UpcomingEpisode[]): DaySection[] {
  const sections: DaySection[] = [];

  for (const episode of episodes) {
    if (!episode.airs_at) continue;
    const date = localDayKey(episode.airs_at);
    const current = sections.at(-1);

    if (current?.date === date) current.data.push(episode);
    else sections.push({ date, data: [episode] });
  }

  return sections;
}

/**
 * "Today", "Tomorrow", "Fri, Jul 31" — and a year once it's a different one.
 * Dates follow the device's locale, so "Fr., 31. Juli" in German.
 */
export function formatDayLabel(key: string): string {
  const today = todayKey();
  if (key === today) return "Today";
  if (key === addDays(today, 1)) return "Tomorrow";

  const date = dateFromKey(key);
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year:
      date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  });
}

/**
 * "in 3 days" for dates inside the coming week, where the weekday alone is
 * ambiguous. Null for today and tomorrow, which `formatDayLabel` already names,
 * and for anything a week or more out, where the date says enough.
 */
export function formatDayDistance(key: string): string | null {
  const days = daysBetween(todayKey(), key);
  return days > 1 && days < 7 ? `in ${days} days` : null;
}

function addDays(key: string, amount: number): string {
  const date = dateFromKey(key);
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
function daysBetween(from: string, to: string): number {
  const ms = dateFromKey(to).getTime() - dateFromKey(from).getTime();
  return Math.round(ms / 86400000);
}
