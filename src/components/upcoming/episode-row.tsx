import { Card } from "@/src/components/card";
import { ThemedText } from "@/src/components/themed-text";
import { useColors } from "@/src/hooks/use-colors";
import { formatAirTime } from "@/src/lib/airing";
import { formatEpisodeCode } from "@/src/lib/format";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import type { UpcomingEpisode } from "@/src/lib/upcoming";
import { router } from "expo-router";
import { StyleSheet } from "react-native";

/**
 * One episode row. The air date lives in the surrounding day header; the row
 * only adds the local time, when it's known.
 */
export function UpcomingEpisodeRow({
  episode,
  divider,
}: {
  episode: UpcomingEpisode;
  divider: boolean;
}) {
  const colors = useColors();
  const imageUrl =
    episode.image_url ??
    sizedImage(episode.show.backdrop_url, IMAGE_SIZE.backdropCard);
  const airTime = formatAirTime(episode.airs_at);

  return (
    <Card
      imageUrl={imageUrl ?? undefined}
      onPress={() => router.push(`/show/${episode.show.tvmaze_id}`)}
      divider={divider}
      right={
        airTime && (
          <ThemedText style={[styles.airTime, { color: colors.icon }]}>
            {airTime}
          </ThemedText>
        )
      }
    >
      <ThemedText style={styles.showName} numberOfLines={1}>
        {episode.show.name.toUpperCase()}
      </ThemedText>

      <ThemedText type="defaultSemiBold" style={styles.episodeTitle}>
        {formatEpisodeCode(
          episode.season_number,
          episode.episode_number,
          " | ",
        )}
      </ThemedText>

      {episode.name && (
        <ThemedText style={styles.episodeName} numberOfLines={1}>
          {episode.name}
        </ThemedText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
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
  airTime: {
    fontSize: 12,
  },
});
