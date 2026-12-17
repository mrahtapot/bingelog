import { airedSql, airsAtOrderSql, upcomingSql } from "../airing";
import { DatabaseError } from "../errors";
import { formatEpisodeCode } from "../format";
import { db } from "./db";
import { getLastWatchedEpisode } from "./watchEvent";

export type Episode = {
  id: number;
  show_id: number;
  tvmaze_id: number;
  season_number: number;
  season_name: string | null;
  episode_number: number;
  name: string | null;
  /** ISO timestamp, or a bare `YYYY-MM-DD` when the air time is unknown. */
  airs_at: string | null;
  image_url: string | null;
  runtime: number | null;
};

/** Specials are filed as season 0, numbered in air order (see toEpisodeRows). */
export const SPECIALS_SEASON = 0;

/**
 * SQL predicate: a real numbered season, not specials. Specials are optional
 * extras, so they never gate progress, Watch Next, or the upcoming list.
 */
const regularSeasonSql = (alias: string) =>
  `${alias}.season_number > ${SPECIALS_SEASON}`;

/**
 * SQL predicate: a watch event exists for this `episode_cache` row. Builds
 * query text only — it runs nothing on its own. Matched by TVmaze episode ID,
 * which stays put when TVmaze renumbers a season or inserts a special.
 */
const watchedSql = (alias: string) =>
  `EXISTS (
     SELECT 1
     FROM watch_events we
     WHERE we.tvmaze_episode_id = ${alias}.tvmaze_id
   )`;

export function getEpisodesForShow(showId: number): Episode[] {
  return db.getAllSync<Episode>(
    `SELECT * FROM episode_cache
     WHERE show_id = ?
     ORDER BY season_number ASC, episode_number ASC`,
    [showId],
  );
}

export function upsertEpisodeFromApi(ep: Omit<Episode, "id">) {
  try {
    db.runSync(
      `
      INSERT INTO episode_cache (
        show_id, tvmaze_id, season_number, season_name,
        episode_number, name, airs_at, image_url, runtime
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(show_id, season_number, episode_number) DO UPDATE SET
        tvmaze_id = excluded.tvmaze_id,
        season_name = excluded.season_name,
        name = excluded.name,
        airs_at = excluded.airs_at,
        image_url = excluded.image_url,
        runtime = excluded.runtime
      `,
      [
        ep.show_id,
        ep.tvmaze_id,
        ep.season_number,
        ep.season_name,
        ep.episode_number,
        ep.name,
        ep.airs_at,
        ep.image_url,
        ep.runtime,
      ],
    );
  } catch (error) {
    throw new DatabaseError(
      `Failed to upsert episode ${formatEpisodeCode(ep.season_number, ep.episode_number)} "${ep.name}" for show ID ${ep.show_id}`,
      "upsertEpisodeFromApi",
      error,
    );
  }
}

/** The fields of an episode that can change without renumbering it. */
const changed = (stored: Episode, ep: Omit<Episode, "id">) =>
  stored.season_name !== ep.season_name ||
  stored.name !== ep.name ||
  stored.airs_at !== ep.airs_at ||
  stored.image_url !== ep.image_url ||
  stored.runtime !== ep.runtime;

/**
 * Makes the show's cached episodes `episodes` — none, when TVmaze has
 * removed them all — writing only what's different, so a sync where little
 * changed touches little. Watches are kept by episode ID, not by row.
 */
export function upsertEpisodesBulk(
  showId: number,
  episodes: Omit<Episode, "id">[],
) {
  const stored = new Map(
    getEpisodesForShow(showId).map((ep) => [ep.tvmaze_id, ep]),
  );

  // A renumbering can swap two episodes' numbers, which updating them one
  // at a time can't do without clashing on (show, season, episode): then
  // they're all replaced instead.
  const renumbered = episodes.some((ep) => {
    const before = stored.get(ep.tvmaze_id);
    return (
      before !== undefined &&
      (before.season_number !== ep.season_number ||
        before.episode_number !== ep.episode_number)
    );
  });
  if (renumbered) {
    db.runSync(`DELETE FROM episode_cache WHERE show_id = ?`, [showId]);
    for (const ep of episodes) upsertEpisodeFromApi(ep);
    return;
  }

  const current = new Set(episodes.map((ep) => ep.tvmaze_id));
  for (const tvmazeId of stored.keys()) {
    if (!current.has(tvmazeId)) {
      db.runSync(`DELETE FROM episode_cache WHERE tvmaze_id = ?`, [tvmazeId]);
    }
  }
  for (const ep of episodes) {
    const before = stored.get(ep.tvmaze_id);
    if (!before) {
      upsertEpisodeFromApi(ep);
    } else if (changed(before, ep)) {
      db.runSync(
        `UPDATE episode_cache
         SET season_name = ?, name = ?, airs_at = ?, image_url = ?, runtime = ?
         WHERE tvmaze_id = ?`,
        [
          ep.season_name,
          ep.name,
          ep.airs_at,
          ep.image_url,
          ep.runtime,
          ep.tvmaze_id,
        ],
      );
    }
  }
}

