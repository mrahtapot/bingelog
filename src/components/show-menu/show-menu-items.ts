import {
  isListOnly,
  setFavorite,
  setMarkedEnded,
  setMarkPrevious,
  type ArtworkKind,
  type MarkPreviousChoice,
  type TrackedShow,
  type TrackingState,
} from "@/src/lib/database/trackedShow";
import { canMarkEnded, changeTrackingState } from "@/src/lib/show-actions";
import { SHOW_STATE_LABELS } from "@/src/lib/show-state";
import { router } from "expo-router";
import type { IconName } from "../icon";
import type { MenuItem } from "../native-menu";

/**
 * A show's ⋯ menu, described once: shown as a native menu on iOS (from a
 * header button or a long press) and as the ⋯ sheet on Android, which has no
 * native menus.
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

/** Where the menu is shown — which decides how a few of its items behave. */
export type MenuHost = {
  /** After an action that changes the show in place. */
  onChange: () => void;
  /** Opens the note editor and the list picker, both parts of the sheet. */
  openNotes: () => void;
  openLists: () => void;
  /** Goes to another screen (the artwork picker). */
  navigate: (go: () => void) => void;
};

/** A native menu: notes and lists open the ⋯ sheet straight on them. */
export function nativeMenuHost(
  tvmazeId: number,
  name: string,
  onChange: () => void,
): MenuHost {
  return {
    onChange,
    openNotes: () => openShowSheet(tvmazeId, name, "notes"),
    openLists: () => openShowSheet(tvmazeId, name, "lists"),
    navigate: (go) => go(),
  };
}

/** What a show's remembered "Mark previous episodes?" answer does now. */
function markPreviousSubtitle(choice: MarkPreviousChoice) {
  return choice === "always"
    ? "Now marks them without asking"
    : "Now never marks them";
}

/**
 * The Status submenu is a picker, ✓ on the current state, so it names states
 * as Library and the show page's badge do. Buttons that change the state (the
 * show page's) say what they do instead: "Continue Tracking".
 */
const STATUSES: { state: TrackingState; label: string; icon: IconName }[] = [
  { state: "active", label: SHOW_STATE_LABELS.watching, icon: "continue" },
  { state: "casual", label: SHOW_STATE_LABELS.casual, icon: "casual" },
  { state: "later", label: SHOW_STATE_LABELS.later, icon: "later" },
  { state: "stopped", label: SHOW_STATE_LABELS.stopped, icon: "stop" },
];

/**
 * A show's actions. `show` is null, or only kept for a list, for a show
 * whose only action is adding it to a list.
 */
export function showMenuItems(
  show: TrackedShow | null,
  host: MenuHost,
): MenuItem[] {
  const addToList: MenuItem = {
    label: "Add to List…",
    icon: "addToList",
    onPress: host.openLists,
  };
  if (!show || isListOnly(show)) return [addToList];

  const then = (action: () => void) => () => {
    action();
    host.onChange();
  };

  return [
    {
      label: "Edit",
      inline: true,
      items: [
        {
          label: show.notes ? "Edit Notes" : "Add Notes",
          icon: "notes",
          onPress: host.openNotes,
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
      items: (["poster", "backdrop"] as const).map((kind): MenuItem => ({
        label: kind === "poster" ? "Change Poster" : "Change Header",
        icon: kind === "poster" ? "poster" : "header",
        onPress: () => host.navigate(() => openArtworkPicker(show, kind)),
      })),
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
