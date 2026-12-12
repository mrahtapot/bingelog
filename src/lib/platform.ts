import { Platform } from "react-native";

/**
 * iOS 26 or later, where bars and their buttons are Liquid Glass: they bring
 * their own background and stay legible over any content.
 */
export const hasLiquidGlass =
  Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 26;
