import { NativeTabs } from "expo-router/unstable-native-tabs";
import React from "react";
import { Platform } from "react-native";

import { useColors } from "@/src/hooks/use-colors";
import { hasLiquidGlass } from "@/src/lib/platform";

/**
 * Before iOS 26, the tab bar's scroll-edge appearance is built with no
 * background and no blur, so list content shows straight through it. iOS 26's
 * liquid glass bar brings its own background and Android's is already opaque,
 * so only the older iOS bar needs an explicit material.
 */
const needsOpaqueTabBar = Platform.OS === "ios" && !hasLiquidGlass;

export default function TabLayout() {
  const colors = useColors();

  return (
    <NativeTabs
      tintColor={colors.tint}
      disableTransparentOnScrollEdge={needsOpaqueTabBar}
      blurEffect={needsOpaqueTabBar ? "systemChromeMaterial" : undefined}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Watch Next</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "play.tv", selected: "play.tv.fill" }}
          md="smart_display"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="upcoming">
        <NativeTabs.Trigger.Label>Upcoming</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_today" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search" role="search">
        <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="lists">
        <NativeTabs.Trigger.Label>Lists</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{
            default: "list.bullet.rectangle",
            selected: "list.bullet.rectangle.fill",
          }}
          md="format_list_bulleted"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library">
        <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "square.grid.2x2", selected: "square.grid.2x2.fill" }}
          md="grid_view"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
