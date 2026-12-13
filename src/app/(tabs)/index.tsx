import { Card } from "@/src/components/card";
import { CheckButton } from "@/src/components/check-button";
import { CardList } from "@/src/components/watch-next/card-list";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useLiveReload } from "@/src/hooks/use-live-reload";
import {
  type Episode,
  getNextUnwatchedEpisode,
} from "@/src/lib/database/episodeCache";
import { getIncludeSkipped } from "@/src/lib/settings";
import {
  getAllActiveShows,
  type TrackedShow,
} from "@/src/lib/database/trackedShow";
import { addWatchEvent } from "@/src/lib/database/watchEvent";
import { formatEpisodeCode } from "@/src/lib/format";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type WatchNextEpisode = Episode & {
  unwatched_count: number;
  show: TrackedShow;
};

export default function WatchNextScreen() {
  const insets = useSafeAreaInsets();

  const [episodes, setEpisodes] = useState<WatchNextEpisode[]>([]);
  const [loading, setLoading] = useState(true);

  const loadEpisodes = useCallback(() => {
    setLoading(true);
    try {
      const activeShows = getAllActiveShows();
      const includeSkipped = getIncludeSkipped();
      const episodesWithShows: WatchNextEpisode[] = [];

      for (const show of activeShows) {
        const episode = getNextUnwatchedEpisode(show.id, { includeSkipped });
        if (episode) {
          episodesWithShows.push({
            ...episode,
            show,
          });
        }
      }

      setEpisodes(episodesWithShows);
    } finally {
      setLoading(false);
    }
  }, []);

  useLiveReload(loadEpisodes, [
    "tracked_shows",
    "episode_cache",
    "watch_events",
    "user_preferences",
  ]);

  const handleMarkWatched = (episode: WatchNextEpisode) => {
    try {
      addWatchEvent({
        show_id: episode.show_id,
        tvmaze_episode_id: episode.tvmaze_id,
        season_number: episode.season_number,
        episode_number: episode.episode_number,
        watch_date: new Date().toISOString(),
      });
      loadEpisodes();
    } catch (error) {
      console.error("Failed to mark episode as watched:", error);
    }
  };

  const renderEpisode = ({ item }: { item: WatchNextEpisode }) => {
    const imageUrl =
      item.image_url ??
      sizedImage(item.show.backdrop_url, IMAGE_SIZE.backdropCard);

    return (
      <Card
        imageUrl={imageUrl ?? undefined}
        onPress={() => router.push(`/show/${item.show.tvmaze_id}`)}
        right={
          <CheckButton
            checked={false}
            size="large"
            onPress={() => handleMarkWatched(item)}
          />
        }
      >
        <ThemedText style={styles.showName} numberOfLines={1}>
          {item.show.name.toUpperCase()}
        </ThemedText>

        <ThemedText type="defaultSemiBold" style={styles.episodeTitle}>
          {formatEpisodeCode(item.season_number, item.episode_number, " | ")}
          {item.unwatched_count > 1 && (
            <ThemedText style={styles.unwatchedCount}>
              {"+" + (item.unwatched_count - 1)}
            </ThemedText>
          )}
        </ThemedText>

        {item.name && (
          <ThemedText style={styles.episodeName} numberOfLines={1}>
            {item.name}
          </ThemedText>
        )}
      </Card>
    );
  };

  return (
    // No header on this tab: the list starts just below the status bar.
    <ThemedView style={[styles.container, { paddingTop: insets.top + 18 }]}>
      <CardList
        data={episodes}
        keyExtractor={(item) => `${item.show_id}-${item.id}`}
        loading={loading}
        emptyText="No episodes to watch"
        renderItem={renderEpisode}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  showName: {
    fontSize: 16,
    fontWeight: "600",
  },
  episodeTitle: {
    fontSize: 14,
  },
  episodeName: {
    fontSize: 14,
    opacity: 0.8,
  },
  unwatchedCount: {
    fontSize: 12,
    opacity: 0.6,
  },
});
