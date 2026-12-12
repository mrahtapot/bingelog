import type { NativeStackHeaderItemMenu } from "@react-navigation/native-stack";
import { Link } from "expo-router";
import type { ReactElement } from "react";
import { type IconName, sfSymbol } from "./icon";

/**
 * A native iOS menu, described once and shown either as a long-press context
 * menu (linkMenuItems) or from a header button (toHeaderMenu). Android has
 * neither, so screens show the ⋯ sheet there instead.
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

/**
 * The items of a `Link.Menu`, for a long-press context menu. A plain function,
 * not a component: `Link.Menu` keeps only children that are themselves
 * `Link.Menu` or `Link.MenuAction`, so a wrapping component would empty it.
 */
export function linkMenuItems(items: MenuItem[]): ReactElement[] {
  return items.map((item) =>
    isGroup(item) ? (
      <Link.Menu
        key={item.label}
        title={item.inline ? "" : item.label}
        icon={item.icon && sfSymbol(item.icon)}
        inline={item.inline}
      >
        {linkMenuItems(item.items)}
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

type HeaderMenu = NativeStackHeaderItemMenu["menu"];

/**
 * The same menu for a header button (`unstable_headerRightItems`). Header
 * menus are single-choice by default, which checkmarks whatever was tapped;
 * these are actions, so each level is `multiselectable`, and only items
 * marked `selected` show a checkmark.
 */
export function toHeaderMenu(items: MenuItem[]): HeaderMenu {
  return { multiselectable: true, items: toHeaderMenuItems(items) };
}

function toHeaderMenuItems(items: MenuItem[]): HeaderMenu["items"] {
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
          multiselectable: true,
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
