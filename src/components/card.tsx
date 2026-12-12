import { useColors } from "@/src/hooks/use-colors";
import type { ReactNode } from "react";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View, type ImageStyle } from "react-native";
import { ThemedView } from "./themed-view";

interface CardProps {
  imageUrl?: string;
  imageSlot?: ReactNode;
  imageStyle?: ImageStyle;
  children: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  /** Set false to drop the bottom rule, e.g. to group consecutive cards. */
  divider?: boolean;
}

export function Card({
  imageUrl,
  imageSlot,
  imageStyle,
  children,
  right,
  onPress,
  divider = true,
}: CardProps) {
  const colors = useColors();

  const cardContent = (
    <ThemedView
      style={[
        styles.card,
        divider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.separator,
        },
      ]}
    >
      {imageSlot ?? (
        <Image
          source={{ uri: imageUrl ?? "" }}
          style={[styles.image, imageStyle]}
        />
      )}
      <View style={styles.content}>{children}</View>
      {right != null && <View style={styles.right}>{right}</View>}
    </ThemedView>
  );

  if (onPress) {
    return <Pressable onPress={onPress}>{cardContent}</Pressable>;
  }

  return cardContent;
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    gap: 12,
  },
  image: {
    width: 120,
    height: 70,
    borderRadius: 8,
  },
  content: {
    flex: 1,
    gap: 4,
  },
  right: {
    alignItems: "flex-end",
  },
});
