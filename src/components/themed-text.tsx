import { StyleSheet, Text, type TextProps } from "react-native";

import { useColors } from "@/src/hooks/use-colors";

export type ThemedTextProps = TextProps & {
  type?: "default" | "defaultSemiBold";
};

/** Text in the system label colour. */
export function ThemedText({
  style,
  type = "default",
  ...rest
}: ThemedTextProps) {
  const { text: color } = useColors();

  return <Text style={[{ color }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  default: {
    fontSize: 16,
    lineHeight: 24,
  },
  defaultSemiBold: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
  },
});
