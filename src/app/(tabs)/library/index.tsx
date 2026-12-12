import { Card } from "@/src/components/card";
import { Draggable } from "@/src/components/draggable";
import { Icon, sfSymbol } from "@/src/components/icon";
import { CATEGORY_LABELS } from "@/src/components/library/library-options-sheet";
import { ShowLink } from "@/src/components/show-link";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { useLiveReload } from "@/src/hooks/use-live-reload";
import {
  useLibraryPreferences,
  type LibraryPreferences,
  type ShowCategory,
  type SortOrder,
} from "@/src/hooks/use-library-preferences";
import { getAiredProgress } from "@/src/lib/database/episodeCache";
import {
  getAllTrackedShows,
  type TrackedShow,
} from "@/src/lib/database/trackedShow";
import { formatYearRange } from "@/src/lib/format";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { router, Stack } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

type ShowWithProgress = TrackedShow & {
  watchedCount: number;
  airedCount: number;
  progress: number;
};

type SectionHeader = { type: "header"; category: ShowCategory; count: number };
type ShowRow = { type: "row"; shows: ShowWithProgress[] };
type FavoritesItem = { type: "favorites"; shows: ShowWithProgress[] };
type ListItem = SectionHeader | ShowRow | FavoritesItem;
type FlatItem =
  SectionHeader | { type: "show"; show: ShowWithProgress } | FavoritesItem;

const CATEGORY_COLORS: Record<ShowCategory, string> = {
  favorite: "#e0245e",
  watching: "#FFD400",
  "up-to-date-renewed": "#66CC02",
  "up-to-date-pending": "#66CC02",
  later: "#FF9900",
  finished: "#9333ea",
  stopped: "#E60001",
  casual: "#ffffff00",
};

function renderProgressBorder(
  width: number,
  height: number,
  progress: number,
  color: string,
  strokeWidth = 3,
) {
  const perimeter = 2 * (width + height);
  const filled = progress * perimeter;
  const topLen = Math.min(filled, width);
  const rightLen = Math.min(Math.max(filled - width, 0), height);
  const bottomLen = Math.min(Math.max(filled - width - height, 0), width);
  const leftLen = Math.min(Math.max(filled - 2 * width - height, 0), height);
  const s = strokeWidth;
  return (
    <>
      {topLen > 0 && (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: topLen,
            height: s,
            backgroundColor: color,
          }}
        />
      )}
      {rightLen > 0 && (
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: s,
            height: rightLen,
            backgroundColor: color,
          }}
        />
      )}
      {bottomLen > 0 && (
        <View
          style={{
            position: "absolute",
            bottom: 0,
            right: 0,
            width: bottomLen,
            height: s,
            backgroundColor: color,
          }}
        />
      )}
      {leftLen > 0 && (
        <View
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: s,
            height: leftLen,
            backgroundColor: color,
          }}
        />
      )}
    </>
  );
}

function classifyShow(show: ShowWithProgress): ShowCategory {
  if (show.tracking_state === "later") return "later";
  if (show.tracking_state === "stopped") return "stopped";
  if (show.tracking_state === "casual") return "casual";
  const allWatched = show.progress === 1 && show.airedCount > 0;
  if (!allWatched) return "watching";
  if (show.status === "Running" || show.status === "In Development")
    return "up-to-date-renewed";
  if (show.status === "To Be Determined") return "up-to-date-pending";
  return "finished";
}

/**
 * Shows belonging to `category`. "favorite" is an overlay group — shows can
 * appear in it as well as their normal status group (duplicates allowed) —
 * while every other category is exclusive via `classifyShow`.
 */
function showsInCategory(
  shows: ShowWithProgress[],
  category: ShowCategory,
): ShowWithProgress[] {
  if (category === "favorite") {
    return shows.filter((s) => s.is_favorite === 1);
  }
  return shows.filter((s) => classifyShow(s) === category);
}

