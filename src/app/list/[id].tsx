import { Draggable } from "@/src/components/draggable";
import { Icon, sfSymbol } from "@/src/components/icon";
import { type MenuItem, toHeaderMenu } from "@/src/components/native-menu";
import { ShowLink } from "@/src/components/show-link";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { useLiveQuery } from "@/src/hooks/use-live-query";
import {
  deleteList,
  getList,
  removeShowFromList,
  reorderList,
} from "@/src/lib/database/lists";
import {
  getShowsInList,
  type TrackedShow,
} from "@/src/lib/database/trackedShow";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import {
  nativeMenuHost,
  showMenuItems,
} from "@/src/components/show-menu/show-menu-items";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

const COLUMNS = 4;
const GAP = 8;
const GUTTER = 16;

export default function ListScreen() {
  const { id, addShows } = useLocalSearchParams<{
    id: string;
    /** Set for a list that was just made, to go straight to adding shows. */
    addShows?: string;
  }>();
  const listId = Number(id);
  const colors = useColors();
  const { width } = useWindowDimensions();

  const [dragging, setDragging] = useState(false);

  // Also picks up changes made in the edit and add screens.
  const [{ list, shows }, load] = useLiveQuery(
    useCallback(
      () => ({ list: getList(listId), shows: getShowsInList(listId) }),
      [listId],
    ),
    ["lists", "list_shows", "tracked_shows"],
  );

  const openAddShows = useCallback(
    () => router.push({ pathname: "/list/add", params: { id: listId } }),
    [listId],
  );

  const openedAddShows = useRef(false);
  useEffect(() => {
    if (addShows && !openedAddShows.current) {
      openedAddShows.current = true;
      openAddShows();
    }
  }, [addShows, openAddShows]);

  const itemWidth = (width - GUTTER * 2 - GAP * (COLUMNS - 1)) / COLUMNS;
  const itemHeight = itemWidth * 1.5;

  const removeFromList = (show: TrackedShow) => {
    removeShowFromList(listId, show.id);
    load();
  };

  // Android's long-press, which has no menu to make removing deliberate.
  const confirmRemove = (show: TrackedShow) => {
    Alert.alert(`Remove “${show.name}”?`, `It'll be taken out of this list.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => removeFromList(show),
      },
    ]);
  };

  const editList = () =>
    router.push({ pathname: "/list/edit", params: { id: listId } });

  const confirmDelete = () => {
    if (!list) return;
    Alert.alert(`Delete “${list.title}”?`, "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteList(listId);
          router.back();
        },
      },
    ]);
  };

  const listMenu: MenuItem[] = [
    { label: "Edit List", icon: "edit", onPress: editList },
    {
      label: "Delete List",
      icon: "delete",
      destructive: true,
      onPress: confirmDelete,
    },
  ];

  // Android has no header menus: the same choices as a dialog.
  const openAndroidMenu = () =>
    Alert.alert(list?.title ?? "", undefined, [
      { text: "Edit List", onPress: editList },
      { text: "Delete List", style: "destructive", onPress: confirmDelete },
      { text: "Cancel", style: "cancel" },
    ]);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: list?.title ?? "",
          // iOS 26's swipe back from anywhere would take over a show dragged
          // to the right. It can't be turned off once a drag has started: iOS
          // picks its gestures on touch. Swiping from the edge still works.
          fullScreenGestureEnabled: false,
          unstable_headerRightItems: () => [
            {
              type: "button",
              label: "Add Shows",
              icon: { type: "sfSymbol", name: sfSymbol("add") },
              onPress: openAddShows,
            },
            {
              type: "menu",
              label: "List Options",
              icon: { type: "sfSymbol", name: sfSymbol("more") },
              menu: toHeaderMenu(listMenu),
            },
          ],
          headerRight: () => (
            <View style={styles.headerButtons}>
              <Pressable onPress={openAddShows} hitSlop={8}>
                <Icon name="add" size={24} color={colors.text} />
              </Pressable>
              <Pressable onPress={openAndroidMenu} hitSlop={8}>
                <Icon name="more" size={24} color={colors.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        scrollEnabled={!dragging}
      >
        {list?.description ? (
          <ThemedText style={styles.description}>{list.description}</ThemedText>
        ) : null}

        {shows.length === 0 ? (
          <ThemedText style={[styles.empty, { color: colors.icon }]}>
            Tap + to add shows.
          </ThemedText>
        ) : (
          <Draggable
            items={shows}
            columns={COLUMNS}
            itemWidth={itemWidth}
            itemHeight={itemHeight}
            gap={GAP}
            onReorder={(orderedIds) => reorderList(listId, orderedIds)}
            onDragActiveChange={setDragging}
            renderItem={(show) => {
              const posterUrl = sizedImage(show.poster_url, IMAGE_SIZE.poster);
              return (
                <ShowLink
                  show={show}
                  onChange={load}
                  menu={[
                    ...showMenuItems(
                      show,
                      nativeMenuHost(show.tvmaze_id, show.name, load),
                    ),
                    {
                      label: "List",
                      inline: true,
                      items: [
                        {
                          label: "Remove from List",
                          icon: "remove",
                          destructive: true,
                          onPress: () => removeFromList(show),
                        },
                      ],
                    },
                  ]}
                  onAndroidLongPress={() => confirmRemove(show)}
                  style={styles.item}
                >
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
                        styles.placeholder,
                        { backgroundColor: colors.fill },
                      ]}
                    >
                      <ThemedText style={styles.placeholderText}>
                        {show.name}
                      </ThemedText>
                    </View>
                  )}
                </ShowLink>
              );
            }}
          />
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerButtons: { flexDirection: "row", alignItems: "center", gap: 16 },
  content: { padding: GUTTER, paddingBottom: 60 },
  description: { fontSize: 15, marginBottom: 16 },
  empty: { textAlign: "center", marginTop: 60 },
  item: { width: "100%", height: "100%" },
  poster: { width: "100%", height: "100%", borderRadius: 4 },
  placeholder: { justifyContent: "center", alignItems: "center", padding: 6 },
  placeholderText: { fontSize: 10, textAlign: "center", opacity: 0.7 },
});
