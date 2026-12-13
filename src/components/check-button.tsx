import { useColors } from "@/src/hooks/use-colors";
import { Pressable, StyleSheet } from "react-native";
import { Icon } from "./icon";

/** Diameter and ✓ size: Watch Next's cards, a season, an episode. */
const SIZES = {
  large: { diameter: 44, icon: 22 },
  medium: { diameter: 34, icon: 16 },
  small: { diameter: 28, icon: 12 },
} as const;

/**
 * The round ✓ that marks something watched: an outline until it is, then
 * filled.
 */
export function CheckButton({
  checked,
  size = "medium",
  onPress,
}: {
  checked: boolean;
  size?: keyof typeof SIZES;
  onPress: () => void;
}) {
  const colors = useColors();
  const { diameter, icon } = SIZES[size];
  return (
    <Pressable
      style={[
        styles.button,
        { width: diameter, height: diameter, borderRadius: diameter / 2 },
        checked
          ? { borderColor: colors.tint, backgroundColor: colors.tint }
          : { borderColor: colors.text },
      ]}
      onPress={onPress}
      hitSlop={4}
    >
      <Icon
        name="check"
        size={icon}
        color={checked ? colors.background : colors.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
});