function sortShows(
  shows: ShowWithProgress[],
  sort: SortOrder,
): ShowWithProgress[] {
  return [...shows].sort((a, b) => {
    switch (sort) {
      case "alphabetical":
        return a.name.localeCompare(b.name);
      case "last-watched": {
        if (!a.last_watch_date && !b.last_watch_date) return 0;
        if (!a.last_watch_date) return 1;
        if (!b.last_watch_date) return -1;
        return b.last_watch_date.localeCompare(a.last_watch_date);
      }
      case "first-watched": {
        if (!a.first_watch_date && !b.first_watch_date) return 0;
        if (!a.first_watch_date) return 1;
        if (!b.first_watch_date) return -1;
        return a.first_watch_date.localeCompare(b.first_watch_date);
      }
    }
  });
}

/**
 * Orders favorite shows by the persisted drag-and-drop `favoriteOrder`
 * (an array of show ids). Newly favorited shows not yet in that order are
 * appended alphabetically at the end.
 */
function orderFavorites(
  favorites: ShowWithProgress[],
  favoriteOrder: number[],
): ShowWithProgress[] {
  const indexOf = new Map(favoriteOrder.map((id, i) => [id, i]));
  return [...favorites].sort((a, b) => {
    const ai = indexOf.has(a.id) ? indexOf.get(a.id)! : Infinity;
    const bi = indexOf.has(b.id) ? indexOf.get(b.id)! : Infinity;
    if (ai !== bi) return ai - bi;
    return a.name.localeCompare(b.name);
  });
}

function buildListItems(
  shows: ShowWithProgress[],
  { filters, sort, grouped, categoryOrder, favoriteOrder }: LibraryPreferences,
  collapsedCategories: ReadonlySet<ShowCategory>,
): ListItem[] {
  if (!grouped) {
    const rows: ListItem[] = [];

    const pushGroup = (category: ShowCategory, group: ShowWithProgress[]) => {
      if (group.length === 0) return;
      rows.push({ type: "header", category, count: group.length });
      if (collapsedCategories.has(category)) return;
      if (category === "favorite") {
        rows.push({ type: "favorites", shows: group });
        return;
      }
      for (let i = 0; i < group.length; i += 4) {
        rows.push({ type: "row", shows: group.slice(i, i + 4) });
      }
    };

    // Favorites always stay in their own group at the top, even when not
    // grouping, and may also appear in the main list below.
    if (filters.favorite) {
      pushGroup(
        "favorite",
        orderFavorites(showsInCategory(shows, "favorite"), favoriteOrder),
      );
    }

    const filtered = sortShows(
      shows.filter(
        (s) => classifyShow(s) !== "casual" && filters[classifyShow(s)],
      ),
      sort,
    );
    for (let i = 0; i < filtered.length; i += 4) {
      rows.push({ type: "row", shows: filtered.slice(i, i + 4) });
    }

    // Casual shows always stay in their own group at the bottom, even when
    // not grouping.
    if (filters.casual) {
      pushGroup("casual", sortShows(showsInCategory(shows, "casual"), sort));
    }

    return rows;
  }

  const items: ListItem[] = [];
  for (const category of categoryOrder) {
    if (!filters[category]) continue;
    const group =
      category === "favorite"
        ? orderFavorites(showsInCategory(shows, "favorite"), favoriteOrder)
        : sortShows(showsInCategory(shows, category), sort);
    if (group.length === 0) continue;
    items.push({ type: "header", category, count: group.length });
    if (collapsedCategories.has(category)) continue;
    if (category === "favorite") {
      items.push({ type: "favorites", shows: group });
      continue;
    }
    for (let i = 0; i < group.length; i += 4) {
      items.push({ type: "row", shows: group.slice(i, i + 4) });
    }
  }
  return items;
}

