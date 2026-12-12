import { useColors } from "@/src/hooks/use-colors";
import { fetchShowFromApi } from "@/src/lib/database/sync";
import {
  getShowByTvmazeId,
  isListOnly,
  saveShowForList,
  setFavorite,
  setMarkedEnded,
  setMarkPrevious,
  updateNotes,
  type ArtworkKind,
  type TrackingState,
} from "@/src/lib/database/trackedShow";
import {
  canMarkEnded,
  changeTrackingState,
  markPreviousSubtitle,
  openArtworkPicker,
  type ShowSheetView,
} from "@/src/lib/show-actions";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Icon, type IconName } from "../icon";
import { ThemedText } from "../themed-text";
import { ThemedView } from "../themed-view";
import { ListPicker } from "./list-picker";

const ACTIONS: {
  label: string;
  icon: IconName;
  state: TrackingState;
  destructive?: boolean;
}[] = [
  { label: "Continue Tracking", icon: "continue", state: "active" },
  { label: "Watch Casually", icon: "casual", state: "casual" },
  { label: "Watch Later", icon: "later", state: "later" },
  {
    label: "Stop Watching",
    icon: "stop",
    state: "stopped",
    destructive: true,
  },
  {
    label: "Remove from Library",
    icon: "delete",
    state: "not_tracking",
    destructive: true,
  },
];

const CONTINUE_TRACKING_STATES: TrackingState[] = [
  "casual",
  "later",
  "stopped",
  "not_tracking",
];

/**
 * A show's ⋯ menu — the content of the /show-menu sheet. Every action closes
 * it; the screen behind picks the change up when it's focused again. For a
 * show that isn't tracked (it may not even be stored) adding it to a list is
 * all it offers.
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

  const listPicker = (
    <ListPicker
      showId={show?.id ?? null}
      saveShow={async () =>
        show?.id ?? saveShowForList((await fetchShowFromApi(tvmazeId)).metadata)
      }
    />
  );

  const row = (
    label: string,
    icon: IconName,
    onPress: () => void,
    options: {
      destructive?: boolean;
      favorite?: boolean;
      subtitle?: string;
    } = {},
  ) => {
    const color = options.destructive ? colors.destructive : colors.text;
    return (
      <Pressable key={label} style={styles.actionRow} onPress={onPress}>
        <Icon
          name={icon}
          size={20}
          color={options.favorite ? colors.favorite : color}
        />
        <View>
          <ThemedText style={[styles.actionLabel, { color }]}>
            {label}
          </ThemedText>
          {options.subtitle && (
            <ThemedText style={[styles.subtitle, { color: colors.icon }]}>
              {options.subtitle}
            </ThemedText>
          )}
        </View>
      </Pressable>
    );
  };

  const header = (
    <ThemedText style={styles.showTitle} numberOfLines={1}>
      {show?.name ?? name}
    </ThemedText>
  );

  if (!tracked) {
    return (
      <ThemedView style={styles.sheet}>
        {header}
        {activeView === "lists"
          ? listPicker
          : row("Add to List…", "addToList", () => setActiveView("lists"))}
      </ThemedView>
    );
  }

  const handleTrackingAction = (state: TrackingState) => {
    changeTrackingState(show, state);
    close();
  };

  const handleChangeArtwork = (kind: ArtworkKind) => {
    close();
    openArtworkPicker(show, kind);
  };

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

  const visibleActions = ACTIONS.filter((action) => {
    if (action.state === show.tracking_state) return false;
    if (action.state === "active") {
      return CONTINUE_TRACKING_STATES.includes(show.tracking_state);
    }
    return true;
  });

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
        <>
          {row(show.notes ? "Edit Notes" : "Add Notes", "notes", () =>
            setActiveView("notes"),
          )}
          {row(
            show.is_favorite === 1
              ? "Remove from Favorites"
              : "Add to Favorites",
            show.is_favorite === 1 ? "favoriteFill" : "favorite",
            () => {
              setFavorite(show.id, show.is_favorite !== 1);
              close();
            },
            { favorite: show.is_favorite === 1 },
          )}
          {show.mark_previous &&
            row(
              "Ask About Previous Episodes",
              "skip",
              () => {
                setMarkPrevious(show.id, null);
                close();
              },
              { subtitle: markPreviousSubtitle(show.mark_previous) },
            )}
          {canMarkEnded(show) &&
            row(
              show.marked_ended === 1 ? "Unmark as Ended" : "Mark as Ended",
              show.marked_ended === 1 ? "unflag" : "flag",
              () => {
                setMarkedEnded(show.id, show.marked_ended !== 1);
                close();
              },
            )}
          {row("Add to List…", "addToList", () => setActiveView("lists"))}
          {row("Change Poster", "poster", () => handleChangeArtwork("poster"))}
          {row("Change Header", "header", () =>
            handleChangeArtwork("backdrop"),
          )}
          {visibleActions.map((action) =>
            row(
              action.label,
              action.icon,
              () => handleTrackingAction(action.state),
              { destructive: action.destructive },
            ),
          )}
        </>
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
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 13,
  },
  actionLabel: {
    fontSize: 16,
  },
  subtitle: {
    fontSize: 13,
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
