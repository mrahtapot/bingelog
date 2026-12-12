import { useColors } from "@/src/hooks/use-colors";
import { Children, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, type IconName } from "./icon";

/**
 * A grouped list section, as in iOS Settings: an optional header, rounded
 * rows with inset separators, and an optional footer note.
 */
export function GroupedSection({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const colors = useColors();
  const rows = Children.toArray(children);

  return (
    <View style={styles.section}>
      {title && (
        <Text style={[styles.header, { color: colors.icon }]}>
          {title.toUpperCase()}
        </Text>
      )}
      <View style={[styles.card, { backgroundColor: colors.groupedCell }]}>
        {rows.map((row, index) => (
          <View key={index}>
            {index > 0 && (
              <View
                style={[
                  styles.separator,
                  { backgroundColor: colors.separator },
                ]}
              />
            )}
            {row}
          </View>
        ))}
      </View>
      {footer && (
        <Text style={[styles.footer, { color: colors.icon }]}>{footer}</Text>
      )}
    </View>
  );
}

/** A row in a GroupedSection: an icon, a label, and whatever goes right. */
export function GroupedRow({
  icon,
  label,
  right,
  onPress,
  disabled,
  destructive,
}: {
  icon?: IconName;
  label: string;
  right?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const colors = useColors();
  const color = destructive ? colors.destructive : colors.text;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        pressed && onPress && { backgroundColor: colors.fill },
      ]}
      onPress={onPress}
      disabled={disabled || !onPress}
    >
      {icon && (
        <Icon
          name={icon}
          size={22}
          color={destructive ? colors.destructive : colors.tint}
        />
      )}
      <Text style={[styles.label, { color }]}>{label}</Text>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { marginHorizontal: 16, marginTop: 24 },
  header: { fontSize: 13, marginLeft: 16, marginBottom: 6 },
  card: { borderRadius: 10, overflow: "hidden" },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  footer: { fontSize: 13, lineHeight: 18, marginHorizontal: 16, marginTop: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  label: { flex: 1, fontSize: 17 },
});
