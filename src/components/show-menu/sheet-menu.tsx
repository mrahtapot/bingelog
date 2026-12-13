import { useColors } from "@/src/hooks/use-colors";
import { Fragment } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "../icon";
import type { MenuAction, MenuItem } from "../native-menu";
import { ThemedText } from "../themed-text";

/** A group's actions, with any groups inside it flattened in. */
const actionsOf = (items: MenuItem[]): MenuAction[] =>
  items.flatMap((item) => ("items" in item ? actionsOf(item.items) : [item]));

/**
 * A native menu's items as a sheet's rows, for Android, which has no native
 * menus: each group is a section, a submenu's under its name (STATUS,
 * ARTWORK), and a selected item has a ✓ — the iOS menu, laid out flat.
 */
export function SheetMenu({ items }: { items: MenuItem[] }) {
  const colors = useColors();

  const row = (item: MenuAction) => {
    const color = item.destructive ? colors.destructive : colors.text;
    return (
      <Pressable key={item.label} style={styles.row} onPress={item.onPress}>
        <Icon
          name={item.icon ?? "more"}
          size={20}
          color={item.icon === "favoriteFill" ? colors.favorite : color}
        />
        <View style={styles.text}>
          <ThemedText style={[styles.label, { color }]}>
            {item.label}
          </ThemedText>
          {item.subtitle && (
            <ThemedText style={[styles.subtitle, { color: colors.icon }]}>
              {item.subtitle}
            </ThemedText>
          )}
        </View>
        {item.selected && <Icon name="check" size={18} color={colors.tint} />}
      </Pressable>
    );
  };

  return items.map((item, i) => (
    <Fragment key={item.label}>
      {i > 0 && (
        <View style={[styles.divider, { backgroundColor: colors.separator }]} />
      )}
      {"items" in item ? (
        <>
          {!item.inline && (
            <ThemedText style={[styles.section, { color: colors.icon }]}>
              {item.label.toUpperCase()}
            </ThemedText>
          )}
          {actionsOf(item.items).map(row)}
        </>
      ) : (
        row(item)
      )}
    </Fragment>
  ));
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    // Compact: the sheet sizes itself to these rows and can't scroll, so
    // the whole menu has to fit a short phone.
    paddingVertical: 8,
  },
  text: { flex: 1 },
  label: { fontSize: 16 },
  subtitle: { fontSize: 13 },
  section: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    marginTop: 6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
});