function buildFlatItems(
  shows: ShowWithProgress[],
  { filters, sort, grouped, categoryOrder, favoriteOrder }: LibraryPreferences,
  collapsedCategories: ReadonlySet<ShowCategory>,
): FlatItem[] {
  if (!grouped) {
    const items: FlatItem[] = [];

    const pushGroup = (category: ShowCategory, group: ShowWithProgress[]) => {
      if (group.length === 0) return;
      items.push({ type: "header", category, count: group.length });
      if (collapsedCategories.has(category)) return;
      if (category === "favorite") {
        items.push({ type: "favorites", shows: group });
        return;
      }
      for (const show of group) {
        items.push({ type: "show", show });
      }
    };

    // Favorites always stay in their own group at the top, even when not
    // grouping, and may also appear in the main list below.
    if (filters.favorite) {
      pushGroup(
        "favorite",
        orderFavorites(showsInCategory(shows, "favorite"), favoriteOrder),
      );
    }

    const filtered = sortShows(
      shows.filter(
        (s) => classifyShow(s) !== "casual" && filters[classifyShow(s)],
      ),
      sort,
    );
    for (const show of filtered) {
      items.push({ type: "show", show });
    }

    // Casual shows always stay in their own group at the bottom, even when
    // not grouping.
    if (filters.casual) {
      pushGroup("casual", sortShows(showsInCategory(shows, "casual"), sort));
    }

    return items;
  }

  const items: FlatItem[] = [];
  for (const category of categoryOrder) {
    if (!filters[category]) continue;
    const group =
      category === "favorite"
        ? orderFavorites(showsInCategory(shows, "favorite"), favoriteOrder)
        : sortShows(showsInCategory(shows, category), sort);
    if (group.length === 0) continue;
    items.push({ type: "header", category, count: group.length });
    if (collapsedCategories.has(category)) continue;
    if (category === "favorite") {
      items.push({ type: "favorites", shows: group });
      continue;
    }
    for (const show of group) {
      items.push({ type: "show", show });
    }
  }
  return items;
}

const FAVORITE_LIST_ROW_HEIGHT = 96;
const FAVORITES_CARD_PADDING = 12;

