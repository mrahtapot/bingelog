import { Card } from "@/src/components/card";
import { Icon, sfSymbol } from "@/src/components/icon";
import { FavoritesCard } from "@/src/components/library/favorites-card";
import {
  ListDetails,
  ListPoster,
} from "@/src/components/library/library-list-row";
import { LibraryPoster } from "@/src/components/library/library-poster";
import { LibrarySectionHeader } from "@/src/components/library/library-section-header";
import { ShowLink } from "@/src/components/show-link";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { useLibraryPreferences } from "@/src/hooks/use-library-preferences";
import { useLiveReload } from "@/src/hooks/use-live-reload";
import {
  buildLibrary,
  getLibraryShows,
  type LibraryEntry,
  type LibraryShow,
} from "@/src/lib/library";
import type { ShowCategory } from "@/src/lib/library-preferences";
import { router, Stack } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

/** Posters to a row in the grid. */
const COLUMNS = 4;

/**
 * One item of the Library's list: a group's header, the favourites' card, a
 * row of posters (grid) or a single show (list).
 */
type Item = { key: string } & (
  | Extract<LibraryEntry, { type: "header" | "favorites" }>
  | { type: "row"; shows: LibraryShow[] }
  | { type: "show"; show: LibraryShow }
);

/** Lays the Library's entries out as the grid's rows or the list's shows. */
function toItems(entries: LibraryEntry[], view: "grid" | "list"): Item[] {
  return entries.flatMap((entry): Item[] => {
    if (entry.type === "header") {
      return [{ ...entry, key: `header-${entry.category}` }];
    }
    if (entry.type === "favorites") return [{ ...entry, key: "favorites" }];

    const group = entry.category ?? "all";
    if (view === "list") {
      return entry.shows.map((show) => ({
        type: "show",
        key: `show-${show.id}`,
        show,
      }));
    }
    const rows: Item[] = [];
    for (let i = 0; i < entry.shows.length; i += COLUMNS) {
      rows.push({
        type: "row",
        key: `row-${group}-${i}`,
        shows: entry.shows.slice(i, i + COLUMNS),
      });
    }
    return rows;
  });
}

export default function LibraryScreen() {
  const colors = useColors();
  // Follows rotation and iPad multitasking, unlike a one-off measurement.
  const { width: screenWidth } = useWindowDimensions();

  const [shows, setShows] = useState<LibraryShow[]>([]);
  const [loading, setLoading] = useState(true);
  const [preferences, updatePreferences] = useLibraryPreferences();
  const [dragging, setDragging] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<
    Set<ShowCategory>
  >(new Set(["casual"]));

  const loadShows = useCallback(() => {
    setShows(getLibraryShows());
    setLoading(false);
  }, []);
  useLiveReload(loadShows, ["tracked_shows", "episode_cache", "watch_events"]);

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

  const items = useMemo(
    () =>
      toItems(
        buildLibrary(shows, preferences, collapsedCategories),
        preferences.view,
      ),
    [shows, preferences, collapsedCategories],
  );

  const contentWidth = screenWidth - 32;
  const posterWidth = (contentWidth - 8 * (COLUMNS - 1)) / COLUMNS;

  const renderItem = ({ item }: { item: Item }) => {
    switch (item.type) {
      case "header":
        return (
          <LibrarySectionHeader
            category={item.category}
            count={item.count}
            collapsed={collapsedCategories.has(item.category)}
            onPress={() => toggleCategory(item.category)}
          />
        );
      case "favorites":
        return (
          <FavoritesCard
            shows={item.shows}
            view={preferences.view}
            width={contentWidth}
            onReorder={handleFavoriteReorder}
            onDragActiveChange={setDragging}
            onChange={loadShows}
          />
        );
      case "row":
        return (
          <View style={styles.row}>
            {item.shows.map((show) => (
              <ShowLink
                key={show.id}
                show={show}
                onChange={loadShows}
                style={{ width: posterWidth }}
              >
                <LibraryPoster show={show} width={posterWidth} />
              </ShowLink>
            ))}
          </View>
        );
      case "show":
        return (
          <ShowLink show={item.show} onChange={loadShows}>
            <Card imageSlot={<ListPoster show={item.show} />}>
              <ListDetails show={item.show} full />
            </Card>
          </ShowLink>
        );
    }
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

  return (
    <ThemedView style={styles.container}>
      {header}
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        contentContainerStyle={styles.listContainer}
        contentInsetAdjustmentBehavior="automatic"
        scrollEnabled={!dragging}
        ListEmptyComponent={
          <View style={styles.centerContainer}>
            {loading ? (
              <ActivityIndicator size="large" color={colors.tint} />
            ) : (
              <ThemedText style={styles.emptyText}>
                No shows in library
              </ThemedText>
            )}
          </View>
        }
      />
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
  row: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  emptyText: {
    opacity: 0.6,
  },
});
