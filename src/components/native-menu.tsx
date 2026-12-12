import type { NativeStackHeaderItemMenu } from "@react-navigation/native-stack";
import { Link } from "expo-router";
import { type IconName, sfSymbol } from "./icon";

/**
 * A native iOS menu, described once and shown either as a long-press context
 * menu (LinkMenuContent) or from a header button (toHeaderMenuItems).
 * Android has neither, so screens show the ⋯ sheet there instead.
 */
export type MenuItem = MenuAction | MenuGroup;

export type MenuAction = {
  label: string;
  /** A second line under the label. */
  subtitle?: string;
  icon?: IconName;
  onPress: () => void;
  destructive?: boolean;
  /** Shown with a checkmark, e.g. the current status. */
  selected?: boolean;
};

export type MenuGroup = {
  label: string;
  icon?: IconName;
  /** A section of the menu rather than a submenu. */
  inline?: boolean;
  items: MenuItem[];
};

const isGroup = (item: MenuItem): item is MenuGroup => "items" in item;

/** The items of a `Link.Menu`, for a long-press context menu. */
export function LinkMenuContent({ items }: { items: MenuItem[] }) {
  return items.map((item) =>
    isGroup(item) ? (
      <Link.Menu
        key={item.label}
        title={item.inline ? "" : item.label}
        icon={item.icon && sfSymbol(item.icon)}
        inline={item.inline}
      >
        <LinkMenuContent items={item.items} />
      </Link.Menu>
    ) : (
      <Link.MenuAction
        key={item.label}
        subtitle={item.subtitle}
        icon={item.icon && sfSymbol(item.icon)}
        onPress={item.onPress}
        destructive={item.destructive}
        isOn={item.selected}
      >
        {item.label}
      </Link.MenuAction>
    ),
  );
}

type HeaderMenuItems = NativeStackHeaderItemMenu["menu"]["items"];

/** The same menu for a header button (`unstable_headerRightItems`). */
export function toHeaderMenuItems(items: MenuItem[]): HeaderMenuItems {
  return items.map((item) => {
    const icon = item.icon && {
      type: "sfSymbol" as const,
      name: sfSymbol(item.icon),
    };
    return isGroup(item)
      ? {
          type: "submenu",
          label: item.inline ? "" : item.label,
          icon,
          inline: item.inline,
          items: toHeaderMenuItems(item.items),
        }
      : {
          type: "action",
          label: item.label,
          description: item.subtitle,
          icon,
          onPress: item.onPress,
          destructive: item.destructive,
          state: item.selected ? "on" : undefined,
        };
  });
}
