import { askAboutPreviousEpisodes } from "@/src/components/show/ask-previous-episodes";
import { getEpisodesForShow } from "@/src/lib/database/episodeCache";
import {
  fetchShowFromApi,
  followShow,
  syncShow,
} from "@/src/lib/database/sync";
import {
  getDefaultArtwork,
  getShowById,
  getShowByTvmazeId,
  isListOnly,
  setFavorite,
  type ShowStatus,
  type TrackedShow,
  type TrackingState,
  updateShowMetadata,
} from "@/src/lib/database/trackedShow";
import {
  addMultipleWatchEvents,
  getWatchEventsForShow,
  removeWatchEvent,
} from "@/src/lib/database/watchEvent";
import { offerNotifications } from "@/src/lib/notifications";
import {
  buildWatchMap,
  getUnwatchedPriorEpisodes,
  type Season,
  type ShowEpisode,
  toShowEpisode,
  type WatchInfo,
} from "@/src/lib/show-episodes";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useLiveReload } from "./use-live-reload";

/** What the show's page shows about the show itself. */
export type ShowPageData = {
  /** Null for a show that isn't in the library (or only kept for a list). */
  localId: number | null;
  tvmazeId: number;
  name: string;
  status: ShowStatus;
  trackingState: TrackingState | null;
  isFavorite: boolean;
  backdropUrl: string | null;
  firstAirDate: string | null;
  lastAirDate: string | null;
  numberOfSeasons: number;
  numberOfEpisodes: number;
  networks: string[];
  notes: string | null;
};

function fromStoredShow(show: TrackedShow): ShowPageData {
  return {
    localId: show.id,
    tvmazeId: show.tvmaze_id,
    name: show.name,
    status: show.status,
    trackingState: show.tracking_state,
    isFavorite: show.is_favorite === 1,
    backdropUrl: show.backdrop_url,
    firstAirDate: show.first_air_date,
    lastAirDate: show.last_air_date,
    numberOfSeasons: show.number_of_seasons,
    numberOfEpisodes: show.number_of_episodes,
    networks: show.networks,
    notes: show.notes,
  };
}

/**
 * A show's page: the show, its episodes and watches, and what can be done
 * with them. A stored show shows at once and is synced behind it; one that
 * isn't is fetched from TVmaze. Changes made elsewhere while the page is open
 * — a sync, the ⋯ menu — come in as they happen.
 */
