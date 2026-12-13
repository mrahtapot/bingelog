import type { LibraryShow } from "@/src/lib/library";
import type { ShowCategory } from "@/src/lib/library-preferences";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { useColors } from "@/src/hooks/use-colors";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { Icon } from "../icon";
import { ThemedText } from "../themed-text";

/** Each group's colour, for the progress border around its posters. */
export const CATEGORY_COLORS: Record<ShowCategory, string> = {
  favorite: "#e0245e",
  watching: "#FFD400",
  "up-to-date-renewed": "#66CC02",
  "up-to-date-pending": "#66CC02",
  later: "#FF9900",
  finished: "#9333ea",
  stopped: "#E60001",
  casual: "#ffffff00",
};

/**
 * How far through a show the user is, drawn clockwise around a poster from
 * its top-left corner. Casual shows have none.
 */
export function ProgressBorder({
  show,
  width,
  height,
  strokeWidth = 3,
}: {
  show: LibraryShow;
  width: number;
  height: number;
  strokeWidth?: number;
}) {
  if (show.category === "casual") return null;

  const color = CATEGORY_COLORS[show.category];
  const filled = show.progress * 2 * (width + height);
  const top = Math.min(filled, width);
  const right = Math.min(Math.max(filled - width, 0), height);
  const bottom = Math.min(Math.max(filled - width - height, 0), width);
  const left = Math.min(Math.max(filled - 2 * width - height, 0), height);
  const s = strokeWidth;
  const side = (style: object) => (
    <View style={[styles.side, { backgroundColor: color }, style]} />
  );

  return (
    <>
      {top > 0 && side({ top: 0, left: 0, width: top, height: s })}
      {right > 0 && side({ top: 0, right: 0, width: s, height: right })}
      {bottom > 0 && side({ bottom: 0, right: 0, width: bottom, height: s })}
      {left > 0 && side({ bottom: 0, left: 0, width: s, height: left })}
    </>
  );
}

/** A show's poster in the grid: its progress around it, a check when done. */
export function LibraryPoster({
  show,
  width,
}: {
  show: LibraryShow;
  width: number;
}) {
  const colors = useColors();
  const height = width * 1.5;
  const posterUrl = sizedImage(show.poster_url, IMAGE_SIZE.poster);
  const caughtUp = show.progress === 1 && show.airedCount > 0;

  return (
    <View style={[styles.posterContainer, { height }]}>
      <View style={styles.imageContainer}>
        {posterUrl ? (
          <Image
            source={{ uri: posterUrl }}
            style={styles.poster}
            contentFit="cover"
          />
        ) : (
          <View
            style={[
              styles.poster,
              styles.placeholderPoster,
              { backgroundColor: colors.fill },
            ]}
          >
            <ThemedText style={styles.placeholderText}>{show.name}</ThemedText>
          </View>
        )}
      </View>
      <ProgressBorder show={show} width={width} height={height} />
      {caughtUp && (
        <View
          style={[
            styles.completedBadge,
            { backgroundColor: CATEGORY_COLORS[show.category] },
          ]}
        >
          <Icon name="check" size={14} color="#fff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  side: {
    position: "absolute",
  },
  posterContainer: {
    position: "relative",
    borderRadius: 6,
  },
  imageContainer: {
    position: "absolute",
    top: 3,
    left: 3,
    right: 3,
    bottom: 3,
    overflow: "hidden",
  },
  poster: {
    width: "100%",
    height: "100%",
  },
  placeholderPoster: {
    justifyContent: "center",
    alignItems: "center",
    padding: 8,
  },
  placeholderText: {
    fontSize: 10,
    textAlign: "center",
    opacity: 0.6,
  },
  completedBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
});
