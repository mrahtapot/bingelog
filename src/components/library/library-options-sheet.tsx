import { useColors } from "@/src/hooks/use-colors";
import {
  useLibraryPreferences,
  type LibraryView,
  type ShowCategory,
  type SortOrder,
} from "@/src/hooks/use-library-preferences";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  type ColorValue,
  PanResponder,
  Pressable,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { Icon, type IconName } from "../icon";
import { ThemedText } from "../themed-text";
import { ThemedView } from "../themed-view";

export const CATEGORY_LABELS: Record<ShowCategory, string> = {
  favorite: "Favorites",
  watching: "Watching",
  "up-to-date-renewed": "Up-To-Date (Renewed)",
  "up-to-date-pending": "Up-To-Date (Pending)",
  later: "Later",
  finished: "Finished",
  stopped: "Stopped",
  casual: "Casual",
};

const VIEW_OPTIONS: {
  value: LibraryView;
  label: string;
  icon: IconName;
}[] = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "list", label: "List", icon: "list" },
];

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "alphabetical", label: "Alphabetical" },
  { value: "last-watched", label: "Last Watched" },
  { value: "first-watched", label: "First Watched" },
];

const SECTION_ROW_HEIGHT = 48;

type SectionListProps = {
  order: ShowCategory[];
  filters: Record<ShowCategory, boolean>;
  /** Order only shows when grouping by status, so it's only editable then. */
  reorderable: boolean;
  iconColor: ColorValue;
  /** Behind a dragged row, so the rows it passes over don't show through. */
  rowBackground: ColorValue;
  onReorder: (order: ShowCategory[]) => void;
  onToggle: (category: ShowCategory) => void;
};

