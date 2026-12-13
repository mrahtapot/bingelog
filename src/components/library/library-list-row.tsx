import { useColors } from "@/src/hooks/use-colors";
import { formatYearRange } from "@/src/lib/format";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import type { LibraryShow } from "@/src/lib/library";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { ThemedText } from "../themed-text";
import { ProgressBorder } from "./library-poster";

/** A show's small poster in the list view, its progress around it. */
export function ListPoster({ show }: { show: LibraryShow }) {
  const posterUrl = sizedImage(show.poster_url, IMAGE_SIZE.poster);
  return (
    <View style={styles.poster}>
      {posterUrl ? (
        <Image
          source={{ uri: posterUrl }}
          style={styles.posterImage}
          contentFit="cover"
        />
      ) : null}
      <ProgressBorder show={show} width={60} height={90} />
    </View>
  );
}

/**
 * A show's name, then its years and seasons — and its episode count and notes
 * when there's room for them (not on the favourites' card).
 */
export function ListDetails({
  show,
  full = false,
}: {
  show: LibraryShow;
  full?: boolean;
}) {
  const colors = useColors();
  const meta = [
    formatYearRange(show.first_air_date, show.last_air_date, show.status) ??
      "Unknown",
    `${show.number_of_seasons} ${show.number_of_seasons === 1 ? "season" : "seasons"}`,
    ...(full ? [`${show.number_of_episodes} ep`] : []),
  ];

  return (
    <>
      <ThemedText style={styles.name} numberOfLines={1}>
        {show.name}
      </ThemedText>
      <View style={styles.metaRow}>
        {meta.map((part, i) => (
          <View key={i} style={styles.metaPart}>
            {i > 0 && (
              <ThemedText style={[styles.metaText, { color: colors.icon }]}>
                ·
              </ThemedText>
            )}
            <ThemedText style={[styles.metaText, { color: colors.icon }]}>
              {part}
            </ThemedText>
          </View>
        ))}
      </View>
      {full && show.notes ? (
        <ThemedText
          style={[styles.note, { color: colors.icon }]}
          numberOfLines={3}
        >
          {show.notes}
        </ThemedText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  poster: {
    width: 60,
    height: 90,
  },
  posterImage: {
    position: "absolute",
    top: 3,
    left: 3,
    right: 3,
    bottom: 3,
    overflow: "hidden",
  },
  name: {
    fontSize: 15,
    fontWeight: "600",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  metaPart: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    fontSize: 12,
  },
  note: {
    fontSize: 12,
    marginTop: 4,
    fontStyle: "italic",
  },
});
