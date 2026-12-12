import { useFocusEffect } from "expo-router";
import { addDatabaseChangeListener } from "expo-sqlite";
import { useCallback } from "react";

export type Table =
  | "tracked_shows"
  | "episode_cache"
  | "watch_events"
  | "lists"
  | "list_shows"
  | "user_preferences";

/**
 * Row changes come one at a time — a sync writes a show's episodes row by
 * row — so a burst of them waits for a quiet moment and reloads once.
 */
const DEBOUNCE_MS = 100;

/**
 * Runs `reload` whenever the screen comes into focus, and again whenever one
 * of `tables` changes while it's focused: a sync finishing, an import, a
 * change made in a menu or sheet. A screen out of focus ignores changes and
 * catches up when it's focused again.
 *
 * `reload` should be stable (useCallback) — a new function runs straight away.
 */
export function useLiveReload(reload: () => void, tables: readonly Table[]) {
  const tablesKey = tables.join();

  useFocusEffect(
    useCallback(() => {
      reload();

      const watched = new Set(tablesKey.split(","));
      let timer: ReturnType<typeof setTimeout> | undefined;
      const subscription = addDatabaseChangeListener(({ tableName }) => {
        if (!watched.has(tableName)) return;
        clearTimeout(timer);
        timer = setTimeout(reload, DEBOUNCE_MS);
      });

      return () => {
        subscription.remove();
        clearTimeout(timer);
      };
    }, [reload, tablesKey]),
  );
}
