import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { AgendaView } from "@/src/components/upcoming/agenda-view";
import { useColors } from "@/src/hooks/use-colors";
import { hasAired } from "@/src/lib/airing";
import { getUpcomingEpisodes } from "@/src/lib/database/episodeCache";
import { getAllActiveShows } from "@/src/lib/database/trackedShow";
import { groupByDay, type UpcomingEpisode } from "@/src/lib/upcoming";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

export default function UpcomingScreen() {
  const colors = useColors();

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
              ep.airs_at!.length === 10 || !hasAired(ep.airs_at, ep.show.status),
          ),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadEpisodes();
    }, [loadEpisodes]),
  );

  const sections = useMemo(() => groupByDay(episodes), [episodes]);

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.tint} />
        </View>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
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
    paddingTop: 80,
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
