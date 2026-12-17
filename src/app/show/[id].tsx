import { Icon, sfSymbol } from "@/src/components/icon";
import { toHeaderMenu } from "@/src/components/native-menu";
import { EpisodeRow } from "@/src/components/show/episode-row";
import { SeasonRow } from "@/src/components/show/season-row";
import { BACKDROP_HEIGHT, ShowHeader } from "@/src/components/show/show-header";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { useShowPage } from "@/src/hooks/use-show-page";
import { hasAired } from "@/src/lib/airing";
import { getShowByTvmazeId } from "@/src/lib/database/trackedShow";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { hasLiquidGlass } from "@/src/lib/platform";
import {
  nativeMenuHost,
  openShowSheet,
  showMenuItems,
} from "@/src/components/show-menu/show-menu-items";
import {
  airedProgress,
  buildSeasons,
  type Season,
  type ShowEpisode,
} from "@/src/lib/show-episodes";
import { type ShowState, showState } from "@/src/lib/show-state";
import {
  Stack,
  useIsFocused,
  useLocalSearchParams,
  useRoute,
} from "expo-router";
import { useNavigationState } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** A row of the episode list: a season, or one of an expanded season's. */
type Item =
  | { type: "season"; season: Season }
  | { type: "episode"; episode: ShowEpisode };

export default function ShowDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tvmazeId = parseInt(id, 10);
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const page = useShowPage(tvmazeId);
  const { show, episodes, watchMap } = page;

  // Seasons start collapsed — a long-running show is overwhelming otherwise.
  const [expandedSeasons, setExpandedSeasons] = useState<Set<number>>(
    new Set(),
  );
  // Scrolled far enough that the episodes sit beneath the header.
  const [pastBackdrop, setPastBackdrop] = useState(false);

  const isFocused = useIsFocused();
  // The ⋯ sheet (notes, lists) covers only the bottom: the backdrop is still
  // under the status bar while it's open over this page.
  const { key: routeKey } = useRoute();
  const underOwnSheet = useNavigationState(
    (state) =>
      state.routes[state.index]?.name === "show-menu/[id]" &&
      state.routes[state.index - 1]?.key === routeKey,
  );

  const toggleSeason = useCallback((number: number) => {
    setExpandedSeasons((prev) => {
      const next = new Set(prev);
      if (next.has(number)) next.delete(number);
      else next.add(number);
      return next;
    });
  }, []);

  const status = show?.status ?? "Running";
  const seasons = useMemo(
    () => buildSeasons(episodes, watchMap, status),
    [episodes, watchMap, status],
  );
  const items = useMemo(
    () =>
      seasons.flatMap((season): Item[] => [
        { type: "season", season },
        ...(expandedSeasons.has(season.number)
          ? season.episodes.map((episode) => ({
              type: "episode" as const,
              episode,
            }))
          : []),
      ]),
    [seasons, expandedSeasons],
  );

  const state: ShowState = show?.trackingState
    ? showState(
        show.trackingState,
        show.status,
        airedProgress(episodes, watchMap, show.status),
      )
    : "not-tracking";

  const canMark = show?.localId != null;
  // Episodes without a still of their own yet show the backdrop instead.
  const fallbackImageUrl = sizedImage(
    show?.backdropUrl ?? null,
    IMAGE_SIZE.backdropCard,
  );

  const renderItem = ({ item }: { item: Item }) =>
    item.type === "season" ? (
      <SeasonRow
        season={item.season}
        expanded={expandedSeasons.has(item.season.number)}
        onToggle={() => toggleSeason(item.season.number)}
        canMark={canMark}
        onMark={() => page.markSeason(item.season)}
        onRewatch={() => page.rewatchSeason(item.season)}
        onRemove={() => page.removeSeasonWatches(item.season)}
      />
    ) : (
      <EpisodeRow
        episode={item.episode}
        watchInfo={watchMap.get(item.episode.tvmazeId) ?? null}
        aired={hasAired(item.episode.airsAt, status)}
        fallbackImageUrl={fallbackImageUrl}
        canMark={canMark}
        onMark={() => page.markEpisode(item.episode)}
        onRemove={() => {
          const info = watchMap.get(item.episode.tvmazeId);
          if (info) page.removeWatch(info.latestEventId);
        }}
      />
    );

  // iOS: a transparent native header over the backdrop, with the ⋯ actions
  // as a native menu. Android has no header menus, and a transparent header
  // wouldn't stay legible over the episodes: a plain one, and the ⋯ sheet.
  // What doesn't change is set in the root layout (SHOW_PAGE_OPTIONS).
  const name = show?.name ?? "";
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
          ...(page.syncing
            ? [
                {
                  type: "custom" as const,
                  element: <ActivityIndicator />,
                  hidesSharedBackground: true,
                },
              ]
            : []),
          ...(show
            ? [
                {
                  type: "menu" as const,
                  label: "Show Options",
                  icon: { type: "sfSymbol" as const, name: sfSymbol("more") },
                  menu: toHeaderMenu(
                    showMenuItems(
                      getShowByTvmazeId(tvmazeId),
                      nativeMenuHost(tvmazeId, name, page.refresh),
                    ),
                  ),
                },
              ]
            : []),
        ],
        headerRight: () => (
          <View style={styles.headerRight}>
            {page.syncing && <ActivityIndicator color={colors.icon} />}
            {show && (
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

  if (page.loading) {
    return (
      <ThemedView style={styles.center}>
        {header}
        <ActivityIndicator size="large" color={colors.tint} />
      </ThemedView>
    );
  }

  if (page.error || !show) {
    return (
      <ThemedView style={styles.center}>
        {header}
        <ThemedText>{page.error ?? "Show not found"}</ThemedText>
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
        data={items}
        keyExtractor={(item) =>
          item.type === "season"
            ? `s-${item.season.number}`
            : `e-${item.episode.tvmazeId}`
        }
        renderItem={renderItem}
        // An element, not a component: a new component each render would
        // remount the header — backdrop and all — on every tap.
        ListHeaderComponent={
          <ShowHeader
            show={show}
            state={state}
            tracking={page.tracking}
            onTrack={page.track}
            onToggleFavorite={page.toggleFavorite}
          />
        }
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 16 },
});
