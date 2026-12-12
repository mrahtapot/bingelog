import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { searchShows } from "@/src/lib/api/tvmaze";
import type { TvmazeShow } from "@/src/lib/api/types/tvmaze";
import { followShow } from "@/src/lib/database/sync";
import {
  getShowByTvmazeId,
  removeFromLibrary,
} from "@/src/lib/database/trackedShow";
import { router, Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

export default function SearchScreen() {
  const colors = useColors();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TvmazeShow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracking, setTracking] = useState<number | null>(null);
  const [trackedShows, setTrackedShows] = useState<Set<number>>(new Set());
  const debounceTimeout = useRef<number | null>(null);

  const handleSearch = useCallback(async (searchQuery: string) => {
    if (!searchQuery.trim()) {
      setResults([]);
      setTrackedShows(new Set());
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const searchResults = (await searchShows(searchQuery.trim())).map(
        (result) => result.show,
      );
      setResults(searchResults);

      // Check which shows are already tracked
      const tracked = new Set<number>();
      for (const show of searchResults) {
        const existingShow = getShowByTvmazeId(show.id);
        if (existingShow && existingShow.tracking_state !== "not_tracking") {
          tracked.add(show.id);
        }
      }
      setTrackedShows(tracked);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
      setResults([]);
      setTrackedShows(new Set());
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSearchChange = useCallback(
    (text: string) => {
      setQuery(text);

      // Clear existing timeout
      if (debounceTimeout.current) {
        clearTimeout(debounceTimeout.current);
      }

      // Set new timeout for debounced search
      debounceTimeout.current = setTimeout(() => {
        handleSearch(text);
      }, 500);
    },
    [handleSearch],
  );

  useEffect(() => {
    return () => {
      if (debounceTimeout.current) {
        clearTimeout(debounceTimeout.current);
      }
    };
  }, []);

  const handleTrackShow = async (tvmazeId: number) => {
    setTracking(tvmazeId);
    setError(null);

    try {
      await followShow(tvmazeId);
      setTrackedShows((prev) => new Set(prev).add(tvmazeId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to track show");
    } finally {
      setTracking(null);
    }
  };

  const handleRemoveShow = async (tvmazeId: number) => {
    setTracking(tvmazeId);
    setError(null);

    try {
      const existingShow = getShowByTvmazeId(tvmazeId);
      if (existingShow) {
        removeFromLibrary(existingShow.id);
        setTrackedShows((prev) => {
          const newSet = new Set(prev);
          newSet.delete(tvmazeId);
          return newSet;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove show");
    } finally {
      setTracking(null);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: "Search",
          headerSearchBarOptions: {
            placeholder: "Search TV shows...",
            onChangeText: (event) => {
              const text = event.nativeEvent.text;
              handleSearchChange(text);
            },
          },
        }}
      />

      <ThemedView style={styles.container}>
        {error && (
          <ThemedView style={styles.errorContainer}>
            <ThemedText style={styles.errorText}>{error}</ThemedText>
          </ThemedView>
        )}

        {loading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={colors.tint} />
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.id.toString()}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={styles.listContainer}
            renderItem={({ item }) => (
              <ThemedView
                style={[
                  styles.resultItem,
                  { borderBottomColor: colors.separator },
                ]}
              >
                <Pressable
                  style={styles.resultCard}
                  onPress={() => router.push(`/show/${item.id}`)}
                >
                  {item.image && (
                    <Image
                      source={{ uri: item.image.medium }}
                      style={styles.resultImage}
                    />
                  )}
                  <View style={styles.resultInfo}>
                    <ThemedText type="defaultSemiBold">{item.name}</ThemedText>
                    {item.premiered && (
                      <ThemedText style={styles.resultYear}>
                        {item.premiered.slice(0, 4)}
                      </ThemedText>
                    )}
                  </View>
                </Pressable>

                <Pressable
                  style={[
                    styles.trackButton,
                    {
                      backgroundColor: colors.fill,
                      opacity: tracking === item.id ? 0.6 : 1,
                    },
                  ]}
                  onPress={() =>
                    trackedShows.has(item.id)
                      ? handleRemoveShow(item.id)
                      : handleTrackShow(item.id)
                  }
                  disabled={tracking === item.id}
                >
                  {tracking === item.id ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <ThemedText
                      style={[
                        styles.trackButtonText,
                        {
                          color: trackedShows.has(item.id)
                            ? colors.icon
                            : colors.tint,
                        },
                      ]}
                    >
                      {trackedShows.has(item.id) ? "Remove" : "Track"}
                    </ThemedText>
                  )}
                </Pressable>
              </ThemedView>
            )}
            ListEmptyComponent={
              query && !loading ? (
                <View style={styles.centerContainer}>
                  <ThemedText style={styles.emptyText}>
                    No results found
                  </ThemedText>
                </View>
              ) : null
            }
          />
        )}
      </ThemedView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  errorContainer: {
    padding: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    backgroundColor: "#ff000020",
  },
  errorText: {
    color: "#ff0000",
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContainer: {
    paddingHorizontal: 16,
  },
  resultItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultCard: {
    flex: 1,
    flexDirection: "row",
    gap: 12,
  },
  resultInfo: {
    flex: 1,
    gap: 4,
  },
  resultYear: {
    opacity: 0.6,
    fontSize: 14,
  },
  resultImage: {
    width: 50,
    height: 70,
  },
  trackButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    minWidth: 80,
    alignItems: "center",
  },
  trackButtonText: {
    fontWeight: "600",
  },
  emptyText: {
    opacity: 0.6,
  },
});
