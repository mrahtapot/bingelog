import { db } from "./db";
import {
  deleteShowIfUnused,
  recomputeWatchDates,
  updateWatchDates,
} from "./trackedShow";

export type WatchEvent = {
  id: number;
  show_id: number;
  tvmaze_episode_id: number;
  season_number: number;
  episode_number: number;
  watch_date: string;
};

export type WatchEventInput = Omit<WatchEvent, "id">;

export function getWatchEventsForShow(showId: number): WatchEvent[] {
  return db.getAllSync<WatchEvent>(
    `SELECT * FROM watch_events WHERE show_id = ? ORDER BY watch_date ASC`,
    [showId],
  );
}

export function getLastWatchedEpisode(
  showId: number,
): { season_number: number; episode_number: number } | null {
  return db.getFirstSync<{
    season_number: number;
    episode_number: number;
  }>(
    `SELECT season_number, episode_number 
     FROM watch_events 
     WHERE show_id = ? 
     ORDER BY season_number DESC, episode_number DESC 
     LIMIT 1`,
    [showId],
  );
}

export function getWatchCountForEpisode(
  showId: number,
  seasonNumber: number,
  episodeNumber: number,
): number {
  const rows = db.getAllSync<{ count: number }>(
    `SELECT COUNT(*) as count FROM watch_events WHERE show_id = ? AND season_number = ? AND episode_number = ?`,
    [showId, seasonNumber, episodeNumber],
  );
  return rows[0]?.count ?? 0;
}

export function addWatchEvent(event: WatchEventInput) {
  db.runSync(
    `
    INSERT INTO watch_events (
      show_id, tvmaze_episode_id, season_number, episode_number, watch_date
    )
    VALUES (?, ?, ?, ?, ?)
    `,
    [
      event.show_id,
      event.tvmaze_episode_id,
      event.season_number,
      event.episode_number,
      event.watch_date,
    ],
  );

  updateWatchDates(event.show_id, event.watch_date);
}

export function addMultipleWatchEvents(events: WatchEventInput[]) {
  if (events.length === 0) return;

  db.runSync("BEGIN TRANSACTION");

  try {
    for (const event of events) {
      db.runSync(
        `
        INSERT INTO watch_events (
          show_id, tvmaze_episode_id, season_number, episode_number, watch_date
        )
        VALUES (?, ?, ?, ?, ?)
        `,
        [
          event.show_id,
          event.tvmaze_episode_id,
          event.season_number,
          event.episode_number,
          event.watch_date,
        ],
      );
    }

    updateWatchDates(events[0].show_id, events[0].watch_date);

    db.runSync("COMMIT");
  } catch (e) {
    db.runSync("ROLLBACK");
    throw e;
  }
}

/**
 * Replaces every watch of the given episodes with `events` — used by imports,
 * whose history wins over what's logged here. The show's first/last watch
 * dates are recomputed from the result rather than taken from one event.
 */
export function replaceWatchEvents(showId: number, events: WatchEventInput[]) {
  if (events.length === 0) return;

  db.withTransactionSync(() => {
    for (const episodeId of new Set(events.map((e) => e.tvmaze_episode_id))) {
      db.runSync(
        `DELETE FROM watch_events WHERE show_id = ? AND tvmaze_episode_id = ?`,
        [showId, episodeId],
      );
    }

    for (const event of events) {
      db.runSync(
        `
        INSERT INTO watch_events (
          show_id, tvmaze_episode_id, season_number, episode_number, watch_date
        )
        VALUES (?, ?, ?, ?, ?)
        `,
        [
          event.show_id,
          event.tvmaze_episode_id,
          event.season_number,
          event.episode_number,
          event.watch_date,
        ],
      );
    }

    db.runSync(
      `
      UPDATE tracked_shows SET
        first_watch_date = (SELECT MIN(watch_date) FROM watch_events WHERE show_id = ?),
        last_watch_date = (SELECT MAX(watch_date) FROM watch_events WHERE show_id = ?)
      WHERE id = ?
      `,
      [showId, showId, showId],
    );
  });
}

export function updateWatchEventEpisodeNumbers(showId: number) {
  db.runSync(
    `
    UPDATE watch_events
    SET 
      season_number = (SELECT season_number FROM episode_cache WHERE episode_cache.tvmaze_id = watch_events.tvmaze_episode_id),
      episode_number = (SELECT episode_number FROM episode_cache WHERE episode_cache.tvmaze_id = watch_events.tvmaze_episode_id)
    WHERE show_id = ?
      AND EXISTS (SELECT 1 FROM episode_cache WHERE episode_cache.tvmaze_id = watch_events.tvmaze_episode_id)
    `,
    [showId],
  );
}

/**
 * Deletes one watch. The show's first/last watch dates are recomputed from
 * the watches left, and a show nothing needs any more (not tracked, never
 * watched now, in no list) goes with it.
 */
export function removeWatchEvent(id: number) {
  const row = db.getFirstSync<{ show_id: number }>(
    `SELECT show_id FROM watch_events WHERE id = ?`,
    [id],
  );
  if (!row) return;

  db.withTransactionSync(() => {
    db.runSync(`DELETE FROM watch_events WHERE id = ?`, [id]);
    recomputeWatchDates(row.show_id);
    deleteShowIfUnused(row.show_id);
  });
}

export function removeWatchEventsForEpisode(
  showId: number,
  seasonNumber: number,
  episodeNumber: number,
) {
  db.runSync(
    `DELETE FROM watch_events WHERE show_id = ? AND season_number = ? AND episode_number = ?`,
    [showId, seasonNumber, episodeNumber],
  );
}

export function removeWatchEventsForSeason(
  showId: number,
  seasonNumber: number,
) {
  db.runSync(
    `DELETE FROM watch_events WHERE show_id = ? AND season_number = ?`,
    [showId, seasonNumber],
  );
}

export function removeWatchEventsForShow(showId: number) {
  db.runSync(`DELETE FROM watch_events WHERE show_id = ?`, [showId]);
}
