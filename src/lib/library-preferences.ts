import { getPreference, setPreference } from "./database/preferences";
import type { ShowState } from "./show-state";

/**
 * How the Library tab shows the library: sort, view, grouping, which groups
 * and in what order, and the favourites' order. Changed from the Library's
 * own options sheet, so kept apart from the app's settings (settings.ts).
 */

export type SortOrder = "alphabetical" | "last-watched" | "first-watched";

/**
 * Library's groups: one per show state (it holds no untracked shows), plus
 * Favorites, where a show also appears in its own state's group.
 */
export type ShowCategory = "favorite" | Exclude<ShowState, "not-tracking">;

export type LibraryView = "grid" | "list";

export type LibraryPreferences = {
  sort: SortOrder;
  grouped: boolean;
  view: LibraryView;
  filters: Record<ShowCategory, boolean>;
  categoryOrder: ShowCategory[];
  favoriteOrder: number[];
};

export const DEFAULT_CATEGORY_ORDER: ShowCategory[] = [
  "favorite",
  "watching",
  "up-to-date-renewed",
  "up-to-date-pending",
  "later",
  "finished",
  "stopped",
  "casual",
];

const DEFAULT_LIBRARY_PREFERENCES: LibraryPreferences = {
  sort: "alphabetical",
  grouped: false,
  view: "grid",
  filters: {
    favorite: true,
    watching: true,
    "up-to-date-renewed": true,
    "up-to-date-pending": true,
    later: true,
    finished: true,
    stopped: true,
    casual: true,
  },
  categoryOrder: DEFAULT_CATEGORY_ORDER,
  favoriteOrder: [],
};

export const LIBRARY_PREFERENCES_KEY = "library_preferences";

/**
 * Ensures the stored category order contains exactly the known categories,
 * appending any that are missing (e.g. added in a later app version) and
 * dropping any that no longer exist. "favorite" is special-cased to default
 * at the top since that's its intended default placement.
 */
function normalizeCategoryOrder(order: ShowCategory[]): ShowCategory[] {
  const known = new Set(DEFAULT_CATEGORY_ORDER);
  const deduped = order.filter(
    (cat, i) => known.has(cat) && order.indexOf(cat) === i,
  );
  const missing = DEFAULT_CATEGORY_ORDER.filter(
    (cat) => !deduped.includes(cat) && cat !== "favorite",
  );
  const result = [...deduped, ...missing];
  if (!result.includes("favorite")) {
    result.unshift("favorite");
  }
  return result;
}

/** The stored preferences, filled in with defaults for anything newer. */
export function getLibraryPreferences(): LibraryPreferences {
  const stored = getPreference(
    LIBRARY_PREFERENCES_KEY,
    DEFAULT_LIBRARY_PREFERENCES,
  );
  return {
    ...DEFAULT_LIBRARY_PREFERENCES,
    ...stored,
    filters: { ...DEFAULT_LIBRARY_PREFERENCES.filters, ...stored.filters },
    categoryOrder: normalizeCategoryOrder(
      stored.categoryOrder ?? DEFAULT_CATEGORY_ORDER,
    ),
    favoriteOrder: stored.favoriteOrder ?? [],
  };
}

export function setLibraryPreferences(preferences: LibraryPreferences) {
  setPreference(LIBRARY_PREFERENCES_KEY, preferences);
}

/**
 * The favourites' order is show IDs — part of the data rather than a view
 * preference, so an import replaces it while leaving the rest of these alone.
 */
export function setFavoriteOrder(favoriteOrder: number[]) {
  setLibraryPreferences({ ...getLibraryPreferences(), favoriteOrder });
}