export function getNextUnwatchedEpisode(
  showId: number,
  /**
   * Skipped episodes are unwatched ones before the last episode watched.
   * Included, the earliest unwatched episode comes first; left out, Watch
   * Next carries on after the last watched one and never counts them.
   */
  { includeSkipped = false }: { includeSkipped?: boolean } = {},
):
  | (Episode & {
      unwatched_count: number;
    })
  | null {
  // Including skipped episodes just means starting from the very beginning.
  const start = includeSkipped ? null : getLastWatchedEpisode(showId);
  const seasonNumber = start?.season_number ?? -1;
  const episodeNumber = start?.episode_number ?? 0;
  const afterStartSql = (alias: string) =>
    `(${alias}.season_number > ? OR (${alias}.season_number = ? AND ${alias}.episode_number > ?))`;

  // Unaired episodes are excluded from the suggestion and from its
  // "+N more unwatched" count alike — they can't be watched yet.
  return db.getFirstSync<
    Episode & {
      unwatched_count: number;
    }
  >(
    `SELECT
       ec.*,
       (SELECT COUNT(*)
        FROM episode_cache ec2
        WHERE ec2.show_id = ec.show_id
          AND ${regularSeasonSql("ec2")}
          AND ${airedSql("ec2")}
          AND ${afterStartSql("ec2")}
          AND NOT ${watchedSql("ec2")}) as unwatched_count
     FROM episode_cache ec
     WHERE ec.show_id = ?
       AND ${regularSeasonSql("ec")}
       AND ${airedSql("ec")}
       AND ${afterStartSql("ec")}
       AND NOT ${watchedSql("ec")}
     ORDER BY ec.season_number ASC, ec.episode_number ASC
     LIMIT 1`,
    [
      seasonNumber,
      seasonNumber,
      episodeNumber,
      showId,
      seasonNumber,
      seasonNumber,
      episodeNumber,
    ],
  );
}

export function getUpcomingEpisodes(
  showIds: number[],
  /** Skip episodes already logged — an episode can be marked before it airs. */
  { excludeWatched = false }: { excludeWatched?: boolean } = {},
): Episode[] {
  if (showIds.length === 0) return [];

  const placeholders = showIds.map(() => "?").join(",");

  return db.getAllSync<Episode>(
    `SELECT ec.*
     FROM episode_cache ec
     WHERE ec.show_id IN (${placeholders})
       AND ${regularSeasonSql("ec")}
       AND ${upcomingSql("ec")}
       ${excludeWatched ? `AND NOT ${watchedSql("ec")}` : ""}
     ORDER BY ${airsAtOrderSql("ec")}`,
    showIds,
  );
}

/** Aired episodes of the regular seasons, and how many of them are watched. */
export type AiredProgress = { airedCount: number; watchedCount: number };

/**
 * How far through each show the viewer is, measured against aired episodes
 * of regular seasons only — so being caught up on an ongoing season reads as
 * complete, and specials never hold "up to date" out of reach. One query for
 * every show; a show with nothing aired yet isn't in the map.
 */
export function getAiredProgressByShow(): Map<number, AiredProgress> {
  const rows = db.getAllSync<AiredProgress & { show_id: number }>(
    `SELECT
       ec.show_id,
       COUNT(*) AS airedCount,
       COUNT(CASE WHEN ${watchedSql("ec")} THEN 1 END) AS watchedCount
     FROM episode_cache ec
     WHERE ${regularSeasonSql("ec")}
       AND ${airedSql("ec")}
     GROUP BY ec.show_id`,
  );
  return new Map(
    rows.map(({ show_id, airedCount, watchedCount }) => [
      show_id,
      { airedCount, watchedCount },
    ]),
  );
}
