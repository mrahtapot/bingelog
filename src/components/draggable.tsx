import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  GestureResponderEvent,
  PanResponder,
  PanResponderGestureState,
  PanResponderInstance,
  StyleSheet,
  View,
} from "react-native";
import { Icon } from "./icon";

interface DraggableItem {
  id: number;
}

interface DraggableProps<T extends DraggableItem> {
  items: T[];
  columns: number;
  itemWidth: number;
  itemHeight: number;
  gap: number;
  onReorder: (orderedIds: number[]) => void;
  renderItem: (item: T) => React.ReactNode;
  handleColor?: string;
  /**
   * When a drag starts and ends — the scroll view around the grid should stop
   * scrolling meanwhile, or a vertical drag turns into a scroll.
   */
  onDragActiveChange?: (active: boolean) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * A reorderable grid or list — Library's favorites, a list's shows. Dragging
 * is initiated from a small handle overlaid on each item (rather than the
 * item itself) so taps and long-presses on the poster still work normally.
 * The handle is beside the item, not inside it: a long-press menu on the item
 * would otherwise cancel the drag when iOS gets ready to open it.
 */
export function Draggable<T extends DraggableItem>({
  items,
  columns,
  itemWidth,
  itemHeight,
  gap,
  onReorder,
  renderItem,
  handleColor = "#fff",
  onDragActiveChange,
}: DraggableProps<T>) {
  const [order, setOrder] = useState<number[]>(() => items.map((i) => i.id));
  const orderRef = useRef(order);
  orderRef.current = order;

  // Layout/callback values read inside PanResponder handlers via ref, so the
  // handlers (and the PanResponder instances themselves) never need to be
  // recreated when these change or when a re-render happens mid-gesture.
  const layoutRef = useRef({ columns, itemWidth, itemHeight, gap });
  layoutRef.current = { columns, itemWidth, itemHeight, gap };
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const onDragActiveChangeRef = useRef(onDragActiveChange);
  onDragActiveChangeRef.current = onDragActiveChange;

  // Keep order in sync when the underlying items change (e.g. a show is
  // favorited or unfavorited elsewhere), preserving the relative order of
  // existing ids and appending new ones at the end.
  useEffect(() => {
    const incomingIds = items.map((i) => i.id);
    setOrder((prev) => {
      const kept = prev.filter((id) => incomingIds.includes(id));
      const added = incomingIds.filter((id) => !kept.includes(id));
      const next = [...kept, ...added];
      if (
        next.length === prev.length &&
        next.every((id, i) => id === prev[i])
      ) {
        return prev;
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((i) => i.id).join(",")]);

  const itemsById = useMemo(() => {
    const map = new Map<number, T>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const slotFor = (index: number) => {
    const {
      columns: cols,
      itemWidth: w,
      itemHeight: h,
      gap: g,
    } = layoutRef.current;
    return {
      x: (index % cols) * (w + g),
      y: Math.floor(index / cols) * (h + g),
    };
  };

  const basePositions = useRef(new Map<number, Animated.ValueXY>()).current;
  const dragPositions = useRef(new Map<number, Animated.ValueXY>()).current;
  const scales = useRef(new Map<number, Animated.Value>()).current;
  const panResponders = useRef(new Map<number, PanResponderInstance>()).current;
  const dragStartIndex = useRef<number | null>(null);

  const getBasePosition = (id: number, index: number) => {
    let value = basePositions.get(id);
    if (!value) {
      value = new Animated.ValueXY(slotFor(index));
      basePositions.set(id, value);
    }
    return value;
  };
  const getDragPosition = (id: number) => {
    let value = dragPositions.get(id);
    if (!value) {
      value = new Animated.ValueXY({ x: 0, y: 0 });
      dragPositions.set(id, value);
    }
    return value;
  };
  const getScale = (id: number) => {
    let value = scales.get(id);
    if (!value) {
      value = new Animated.Value(1);
      scales.set(id, value);
    }
    return value;
  };

  const [activeDragId, setActiveDragId] = useState<number | null>(null);

  const settleDrag = (draggedId: number) => {
    const startIndex = dragStartIndex.current ?? 0;
    const finalIndex = orderRef.current.indexOf(draggedId);
    const origin = slotFor(startIndex);
    const target = slotFor(finalIndex);
    const requiredDrag = {
      x: target.x - origin.x,
      y: target.y - origin.y,
    };
    dragStartIndex.current = null;
    setActiveDragId(null);
    onDragActiveChangeRef.current?.(false);
    Animated.parallel([
      Animated.spring(getDragPosition(draggedId), {
        toValue: requiredDrag,
        useNativeDriver: false,
        friction: 8,
      }),
      Animated.spring(getScale(draggedId), {
        toValue: 1,
        useNativeDriver: false,
        friction: 6,
      }),
    ]).start(() => {
      getBasePosition(draggedId, finalIndex).setValue(target);
      getDragPosition(draggedId).setValue({ x: 0, y: 0 });
    });
    // Only the dragged item ever moves, so back in its own slot means the
    // order is as it was — a tap, or a drag that changed its mind.
    if (finalIndex !== startIndex) onReorderRef.current(orderRef.current);
  };

  // Created once per item id and cached, so an in-flight gesture is never
  // handed off to a brand-new PanResponder instance (which would reset its
  // internal touch/gesture tracking and cause the drag to visually glitch
  // back to the start whenever a re-render happened mid-drag, e.g. from the
  // setOrder call below).
  const getPanResponder = (id: number) => {
    let responder = panResponders.get(id);
    if (responder) return responder;

    responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Once dragging, keep the touch — the scroll view around the grid asks
      // for it as soon as the finger moves vertically.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragStartIndex.current = orderRef.current.indexOf(id);
        setActiveDragId(id);
        onDragActiveChangeRef.current?.(true);
        getDragPosition(id).setValue({ x: 0, y: 0 });
        Animated.spring(getScale(id), {
          toValue: 1.08,
          useNativeDriver: false,
          friction: 6,
        }).start();
      },
      onPanResponderMove: (
        _evt: GestureResponderEvent,
        gesture: PanResponderGestureState,
      ) => {
        getDragPosition(id).setValue({ x: gesture.dx, y: gesture.dy });

        const startIndex = dragStartIndex.current;
        if (startIndex === null) return;
        const {
          columns: cols,
          itemWidth: w,
          itemHeight: h,
          gap: g,
        } = layoutRef.current;
        const cellWidth = w + g;
        const cellHeight = h + g;
        const origin = slotFor(startIndex);
        const centerX = origin.x + gesture.dx + w / 2;
        const centerY = origin.y + gesture.dy + h / 2;
        const col = clamp(Math.floor(centerX / cellWidth), 0, cols - 1);
        const row = Math.max(0, Math.floor(centerY / cellHeight));
        const targetIndex = clamp(
          row * cols + col,
          0,
          orderRef.current.length - 1,
        );
        const currentIndex = orderRef.current.indexOf(id);
        if (targetIndex !== currentIndex) {
          setOrder((prev) => {
            const next = [...prev];
            const [moved] = next.splice(currentIndex, 1);
            next.splice(targetIndex, 0, moved);
            return next;
          });
        }
      },
      onPanResponderRelease: () => settleDrag(id),
      onPanResponderTerminate: () => settleDrag(id),
    });
    panResponders.set(id, responder);
    return responder;
  };

  // Animate every non-dragged item to its current slot whenever order changes.
  useEffect(() => {
    order.forEach((id, index) => {
      if (id === activeDragId) return;
      Animated.spring(getBasePosition(id, index), {
        toValue: slotFor(index),
        useNativeDriver: false,
        friction: 8,
        tension: 60,
      }).start();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, columns]);

  const cellHeight = itemHeight + gap;
  const rows = Math.max(1, Math.ceil(order.length / columns));
  const containerHeight = rows * cellHeight - gap;

  return (
    <View style={{ height: containerHeight }}>
      {order.map((id, index) => {
        const item = itemsById.get(id);
        if (!item) return null;

        const basePosition = getBasePosition(id, index);
        const dragPosition = getDragPosition(id);
        const scale = getScale(id);
        const panResponder = getPanResponder(id);

        return (
          <Animated.View
            key={id}
            style={[
              styles.itemWrapper,
              {
                width: itemWidth,
                height: itemHeight,
                transform: [
                  { translateX: Animated.add(basePosition.x, dragPosition.x) },
                  { translateY: Animated.add(basePosition.y, dragPosition.y) },
                  { scale },
                ],
                zIndex: activeDragId === id ? 10 : 1,
                elevation: activeDragId === id ? 8 : 0,
                shadowOpacity: activeDragId === id ? 0.3 : 0,
              },
            ]}
          >
            {renderItem(item)}
            <View
              {...panResponder.panHandlers}
              style={styles.handle}
              hitSlop={8}
            >
              <Icon name="drag" size={14} color={handleColor} />
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  itemWrapper: {
    position: "absolute",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  handle: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2,
  },
});
