import { type AndroidSymbol, type SFSymbol, SymbolView } from "expo-symbols";
import type { ColorValue, StyleProp, ViewStyle } from "react-native";

/**
 * Every icon in the app by what it means: an SF Symbol on iOS, a Material
 * Symbol on Android. Native menus use the same names (see sfSymbol).
 */
const ICONS = {
  add: { ios: "plus", android: "add" },
  addCircle: { ios: "plus.circle", android: "add_circle_outline" },
  addCircleFill: { ios: "plus.circle.fill", android: "add_circle" },
  addToList: { ios: "text.badge.plus", android: "playlist_add" },
  casual: { ios: "cup.and.saucer", android: "local_cafe" },
  check: { ios: "checkmark", android: "check" },
  checkCircle: { ios: "checkmark.circle.fill", android: "check_circle" },
  chevronDown: { ios: "chevron.down", android: "expand_more" },
  chevronLeft: { ios: "chevron.left", android: "arrow_back" },
  chevronRight: { ios: "chevron.right", android: "chevron_right" },
  circle: { ios: "circle", android: "radio_button_unchecked" },
  continue: { ios: "play.circle", android: "play_circle" },
  delete: { ios: "trash", android: "delete" },
  drag: { ios: "line.3.horizontal", android: "drag_handle" },
  edit: { ios: "pencil", android: "edit" },
  export: { ios: "square.and.arrow.up", android: "share" },
  favorite: { ios: "heart", android: "favorite_border" },
  favoriteFill: { ios: "heart.fill", android: "favorite" },
  flag: { ios: "flag", android: "flag" },
  grid: { ios: "square.grid.2x2", android: "grid_view" },
  header: { ios: "photo.on.rectangle", android: "panorama" },
  import: { ios: "square.and.arrow.down", android: "download" },
  later: { ios: "clock", android: "schedule" },
  list: { ios: "list.bullet", android: "view_list" },
  more: { ios: "ellipsis", android: "more_horiz" },
  notes: { ios: "square.and.pencil", android: "edit_note" },
  options: { ios: "slider.horizontal.3", android: "tune" },
  poster: { ios: "photo", android: "image" },
  remove: { ios: "minus.circle", android: "remove_circle_outline" },
  settings: { ios: "gearshape", android: "settings" },
  skip: { ios: "forward.end", android: "skip_next" },
  stop: { ios: "stop.circle", android: "stop_circle" },
  unflag: { ios: "flag.slash", android: "outlined_flag" },
} as const satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

/** The SF Symbol for an icon — for native iOS menus, which take only those. */
export function sfSymbol(name: IconName): SFSymbol {
  return ICONS[name].ios;
}

export function Icon({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SymbolView
      name={ICONS[name]}
      size={size}
      tintColor={color}
      style={[{ width: size, height: size }, style]}
    />
  );
}
