import { hasAired } from "./airing";
import {
  type AiredProgress,
  type Episode,
  SPECIALS_SEASON,
} from "./database/episodeCache";
import type { ShowStatus } from "./database/trackedShow";
import type { WatchEvent } from "./database/watchEvent";

/**
 * A show's episodes as its page works with them — from the database for a
 * stored show, straight from TVmaze for one that isn't — grouped into
 * seasons, with what's been watched.
 */

export type ShowEpisode = {
  tvmazeId: number;
  seasonNumber: number;
  seasonName: string;
  episodeNumber: number;
  name: string | null;
  /** ISO timestamp, or a bare `YYYY-MM-DD` — see airing.ts. */
  airsAt: string | null;
  imageUrl: string | null;
  runtime: number | null;
};

/** A stored or freshly fetched episode row, for the show's page. */
export function toShowEpisode(
  row: Omit<Episode, "id" | "show_id">,
): ShowEpisode {
  return {
    tvmazeId: row.tvmaze_id,
    seasonNumber: row.season_number,
    seasonName: row.season_name ?? `Season ${row.season_number}`,
    episodeNumber: row.episode_number,
    name: row.name,
    airsAt: row.airs_at,
    imageUrl: row.image_url,
    runtime: row.runtime,
  };
}

/** How often an episode's been watched, and its latest watch (to undo). */
export type WatchInfo = { count: number; latestEventId: number };

/** A show's watches by TVmaze episode ID, in one pass. */
export function buildWatchMap(events: WatchEvent[]): Map<number, WatchInfo> {
  const map = new Map<number, WatchInfo>();
  for (const event of events) {
    const info = map.get(event.tvmaze_episode_id);
    map.set(event.tvmaze_episode_id, {
      count: (info?.count ?? 0) + 1,
      latestEventId: Math.max(info?.latestEventId ?? 0, event.id),
    });
  }
  return map;
}

export type Season = {
  number: number;
  name: string;
  /** Every episode, aired or not — the rows shown when it's expanded. */
  episodes: ShowEpisode[];
  /** The aired ones — all that season-wide actions ever touch. */
  airedEpisodes: ShowEpisode[];
  watchedCount: number;
  /** Every aired episode watched (and at least one has aired). */
  allWatched: boolean;
};

/**
 * The episodes as seasons, in order, specials last. A season's progress is
 * measured against what has aired, so being caught up on an ongoing season
 * reads as complete rather than stalling at 8/10.
 */
export function buildSeasons(
  episodes: ShowEpisode[],
  watchMap: Map<number, WatchInfo>,
  status: ShowStatus,
): Season[] {
  const byNumber = new Map<number, ShowEpisode[]>();
  for (const episode of episodes) {
    const season = byNumber.get(episode.seasonNumber);
    if (season) season.push(episode);
    else byNumber.set(episode.seasonNumber, [episode]);
  }

  // Specials are numbered season 0, so by number alone they'd come first.
  const specialsLast = (a: number, b: number) =>
    a === SPECIALS_SEASON ? 1 : b === SPECIALS_SEASON ? -1 : a - b;

  return [...byNumber.entries()]
    .sort(([a], [b]) => specialsLast(a, b))
    .map(([number, seasonEpisodes]) => {
      const airedEpisodes = seasonEpisodes.filter((ep) =>
        hasAired(ep.airsAt, status),
      );
      const watchedCount = airedEpisodes.filter((ep) =>
        watchMap.has(ep.tvmazeId),
      ).length;
      return {
        number,
        name: seasonEpisodes[0].seasonName,
        episodes: seasonEpisodes,
        airedEpisodes,
        watchedCount,
        allWatched:
          airedEpisodes.length > 0 && watchedCount === airedEpisodes.length,
      };
    });
}

/** Progress counted as Library counts it: aired episodes of regular seasons. */
export function airedProgress(
  episodes: ShowEpisode[],
  watchMap: Map<number, WatchInfo>,
  status: ShowStatus,
): AiredProgress {
  const aired = episodes.filter(
    (ep) => ep.seasonNumber !== SPECIALS_SEASON && hasAired(ep.airsAt, status),
  );
  return {
    airedCount: aired.length,
    watchedCount: aired.filter((ep) => watchMap.has(ep.tvmazeId)).length,
  };
}

/**
 * Aired episodes that come before `reference` (by season/episode order) and
 * have no watch event yet. Used to detect when marking an episode watched
 * skips over earlier unwatched episodes, so we can offer to mark those too.
 */
export function getUnwatchedPriorEpisodes(
  reference: ShowEpisode,
  allEpisodes: ShowEpisode[],
  watchMap: Map<number, WatchInfo>,
  status: ShowStatus,
): ShowEpisode[] {
  return allEpisodes.filter(
    (ep) =>
      !watchMap.has(ep.tvmazeId) &&
      hasAired(ep.airsAt, status) &&
      // Specials sort last but are numbered season 0, which is numerically
      // "before" every real season — without this guard, marking a normal
      // episode watched would offer to sweep in every unwatched special too.
      (ep.seasonNumber === SPECIALS_SEASON) ===
        (reference.seasonNumber === SPECIALS_SEASON) &&
      (ep.seasonNumber < reference.seasonNumber ||
        (ep.seasonNumber === reference.seasonNumber &&
          ep.episodeNumber < reference.episodeNumber)),
  );
}
