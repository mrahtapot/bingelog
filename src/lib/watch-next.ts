import { type Episode, getNextUnwatchedEpisode } from "./database/episodeCache";
import { getAllActiveShows, type TrackedShow } from "./database/trackedShow";
import { getIncludeSkipped } from "./settings";

export type WatchNextEpisode = Episode & {
  /** Aired, unwatched episodes from this one on, itself included. */
  unwatched_count: number;
  show: TrackedShow;
};

/**
 * The next episode to watch of each show being watched, as Watch Next
 * lists them — after the last one watched, or from the first unwatched one
 * when the user has asked to include skipped episodes.
 */
export function getWatchNextEpisodes(): WatchNextEpisode[] {
  const includeSkipped = getIncludeSkipped();
  return getAllActiveShows().flatMap((show) => {
    const episode = getNextUnwatchedEpisode(show.id, { includeSkipped });
    return episode ? [{ ...episode, show }] : [];
  });
}
