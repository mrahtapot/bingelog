import {
  getLibraryPreferences,
  type LibraryPreferences,
  setLibraryPreferences,
} from "@/src/lib/library-preferences";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

/**
 * Every mounted useLibraryPreferences, so a change made in the options sheet
 * shows on the Library behind it straight away.
 */
const listeners = new Set<(prefs: LibraryPreferences) => void>();

/** Library's view preferences, kept in step across screens. */
export function useLibraryPreferences(): [
  LibraryPreferences,
  (prefs: LibraryPreferences) => void,
] {
  const [preferences, setPreferences] = useState(getLibraryPreferences);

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
      setPreferences(getLibraryPreferences());
    }, []),
  );

  const updatePreferences = useCallback((prefs: LibraryPreferences) => {
    setLibraryPreferences(prefs);
    listeners.forEach((listener) => listener(prefs));
  }, []);

  return [preferences, updatePreferences];
}
