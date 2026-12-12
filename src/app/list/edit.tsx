import { GroupedSection } from "@/src/components/grouped-list";
import { ThemedText } from "@/src/components/themed-text";
import { useColors } from "@/src/hooks/use-colors";
import { createList, getList, updateList } from "@/src/lib/database/lists";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput } from "react-native";

/** Makes a new list, or edits one's title and description when given `id`. */
export default function EditListScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const listId = params.id ? Number(params.id) : null;
  const colors = useColors();

  const [existing] = useState(() => (listId === null ? null : getList(listId)));
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");

  const canSave = title.trim().length > 0;

  const save = () => {
    if (!canSave) return;
    const desc = description.trim() || null;
    if (listId === null) {
      // A new list goes straight to its page, and from there to adding shows.
      const newId = createList(title.trim(), desc);
      router.replace({
        pathname: "/list/[id]",
        params: { id: newId, addShows: "1" },
      });
    } else {
      updateList(listId, title.trim(), desc);
      router.back();
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.groupedBackground }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: listId === null ? "New List" : "Edit List",
          headerRight: () => (
            <Pressable onPress={save} disabled={!canSave} hitSlop={8}>
              <ThemedText
                style={[
                  styles.save,
                  { color: canSave ? colors.tint : colors.icon },
                ]}
              >
                Save
              </ThemedText>
            </Pressable>
          ),
        }}
      />
      <GroupedSection title="Title">
        <TextInput
          style={[styles.input, { color: colors.text }]}
          value={title}
          onChangeText={setTitle}
          placeholder="Comfort shows"
          placeholderTextColor={colors.icon}
          autoFocus={listId === null}
          returnKeyType="done"
        />
      </GroupedSection>
      <GroupedSection title="Description">
        <TextInput
          style={[styles.input, styles.multiline, { color: colors.text }]}
          value={description}
          onChangeText={setDescription}
          placeholder="Optional"
          placeholderTextColor={colors.icon}
          multiline
          textAlignVertical="top"
        />
      </GroupedSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: {
    fontSize: 17,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  multiline: { minHeight: 120 },
  save: { fontWeight: "600" },
});
