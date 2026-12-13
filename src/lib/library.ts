import {
  type AiredProgress,
  getAiredProgressByShow,
} from "./database/episodeCache";
import { getAllTrackedShows, type TrackedShow } from "./database/trackedShow";
import type {
  LibraryPreferences,
  ShowCategory,
  SortOrder,
} from "./library-preferences";
import { showState } from "./show-state";

/** A show in the Library, with how far through it the user is. */
export type LibraryShow = TrackedShow &
  AiredProgress & {
    /** The watched share of aired episodes, from 0 to 1. */
    progress: number;
    /** Its group: its state — never "not-tracking", as Library has none. */
    category: Exclude<ShowCategory, "favorite">;
  };

/** Every show in the library, with progress from one query for them all. */
export function getLibraryShows(): LibraryShow[] {
  const progressByShow = getAiredProgressByShow();
  return getAllTrackedShows()
    .filter((show) => show.tracking_state !== "not_tracking")
    .map((show) => {
      const counts = progressByShow.get(show.id) ?? {
        airedCount: 0,
        watchedCount: 0,
      };
      return {
        ...show,
        ...counts,
        progress:
          counts.airedCount > 0 ? counts.watchedCount / counts.airedCount : 0,
        // Untracked shows were filtered out just above.
        category: showState(
          show.tracking_state,
          show.status,
          counts,
        ) as LibraryShow["category"],
      };
    });
}

/**
 * One stretch of the Library, top to bottom: a group's header, the
 * favourites' card, or a run of shows. Each view lays the shows out its own
 * way — rows of posters in the grid, one per row in the list.
 */
export type LibraryEntry =
  | { type: "header"; category: ShowCategory; count: number }
  | { type: "favorites"; shows: LibraryShow[] }
  | { type: "shows"; category: ShowCategory | null; shows: LibraryShow[] };

/**
 * The Library as the user has set it up. Grouped, each group they've kept
 * appears in their order. Not grouped, favourites still lead as a group of
 * their own (and appear below too), casual shows still trail as one, and
 * everything else is a single run without a header. A collapsed group keeps
 * its header and hides its shows.
 */
export function buildLibrary(
  shows: LibraryShow[],
  { filters, sort, grouped, categoryOrder, favoriteOrder }: LibraryPreferences,
  collapsed: ReadonlySet<ShowCategory>,
): LibraryEntry[] {
  const entries: LibraryEntry[] = [];

  const members = (category: ShowCategory) =>
    category === "favorite"
      ? orderFavorites(
          shows.filter((show) => show.is_favorite === 1),
          favoriteOrder,
        )
      : sortShows(
          shows.filter((show) => show.category === category),
          sort,
        );

  const addGroup = (category: ShowCategory) => {
    const group = members(category);
    if (group.length === 0) return;
    entries.push({ type: "header", category, count: group.length });
    if (collapsed.has(category)) return;
    entries.push(
      category === "favorite"
        ? { type: "favorites", shows: group }
        : { type: "shows", category, shows: group },
    );
  };

  if (grouped) {
    for (const category of categoryOrder) {
      if (filters[category]) addGroup(category);
    }
    return entries;
  }

  if (filters.favorite) addGroup("favorite");
  const rest = sortShows(
    shows.filter(
      (show) => show.category !== "casual" && filters[show.category],
    ),
    sort,
  );
  if (rest.length > 0) {
    entries.push({ type: "shows", category: null, shows: rest });
  }
  if (filters.casual) addGroup("casual");
  return entries;
}

/** Shows without a watch date go last in the watch-date orders. */
function sortShows(shows: LibraryShow[], sort: SortOrder): LibraryShow[] {
  return [...shows].sort((a, b) => {
    switch (sort) {
      case "alphabetical":
        return a.name.localeCompare(b.name);
      case "last-watched": {
        if (!a.last_watch_date && !b.last_watch_date) return 0;
        if (!a.last_watch_date) return 1;
        if (!b.last_watch_date) return -1;
        return b.last_watch_date.localeCompare(a.last_watch_date);
      }
      case "first-watched": {
        if (!a.first_watch_date && !b.first_watch_date) return 0;
        if (!a.first_watch_date) return 1;
        if (!b.first_watch_date) return -1;
        return a.first_watch_date.localeCompare(b.first_watch_date);
      }
    }
  });
}

/**
 * Orders favorite shows by the persisted drag-and-drop `favoriteOrder`
 * (an array of show ids). Newly favorited shows not yet in that order are
 * appended alphabetically at the end.
 */
function orderFavorites(
  favorites: LibraryShow[],
  favoriteOrder: number[],
): LibraryShow[] {
  const indexOf = new Map(favoriteOrder.map((id, i) => [id, i]));
  return [...favorites].sort((a, b) => {
    const ai = indexOf.get(a.id) ?? Infinity;
    const bi = indexOf.get(b.id) ?? Infinity;
    if (ai !== bi) return ai - bi;
    return a.name.localeCompare(b.name);
  });
}
