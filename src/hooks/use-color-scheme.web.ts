import { useSyncExternalStore } from "react";
import { useColorScheme as useRNColorScheme } from "react-native";

/** Nothing to listen to: hydration happens once. */
const subscribe = () => () => {};

/**
 * Static rendering doesn't know the visitor's colour scheme, so the page is
 * rendered light and takes on the real scheme once it runs in the browser.
 */
export function useColorScheme() {
  const hasHydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const colorScheme = useRNColorScheme();

  return hasHydrated ? colorScheme : "light";
}
