import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { AgendaView } from "@/src/components/upcoming/agenda-view";
import { useColors } from "@/src/hooks/use-colors";
import { useLiveReload } from "@/src/hooks/use-live-reload";
import { hasAired } from "@/src/lib/airing";
import { getUpcomingEpisodes } from "@/src/lib/database/episodeCache";
import { getAllActiveShows } from "@/src/lib/database/trackedShow";
import { groupByDay, type UpcomingEpisode } from "@/src/lib/upcoming";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function UpcomingScreen() {
  const colors = useColors();
  // No header on this tab: the agenda starts just below the status bar.
  const insets = useSafeAreaInsets();
  const containerStyle = [styles.container, { paddingTop: insets.top + 18 }];

  const [episodes, setEpisodes] = useState<UpcomingEpisode[]>([]);
  const [loading, setLoading] = useState(true);

  const loadEpisodes = useCallback(() => {
    setLoading(true);
    try {
      const activeShows = getAllActiveShows();
      const showIds = activeShows.map((show) => show.id);

      // Join episode data with show data. Episodes with a known time drop off
      // once out — they're watchable now. Date-only ones stay all day.
      setEpisodes(
        getUpcomingEpisodes(showIds)
          .map((episode) => ({
            ...episode,
            show: activeShows.find((show) => show.id === episode.show_id)!,
          }))
          .filter(
            (ep) =>
              ep.airs_at!.length === 10 ||
              !hasAired(ep.airs_at, ep.show.status),
          ),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useLiveReload(loadEpisodes, ["tracked_shows", "episode_cache"]);

  const sections = useMemo(() => groupByDay(episodes), [episodes]);

  if (loading) {
    return (
      <ThemedView style={containerStyle}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.tint} />
        </View>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={containerStyle}>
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
