import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { AgendaView } from "@/src/components/upcoming/agenda-view";
import { useLiveQuery } from "@/src/hooks/use-live-query";
import {
  getUpcoming,
  groupByDay,
  nextUpcomingChange,
} from "@/src/lib/upcoming";
import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function UpcomingScreen() {
  // No header on this tab: the agenda starts just below the status bar.
  const insets = useSafeAreaInsets();

  const [episodes, reload] = useLiveQuery(getUpcoming, [
    "tracked_shows",
    "episode_cache",
  ]);
  const sections = useMemo(() => groupByDay(episodes), [episodes]);

  // The list also changes with nothing in the database changing: episodes
  // drop off as they air, and days move on at midnight. A second's margin
  // makes sure the moment has passed when it reads again.
  useEffect(() => {
    const timer = setTimeout(
      reload,
      nextUpcomingChange(episodes) - Date.now() + 1000,
    );
    return () => clearTimeout(timer);
  }, [episodes, reload]);

  return (
    <ThemedView style={[styles.container, { paddingTop: insets.top + 18 }]}>
      {sections.length === 0 ? (
        <View style={styles.center}>
          <ThemedText style={styles.emptyText}>No upcoming episodes</ThemedText>
        </View>
      ) : (
        <AgendaView sections={sections} />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyText: {
    opacity: 0.6,
  },
});
