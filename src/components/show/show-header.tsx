import type { ShowPageData } from "@/src/hooks/use-show-page";
import { useColors } from "@/src/hooks/use-colors";
import { formatYearRange } from "@/src/lib/format";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { SHOW_STATE_LABELS, type ShowState } from "@/src/lib/show-state";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../icon";
import { ThemedText } from "../themed-text";

export const BACKDROP_HEIGHT = 230;

/**
 * The top of a show's page, above its episodes: the backdrop, then the
 * show's name, status and state, years, network, size and notes, and a
 * button to track it when it isn't being watched.
 */
export function ShowHeader({
  show,
  state,
  tracking,
  onTrack,
  onToggleFavorite,
}: {
  show: ShowPageData;
  state: ShowState;
  /** Tracking is under way. */
  tracking: boolean;
  onTrack: () => void;
  onToggleFavorite: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  const meta = [
    formatYearRange(show.firstAirDate, show.lastAirDate, show.status),
    show.networks.length > 0 ? show.networks.join(", ") : null,
  ].filter(Boolean);

  // Not in the library: track it. Later or stopped: back to watching.
  const trackLabel =
    show.localId === null
      ? "Track Show"
      : show.trackingState !== "active" && show.trackingState !== "casual"
        ? "Continue Tracking"
        : null;

  return (
    <View>
      <View style={styles.backdropContainer}>
        {show.backdropUrl ? (
          <Image
            source={{
              uri: sizedImage(show.backdropUrl, IMAGE_SIZE.backdropHeader),
            }}
            style={styles.backdrop}
          />
        ) : (
          <View style={[styles.backdrop, { backgroundColor: colors.fill }]} />
        )}
        <View style={[StyleSheet.absoluteFill, styles.backdropScrim]} />
        {/* Keeps the header's buttons legible over a bright backdrop. */}
        {Platform.OS === "ios" && (
          <View style={[styles.backdropTopFade, { height: insets.top + 64 }]} />
        )}
      </View>

      <View
        style={[styles.infoSection, { backgroundColor: colors.background }]}
      >
        <View style={styles.titleRow}>
          <ThemedText style={styles.showTitle}>{show.name}</ThemedText>
          {show.localId !== null && (
            <Pressable
              onPress={onToggleFavorite}
              hitSlop={8}
              style={styles.favoriteButton}
            >
              <Icon
                name={show.isFavorite ? "favoriteFill" : "favorite"}
                size={24}
                color={show.isFavorite ? colors.favorite : colors.icon}
              />
            </Pressable>
          )}
        </View>

        <View style={styles.badgeRow}>
          <View style={[styles.badge, { backgroundColor: colors.fill }]}>
            <ThemedText style={[styles.badgeText, { color: colors.icon }]}>
              {show.status}
            </ThemedText>
          </View>
          <View style={[styles.badge, { backgroundColor: colors.fill }]}>
            <ThemedText
              style={[
                styles.badgeText,
                { color: state === "not-tracking" ? colors.icon : colors.tint },
              ]}
            >
              {SHOW_STATE_LABELS[state]}
            </ThemedText>
          </View>
        </View>

        {meta.length > 0 && (
          <ThemedText style={[styles.metaText, { color: colors.icon }]}>
            {meta.join("  ·  ")}
          </ThemedText>
        )}

        <ThemedText style={[styles.metaText, { color: colors.icon }]}>
          {show.numberOfSeasons}{" "}
          {show.numberOfSeasons === 1 ? "season" : "seasons"} ·{" "}
          {show.numberOfEpisodes} episodes
        </ThemedText>

        {show.notes ? (
          <ThemedText
            style={[
              styles.notesText,
              { borderColor: colors.separator, color: colors.text },
            ]}
          >
            {show.notes}
          </ThemedText>
        ) : null}

        {trackLabel && (
          <Pressable
            style={[
              styles.trackBtn,
              { backgroundColor: colors.tint, opacity: tracking ? 0.6 : 1 },
            ]}
            onPress={onTrack}
            disabled={tracking}
          >
            {tracking ? (
              <ActivityIndicator size="small" color={colors.background} />
            ) : (
              <ThemedText
                style={[styles.trackBtnText, { color: colors.background }]}
              >
                {trackLabel}
              </ThemedText>
            )}
          </Pressable>
        )}
      </View>

      <View style={[styles.episodesHeader, { borderColor: colors.separator }]}>
        <ThemedText style={styles.episodesTitle}>Episodes</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdropContainer: {
    width: "100%",
    height: BACKDROP_HEIGHT,
    position: "relative",
  },
  backdrop: { width: "100%", height: "100%" },
  backdropScrim: { backgroundColor: "rgba(0,0,0,0.2)" },
  backdropTopFade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    experimental_backgroundImage:
      "linear-gradient(to bottom, rgba(0,0,0,0.5), rgba(0,0,0,0))",
  },
  infoSection: { padding: 16, gap: 10 },
  showTitle: { fontSize: 24, fontWeight: "700", lineHeight: 30, flex: 1 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  favoriteButton: {
    padding: 2,
  },
  badgeRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: { fontSize: 12, fontWeight: "600" },
  metaText: { fontSize: 14 },
  notesText: {
    fontSize: 14,
    fontStyle: "italic",
    borderLeftWidth: 2,
    paddingLeft: 10,
    lineHeight: 20,
  },
  trackBtn: {
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  trackBtnText: { fontWeight: "700", fontSize: 16 },
  episodesHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  episodesTitle: { fontSize: 17, fontWeight: "700" },
});