export default function LibraryScreen() {
  const colors = useColors();

  const [shows, setShows] = useState<ShowWithProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [preferences, updatePreferences] = useLibraryPreferences();
  const [dragging, setDragging] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<
    Set<ShowCategory>
  >(new Set(["casual"]));

  const toggleCategory = (category: ShowCategory) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  const handleFavoriteReorder = useCallback(
    (orderedIds: number[]) => {
      updatePreferences({ ...preferences, favoriteOrder: orderedIds });
    },
    [preferences, updatePreferences],
  );

  const loadShows = useCallback(() => {
    setLoading(true);
    try {
      const allShows = getAllTrackedShows();
      const trackedShows = allShows.filter(
        (show) => show.tracking_state !== "not_tracking",
      );

      const showsWithProgress = trackedShows.map((show) => {
        const { airedCount, watchedCount } = getAiredProgress(show.id);
        const progress = airedCount > 0 ? watchedCount / airedCount : 0;
        return { ...show, watchedCount, airedCount, progress };
      });

      setShows(showsWithProgress);
    } finally {
      setLoading(false);
    }
  }, []);

  useLiveReload(loadShows, ["tracked_shows", "episode_cache", "watch_events"]);

  const screenWidth = Dimensions.get("window").width;
  const itemWidth = (screenWidth - 48) / 4;
  // Four to a row inside the favorites card's padding.
  const favoriteItemWidth =
    (screenWidth - 32 - FAVORITES_CARD_PADDING * 2 - 24) / 4;

  const listItems = useMemo(
    () => buildListItems(shows, preferences, collapsedCategories),
    [shows, preferences, collapsedCategories],
  );

  const flatItems = useMemo(
    () => buildFlatItems(shows, preferences, collapsedCategories),
    [shows, preferences, collapsedCategories],
  );

  const renderPosterContent = (show: ShowWithProgress, width = itemWidth) => {
    const height = width * 1.5;
    const posterUrl = sizedImage(show.poster_url, IMAGE_SIZE.poster);
    const category = classifyShow(show);
    const progressColor = CATEGORY_COLORS[category];
    return (
      <View style={[styles.posterContainer, { height }]}>
        <View style={styles.imageContainer}>
          {posterUrl ? (
            <Image
              source={{ uri: posterUrl }}
              style={styles.poster}
              contentFit="cover"
            />
          ) : (
            <View
              style={[
                styles.poster,
                styles.placeholderPoster,
                { backgroundColor: colors.fill },
              ]}
            >
              <ThemedText style={styles.placeholderText}>
                {show.name}
              </ThemedText>
            </View>
          )}
        </View>
        {category !== "casual" &&
          renderProgressBorder(width, height, show.progress, progressColor)}
        {show.progress === 1 && show.airedCount > 0 && (
          <View
            style={[styles.completedBadge, { backgroundColor: progressColor }]}
          >
            <Icon name="check" size={14} color="#fff" />
          </View>
        )}
      </View>
    );
  };

  // Favorites sit on their own card: its header is the card's top, and the
  // shows below it (unless collapsed) its body.
  const renderSectionHeader = (header: SectionHeader) => {
    const collapsed = collapsedCategories.has(header.category);
    const isFavorites = header.category === "favorite";
    return (
      <Pressable
        style={[
          styles.sectionHeader,
          isFavorites && [
            styles.favoritesCardTop,
            collapsed && styles.favoritesCardCollapsed,
            { backgroundColor: colors.card },
          ],
        ]}
        onPress={() => toggleCategory(header.category)}
      >
        <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>
          {CATEGORY_LABELS[header.category]}
        </ThemedText>
        <ThemedText style={[styles.sectionCount, { color: colors.icon }]}>
          {header.count}
        </ThemedText>
        <Icon
          name={collapsed ? "chevronRight" : "chevronDown"}
          size={14}
          color={colors.icon}
          style={styles.chevron}
        />
      </Pressable>
    );
  };

  const favoritesCardBody = [
    styles.favoritesCardBody,
    { backgroundColor: colors.card },
  ];

  const renderItem = ({ item }: { item: ListItem }) => {
    if (item.type === "header") return renderSectionHeader(item);

    if (item.type === "favorites") {
      return (
        <View style={favoritesCardBody}>
          <Draggable
            items={item.shows}
            columns={4}
            itemWidth={favoriteItemWidth}
            itemHeight={favoriteItemWidth * 1.5}
            gap={8}
            onReorder={handleFavoriteReorder}
            onDragActiveChange={setDragging}
            renderItem={(show, handle) => (
              <ShowLink
                show={show}
                onChange={loadShows}
                style={styles.favoriteItem}
              >
                {renderPosterContent(show, favoriteItemWidth)}
                {handle}
              </ShowLink>
            )}
          />
        </View>
      );
    }

    return (
      <View style={styles.row}>
        {item.shows.map((show) => (
          <ShowLink
            key={show.id}
            show={show}
            onChange={loadShows}
            style={[styles.showItem, { width: itemWidth }]}
          >
            {renderPosterContent(show)}
          </ShowLink>
        ))}
        {item.shows.length < 4 &&
          Array.from({ length: 4 - item.shows.length }).map((_, i) => (
            <View key={`empty-${i}`} style={{ width: itemWidth }} />
          ))}
      </View>
    );
  };

  const renderListItem = ({ item }: { item: FlatItem }) => {
    if (item.type === "header") return renderSectionHeader(item);

    if (item.type === "favorites") {
      return (
        <View style={favoritesCardBody}>
          <Draggable
            items={item.shows}
            columns={1}
            itemWidth={screenWidth - 32 - FAVORITES_CARD_PADDING * 2}
            itemHeight={FAVORITE_LIST_ROW_HEIGHT}
            gap={8}
            onReorder={handleFavoriteReorder}
            onDragActiveChange={setDragging}
            renderItem={(show, handle) => {
              const posterUrl = sizedImage(show.poster_url, IMAGE_SIZE.poster);
              const showCategory = classifyShow(show);
              const showColor = CATEGORY_COLORS[showCategory];
              const yearRange =
                formatYearRange(
                  show.first_air_date,
                  show.last_air_date,
                  show.status,
                ) ?? "Unknown";
              return (
                <ShowLink
                  show={show}
                  onChange={loadShows}
                  style={styles.favoriteListRow}
                >
                  <View style={styles.listPoster}>
                    {posterUrl ? (
                      <Image
                        source={{ uri: posterUrl }}
                        style={styles.listPosterImage}
                        contentFit="cover"
                      />
                    ) : null}
                    {showCategory !== "casual" &&
                      renderProgressBorder(60, 90, show.progress, showColor)}
                  </View>
                  <View style={styles.favoriteListInfo}>
                    <ThemedText style={styles.showName} numberOfLines={1}>
                      {show.name}
                    </ThemedText>
                    <View style={styles.metaRow}>
                      <ThemedText
                        style={[styles.metaText, { color: colors.icon }]}
                      >
                        {yearRange}
                      </ThemedText>
                      <ThemedText
                        style={[styles.metaDot, { color: colors.icon }]}
                      >
                        ·
                      </ThemedText>
                      <ThemedText
                        style={[styles.metaText, { color: colors.icon }]}
                      >
                        {show.number_of_seasons}{" "}
                        {show.number_of_seasons === 1 ? "season" : "seasons"}
                      </ThemedText>
                    </View>
                  </View>
                  {handle}
                </ShowLink>
              );
            }}
          />
        </View>
      );
    }

    const { show } = item;
    const posterUrl = sizedImage(show.poster_url, IMAGE_SIZE.poster);
    const showCategory = classifyShow(show);
    const showColor = CATEGORY_COLORS[showCategory];
    const yearRange =
      formatYearRange(show.first_air_date, show.last_air_date, show.status) ??
      "Unknown";

    return (
      <ShowLink show={show} onChange={loadShows}>
        <Card
          imageSlot={
            <View style={styles.listPoster}>
              {posterUrl ? (
                <Image
                  source={{ uri: posterUrl }}
                  style={styles.listPosterImage}
                  contentFit="cover"
                />
              ) : null}
              {showCategory !== "casual" &&
                renderProgressBorder(60, 90, show.progress, showColor)}
            </View>
          }
        >
          <ThemedText style={styles.showName} numberOfLines={1}>
            {show.name}
          </ThemedText>
          <View style={styles.metaRow}>
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {yearRange}
            </ThemedText>
            <ThemedText style={[styles.metaDot, { color: colors.icon }]}>
              ·
            </ThemedText>
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {show.number_of_seasons}{" "}
              {show.number_of_seasons === 1 ? "season" : "seasons"}
            </ThemedText>
            <ThemedText style={[styles.metaDot, { color: colors.icon }]}>
              ·
            </ThemedText>
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {show.number_of_episodes} ep
            </ThemedText>
          </View>
          {show.notes ? (
            <ThemedText
              style={[styles.noteText, { color: colors.icon }]}
              numberOfLines={3}
            >
              {show.notes}
            </ThemedText>
          ) : null}
        </Card>
      </ShowLink>
    );
  };

  const openSettings = () => router.push("/settings");
  const openOptions = () => router.push("/library-options");

  // A native header without a title: its buttons are glass on iOS 26+.
  // iOS takes the header items; Android, which has none, the plain buttons.
  const header = (
    <Stack.Screen
      options={{
        title: "",
        headerShadowVisible: false,
        unstable_headerLeftItems: () => [
          {
            type: "button",
            label: "Settings",
            icon: { type: "sfSymbol", name: sfSymbol("settings") },
            onPress: openSettings,
          },
        ],
        unstable_headerRightItems: () => [
          {
            type: "button",
            label: "Library Options",
            icon: { type: "sfSymbol", name: sfSymbol("options") },
            onPress: openOptions,
          },
        ],
        headerLeft: () => (
          <Pressable onPress={openSettings} hitSlop={8}>
            <Icon name="settings" size={24} color={colors.text} />
          </Pressable>
        ),
        headerRight: () => (
          <Pressable onPress={openOptions} hitSlop={8}>
            <Icon name="options" size={24} color={colors.text} />
          </Pressable>
        ),
      }}
    />
  );

  const emptyOrLoading = (
    <View style={styles.centerContainer}>
      {loading ? (
        <ActivityIndicator size="large" color={colors.tint} />
      ) : (
        <ThemedText style={styles.emptyText}>No shows in library</ThemedText>
      )}
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      {header}
      {preferences.view === "list" ? (
        <FlatList
          data={loading ? [] : flatItems}
          keyExtractor={(item) =>
            item.type === "header"
              ? `header-${item.category}`
              : item.type === "favorites"
                ? "favorites"
                : `show-${item.show.id}`
          }
          renderItem={renderListItem}
          contentContainerStyle={styles.listContainer}
          contentInsetAdjustmentBehavior="automatic"
          scrollEnabled={!dragging}
          ListEmptyComponent={emptyOrLoading}
        />
      ) : (
        <FlatList
          data={loading ? [] : listItems}
          keyExtractor={(item, index) =>
            item.type === "header" ? `header-${item.category}` : `row-${index}`
          }
          renderItem={renderItem}
          contentContainerStyle={styles.listContainer}
          contentInsetAdjustmentBehavior="automatic"
          scrollEnabled={!dragging}
          ListEmptyComponent={emptyOrLoading}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 20,
    paddingBottom: 12,
  },
  favoritesCardTop: {
    marginTop: 8,
    paddingTop: FAVORITES_CARD_PADDING,
    paddingHorizontal: FAVORITES_CARD_PADDING,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  favoritesCardCollapsed: {
    paddingBottom: FAVORITES_CARD_PADDING,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  favoritesCardBody: {
    paddingHorizontal: FAVORITES_CARD_PADDING,
    paddingBottom: FAVORITES_CARD_PADDING,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  sectionTitle: {
    fontSize: 16,
  },
  sectionCount: {
    fontSize: 14,
  },
  chevron: {
    marginLeft: "auto",
  },
  row: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  showItem: {},
  favoriteItem: {
    width: "100%",
    height: "100%",
  },
  posterContainer: {
    position: "relative",
    borderRadius: 6,
  },
  imageContainer: {
    position: "absolute",
    top: 3,
    left: 3,
    right: 3,
    bottom: 3,
    overflow: "hidden",
  },
  poster: {
    width: "100%",
    height: "100%",
  },
  placeholderPoster: {
    justifyContent: "center",
    alignItems: "center",
    padding: 8,
  },
  placeholderText: {
    fontSize: 10,
    textAlign: "center",
    opacity: 0.6,
  },
  progressBarContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  progressBar: {
    height: "100%",
  },
  completedBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyText: {
    opacity: 0.6,
  },
  noteText: {
    fontSize: 12,
    marginTop: 4,
    fontStyle: "italic",
  },
  listPoster: {
    width: 60,
    height: 90,
  },
  listPosterImage: {
    position: "absolute",
    top: 3,
    left: 3,
    right: 3,
    bottom: 3,
    overflow: "hidden",
  },
  favoriteListRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    width: "100%",
    height: "100%",
  },
  favoriteListInfo: {
    flex: 1,
  },
  showName: {
    fontSize: 15,
    fontWeight: "600",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
  },
  metaDot: {
    fontSize: 12,
  },
});
