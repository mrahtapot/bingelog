import { useColors } from "@/src/hooks/use-colors";
import { fetchShowFromApi } from "@/src/lib/database/sync";
import {
  getShowByTvmazeId,
  isListOnly,
  saveShowForList,
  updateNotes,
} from "@/src/lib/database/trackedShow";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { ThemedText } from "../themed-text";
import { ThemedView } from "../themed-view";
import { ListPicker } from "./list-picker";
import { SheetMenu } from "./sheet-menu";
import { showMenuItems, type ShowSheetView } from "./show-menu-items";

/**
 * The /show-menu sheet: a show's ⋯ menu as rows (Android, which has no native
 * menus), and on every platform its note editor and list picker, which the
 * iOS menu opens it straight into. Every action closes it; the screen behind
 * picks the change up. For a show that isn't tracked (it may not even be
 * stored) adding it to a list is all it offers.
 */
export function ShowMenu({
  tvmazeId,
  name,
  initialView = "actions",
}: {
  tvmazeId: number;
  name: string;
  /** Where a native menu's "Add Notes" or "Add to List…" opens it. */
  initialView?: ShowSheetView;
}) {
  const colors = useColors();

  const [show] = useState(() => getShowByTvmazeId(tvmazeId));
  const tracked = show !== null && !isListOnly(show);
  const [activeView, setActiveView] = useState<ShowSheetView>(initialView);
  const initialNote = show?.notes ?? "";
  const [noteText, setNoteText] = useState(initialNote);
  const hasChanges = activeView === "notes" && noteText !== initialNote;

  const close = () => router.back();

  // In the sheet, notes and lists are views of it; anything else closes it.
  const items = showMenuItems(show, {
    onChange: close,
    openNotes: () => setActiveView("notes"),
    openLists: () => setActiveView("lists"),
    navigate: (go) => {
      close();
      go();
    },
  });

  const listPicker = (
    <ListPicker
      showId={show?.id ?? null}
      saveShow={async () =>
        show?.id ?? saveShowForList((await fetchShowFromApi(tvmazeId)).metadata)
      }
    />
  );

  const header = (
    <ThemedText style={styles.showTitle} numberOfLines={1}>
      {show?.name ?? name}
    </ThemedText>
  );

  if (!tracked) {
    return (
      <ThemedView style={styles.sheet}>
        {header}
        {activeView === "lists" ? listPicker : <SheetMenu items={items} />}
      </ThemedView>
    );
  }

  const handleSaveNote = () => {
    updateNotes(show.id, noteText.trim() || null);
    close();
  };

  // Back to where the sheet opened: straight into notes — from a native
  // menu's "Add Notes" — closes it; from the sheet's own actions, back there.
  const leaveNotes = () =>
    initialView === "notes" ? close() : setActiveView("actions");

  const handleCancelNote = () => {
    if (!hasChanges) {
      leaveNotes();
      return;
    }
    Alert.alert("Discard changes?", "You have unsaved changes to your note.", [
      { text: "Keep editing", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          setNoteText(initialNote);
          leaveNotes();
        },
      },
    ]);
  };

  return (
    <ThemedView style={styles.sheet}>
      {/* Swiping the sheet away would lose an unsaved note. */}
      <Stack.Screen options={{ gestureEnabled: !hasChanges }} />
      {header}

      {activeView === "lists" ? (
        listPicker
      ) : activeView === "notes" ? (
        <>
          <TextInput
            style={[
              styles.textInput,
              {
                color: colors.text,
                borderColor: colors.separator,
                backgroundColor: colors.groupedCell,
              },
            ]}
            value={noteText}
            onChangeText={setNoteText}
            multiline
            numberOfLines={4}
            placeholder="Write a note…"
            placeholderTextColor={colors.icon}
            autoFocus
            textAlignVertical="top"
          />
          <View style={styles.notesButtons}>
            <Pressable
              style={[styles.noteBtn, { borderColor: colors.separator }]}
              onPress={handleCancelNote}
            >
              <ThemedText>Cancel</ThemedText>
            </Pressable>
            <Pressable
              style={[
                styles.noteBtn,
                styles.saveBtn,
                { backgroundColor: colors.tint },
              ]}
              onPress={handleSaveNote}
            >
              <ThemedText style={styles.saveBtnText}>Save</ThemedText>
            </Pressable>
          </View>
        </>
      ) : (
        <SheetMenu items={items} />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  // Sized by its content: the sheet fits itself to it.
  sheet: {
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 40,
    gap: 2,
  },
  showTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 8,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    minHeight: 110,
    marginTop: 8,
  },
  notesButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    justifyContent: "flex-end",
  },
  noteBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderWidth: 1,
  },
  saveBtn: {
    borderWidth: 0,
  },
  saveBtnText: {
    color: "#fff",
    fontWeight: "600",
  },
});
