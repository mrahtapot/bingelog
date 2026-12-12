import type { IconName } from "@/src/components/icon";
import type { MenuItem } from "@/src/components/native-menu";
import { router } from "expo-router";
import { syncShow } from "./database/sync";
import {
  isListOnly,
  removeFromLibrary,
  setFavorite,
  setMarkedEnded,
  setMarkPrevious,
  setTrackingState,
  type ArtworkKind,
  type MarkPreviousChoice,
  type TrackedShow,
  type TrackingState,
} from "./database/trackedShow";
import { offerNotifications } from "./notifications";
import { SHOW_STATE_LABELS } from "./show-state";

/**
 * What a show's ⋯ actions do — shared by the ⋯ sheet (Android, and the
 * notes and lists views everywhere) and the native iOS menus.
 */

/** Views of the ⋯ sheet that a menu can open straight into. */
export type ShowSheetView = "actions" | "notes" | "lists";

export function openShowSheet(
  tvmazeId: number,
  name: string,
  view: ShowSheetView = "actions",
) {
  router.push({
    pathname: "/show-menu/[id]",
    params: { id: tvmazeId, name, view },
  });
}

export function openArtworkPicker(show: TrackedShow, kind: ArtworkKind) {
  router.push({ pathname: "/artwork/[id]", params: { id: show.id, kind } });
}

export function changeTrackingState(show: TrackedShow, state: TrackingState) {
  if (state === "not_tracking") {
    removeFromLibrary(show.id);
    return;
  }
  setTrackingState(show.id, state);
  if (state === "active") void offerNotifications();
  // App-open syncs skip untracked shows, so it's brought up to date now.
  if (show.tracking_state === "not_tracking") {
    syncShow(show.id).catch((error) =>
      console.error("Failed to sync show:", error),
    );
  }
}

/**
 * Only for shows TVmaze still calls ongoing — one TVmaze lists as ended stays
 * ended. `status` already reflects the mark, so a marked show reads "Ended"
 * and is caught by `marked_ended` instead.
 */
export function canMarkEnded(show: TrackedShow) {
  return (
    show.marked_ended === 1 ||
    show.status === "Running" ||
    show.status === "To Be Determined"
  );
}

/** What a show's remembered "Mark previous episodes?" answer does now. */
export function markPreviousSubtitle(choice: MarkPreviousChoice) {
  return choice === "always"
    ? "Now marks them without asking"
    : "Now never marks them";
}

/**
 * The Status submenu is a picker, ✓ on the current state, so it names states
 * as Library and the show page's badge do. Buttons that change the state (the
 * Android sheet's, the show page's) say what they do instead: "Watch Later".
 */
const STATUSES: { state: TrackingState; label: string; icon: IconName }[] = [
  { state: "active", label: SHOW_STATE_LABELS.watching, icon: "continue" },
  { state: "casual", label: SHOW_STATE_LABELS.casual, icon: "casual" },
  { state: "later", label: SHOW_STATE_LABELS.later, icon: "later" },
  { state: "stopped", label: SHOW_STATE_LABELS.stopped, icon: "stop" },
];

/**
 * A show's actions as a native menu. `show` is null, or only kept for a list,
 * for a show whose only action is adding it to a list. `onChange` runs after
 * an action that changes the show in place, so the screen can refresh.
 */
export function showMenuItems(
  tvmazeId: number,
  name: string,
  show: TrackedShow | null,
  onChange: () => void,
): MenuItem[] {
  const addToList: MenuItem = {
    label: "Add to List…",
    icon: "addToList",
    onPress: () => openShowSheet(tvmazeId, name, "lists"),
  };
  if (!show || isListOnly(show)) return [addToList];

  const then = (action: () => void) => () => {
    action();
    onChange();
  };

  return [
    {
      label: "Edit",
      inline: true,
      items: [
        {
          label: show.notes ? "Edit Notes" : "Add Notes",
          icon: "notes",
          onPress: () => openShowSheet(tvmazeId, name, "notes"),
        },
        addToList,
      ],
    },
    {
      label: "Mark",
      inline: true,
      items: [
        {
          label: show.is_favorite
            ? "Remove from Favorites"
            : "Add to Favorites",
          icon: show.is_favorite ? "favoriteFill" : "favorite",
          onPress: then(() => setFavorite(show.id, !show.is_favorite)),
        },
        ...(show.mark_previous
          ? [
              {
                label: "Ask About Previous Episodes",
                subtitle: markPreviousSubtitle(show.mark_previous),
                icon: "skip",
                onPress: then(() => setMarkPrevious(show.id, null)),
              } satisfies MenuItem,
            ]
          : []),
        ...(canMarkEnded(show)
          ? [
              {
                label: show.marked_ended ? "Unmark as Ended" : "Mark as Ended",
                icon: show.marked_ended ? "unflag" : "flag",
                onPress: then(() =>
                  setMarkedEnded(show.id, !show.marked_ended),
                ),
              } satisfies MenuItem,
            ]
          : []),
      ],
    },
    {
      label: "Status",
      icon: "continue",
      items: STATUSES.map(({ state, label, icon }) => ({
        label,
        icon,
        selected: show.tracking_state === state,
        onPress: then(() => changeTrackingState(show, state)),
      })),
    },
    {
      label: "Artwork",
      icon: "poster",
      items: [
        {
          label: "Change Poster",
          icon: "poster",
          onPress: () => openArtworkPicker(show, "poster"),
        },
        {
          label: "Change Header",
          icon: "header",
          onPress: () => openArtworkPicker(show, "backdrop"),
        },
      ],
    },
    ...(show.tracking_state === "not_tracking"
      ? []
      : [
          {
            label: "Remove",
            inline: true,
            items: [
              {
                label: "Remove from Library",
                icon: "delete",
                destructive: true,
                onPress: then(() => changeTrackingState(show, "not_tracking")),
              },
            ],
          } satisfies MenuItem,
        ]),
  ];
}
