import type { TrackedShow } from "@/src/lib/database/trackedShow";
import {
  nativeMenuHost,
  openShowSheet,
  showMenuItems,
} from "./show-menu/show-menu-items";
import { Link, router } from "expo-router";
import type { ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { linkMenuItems, type MenuItem } from "./native-menu";

/**
 * A show's poster or row: tapping opens the show. Long-pressing opens its
 * actions — the native context menu on iOS, the ⋯ sheet on Android, which
 * has no such menu.
 */
export function ShowLink({
  show,
  onChange,
  menu,
  onAndroidLongPress,
  style,
  children,
}: {
  show: TrackedShow;
  /** After a menu action that changes the show, so the screen can refresh. */
  onChange: () => void;
  /** iOS menu items, instead of the show's usual actions. */
  menu?: MenuItem[];
  /** Android long-press, instead of opening the ⋯ sheet. */
  onAndroidLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const href = {
    pathname: "/show/[id]",
    params: { id: show.tvmaze_id },
  } as const;

  if (Platform.OS !== "ios") {
    return (
      <Pressable
        style={style}
        onPress={() => router.push(href)}
        onLongPress={
          onAndroidLongPress ?? (() => openShowSheet(show.tvmaze_id, show.name))
        }
      >
        {children}
      </Pressable>
    );
  }

  // Link renders its menu as a sibling of the trigger, which a row or grid
  // would space out like another item — so the pair is wrapped in one view
  // that takes the size, and the trigger fills it. Link's asChild also only
  // takes a single style object, not an array.
  const flat = StyleSheet.flatten(style) ?? {};
  const triggerStyle = {
    ...flat,
    ...(flat.width != null && { width: "100%" as const }),
    ...(flat.height != null && { height: "100%" as const }),
  };

  return (
    <View style={{ width: flat.width, height: flat.height }}>
      <Link href={href} asChild>
        <Link.Trigger>
          <Pressable style={triggerStyle}>{children}</Pressable>
        </Link.Trigger>
        <Link.Menu>
          {linkMenuItems(
            menu ??
              showMenuItems(
                show,
                nativeMenuHost(show.tvmaze_id, show.name, onChange),
              ),
          )}
        </Link.Menu>
      </Link>
    </View>
  );
}
