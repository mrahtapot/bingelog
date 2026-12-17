import { initializeDatabase } from "@/src/lib/database/db";
import {
  dismissDeliveredNotifications,
  hideNotificationsWhileOpen,
  refreshEpisodeNotifications,
} from "@/src/lib/notifications";
import { hasLiquidGlass } from "@/src/lib/platform";
import { syncIfDue } from "@/src/lib/sync/sync-library";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import "react-native-reanimated";

import { useColorScheme } from "@/src/hooks/use-color-scheme";
import { useColors } from "@/src/hooks/use-colors";

export const unstable_settings = {
  anchor: "(tabs)",
};

initializeDatabase();
hideNotificationsWhileOpen();

/**
 * The platform's own bottom sheet — iOS's sheet, Android's Material bottom
 * sheet — sized to its content, with a grabber, dismissed by swiping down.
 */
const SHEET_OPTIONS = {
  presentation: "formSheet",
  sheetAllowedDetents: "fitToContents",
  sheetGrabberVisible: true,
  headerShown: false,
} as const;

/**
 * The show page's header — set here, not in the page, so it's in place from
 * the first frame instead of flashing the default opaque bar. On iOS it's
 * transparent over the backdrop, with white buttons before iOS 26 (whose
 * glass buttons are legible anywhere). The page adds what changes: its title
 * on Android, the buttons, and a blurred bar once the episodes scroll under.
 */
const SHOW_PAGE_OPTIONS = {
  title: "",
  headerTransparent: Platform.OS === "ios",
  headerShadowVisible: false,
  ...(Platform.OS === "ios" && !hasLiquidGlass && { headerTintColor: "#fff" }),
} as const;

/** How often an app left open checks whether a sync is due. */
const SYNC_CHECK_INTERVAL_MS = 15 * 60 * 1000;

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const colors = useColors();
  // Navigation's theme paints sheets its own grey, which shows below their
  // content; they get the app's background instead, like their content.
  const sheetOptions = {
    ...SHEET_OPTIONS,
    contentStyle: { backgroundColor: colors.background },
  };

  // Refresh tracked shows in the background — on launch, whenever the app
  // comes back to the foreground, and periodically while it stays open, since
  // an app that's never closed is never relaunched. syncIfDue skips it when
  // the last sync was under an hour ago. Per-show failures are collected
  // rather than thrown, so a flaky network can't hold anything up — screens
  // render from the cache and pick up new data when they next focus.
  useEffect(() => {
    const sync = (onLaunch: boolean) =>
      syncIfDue()
        .then((results) => {
          if (results && results.failed.length > 0) {
            console.warn(
              `Sync: ${results.successful} succeeded, ${results.failed.length} failed`,
              results.failed,
            );
          }
          return results !== null;
        })
        .catch((error) => {
          console.error("Sync failed:", error);
          return false;
        })
        .then((synced) => {
          // On launch, reschedule from whatever the cache holds, synced or
          // not; afterwards, only when a sync may have changed it.
          if (!synced && !onLaunch) return;
          refreshEpisodeNotifications().catch((error) =>
            console.error("Failed to schedule episode notifications:", error),
          );
        });

    sync(true);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync(false);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") sync(false);
    }, SYNC_CHECK_INTERVAL_MS);

    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, []);

  // Clear delivered digests whenever the app opens or returns to the
  // foreground — covers both a cold launch and tapping back in from elsewhere.
  useEffect(() => {
    const dismiss = () =>
      dismissDeliveredNotifications().catch((error) =>
        console.error("Failed to clear notifications:", error),
      );

    dismiss();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") dismiss();
    });

    return () => subscription.remove();
  }, []);

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      {/* Back buttons show just the chevron — the label would otherwise be the
          previous screen's route name, like "(tabs)". */}
      <Stack screenOptions={{ headerBackButtonDisplayMode: "minimal" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="show/[id]" options={SHOW_PAGE_OPTIONS} />
        <Stack.Screen name="library-options" options={sheetOptions} />
        <Stack.Screen name="show-menu/[id]" options={sheetOptions} />
      </Stack>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
