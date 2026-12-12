import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { Icon, sfSymbol } from "@/src/components/icon";
import { useColors } from "@/src/hooks/use-colors";
import { useLiveReload } from "@/src/hooks/use-live-reload";
import { getAllLists, type ListSummary } from "@/src/lib/database/lists";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { Image } from "expo-image";
import { router, Stack } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";

const POSTER_WIDTH = 50;
const POSTER_HEIGHT = 75;
/** How far each preview poster sits from the one before it. */
const POSTER_STEP = 28;

export default function ListsScreen() {
  const colors = useColors();
  const [lists, setLists] = useState<ListSummary[]>([]);

  useLiveReload(
    useCallback(() => setLists(getAllLists()), []),
    ["lists", "list_shows", "tracked_shows"],
  );

  const newList = () => router.push("/list/edit");

  const renderList = ({ item }: { item: ListSummary }) => (
    <Pressable
      style={[styles.row, { borderBottomColor: colors.separator }]}
      onPress={() =>
        router.push({ pathname: "/list/[id]", params: { id: item.id } })
      }
    >
      {/* Letterboxd-style fan of the first three posters. */}
      <View style={styles.posters}>
        {item.posters.map((url, i) => (
          <Image
            key={i}
            source={{ uri: sizedImage(url, IMAGE_SIZE.poster) }}
            style={[
              styles.poster,
              { left: i * POSTER_STEP, zIndex: item.posters.length - i },
            ]}
            contentFit="cover"
          />
        ))}
        {item.posters.length === 0 && (
          <View style={[styles.poster, { backgroundColor: colors.fill }]} />
        )}
      </View>
      <View style={styles.info}>
        <ThemedText style={styles.title} numberOfLines={1}>
          {item.title}
        </ThemedText>
        <ThemedText style={[styles.meta, { color: colors.icon }]}>
          {item.show_count} {item.show_count === 1 ? "show" : "shows"}
        </ThemedText>
        {item.description ? (
          <ThemedText
            style={[styles.meta, { color: colors.icon }]}
            numberOfLines={2}
          >
            {item.description}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: "",
          headerShadowVisible: false,
          unstable_headerRightItems: () => [
            {
              type: "button",
              label: "New List",
              icon: { type: "sfSymbol", name: sfSymbol("add") },
              onPress: newList,
            },
          ],
          headerRight: () => (
            <Pressable onPress={newList} hitSlop={8}>
              <Icon name="add" size={24} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={lists}
        keyExtractor={(list) => String(list.id)}
        renderItem={renderList}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        ListEmptyComponent={
          <View style={styles.empty}>
            <ThemedText style={styles.emptyTitle}>No lists yet</ThemedText>
            <ThemedText style={[styles.meta, { color: colors.icon }]}>
              Tap + to make one, or add a show to a new list from its page.
            </ThemedText>
          </View>
        }
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 100 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  posters: {
    width: POSTER_WIDTH + POSTER_STEP * 2,
    height: POSTER_HEIGHT,
  },
  poster: {
    position: "absolute",
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#0006",
  },
  info: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: "600" },
  meta: { fontSize: 13 },
  empty: { alignItems: "center", gap: 6, marginTop: 80 },
  emptyTitle: { fontSize: 17, fontWeight: "600" },
});