export function useShowPage(tvmazeId: number) {
  const [show, setShow] = useState<ShowPageData | null>(null);
  const [episodes, setEpisodes] = useState<ShowEpisode[]>([]);
  const [watchMap, setWatchMap] = useState<Map<number, WatchInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set after the first load, so changes refresh the page only after.
  const loadedRef = useRef(false);

  /** Shows a stored show as the database has it now. */
  const showStored = useCallback((stored: TrackedShow) => {
    setShow(fromStoredShow(stored));
    setEpisodes(getEpisodesForShow(stored.id).map(toShowEpisode));
    setWatchMap(buildWatchMap(getWatchEventsForShow(stored.id)));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const localShow = getShowByTvmazeId(tvmazeId);

      if (localShow && !isListOnly(localShow)) {
        showStored(localShow);
        setLoading(false);
        loadedRef.current = true;

        setSyncing(true);
        try {
          await syncShow(localShow.id);
          showStored(getShowById(localShow.id));
        } catch {
          // Non-fatal — the stored data stays on screen.
        } finally {
          setSyncing(false);
        }
      } else {
        // Untracked, or only kept for a list — fetched for display. A list's
        // show gets its row refreshed, but its episodes aren't stored.
        const { metadata, episodes: rows } = await fetchShowFromApi(
          tvmazeId,
          localShow ? getDefaultArtwork(localShow.id) : null,
        );
        if (localShow) updateShowMetadata(localShow.id, metadata);

        setShow({
          localId: null,
          tvmazeId,
          name: metadata.name,
          status: metadata.status,
          trackingState: null,
          isFavorite: false,
          backdropUrl: localShow?.custom_backdrop_url ?? metadata.backdrop_url,
          firstAirDate: metadata.first_air_date,
          lastAirDate: metadata.last_air_date,
          numberOfSeasons: metadata.number_of_seasons,
          numberOfEpisodes: metadata.number_of_episodes,
          networks: metadata.networks,
          notes: null,
        });
        setEpisodes(rows.map(toShowEpisode));
        setWatchMap(new Map());
        setLoading(false);
        loadedRef.current = true;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load show");
      setLoading(false);
    }
  }, [tvmazeId, showStored]);

  useEffect(() => {
    // Shows a stored show as soon as the page is up, then syncs it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // After the ⋯ menu, the artwork picker or a sync — pick up what changed
  // from the database, without the full reload (which also re-syncs). A show
  // removed from the database is loaded from TVmaze again.
  const localId = show?.localId ?? null;
  const localIdRef = useRef(localId);
  useEffect(() => {
    localIdRef.current = localId;
  }, [localId]);
  const refresh = useCallback(() => {
    const localShow = getShowByTvmazeId(tvmazeId);
    if (localShow && !isListOnly(localShow)) showStored(localShow);
    else if (localIdRef.current !== null) load();
  }, [tvmazeId, showStored, load]);

  useLiveReload(
    useCallback(() => {
      if (loadedRef.current) refresh();
    }, [refresh]),
    ["tracked_shows", "episode_cache", "watch_events"],
  );

  const reloadWatches = () => {
    if (localId !== null) {
      setWatchMap(buildWatchMap(getWatchEventsForShow(localId)));
    }
  };

  const logWatches = (watched: ShowEpisode[]) => {
    if (localId === null) return;
    addMultipleWatchEvents(
      watched.map((ep) => ({
        show_id: localId,
        tvmaze_episode_id: ep.tvmazeId,
        season_number: ep.seasonNumber,
        episode_number: ep.episodeNumber,
        watch_date: new Date().toISOString(),
      })),
    );
    reloadWatches();
  };

  /**
   * Logs `toMark`, first asking about unwatched episodes before `first` —
   * `before` names what they come before, for the question.
   */
  const markWithPrevious = (
    toMark: ShowEpisode[],
    first: ShowEpisode,
    before: string,
  ) => {
    if (localId === null || !show) return;
    const previous = getUnwatchedPriorEpisodes(
      first,
      episodes,
      watchMap,
      show.status,
    );
    if (previous.length === 0) return logWatches(toMark);
    askAboutPreviousEpisodes({
      showId: localId,
      count: previous.length,
      before,
      markWith: () => logWatches([...previous, ...toMark]),
      markWithout: () => logWatches(toMark),
    });
  };

  return {
    show,
    episodes,
    watchMap,
    loading,
    syncing,
    tracking,
    error,
    refresh,

    /** Tracks the show (or tracks it again), then offers notifications. */
    track: async () => {
      setTracking(true);
      try {
        showStored(getShowById(await followShow(tvmazeId)));
        void offerNotifications();
      } catch (e) {
        // The page stays as it was; only tracking failed.
        console.warn("Failed to track show:", e);
        Alert.alert(
          "Couldn't Track Show",
          "Check your connection and try again.",
        );
      } finally {
        setTracking(false);
      }
    },

    toggleFavorite: () => {
      if (!show || localId === null) return;
      setFavorite(localId, !show.isFavorite);
      setShow({ ...show, isFavorite: !show.isFavorite });
    },

    markEpisode: (episode: ShowEpisode) =>
      markWithPrevious([episode], episode, "this one"),

    /** Undoes the episode's latest watch. */
    removeWatch: (latestEventId: number) => {
      removeWatchEvent(latestEventId);
      reloadWatches();
    },

    /** Logs the season's aired episodes that aren't watched yet. */
    markSeason: (season: Season) => {
      const unwatched = season.airedEpisodes.filter(
        (ep) => !watchMap.has(ep.tvmazeId),
      );
      if (unwatched.length === 0) return;
      markWithPrevious(unwatched, season.airedEpisodes[0], "this season");
    },

    /** Logs the season's aired episodes again, as a rewatch. */
    rewatchSeason: (season: Season) => logWatches(season.airedEpisodes),

    /** Undoes the latest watch of each of the season's episodes. */
    removeSeasonWatches: (season: Season) => {
      for (const ep of season.episodes) {
        const info = watchMap.get(ep.tvmazeId);
        if (info) removeWatchEvent(info.latestEventId);
      }
      reloadWatches();
    },
  };
}
