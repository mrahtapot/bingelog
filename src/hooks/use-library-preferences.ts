import { getPreference, setPreference } from "@/src/lib/database/preferences";
import type { ShowState } from "@/src/lib/show-state";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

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

const DEFAULT_PREFERENCES: LibraryPreferences = {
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

export const PREF_KEY = "library_preferences";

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

function readLibraryPreferences(): LibraryPreferences {
  const stored = getPreference(PREF_KEY, DEFAULT_PREFERENCES);
  return {
    ...DEFAULT_PREFERENCES,
    ...stored,
    filters: { ...DEFAULT_PREFERENCES.filters, ...stored.filters },
    categoryOrder: normalizeCategoryOrder(
      stored.categoryOrder ?? DEFAULT_CATEGORY_ORDER,
    ),
    favoriteOrder: stored.favoriteOrder ?? [],
  };
}

/**
 * The favourites' order is show IDs — part of the data rather than a setting,
 * so an import replaces it while leaving the rest of these alone.
 */
export function setFavoriteOrder(favoriteOrder: number[]) {
  setPreference(PREF_KEY, { ...readLibraryPreferences(), favoriteOrder });
}

/**
 * Every mounted useLibraryPreferences, so a change made in the options sheet
 * shows on the Library behind it straight away.
 */
const listeners = new Set<(prefs: LibraryPreferences) => void>();

export function useLibraryPreferences(): [
  LibraryPreferences,
  (prefs: LibraryPreferences) => void,
] {
  const [preferences, setPreferences] = useState(readLibraryPreferences);

  useEffect(() => {
    listeners.add(setPreferences);
    return () => {
      listeners.delete(setPreferences);
    };
  }, []);

  // Re-read on focus, in case an import replaced the favourites' order —
  // otherwise the next change here would write the old order back.
  useFocusEffect(
    useCallback(() => {
      setPreferences(readLibraryPreferences());
    }, []),
  );

  const updatePreferences = useCallback((prefs: LibraryPreferences) => {
    setPreference(PREF_KEY, prefs);
    listeners.forEach((listener) => listener(prefs));
  }, []);

  return [preferences, updatePreferences];
}
