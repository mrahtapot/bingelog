import { dateKey } from "../src/lib/airing";
import { db } from "../src/lib/database/db";
import { upsertEpisodesBulk } from "../src/lib/database/episodeCache";
import {
  type ShowMetadata,
  type TrackingState,
  upsertShowFromApi,
} from "../src/lib/database/trackedShow";
import { addMultipleWatchEvents } from "../src/lib/database/watchEvent";

/**
 * Made-up shows, episodes and watches for the database tests, stored through
 * the app's own functions. Dates are relative to now, since SQLite's idea of
 * "now" can't be faked.
 */

/** A local calendar day `offset` days from today, as `YYYY-MM-DD`. */
export function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

/** The moment `offset` hours from now, as an ISO timestamp. */
export function hours(offset: number): string {
  return new Date(Date.now() + offset * 3_600_000).toISOString();
}

let lastId = 0;
/** A fresh TVmaze ID, so tests sharing a database never collide. */
export const newId = () => ++lastId;

/** Stores a show; returns its local ID. */
export function addShow(
  show: Partial<ShowMetadata> = {},
  trackingState: TrackingState = "active",
): number {
  return upsertShowFromApi(
    {
      tvmaze_id: newId(),
      tmdb_id: null,
      name: "A Show",
      status: "Running",
      poster_url: null,
      backdrop_url: null,
      number_of_seasons: 1,
      number_of_episodes: 0,
      first_air_date: null,
      last_air_date: null,
      networks: [],
      tvmaze_updated: 1,
      ...show,
    },
    trackingState,
  );
}

export type EpisodeSpec = {
  season: number;
  episode: number;
  airsAt: string | null;
  /** Keeps an episode's identity across a renumbering. */
  tvmazeId?: number;
};

/** Replaces the show's episodes; returns their TVmaze IDs, in order. */
export function setEpisodes(showId: number, specs: EpisodeSpec[]): number[] {
  const rows = specs.map((spec) => ({
    show_id: showId,
    tvmaze_id: spec.tvmazeId ?? newId(),
    season_number: spec.season,
    season_name: null,
    episode_number: spec.episode,
    name: `S${spec.season}E${spec.episode}`,
    airs_at: spec.airsAt,
    image_url: null,
    runtime: null,
  }));
  upsertEpisodesBulk(showId, rows);
  return rows.map((row) => row.tvmaze_id);
}

/** Logs a watch of a cached episode, by its TVmaze ID. */
export function watch(tvmazeEpisodeId: number, watchDate = hours(-1)) {
  const episode = db.getFirstSync<{
    show_id: number;
    season_number: number;
    episode_number: number;
  }>(
    `SELECT show_id, season_number, episode_number
     FROM episode_cache WHERE tvmaze_id = ?`,
    [tvmazeEpisodeId],
  )!;
  addMultipleWatchEvents([
    {
      show_id: episode.show_id,
      tvmaze_episode_id: tvmazeEpisodeId,
      season_number: episode.season_number,
      episode_number: episode.episode_number,
      watch_date: watchDate,
    },
  ]);
}
