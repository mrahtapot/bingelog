import { Icon } from "@/src/components/icon";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { searchShows } from "@/src/lib/api/tvmaze";
import { addShowToList, removeShowFromList } from "@/src/lib/database/lists";
import { fetchShowFromApi } from "@/src/lib/database/sync";
import {
  getAllTrackedShows,
  getShowByTvmazeId,
  getShowsInList,
  saveShowForList,
} from "@/src/lib/database/trackedShow";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

type Option = {
  tvmazeId: number;
  name: string;
  posterUrl: string | null;
  year: string | null;
};

/** Library shows, A–Z — what's on offer before anything is typed. */
function libraryOptions(): Option[] {
  return getAllTrackedShows()
    .filter((show) => show.tracking_state !== "not_tracking")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((show) => ({
      tvmazeId: show.tvmaze_id,
      name: show.name,
      posterUrl: sizedImage(show.poster_url, IMAGE_SIZE.poster),
      year: show.first_air_date?.slice(0, 4) ?? null,
    }));
}

/**
 * Ticks shows in or out of a list: your library to start with, or anything
 * on TVmaze once you search. A show that isn't stored yet is saved as not
 * tracked when it's added.
 */
export default function AddToListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listId = Number(id);
  const colors = useColors();

  const [query, setQuery] = useState("");
  const [library] = useState(libraryOptions);
  const [results, setResults] = useState<Option[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inList, setInList] = useState(
    () => new Set(getShowsInList(listId).map((show) => show.tvmaze_id)),
  );
  const [pending, setPending] = useState<Set<number>>(new Set());

  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    debounce.current = setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        const found = await searchShows(q);
        setResults(
          found.map(({ show }) => ({
            tvmazeId: show.id,
            name: show.name,
            posterUrl: show.image?.medium ?? null,
            year: show.premiered?.slice(0, 4) ?? null,
          })),
        );
      } catch {
        setError("Search failed.");
      } finally {
        setSearching(false);
      }
    }, 400);
  }, [query]);

  const setPendingFor = (tvmazeId: number, isPending: boolean) =>
    setPending((prev) => {
      const next = new Set(prev);
      if (isPending) next.add(tvmazeId);
      else next.delete(tvmazeId);
      return next;
    });

  const toggle = async (tvmazeId: number) => {
    if (pending.has(tvmazeId)) return;
    const stored = getShowByTvmazeId(tvmazeId);

    if (inList.has(tvmazeId)) {
      if (stored) removeShowFromList(listId, stored.id);
      setInList((prev) => {
        const next = new Set(prev);
        next.delete(tvmazeId);
        return next;
      });
      return;
    }

    setPendingFor(tvmazeId, true);
    try {
      const showId =
        stored?.id ??
        saveShowForList((await fetchShowFromApi(tvmazeId)).metadata);
      addShowToList(listId, showId);
      setInList((prev) => new Set(prev).add(tvmazeId));
    } catch {
      setError("Couldn't add that show.");
    } finally {
      setPendingFor(tvmazeId, false);
    }
  };

  const renderOption = ({ item }: { item: Option }) => {
    const checked = inList.has(item.tvmazeId);
    return (
      <Pressable
        style={[styles.row, { borderBottomColor: colors.separator }]}
        onPress={() => toggle(item.tvmazeId)}
      >
        {item.posterUrl ? (
          <Image
            source={{ uri: item.posterUrl }}
            style={styles.poster}
            contentFit="cover"
          />
        ) : (
          <View style={[styles.poster, { backgroundColor: colors.fill }]} />
        )}
        <View style={styles.info}>
          <ThemedText style={styles.name} numberOfLines={1}>
            {item.name}
          </ThemedText>
          {item.year ? (
            <ThemedText style={[styles.year, { color: colors.icon }]}>
              {item.year}
            </ThemedText>
          ) : null}
        </View>
        {pending.has(item.tvmazeId) ? (
          <ActivityIndicator color={colors.tint} />
        ) : (
          <Icon
            name={checked ? "checkCircle" : "addCircle"}
            size={26}
            color={checked ? colors.tint : colors.icon}
          />
        )}
      </Pressable>
    );
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: "Add Shows",
          headerSearchBarOptions: {
            placeholder: "Search TV shows...",
            hideWhenScrolling: false,
            onChangeText: (event) => setQuery(event.nativeEvent.text),
          },
          headerRight: () => (
            <Pressable onPress={() => router.back()} hitSlop={8}>
              <ThemedText style={[styles.done, { color: colors.tint }]}>
                Done
              </ThemedText>
            </Pressable>
          ),
        }}
      />
      {error ? (
        <ThemedText style={[styles.message, { color: colors.icon }]}>
          {error}
        </ThemedText>
      ) : null}
      <FlatList
        data={results ?? library}
        keyExtractor={(item) => String(item.tvmazeId)}
        renderItem={renderOption}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          results === null && library.length > 0 ? (
            <ThemedText style={[styles.section, { color: colors.icon }]}>
              Your library
            </ThemedText>
          ) : null
        }
        ListEmptyComponent={
          searching ? (
            <ActivityIndicator style={styles.message} color={colors.tint} />
          ) : results !== null ? (
            <ThemedText style={[styles.message, { color: colors.icon }]}>
              No shows found
            </ThemedText>
          ) : null
        }
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  section: { fontSize: 13, fontWeight: "600", marginTop: 12, marginBottom: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  poster: { width: 40, height: 60, borderRadius: 4 },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: "600" },
  year: { fontSize: 13 },
  done: { fontWeight: "600" },
  message: { textAlign: "center", marginTop: 40 },
});
