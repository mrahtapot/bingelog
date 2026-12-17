import { addMultipleWatchEvents } from "./database/watchEvent";
import type { ShowEpisode } from "./show-episodes";

type WatchedEpisode = Pick<
  ShowEpisode,
  "tvmazeId" | "seasonNumber" | "episodeNumber"
>;

/** Logs a stored show's episodes as watched now: all of them, or none. */
export function logWatchedNow(showId: number, episodes: WatchedEpisode[]) {
  addMultipleWatchEvents(
    episodes.map((episode) => ({
      show_id: showId,
      tvmaze_episode_id: episode.tvmazeId,
      season_number: episode.seasonNumber,
      episode_number: episode.episodeNumber,
      watch_date: new Date().toISOString(),
    })),
  );
}
