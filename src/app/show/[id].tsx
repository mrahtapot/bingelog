import { Icon, sfSymbol } from "@/src/components/icon";
import { toHeaderMenu } from "@/src/components/native-menu";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { useLiveReload } from "@/src/hooks/use-live-reload";
import { dateFromKey, hasAired, localDayKey } from "@/src/lib/airing";
import {
  getEpisodesForShow,
  SPECIALS_SEASON,
} from "@/src/lib/database/episodeCache";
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
  setMarkPrevious,
  updateShowMetadata,
  type ShowStatus,
  type TrackedShow,
  type TrackingState,
} from "@/src/lib/database/trackedShow";
import {
  addMultipleWatchEvents,
  getWatchEventsForShow,
  removeWatchEvent,
} from "@/src/lib/database/watchEvent";
import { formatYearRange } from "@/src/lib/format";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { offerNotifications } from "@/src/lib/notifications";
import { hasLiquidGlass } from "@/src/lib/platform";
import { openShowSheet, showMenuItems } from "@/src/lib/show-actions";
import {
  type AiredProgress,
  SHOW_STATE_LABELS,
  type ShowState,
  showState,
} from "@/src/lib/show-state";
import {
  useIsFocused,
  useNavigationState,
  useRoute,
} from "@react-navigation/native";
import { Stack, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ListRenderItemInfo,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// ─── Types ────────────────────────────────────────────────────────────────────

type NormalizedEpisode = {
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

type WatchInfo = {
  count: number;
  latestEventId: number;
};

type ShowPageData = {
  localId: number | null;
  tvmazeId: number;
  name: string;
  status: ShowStatus;
  trackingState: TrackingState | null;
  isFavorite: boolean;
  markedEnded: boolean;
  backdropUrl: string | null;
  firstAirDate: string | null;
  lastAirDate: string | null;
  numberOfSeasons: number;
  numberOfEpisodes: number;
  networks: string[];
  notes: string | null;
};

type SeasonFlatItem = {
  type: "season";
  seasonNumber: number;
  seasonName: string;
  watchedCount: number;
  allWatched: boolean;
  /** Every episode of the season, aired or not — the rows rendered below. */
  seasonEpisodes: NormalizedEpisode[];
  /** The aired subset — all the season-level actions ever touch. */
  airedEpisodes: NormalizedEpisode[];
};

type EpisodeFlatItem = {
  type: "episode";
  episode: NormalizedEpisode;
  watchInfo: WatchInfo | null;
  aired: boolean;
};

type FlatItem = SeasonFlatItem | EpisodeFlatItem;

// ─── Constants ────────────────────────────────────────────────────────────────

const BACKDROP_HEIGHT = 230;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Aired episodes that come before `reference` (by season/episode order) and
 * have no watch event yet. Used to detect when marking an episode watched
 * skips over earlier unwatched episodes, so we can offer to mark those too.
 */
function getUnwatchedPriorEpisodes(
  reference: NormalizedEpisode,
  allEpisodes: NormalizedEpisode[],
  watchMap: Map<number, WatchInfo>,
  status: ShowStatus,
): NormalizedEpisode[] {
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

/**
 * Marks with or without the unwatched episodes before, asking which unless
 * the show has a remembered answer — which the question offers to save.
 * Android alerts take at most three buttons, so remembering is one step on.
 */
function askAboutPreviousEpisodes({
  showId,
  count,
  before,
  markWith,
  markWithout,
}: {
  showId: number;
  count: number;
  before: string;
  markWith: () => void;
  markWithout: () => void;
}) {
  const remembered = getShowById(showId).mark_previous;
  if (remembered === "always") return markWith();
  if (remembered === "never") return markWithout();

  const always = () => {
    setMarkPrevious(showId, "always");
    markWith();
  };
  const never = () => {
    setMarkPrevious(showId, "never");
    markWithout();
  };

  const title = "Mark previous episodes?";
  const message = `You have ${count} unwatched episode${count > 1 ? "s" : ""} before ${before}. Mark them as watched too?`;

  if (Platform.OS === "android") {
    Alert.alert(title, message, [
      {
        text: "Remember…",
        onPress: () =>
          Alert.alert("For this show", "Every time, from now on:", [
            { text: "Cancel", style: "cancel" },
            { text: "Never Mark", onPress: never },
            { text: "Always Mark", onPress: always },
          ]),
      },
      { text: "No", onPress: markWithout },
      { text: "Yes", onPress: markWith },
    ]);
    return;
  }

  Alert.alert(title, message, [
    { text: "Yes", onPress: markWith },
    { text: "No", onPress: markWithout },
    { text: "Always for This Show", onPress: always },
    { text: "Never for This Show", onPress: never },
  ]);
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ShowDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tvmazeId = parseInt(id, 10);
  const insets = useSafeAreaInsets();

  const colors = useColors();
  const isFocused = useIsFocused();
  // The ⋯ sheet (notes, lists) covers only the bottom: the backdrop is still
  // under the status bar while it's open over this page.
  const { key: routeKey } = useRoute();
  const underOwnSheet = useNavigationState(
    (state) =>
      state.routes[state.index]?.name === "show-menu/[id]" &&
      state.routes[state.index - 1]?.key === routeKey,
  );

  const [showData, setShowData] = useState<ShowPageData | null>(null);
  const [episodes, setEpisodes] = useState<NormalizedEpisode[]>([]);
  const [watchMap, setWatchMap] = useState<Map<number, WatchInfo>>(new Map());
  // Seasons start collapsed — a long-running show is overwhelming otherwise.
  const [expandedSeasons, setExpandedSeasons] = useState<Set<number>>(
    new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [tracking, setTracking] = useState(false);
  // Scrolled far enough that the episodes sit beneath the header.
  const [pastBackdrop, setPastBackdrop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set after the first load, so focusing the page refreshes it only after.
  const loadedRef = useRef(false);

  // ─── Data helpers ───────────────────────────────────────────────────────

  const buildWatchMap = useCallback(
    (
      localId: number,
      normalizedEpisodes: NormalizedEpisode[],
    ): Map<number, WatchInfo> => {
      const events = getWatchEventsForShow(localId);
      const map = new Map<number, WatchInfo>();

      for (const ep of normalizedEpisodes) {
        const epEvents = events.filter(
          (e) =>
            e.season_number === ep.seasonNumber &&
            e.episode_number === ep.episodeNumber,
        );
        if (epEvents.length > 0) {
          const latest = epEvents.reduce((max, e) => (e.id > max.id ? e : max));
          map.set(ep.tvmazeId, {
            count: epEvents.length,
            latestEventId: latest.id,
          });
        }
      }
      return map;
    },
    [],
  );

  const buildStateFromDb = useCallback(
    (
      localShow: TrackedShow,
    ): { data: ShowPageData; eps: NormalizedEpisode[] } => {
      const dbEpisodes = getEpisodesForShow(localShow.id);
      const eps: NormalizedEpisode[] = dbEpisodes.map((ep) => ({
        tvmazeId: ep.tvmaze_id,
        seasonNumber: ep.season_number,
        seasonName: ep.season_name ?? `Season ${ep.season_number}`,
        episodeNumber: ep.episode_number,
        name: ep.name,
        airsAt: ep.airs_at,
        imageUrl: ep.image_url,
        runtime: ep.runtime,
      }));

      const data: ShowPageData = {
        localId: localShow.id,
        tvmazeId: localShow.tvmaze_id,
        name: localShow.name,
        status: localShow.status,
        trackingState: localShow.tracking_state,
        isFavorite: localShow.is_favorite === 1,
        markedEnded: localShow.marked_ended === 1,
        backdropUrl: localShow.backdrop_url,
        firstAirDate: localShow.first_air_date,
        lastAirDate: localShow.last_air_date,
        numberOfSeasons: localShow.number_of_seasons,
        numberOfEpisodes: localShow.number_of_episodes,
        networks: localShow.networks,
        notes: localShow.notes,
      };

      return { data, eps };
    },
    [],
  );

  // ─── Load ────────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const localShow = getShowByTvmazeId(tvmazeId);

      if (localShow && !isListOnly(localShow)) {
        const { data, eps } = buildStateFromDb(localShow);
        setShowData(data);
        setEpisodes(eps);
        setWatchMap(buildWatchMap(localShow.id, eps));
        setLoading(false);
        loadedRef.current = true;

        // Background sync
        setSyncing(true);
        try {
          await syncShow(localShow.id);
          const refreshed = getShowById(localShow.id);
          const { data: freshData, eps: freshEps } =
            buildStateFromDb(refreshed);
          setShowData(freshData);
          setEpisodes(freshEps);
          setWatchMap(buildWatchMap(localShow.id, freshEps));
        } catch {
          // Non-fatal — show stale data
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

        const eps: NormalizedEpisode[] = rows.map((ep) => ({
          tvmazeId: ep.tvmaze_id,
          seasonNumber: ep.season_number,
          seasonName: ep.season_name ?? `Season ${ep.season_number}`,
          episodeNumber: ep.episode_number,
          name: ep.name,
          airsAt: ep.airs_at,
          imageUrl: ep.image_url,
          runtime: ep.runtime,
        }));

        setShowData({
          localId: null,
          tvmazeId,
          name: metadata.name,
          status: metadata.status,
          trackingState: null,
          isFavorite: false,
          markedEnded: false,
          backdropUrl: localShow?.custom_backdrop_url ?? metadata.backdrop_url,
          firstAirDate: metadata.first_air_date,
          lastAirDate: metadata.last_air_date,
          numberOfSeasons: metadata.number_of_seasons,
          numberOfEpisodes: metadata.number_of_episodes,
          networks: metadata.networks,
          notes: null,
        });
        setEpisodes(eps);
        setWatchMap(new Map());
        setLoading(false);
        loadedRef.current = true;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load show");
      setLoading(false);
    }
  }, [tvmazeId, buildStateFromDb, buildWatchMap]);

  useEffect(() => {
    load();
  }, [load]);

  // After the ⋯ menu or the artwork picker — pick up what they changed from
  // the database, without the full reload (which also re-syncs). A show they
  // removed from the database is loaded from TVmaze again.
  const localIdRef = useRef<number | null>(null);
  localIdRef.current = showData?.localId ?? null;
  const refreshFromDb = useCallback(() => {
    const localShow = getShowByTvmazeId(tvmazeId);
    if (localShow && !isListOnly(localShow)) {
      const { data, eps } = buildStateFromDb(localShow);
      setShowData(data);
      setEpisodes(eps);
      setWatchMap(buildWatchMap(localShow.id, eps));
    } else if (localIdRef.current !== null) {
      load();
    }
  }, [tvmazeId, buildStateFromDb, buildWatchMap, load]);

  // Also catches what changes while the page is open, e.g. a sync.
  useLiveReload(
    useCallback(() => {
      if (loadedRef.current) refreshFromDb();
    }, [refreshFromDb]),
    ["tracked_shows", "episode_cache", "watch_events"],
  );

  // ─── Watch state reload ─────────────────────────────────────────────────

  const reloadWatchState = useCallback(() => {
    if (!showData?.localId) return;
    setWatchMap(buildWatchMap(showData.localId, episodes));
  }, [showData?.localId, episodes, buildWatchMap]);

  // ─── Actions ─────────────────────────────────────────────────────────────

  const handleTrack = async () => {
    setTracking(true);
    try {
      const localId = await followShow(tvmazeId);
      const freshShow = getShowById(localId);
      const { data, eps } = buildStateFromDb(freshShow);
      setShowData(data);
      setEpisodes(eps);
      setWatchMap(buildWatchMap(localId, eps));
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
  };

  const handleToggleFavorite = useCallback(() => {
    if (!showData || showData.localId === null) return;
    const next = !showData.isFavorite;
    setFavorite(showData.localId, next);
    setShowData({ ...showData, isFavorite: next });
  }, [showData]);

  const handleMarkEpisode = useCallback(
    (ep: NormalizedEpisode, localId: number) => {
      const markEpisodes = (eps: NormalizedEpisode[]) => {
        addMultipleWatchEvents(
          eps.map((e) => ({
            show_id: localId,
            tvmaze_episode_id: e.tvmazeId,
            season_number: e.seasonNumber,
            episode_number: e.episodeNumber,
            watch_date: new Date().toISOString(),
          })),
        );
        reloadWatchState();
      };

      const priorUnwatched = getUnwatchedPriorEpisodes(
        ep,
        episodes,
        watchMap,
        showData!.status,
      );

      if (priorUnwatched.length > 0) {
        askAboutPreviousEpisodes({
          showId: localId,
          count: priorUnwatched.length,
          before: "this one",
          markWith: () => markEpisodes([...priorUnwatched, ep]),
          markWithout: () => markEpisodes([ep]),
        });
      } else {
        markEpisodes([ep]);
      }
    },
    [showData, episodes, watchMap, reloadWatchState],
  );

  const handleRemoveEpisode = useCallback(
    (latestEventId: number) => {
      removeWatchEvent(latestEventId);
      reloadWatchState();
    },
    [reloadWatchState],
  );

  const handleMarkSeason = useCallback(
    (seasonEps: NormalizedEpisode[], localId: number) => {
      const unwatched = seasonEps.filter((ep) => !watchMap.has(ep.tvmazeId));
      if (unwatched.length === 0) return;

      const markEpisodes = (eps: NormalizedEpisode[]) => {
        addMultipleWatchEvents(
          eps.map((ep) => ({
            show_id: localId,
            tvmaze_episode_id: ep.tvmazeId,
            season_number: ep.seasonNumber,
            episode_number: ep.episodeNumber,
            watch_date: new Date().toISOString(),
          })),
        );
        reloadWatchState();
      };

      const priorUnwatched = getUnwatchedPriorEpisodes(
        seasonEps[0],
        episodes,
        watchMap,
        showData!.status,
      );

      if (priorUnwatched.length > 0) {
        askAboutPreviousEpisodes({
          showId: localId,
          count: priorUnwatched.length,
          before: "this season",
          markWith: () => markEpisodes([...priorUnwatched, ...unwatched]),
          markWithout: () => markEpisodes(unwatched),
        });
      } else {
        markEpisodes(unwatched);
      }
    },
    [showData, episodes, watchMap, reloadWatchState],
  );

  const handleRewatchSeason = useCallback(
    (seasonEps: NormalizedEpisode[], localId: number) => {
      addMultipleWatchEvents(
        seasonEps.map((ep) => ({
          show_id: localId,
          tvmaze_episode_id: ep.tvmazeId,
          season_number: ep.seasonNumber,
          episode_number: ep.episodeNumber,
          watch_date: new Date().toISOString(),
        })),
      );
      reloadWatchState();
    },
    [reloadWatchState],
  );

  const handleRemoveSeason = useCallback(
    (seasonEps: NormalizedEpisode[]) => {
      for (const ep of seasonEps) {
        const info = watchMap.get(ep.tvmazeId);
        if (info) removeWatchEvent(info.latestEventId);
      }
      reloadWatchState();
    },
    [watchMap, reloadWatchState],
  );

  const toggleSeason = useCallback((n: number) => {
    setExpandedSeasons((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }, []);

  // ─── Flat list data ──────────────────────────────────────────────────────

  const flatItems = useMemo<FlatItem[]>(() => {
    if (!showData) return [];
    const { status } = showData;

    const seasonMap = new Map<
      number,
      { name: string; episodes: NormalizedEpisode[] }
    >();

    for (const ep of episodes) {
      if (!seasonMap.has(ep.seasonNumber)) {
        seasonMap.set(ep.seasonNumber, { name: ep.seasonName, episodes: [] });
      }
      seasonMap.get(ep.seasonNumber)!.episodes.push(ep);
    }

    // Specials (season 0) goes last, after every numbered season — sorting
    // by number alone would put it first.
    const bySeasonWithSpecialsLast = (a: number, b: number) => {
      if (a === SPECIALS_SEASON) return 1;
      if (b === SPECIALS_SEASON) return -1;
      return a - b;
    };

    const items: FlatItem[] = [];
    for (const [sNum, { name, episodes: sEps }] of [
      ...seasonMap.entries(),
    ].sort(([a], [b]) => bySeasonWithSpecialsLast(a, b))) {
      // Progress is measured against what has aired, so being caught up on an
      // ongoing season shows as complete rather than stalling at 8/10.
      const airedEpisodes = sEps.filter((ep) => hasAired(ep.airsAt, status));
      const watchedCount = airedEpisodes.filter((ep) =>
        watchMap.has(ep.tvmazeId),
      ).length;

      items.push({
        type: "season",
        seasonNumber: sNum,
        seasonName: name,
        watchedCount,
        allWatched:
          airedEpisodes.length > 0 && watchedCount === airedEpisodes.length,
        seasonEpisodes: sEps,
        airedEpisodes,
      });

      if (expandedSeasons.has(sNum)) {
        for (const ep of sEps) {
          items.push({
            type: "episode",
            episode: ep,
            watchInfo: watchMap.get(ep.tvmazeId) ?? null,
            aired: hasAired(ep.airsAt, status),
          });
        }
      }
    }

    return items;
  }, [showData, episodes, watchMap, expandedSeasons]);

  // ─── Renderers ───────────────────────────────────────────────────────────

  const renderSeasonHeader = (item: SeasonFlatItem) => {
    const localId = showData?.localId ?? null;
    const isExpanded = expandedSeasons.has(item.seasonNumber);

    return (
      <Pressable
        style={[
          styles.seasonHeader,
          {
            backgroundColor: colors.groupedBackground,
            borderBottomColor: colors.separator,
          },
        ]}
        onPress={() => toggleSeason(item.seasonNumber)}
      >
        <View style={styles.seasonLeft}>
          <Icon
            name={isExpanded ? "chevronDown" : "chevronRight"}
            size={14}
            color={colors.icon}
          />
          <ThemedText style={styles.seasonName} numberOfLines={1}>
            {item.seasonName}
          </ThemedText>
          <ThemedText style={[styles.seasonCount, { color: colors.icon }]}>
            {item.watchedCount}/{item.airedEpisodes.length}
          </ThemedText>
        </View>

        {localId !== null && item.airedEpisodes.length > 0 && (
          <View style={styles.watchControls}>
            {item.allWatched ? (
              <>
                <Pressable
                  onPress={() => handleRemoveSeason(item.seasonEpisodes)}
                  hitSlop={8}
                >
                  <Icon name="remove" size={24} color={colors.icon} />
                </Pressable>
                <Pressable
                  style={[
                    styles.checkBtn,
                    {
                      borderColor: colors.tint,
                      backgroundColor: colors.tint,
                    },
                  ]}
                  onPress={() =>
                    handleRewatchSeason(item.airedEpisodes, localId)
                  }
                  hitSlop={4}
                >
                  <Icon name="check" size={16} color={colors.background} />
                </Pressable>
              </>
            ) : (
              <Pressable
                style={[styles.checkBtn, { borderColor: colors.text }]}
                onPress={() => handleMarkSeason(item.airedEpisodes, localId)}
                hitSlop={4}
              >
                <Icon name="check" size={16} color={colors.text} />
              </Pressable>
            )}
          </View>
        )}
      </Pressable>
    );
  };

  const renderEpisodeRow = (item: EpisodeFlatItem) => {
    const localId = showData?.localId ?? null;
    const { episode, watchInfo, aired } = item;

    // Episodes that haven't aired rarely have a still of their own yet, so
    // fall back to the show's backdrop rather than an empty grey block.
    const imageUrl =
      episode.imageUrl ??
      sizedImage(showData?.backdropUrl ?? null, IMAGE_SIZE.backdropCard);

    return (
      <View
        style={[styles.episodeRow, { borderBottomColor: colors.separator }]}
      >
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.still} />
        ) : (
          <View style={[styles.still, { backgroundColor: colors.fill }]} />
        )}

        <View style={styles.episodeInfo}>
          <ThemedText style={[styles.episodeCode, { color: colors.icon }]}>
            {"S" +
              episode.seasonNumber.toString().padStart(2, "0") +
              " · E" +
              episode.episodeNumber.toString().padStart(2, "0")}
            {watchInfo !== null && watchInfo.count > 1
              ? `  ×${watchInfo.count}`
              : ""}
          </ThemedText>
          {episode.name ? (
            <ThemedText style={styles.episodeName} numberOfLines={2}>
              {episode.name}
            </ThemedText>
          ) : null}
          <View style={styles.episodeMeta}>
            {episode.airsAt ? (
              <ThemedText
                style={[styles.episodeMetaText, { color: colors.icon }]}
              >
                {dateFromKey(localDayKey(episode.airsAt)).toLocaleDateString(
                  undefined,
                  {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  },
                )}
              </ThemedText>
            ) : null}
            {episode.runtime ? (
              <ThemedText
                style={[styles.episodeMetaText, { color: colors.icon }]}
              >
                {episode.runtime} min
              </ThemedText>
            ) : null}
          </View>
        </View>

        {localId !== null && aired && (
          <View style={styles.episodeActions}>
            {watchInfo !== null ? (
              <>
                <Pressable
                  onPress={() => handleRemoveEpisode(watchInfo.latestEventId)}
                  hitSlop={8}
                >
                  <Icon name="remove" size={20} color={colors.icon} />
                </Pressable>
                <Pressable
                  style={[
                    styles.checkBtn,
                    styles.checkBtnSm,
                    {
                      borderColor: colors.tint,
                      backgroundColor: colors.tint,
                    },
                  ]}
                  onPress={() => handleMarkEpisode(episode, localId)}
                  hitSlop={4}
                >
                  <Icon name="check" size={12} color={colors.background} />
                </Pressable>
              </>
            ) : (
              <Pressable
                style={[
                  styles.checkBtn,
                  styles.checkBtnSm,
                  { borderColor: colors.text },
                ]}
                onPress={() => handleMarkEpisode(episode, localId)}
                hitSlop={4}
              >
                <Icon name="check" size={12} color={colors.text} />
              </Pressable>
            )}
          </View>
        )}
      </View>
    );
  };

  const renderItem = ({ item }: ListRenderItemInfo<FlatItem>) => {
    if (item.type === "season") return renderSeasonHeader(item);
    return renderEpisodeRow(item);
  };

  // ─── List header (show info) ─────────────────────────────────────────────

  // Counted as Library counts it: aired episodes of the regular seasons.
  const progress = useMemo<AiredProgress>(() => {
    const aired = episodes.filter(
      (ep) =>
        ep.seasonNumber !== SPECIALS_SEASON &&
        showData !== null &&
        hasAired(ep.airsAt, showData.status),
    );
    return {
      airedCount: aired.length,
      watchedCount: aired.filter((ep) => watchMap.has(ep.tvmazeId)).length,
    };
  }, [episodes, watchMap, showData]);

  const state: ShowState = showData?.trackingState
    ? showState(showData.trackingState, showData.status, progress)
    : "not-tracking";

  const renderListHeader = () => {
    if (!showData) return null;

    const yearRange = formatYearRange(
      showData.firstAirDate,
      showData.lastAirDate,
      showData.status,
    );

    const metaParts = [
      yearRange,
      showData.networks.length > 0 ? showData.networks.join(", ") : null,
    ].filter(Boolean);

    return (
      <View>
        {/* Backdrop */}
        <View style={styles.backdropContainer}>
          {showData.backdropUrl ? (
            <Image
              source={{
                uri: sizedImage(
                  showData.backdropUrl,
                  IMAGE_SIZE.backdropHeader,
                ),
              }}
              style={styles.backdrop}
            />
          ) : (
            <View style={[styles.backdrop, { backgroundColor: colors.fill }]} />
          )}
          <View style={[StyleSheet.absoluteFill, styles.backdropScrim]} />
          {/* Keeps the header's buttons legible over a bright backdrop. */}
          {Platform.OS === "ios" && (
            <View
              style={[styles.backdropTopFade, { height: insets.top + 64 }]}
            />
          )}
        </View>

        {/* Show info */}
        <View
          style={[styles.infoSection, { backgroundColor: colors.background }]}
        >
          <View style={styles.titleRow}>
            <ThemedText style={styles.showTitle}>{showData.name}</ThemedText>
            {showData.localId !== null && (
              <Pressable
                onPress={handleToggleFavorite}
                hitSlop={8}
                style={styles.favoriteButton}
              >
                <Icon
                  name={showData.isFavorite ? "favoriteFill" : "favorite"}
                  size={24}
                  color={showData.isFavorite ? colors.favorite : colors.icon}
                />
              </Pressable>
            )}
          </View>

          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: colors.fill }]}>
              <ThemedText style={[styles.badgeText, { color: colors.icon }]}>
                {showData.status}
              </ThemedText>
            </View>
            <View style={[styles.badge, { backgroundColor: colors.fill }]}>
              <ThemedText
                style={[
                  styles.badgeText,
                  {
                    color: state === "not-tracking" ? colors.icon : colors.tint,
                  },
                ]}
              >
                {SHOW_STATE_LABELS[state]}
              </ThemedText>
            </View>
          </View>

          {metaParts.length > 0 && (
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {metaParts.join("  ·  ")}
            </ThemedText>
          )}

          <ThemedText style={[styles.countsText, { color: colors.icon }]}>
            {showData.numberOfSeasons}{" "}
            {showData.numberOfSeasons === 1 ? "season" : "seasons"} ·{" "}
            {showData.numberOfEpisodes} episodes
          </ThemedText>

          {showData.notes ? (
            <ThemedText
              style={[
                styles.notesText,
                {
                  borderColor: colors.separator,
                  color: colors.text,
                },
              ]}
            >
              {showData.notes}
            </ThemedText>
          ) : null}

          {showData.localId === null ? (
            <Pressable
              style={[
                styles.trackBtn,
                { backgroundColor: colors.tint, opacity: tracking ? 0.6 : 1 },
              ]}
              onPress={handleTrack}
              disabled={tracking}
            >
              {tracking ? (
                <ActivityIndicator size="small" color={colors.background} />
              ) : (
                <ThemedText
                  style={[styles.trackBtnText, { color: colors.background }]}
                >
                  Track Show
                </ThemedText>
              )}
            </Pressable>
          ) : (
            showData.trackingState !== "active" &&
            showData.trackingState !== "casual" && (
              <Pressable
                style={[
                  styles.trackBtn,
                  { backgroundColor: colors.tint, opacity: tracking ? 0.6 : 1 },
                ]}
                onPress={handleTrack}
                disabled={tracking}
              >
                {tracking ? (
                  <ActivityIndicator size="small" color={colors.background} />
                ) : (
                  <ThemedText
                    style={[styles.trackBtnText, { color: colors.background }]}
                  >
                    Continue Tracking
                  </ThemedText>
                )}
              </Pressable>
            )
          )}
        </View>

        <View
          style={[styles.episodesHeader, { borderColor: colors.separator }]}
        >
          <ThemedText style={styles.episodesTitle}>Episodes</ThemedText>
        </View>
      </View>
    );
  };

  // ─── Root render ─────────────────────────────────────────────────────────

  // iOS: a transparent native header over the backdrop, with the ⋯ actions
  // as a native menu. Android has no header menus, and a transparent header
  // wouldn't stay legible over the episodes: a plain one, and the ⋯ sheet.
  // What doesn't change is set in the root layout (SHOW_PAGE_OPTIONS).
  const name = showData?.name ?? "";
  const header = (
    <Stack.Screen
      options={{
        ...(Platform.OS === "android" && { title: name }),
        // Before iOS 26, the buttons are white over the backdrop (on its top
        // fade), and get the usual blurred bar once the episodes scroll
        // beneath them.
        ...(Platform.OS === "ios" &&
          !hasLiquidGlass &&
          (pastBackdrop
            ? {
                headerBlurEffect: "systemChromeMaterial" as const,
                headerTintColor: undefined,
              }
            : { headerBlurEffect: undefined, headerTintColor: "#fff" })),
        unstable_headerRightItems: () => [
          ...(syncing
            ? [
                {
                  type: "custom" as const,
                  element: <ActivityIndicator />,
                  hidesSharedBackground: true,
                },
              ]
            : []),
          ...(showData
            ? [
                {
                  type: "menu" as const,
                  label: "Show Options",
                  icon: { type: "sfSymbol" as const, name: sfSymbol("more") },
                  menu: toHeaderMenu(
                    showMenuItems(
                      tvmazeId,
                      name,
                      getShowByTvmazeId(tvmazeId),
                      refreshFromDb,
                    ),
                  ),
                },
              ]
            : []),
        ],
        headerRight: () => (
          <View style={styles.headerRight}>
            {syncing && <ActivityIndicator color={colors.icon} />}
            {showData && (
              <Pressable
                onPress={() => openShowSheet(tvmazeId, name)}
                hitSlop={8}
              >
                <Icon name="more" size={24} color={colors.text} />
              </Pressable>
            )}
          </View>
        ),
      }}
    />
  );

  if (loading) {
    return (
      <ThemedView style={styles.center}>
        {header}
        <ActivityIndicator size="large" color={colors.tint} />
      </ThemedView>
    );
  }

  if (error || !showData) {
    return (
      <ThemedView style={styles.center}>
        {header}
        <ThemedText>{error ?? "Show not found"}</ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      {header}
      {/* iOS: white over the backdrop, on its dark top fade like the header's
          buttons; the usual once episodes scroll under. Only while the page
          is showing, so a screen pushed on top gets its own status bar. */}
      {Platform.OS === "ios" && (isFocused || underOwnSheet) && (
        <StatusBar style={pastBackdrop ? "auto" : "light"} />
      )}
      <FlatList
        data={flatItems}
        keyExtractor={(item) =>
          item.type === "season"
            ? `s-${item.seasonNumber}`
            : `e-${item.episode.tvmazeId}`
        }
        renderItem={renderItem}
        // An element, not the function: a new function each render would be
        // a new component to React, remounting the header — backdrop and
        // all — on every tap.
        ListHeaderComponent={renderListHeader()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        scrollEventThrottle={32}
        onScroll={(event) =>
          setPastBackdrop(
            event.nativeEvent.contentOffset.y >
              BACKDROP_HEIGHT - insets.top - 44,
          )
        }
      />
    </ThemedView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },

  // Backdrop
  backdropContainer: {
    width: "100%",
    height: BACKDROP_HEIGHT,
    position: "relative",
  },
  backdrop: { width: "100%", height: "100%" },
  backdropScrim: { backgroundColor: "rgba(0,0,0,0.2)" },
  backdropTopFade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    experimental_backgroundImage:
      "linear-gradient(to bottom, rgba(0,0,0,0.5), rgba(0,0,0,0))",
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 16 },

  // Info section
  infoSection: { padding: 16, gap: 10 },
  showTitle: { fontSize: 24, fontWeight: "700", lineHeight: 30, flex: 1 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  favoriteButton: {
    padding: 2,
  },
  badgeRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: { fontSize: 12, fontWeight: "600" },
  metaText: { fontSize: 14 },
  countsText: { fontSize: 14 },
  notesText: {
    fontSize: 14,
    fontStyle: "italic",
    borderLeftWidth: 2,
    paddingLeft: 10,
    lineHeight: 20,
  },
  trackBtn: {
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  trackBtnText: { fontWeight: "700", fontSize: 16 },

  // Episodes section header
  episodesHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  episodesTitle: { fontSize: 17, fontWeight: "700" },

  // Season header
  seasonHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  seasonLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    marginRight: 12,
  },
  seasonName: { fontSize: 15, fontWeight: "600", flex: 1 },
  seasonCount: { fontSize: 13 },
  watchControls: { flexDirection: "row", alignItems: "center", gap: 10 },

  // Check buttons
  checkBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  checkBtnSm: { width: 28, height: 28, borderRadius: 14 },

  // Episode row
  episodeRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  still: { width: 100, height: 60, borderRadius: 4 },
  episodeInfo: { flex: 1, gap: 3 },
  episodeCode: { fontSize: 12, fontWeight: "600" },
  episodeName: { fontSize: 14, lineHeight: 18 },
  episodeMeta: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  episodeMetaText: { fontSize: 12 },
  episodeActions: { flexDirection: "row", alignItems: "center", gap: 8 },
});
