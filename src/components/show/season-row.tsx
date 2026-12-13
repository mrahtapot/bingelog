import { useColors } from "@/src/hooks/use-colors";
import type { Season } from "@/src/lib/show-episodes";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "../icon";
import { ThemedText } from "../themed-text";
import { CheckButton } from "../check-button";

/**
 * A season's row: tapping it shows or hides its episodes. Once any episode
 * has aired, a ✓ marks the rest watched — or, all watched, logs a rewatch,
 * with a − beside it to undo the latest watch of each.
 */
export function SeasonRow({
  season,
  expanded,
  onToggle,
  canMark,
  onMark,
  onRewatch,
  onRemove,
}: {
  season: Season;
  expanded: boolean;
  onToggle: () => void;
  /** The show is stored, so its watches can be logged. */
  canMark: boolean;
  onMark: () => void;
  onRewatch: () => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      style={[
        styles.row,
        {
          backgroundColor: colors.groupedBackground,
          borderBottomColor: colors.separator,
        },
      ]}
      onPress={onToggle}
    >
      <View style={styles.left}>
        <Icon
          name={expanded ? "chevronDown" : "chevronRight"}
          size={14}
          color={colors.icon}
        />
        <ThemedText style={styles.name} numberOfLines={1}>
          {season.name}
        </ThemedText>
        <ThemedText style={[styles.count, { color: colors.icon }]}>
          {season.watchedCount}/{season.airedEpisodes.length}
        </ThemedText>
      </View>

      {canMark && season.airedEpisodes.length > 0 && (
        <View style={styles.controls}>
          {season.allWatched ? (
            <>
              <Pressable onPress={onRemove} hitSlop={8}>
                <Icon name="remove" size={24} color={colors.icon} />
              </Pressable>
              <CheckButton checked onPress={onRewatch} />
            </>
          ) : (
            <CheckButton checked={false} onPress={onMark} />
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    marginRight: 12,
  },
  name: { fontSize: 15, fontWeight: "600", flex: 1 },
  count: { fontSize: 13 },
  controls: { flexDirection: "row", alignItems: "center", gap: 10 },
});
