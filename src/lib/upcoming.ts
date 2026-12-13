import {
  dateFromKey,
  dateKey,
  hasAired,
  isDateOnly,
  localDayKey,
  todayKey,
} from "./airing";
import { type Episode, getUpcomingEpisodes } from "./database/episodeCache";
import { getAllActiveShows, type TrackedShow } from "./database/trackedShow";

export type UpcomingEpisode = Episode & { show: TrackedShow };

/**
 * What's coming up from the shows being watched, soonest first. An episode
 * with a known time drops off once it's out — it's watchable now — while a
 * date-only one stays for its whole day.
 */
export function getUpcoming(): UpcomingEpisode[] {
  const shows = getAllActiveShows();
  const showsById = new Map(shows.map((show) => [show.id, show]));
  return getUpcomingEpisodes(shows.map((show) => show.id))
    .map((episode) => ({ ...episode, show: showsById.get(episode.show_id)! }))
    .filter(
      (ep) => isDateOnly(ep.airs_at!) || !hasAired(ep.airs_at, ep.show.status),
    );
}

export type DaySection = {
  /** `YYYY-MM-DD` */
  date: string;
  data: UpcomingEpisode[];
};

/**
 * When the upcoming list next changes by itself, as epoch ms: the soonest
 * timed episode airing (it drops off), or local midnight (today's date-only
 * ones drop off, and "Tomorrow" becomes "Today") if that comes first.
 */
export function nextUpcomingChange(
  episodes: UpcomingEpisode[],
  now = Date.now(),
): number {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const airings = episodes
    .filter((ep) => ep.airs_at !== null && !isDateOnly(ep.airs_at))
    .map((ep) => Date.parse(ep.airs_at!))
    .filter((time) => time > now);
  return Math.min(midnight.getTime(), ...airings);
}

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
