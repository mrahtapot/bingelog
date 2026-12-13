import { useColors } from "@/src/hooks/use-colors";
import { dateFromKey, localDayKey } from "@/src/lib/airing";
import { formatEpisodeCode } from "@/src/lib/format";
import type { ShowEpisode, WatchInfo } from "@/src/lib/show-episodes";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "../icon";
import { ThemedText } from "../themed-text";
import { CheckButton } from "../check-button";

/**
 * An episode's row: its still, code, name, air date and runtime. Once it has
 * aired, a ✓ logs a watch (another one if it's watched already, counted as
 * "×2"), with a − beside it to undo the latest.
 */
export function EpisodeRow({
  episode,
  watchInfo,
  aired,
  fallbackImageUrl,
  canMark,
  onMark,
  onRemove,
}: {
  episode: ShowEpisode;
  watchInfo: WatchInfo | null;
  aired: boolean;
  /** The show's backdrop, for an episode without a still of its own yet. */
  fallbackImageUrl: string | null;
  /** The show is stored, so its watches can be logged. */
  canMark: boolean;
  onMark: () => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  const imageUrl = episode.imageUrl ?? fallbackImageUrl;

  return (
    <View style={[styles.row, { borderBottomColor: colors.separator }]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.still} />
      ) : (
        <View style={[styles.still, { backgroundColor: colors.fill }]} />
      )}

      <View style={styles.info}>
        <ThemedText style={[styles.code, { color: colors.icon }]}>
          {formatEpisodeCode(
            episode.seasonNumber,
            episode.episodeNumber,
            " · ",
          )}
          {watchInfo !== null && watchInfo.count > 1
            ? `  ×${watchInfo.count}`
            : ""}
        </ThemedText>
        {episode.name ? (
          <ThemedText style={styles.name} numberOfLines={2}>
            {episode.name}
          </ThemedText>
        ) : null}
        <View style={styles.meta}>
          {episode.airsAt ? (
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {dateFromKey(localDayKey(episode.airsAt)).toLocaleDateString(
                undefined,
                { month: "short", day: "numeric", year: "numeric" },
              )}
            </ThemedText>
          ) : null}
          {episode.runtime ? (
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {episode.runtime} min
            </ThemedText>
          ) : null}
        </View>
      </View>

      {canMark && aired && (
        <View style={styles.actions}>
          {watchInfo !== null && (
            <Pressable onPress={onRemove} hitSlop={8}>
              <Icon name="remove" size={20} color={colors.icon} />
            </Pressable>
          )}
          <CheckButton
            checked={watchInfo !== null}
            size="small"
            onPress={onMark}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  still: { width: 100, height: 60, borderRadius: 4 },
  info: { flex: 1, gap: 3 },
  code: { fontSize: 12, fontWeight: "600" },
  name: { fontSize: 14, lineHeight: 18 },
  meta: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  metaText: { fontSize: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
});
