import { useColors } from "@/src/hooks/use-colors";
import type { ShowCategory } from "@/src/lib/library-preferences";
import { Pressable, StyleSheet } from "react-native";
import { Icon } from "../icon";
import { ThemedText } from "../themed-text";
import { FAVORITES_CARD_PADDING } from "./favorites-card";
import { CATEGORY_LABELS } from "./library-options-sheet";

/**
 * A group's name and size; tapping it collapses or expands the group. The
 * favourites' header is the top of their card (see FavoritesCard).
 */
export function LibrarySectionHeader({
  category,
  count,
  collapsed,
  onPress,
}: {
  category: ShowCategory;
  count: number;
  collapsed: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      style={[
        styles.header,
        category === "favorite" && [
          styles.favoritesCardTop,
          collapsed && styles.favoritesCardCollapsed,
          { backgroundColor: colors.card },
        ],
      ]}
      onPress={onPress}
    >
      <ThemedText type="defaultSemiBold" style={styles.title}>
        {CATEGORY_LABELS[category]}
      </ThemedText>
      <ThemedText style={[styles.count, { color: colors.icon }]}>
        {count}
      </ThemedText>
      <Icon
        name={collapsed ? "chevronRight" : "chevronDown"}
        size={14}
        color={colors.icon}
        style={styles.chevron}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 20,
    paddingBottom: 12,
  },
  favoritesCardTop: {
    marginTop: 8,
    paddingTop: FAVORITES_CARD_PADDING,
    paddingHorizontal: FAVORITES_CARD_PADDING,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  favoritesCardCollapsed: {
    paddingBottom: FAVORITES_CARD_PADDING,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  title: {
    fontSize: 16,
  },
  count: {
    fontSize: 14,
  },
  chevron: {
    marginLeft: "auto",
  },
});
