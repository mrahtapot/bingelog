import { View, type ViewProps } from "react-native";

import { useColors } from "@/src/hooks/use-colors";

/** A view on the system background. */
export function ThemedView({ style, ...otherProps }: ViewProps) {
  const { background } = useColors();
  return (
    <View style={[{ backgroundColor: background }, style]} {...otherProps} />
  );
}
