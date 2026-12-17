import { getEpisodes, getShow } from "../api/tvmaze";
import { db } from "../database/db";
import { upsertEpisodesBulk } from "../database/episodeCache";
import {
  getDefaultArtwork,
  getShowById,
  getShowByTvmazeId,
  markShowStale,
  setMarkedEnded,
  setTrackingState,
  type ShowArtwork,
  updateShowMetadata,
  upsertShowFromApi,
} from "../database/trackedShow";
import { updateWatchEventEpisodeNumbers } from "../database/watchEvent";
import { SyncError } from "../errors";
import { fetchArtwork } from "./artwork";
import { toEpisodeRows, toShowMetadata } from "./tvmaze-rows";

/** One show: fetching it, following it, and bringing it up to date. */

/**
 * A show and its episodes as database rows: two TVmaze requests, plus one or
 * two to TMDB for artwork (one when its TMDB ID is already known). `stored`
 * is the show's default artwork, for a show that's stored already.
 */
export async function fetchShowFromApi(
  tvmazeId: number,
  stored: ShowArtwork | null = null,
) {
  const [show, episodes] = await Promise.all([
    getShow(tvmazeId),
    getEpisodes(tvmazeId),
  ]);
  const episodeRows = toEpisodeRows(show, episodes);
  const artwork = await fetchArtwork(show, stored);
  return {
    metadata: toShowMetadata(show, episodeRows, artwork),
    episodes: episodeRows,
  };
}

export async function followShow(tvmazeId: number): Promise<number> {
  const existingShow = getShowByTvmazeId(tvmazeId);
  if (existingShow) {
    setTrackingState(existingShow.id, "active");
    // App-open syncs skip untracked shows, and a list-only show never stored
    // its episodes, so it's fully synced now.
    await syncShow(existingShow.id);
    return existingShow.id;
  } else {
    return await trackNewShow(tvmazeId);
  }
}

export async function trackNewShow(tvmazeId: number): Promise<number> {
  let showName = "Unknown";

  try {
    const { metadata, episodes } = await fetchShowFromApi(tvmazeId);
    showName = metadata.name;

    let localShowId!: number;
    db.withTransactionSync(() => {
      localShowId = upsertShowFromApi(metadata);
      upsertEpisodesBulk(
        localShowId,
        episodes.map((ep) => ({ ...ep, show_id: localShowId })),
      );
      updateWatchEventEpisodeNumbers(localShowId);
    });
    return localShowId;
  } catch (error) {
    throw new SyncError(`Failed to track show "${showName}"`, error);
  }
}

export async function syncShow(localShowId: number): Promise<void> {
  const existingShow = getShowById(localShowId);

  try {
    const { metadata, episodes } = await fetchShowFromApi(
      existingShow.tvmaze_id,
      getDefaultArtwork(localShowId),
    );

    db.withTransactionSync(() => {
      updateShowMetadata(localShowId, metadata);
      upsertEpisodesBulk(
        localShowId,
        episodes.map((ep) => ({ ...ep, show_id: localShowId })),
      );
      updateWatchEventEpisodeNumbers(localShowId);
      // The user's "ended" mark goes once it has nothing left to say: TVmaze
      // calls the show ended itself, or a new season or episode — even an
      // announced or "TBA" one — means it's coming back.
      const tvmazeAgrees = metadata.status === "Ended";
      const comingBack =
        metadata.number_of_seasons > existingShow.number_of_seasons ||
        metadata.number_of_episodes > existingShow.number_of_episodes;
      if (existingShow.marked_ended && (tvmazeAgrees || comingBack)) {
        setMarkedEnded(localShowId, false);
      }
    });
  } catch (error) {
    // Retried by the next app-wide sync whatever TVmaze's update list says —
    // e.g. a list-only show just tracked, which would otherwise wait with no
    // episodes until TVmaze next changes it.
    markShowStale(localShowId);
    throw new SyncError(`Failed to sync show "${existingShow.name}"`, error);
  }
}
