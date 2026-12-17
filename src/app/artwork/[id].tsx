import { Icon } from "@/src/components/icon";
import { ThemedText } from "@/src/components/themed-text";
import { ThemedView } from "@/src/components/themed-view";
import { useColors } from "@/src/hooks/use-colors";
import { getArtworkOptions } from "@/src/lib/artwork-options";
import {
  getDefaultArtwork,
  getShowById,
  setCustomArtwork,
  type ArtworkKind,
} from "@/src/lib/database/trackedShow";
import { IMAGE_SIZE, sizedImage } from "@/src/lib/images";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

/** Posters run 3 to a row, headers 2 — each at its own shape. */
const LAYOUT = {
  poster: { columns: 3, aspectRatio: 2 / 3 },
  backdrop: { columns: 2, aspectRatio: 16 / 9 },
} as const;

const PREVIEW_SIZE = {
  poster: IMAGE_SIZE.poster,
  backdrop: IMAGE_SIZE.backdropCard,
} as const;

const GUTTER = 16;
const GAP = 10;

export default function ArtworkScreen() {
  const params = useLocalSearchParams<{ id: string; kind: ArtworkKind }>();
  const kind: ArtworkKind = params.kind === "backdrop" ? "backdrop" : "poster";
  const colors = useColors();
  const { width } = useWindowDimensions();

  const [show] = useState(() => getShowById(Number(params.id)));
  const [defaults] = useState(() => getDefaultArtwork(show.id));
  const [options, setOptions] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getArtworkOptions(show, kind)
      .then(setOptions)
      .catch(() => setError("Couldn't load images."));
  }, [show, kind]);

  const current =
    kind === "poster" ? show.custom_poster_url : show.custom_backdrop_url;
  const defaultUrl =
    kind === "poster" ? defaults.poster_url : defaults.backdrop_url;
  const { columns, aspectRatio } = LAYOUT[kind];
  const tileWidth = (width - GUTTER * 2 - GAP * (columns - 1)) / columns;

  const choose = (url: string | null) => {
    setCustomArtwork(show.id, kind, url);
    router.back();
  };

  const tile = (key: string, url: string | null, selected: boolean) => (
    <Pressable
      key={key}
      onPress={() => choose(url)}
      style={{ width: tileWidth }}
    >
      <View
        style={[
          styles.frame,
          {
            aspectRatio,
            borderColor: selected ? colors.tint : "transparent",
            backgroundColor: colors.fill,
          },
        ]}
      >
        {url && (
          <Image
            source={{ uri: sizedImage(url, PREVIEW_SIZE[kind]) }}
            style={styles.image}
            contentFit="cover"
          />
        )}
        {selected && (
          <View style={[styles.check, { backgroundColor: colors.tint }]}>
            <Icon name="check" size={12} color={colors.background} />
          </View>
        )}
      </View>
    </Pressable>
  );

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: kind === "poster" ? "Choose Poster" : "Choose Header",
        }}
      />
      {error ? (
        <ThemedText style={[styles.message, { color: colors.icon }]}>
          {error}
        </ThemedText>
      ) : !options ? (
        <ActivityIndicator style={styles.message} color={colors.tint} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText style={styles.sectionTitle}>Default</ThemedText>
          <View style={styles.grid}>
            {tile("default", defaultUrl, current === null)}
          </View>

          {options.length > 0 && (
            <>
              <ThemedText style={styles.sectionTitle}>
                {kind === "poster" ? "Posters" : "Backgrounds"}
              </ThemedText>
              <View style={styles.grid}>
                {options.map((url) => tile(url, url, url === current))}
              </View>
            </>
          )}
        </ScrollView>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: GUTTER, paddingBottom: 40 },
  message: { marginTop: 40, textAlign: "center" },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "600",
    marginTop: 16,
    marginBottom: 8,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  frame: {
    width: "100%",
    borderRadius: 8,
    borderWidth: 3,
    overflow: "hidden",
  },
  image: { width: "100%", height: "100%" },
  check: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
});
