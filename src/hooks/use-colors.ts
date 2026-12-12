import {
  type ColorValue,
  DynamicColorIOS,
  Platform,
  PlatformColor,
} from "react-native";
import { useColorScheme } from "./use-color-scheme";

/**
 * The app's colours by role. On iOS they're the system's own colours, which
 * follow dark mode, increased contrast and the OS's look by themselves; on
 * Android, Material-style values for the current scheme. The accent (`tint`)
 * is the app's own.
 */
export type AppColors = {
  /** Primary text. */
  text: ColorValue;
  /** Secondary text, and icons that aren't the accent. */
  icon: ColorValue;
  tint: ColorValue;
  background: ColorValue;
  /** Behind grouped lists, like iOS Settings. */
  groupedBackground: ColorValue;
  /** A row in a grouped list. */
  groupedCell: ColorValue;
  /** A card set apart from the background, in light and dark alike. */
  card: ColorValue;
  separator: ColorValue;
  /** Placeholders and subtle backgrounds, e.g. a missing poster. */
  fill: ColorValue;
  destructive: ColorValue;
  favorite: ColorValue;
};

const IOS: AppColors = {
  text: PlatformColor("label"),
  icon: PlatformColor("secondaryLabel"),
  tint: DynamicColorIOS({ light: "#0a7ea4", dark: "#ffffff" }),
  background: PlatformColor("systemBackground"),
  groupedBackground: PlatformColor("systemGroupedBackground"),
  groupedCell: PlatformColor("secondarySystemGroupedBackground"),
  card: PlatformColor("secondarySystemBackground"),
  separator: PlatformColor("separator"),
  fill: PlatformColor("tertiarySystemFill"),
  destructive: PlatformColor("systemRed"),
  favorite: PlatformColor("systemPink"),
};

const ANDROID_LIGHT: AppColors = {
  text: "#1C1B1F",
  icon: "#49454F",
  tint: "#0a7ea4",
  background: "#FFFFFF",
  groupedBackground: "#F3F2F7",
  groupedCell: "#FFFFFF",
  card: "#F3EDF7",
  separator: "#CAC4D0",
  fill: "#E7E0EC",
  destructive: "#B3261E",
  favorite: "#E0245E",
};

const ANDROID_DARK: AppColors = {
  text: "#E6E1E5",
  icon: "#CAC4D0",
  tint: "#FFFFFF",
  background: "#141218",
  groupedBackground: "#141218",
  groupedCell: "#211F26",
  card: "#211F26",
  separator: "#49454F",
  fill: "#36343B",
  destructive: "#F2B8B5",
  favorite: "#FF6B9A",
};

export function useColors(): AppColors {
  const dark = useColorScheme() === "dark";
  if (Platform.OS === "ios") return IOS;
  return dark ? ANDROID_DARK : ANDROID_LIGHT;
}