/** Each section with a show/hide switch and, when grouping, a drag handle. */
function SectionList({
  order,
  filters,
  reorderable,
  iconColor,
  rowBackground,
  onReorder,
  onToggle,
}: SectionListProps) {
  const [workingOrder, setWorkingOrder] = useState(order);
  const [draggingCategory, setDraggingCategory] = useState<ShowCategory | null>(
    null,
  );
  const workingOrderRef = useRef(workingOrder);
  const dragY = useRef(new Animated.Value(0)).current;
  const grantIndexRef = useRef(0);
  const panResponders = useRef(
    new Map<ShowCategory, ReturnType<typeof PanResponder.create>>(),
  );
  // Read inside the cached responders, which would otherwise keep the first
  // render's callbacks.
  const callbacksRef = useRef({ order, onReorder });
  callbacksRef.current = { order, onReorder };

  useEffect(() => {
    if (!draggingCategory) {
      setWorkingOrder(order);
      workingOrderRef.current = order;
    }
  }, [order, draggingCategory]);

  const getPanResponder = (category: ShowCategory) => {
    const existing = panResponders.current.get(category);
    if (existing) return existing;

    const endDrag = () => {
      setDraggingCategory(null);
      dragY.setValue(0);
    };

    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        grantIndexRef.current = workingOrderRef.current.indexOf(category);
        dragY.setValue(0);
        setDraggingCategory(category);
      },
      onPanResponderMove: (_, gesture) => {
        dragY.setValue(gesture.dy);
        const top = grantIndexRef.current * SECTION_ROW_HEIGHT + gesture.dy;
        const targetIndex = Math.min(
          Math.max(Math.round(top / SECTION_ROW_HEIGHT), 0),
          workingOrderRef.current.length - 1,
        );
        const currentIndex = workingOrderRef.current.indexOf(category);
        if (targetIndex !== currentIndex) {
          const next = [...workingOrderRef.current];
          next.splice(currentIndex, 1);
          next.splice(targetIndex, 0, category);
          workingOrderRef.current = next;
          setWorkingOrder(next);
        }
      },
      onPanResponderRelease: () => {
        endDrag();
        callbacksRef.current.onReorder(workingOrderRef.current);
      },
      onPanResponderTerminate: () => {
        endDrag();
        setWorkingOrder(callbacksRef.current.order);
        workingOrderRef.current = callbacksRef.current.order;
      },
    });

    panResponders.current.set(category, responder);
    return responder;
  };

  return (
    <View style={{ height: workingOrder.length * SECTION_ROW_HEIGHT }}>
      {workingOrder.map((category, index) => {
        const isDragging = category === draggingCategory;
        const top = isDragging
          ? Animated.add(grantIndexRef.current * SECTION_ROW_HEIGHT, dragY)
          : index * SECTION_ROW_HEIGHT;

        return (
          <Animated.View
            key={category}
            style={[
              styles.sectionRow,
              {
                top,
                zIndex: isDragging ? 1 : 0,
                shadowOpacity: isDragging ? 0.2 : 0,
                backgroundColor: rowBackground,
              },
            ]}
          >
            <ThemedText style={styles.sectionLabel} numberOfLines={1}>
              {CATEGORY_LABELS[category]}
            </ThemedText>
            <Switch
              value={filters[category]}
              onValueChange={() => onToggle(category)}
            />
            {reorderable && (
              <View
                {...getPanResponder(category).panHandlers}
                style={styles.dragHandle}
                hitSlop={8}
              >
                <Icon name="drag" size={22} color={iconColor} />
              </View>
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

/**
 * The Library's view, sort and grouping options — the content of the
 * /library-options sheet. Customizing the sections opens within it.
 */
export function LibraryOptions() {
  const colors = useColors();
  const [preferences, onChange] = useLibraryPreferences();
  const [showSections, setShowSections] = useState(false);

  const checkmark = (selected: boolean) =>
    selected && <Icon name="check" size={18} color={colors.tint} />;

  return (
    <ThemedView style={styles.sheet}>
      {showSections ? (
        <>
          <Pressable
            style={styles.titleRow}
            onPress={() => setShowSections(false)}
            hitSlop={8}
          >
            <Icon name="chevronLeft" size={18} color={colors.tint} />
            <ThemedText style={styles.title}>Sections</ThemedText>
          </Pressable>
          {!preferences.grouped && (
            <ThemedText style={[styles.note, { color: colors.icon }]}>
              Turn on Group by Status to reorder sections.
            </ThemedText>
          )}
          <SectionList
            order={preferences.categoryOrder}
            filters={preferences.filters}
            reorderable={preferences.grouped}
            iconColor={colors.icon}
            rowBackground={colors.background}
            onReorder={(categoryOrder) =>
              onChange({ ...preferences, categoryOrder })
            }
            onToggle={(category) =>
              onChange({
                ...preferences,
                filters: {
                  ...preferences.filters,
                  [category]: !preferences.filters[category],
                },
              })
            }
          />
        </>
      ) : (
        <>
          <ThemedText style={[styles.groupLabel, { color: colors.icon }]}>
            VIEW
          </ThemedText>
          {VIEW_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              style={styles.row}
              onPress={() => onChange({ ...preferences, view: option.value })}
            >
              <Icon name={option.icon} size={20} color={colors.text} />
              <ThemedText style={styles.rowLabel}>{option.label}</ThemedText>
              {checkmark(preferences.view === option.value)}
            </Pressable>
          ))}

          <ThemedText style={[styles.groupLabel, { color: colors.icon }]}>
            SORT
          </ThemedText>
          {SORT_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              style={styles.row}
              onPress={() => onChange({ ...preferences, sort: option.value })}
            >
              <ThemedText style={styles.rowLabel}>{option.label}</ThemedText>
              {checkmark(preferences.sort === option.value)}
            </Pressable>
          ))}

          <View style={[styles.divider, { borderColor: colors.separator }]} />

          <View style={styles.row}>
            <ThemedText style={styles.rowLabel}>Group by Status</ThemedText>
            <Switch
              value={preferences.grouped}
              onValueChange={(grouped) => onChange({ ...preferences, grouped })}
            />
          </View>
          <Pressable style={styles.row} onPress={() => setShowSections(true)}>
            <ThemedText style={styles.rowLabel}>Customize Sections…</ThemedText>
            <Icon name="chevronRight" size={14} color={colors.icon} />
          </Pressable>
        </>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  // Sized by its content: the sheet fits itself to it.
  sheet: {
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  title: { fontSize: 17, fontWeight: "700" },
  note: { fontSize: 13, marginBottom: 8 },
  groupLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    marginTop: 8,
    marginBottom: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 44,
  },
  rowLabel: { flex: 1, fontSize: 16 },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginVertical: 8,
  },
  sectionRow: {
    position: "absolute",
    left: 0,
    right: 0,
    height: SECTION_ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  sectionLabel: { flex: 1, fontSize: 16 },
  dragHandle: { paddingLeft: 4, paddingVertical: 10 },
});
