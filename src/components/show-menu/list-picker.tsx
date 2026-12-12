import { useColors } from "@/src/hooks/use-colors";
import {
  addShowToList,
  createList,
  getAllLists,
  getListIdsForShow,
  removeShowFromList,
} from "@/src/lib/database/lists";
import { getShowById } from "@/src/lib/database/trackedShow";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Icon } from "../icon";
import { ThemedText } from "../themed-text";

interface Props {
  /** The show's ID, or null while it isn't stored. */
  showId: number | null;
  /**
   * Stores the show so it can go in a list, and returns its ID — possibly
   * after fetching it, for a show that was never stored.
   */
  saveShow: () => number | Promise<number>;
}

/**
 * Ticks the lists a show is in; tapping a list adds or removes it. A show
 * removed from its last list may be deleted (see deleteShowIfUnused), after
 * which it's saved again if it's added back.
 */
export function ListPicker({ showId, saveShow }: Props) {
  const colors = useColors();

  const [currentId, setCurrentId] = useState(showId);
  // Loaded once, so lists don't jump around as their updated_at changes.
  const [lists, setLists] = useState(getAllLists);
  const [memberOf, setMemberOf] = useState(
    () => new Set(showId === null ? [] : getListIdsForShow(showId)),
  );
  const [newTitle, setNewTitle] = useState("");
  // While the show is being saved, so a second tap can't save it twice.
  const [saving, setSaving] = useState(false);

  const add = async (listId: number) => {
    let id = currentId;
    if (id === null) {
      setSaving(true);
      try {
        id = await saveShow();
      } catch (error) {
        console.error("Failed to save show:", error);
        return;
      } finally {
        setSaving(false);
      }
      setCurrentId(id);
    }
    addShowToList(listId, id);
    setMemberOf((prev) => new Set(prev).add(listId));
  };

  const remove = (listId: number) => {
    if (currentId === null) return;
    removeShowFromList(listId, currentId);
    setMemberOf((prev) => {
      const next = new Set(prev);
      next.delete(listId);
      return next;
    });
    try {
      getShowById(currentId);
    } catch {
      setCurrentId(null);
    }
  };

  const toggle = (listId: number) => {
    if (saving) return;
    if (memberOf.has(listId)) remove(listId);
    else add(listId);
  };

  const handleCreate = () => {
    const title = newTitle.trim();
    if (!title || saving) return;
    const listId = createList(title, null);
    add(listId);
    const created = getAllLists().find((list) => list.id === listId)!;
    setLists((prev) => [created, ...prev]);
    setNewTitle("");
  };

  return (
    <View>
      {/* Not a ScrollView: in a sheet sized to its content, react-native-
          screens lays one out from the sheet's corner, over the title. */}
      <View>
        {lists.map((list) => {
          const checked = memberOf.has(list.id);
          return (
            <Pressable
              key={list.id}
              style={styles.row}
              onPress={() => toggle(list.id)}
            >
              <Icon
                name={checked ? "checkCircle" : "circle"}
                size={22}
                color={checked ? colors.tint : colors.icon}
              />
              <ThemedText style={styles.title} numberOfLines={1}>
                {list.title}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.newRow, { borderColor: colors.separator }]}>
        <TextInput
          style={[styles.input, { color: colors.text }]}
          value={newTitle}
          onChangeText={setNewTitle}
          placeholder="New list"
          placeholderTextColor={colors.icon}
          returnKeyType="done"
          onSubmitEditing={handleCreate}
        />
        <Pressable
          onPress={handleCreate}
          disabled={!newTitle.trim()}
          hitSlop={8}
        >
          <Icon
            name="addCircleFill"
            size={26}
            color={newTitle.trim() ? colors.tint : colors.icon}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
  },
  title: { flex: 1, fontSize: 16 },
  newRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 6 },
});
