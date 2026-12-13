import { useColors } from "@/src/hooks/use-colors";
import type { LibraryShow } from "@/src/lib/library";
import type { LibraryView } from "@/src/lib/library-preferences";
import { StyleSheet, View } from "react-native";
import { Draggable } from "../draggable";
import { ShowLink } from "../show-link";
import { ListDetails, ListPoster } from "./library-list-row";
import { LibraryPoster } from "./library-poster";

export const FAVORITES_CARD_PADDING = 12;

const LIST_ROW_HEIGHT = 96;

/**
 * The favourites, on a card of their own and in the order the user drags
 * them into: four posters to a row in the grid, one show per row in the
 * list. The card's top is the group's header (LibrarySectionHeader).
 */
export function FavoritesCard({
  shows,
  view,
  width,
  onReorder,
  onDragActiveChange,
  onChange,
}: {
  shows: LibraryShow[];
  view: LibraryView;
  /** The card's outer width. */
  width: number;
  onReorder: (orderedIds: number[]) => void;
  onDragActiveChange: (active: boolean) => void;
  /** After a menu action changes a show. */
  onChange: () => void;
}) {
  const colors = useColors();
  const inner = width - FAVORITES_CARD_PADDING * 2;
  const posterWidth = (inner - 24) / 4;
  const grid = view === "grid";

  return (
    <View style={[styles.body, { backgroundColor: colors.card }]}>
      <Draggable
        items={shows}
        columns={grid ? 4 : 1}
        itemWidth={grid ? posterWidth : inner}
        itemHeight={grid ? posterWidth * 1.5 : LIST_ROW_HEIGHT}
        gap={8}
        onReorder={onReorder}
        onDragActiveChange={onDragActiveChange}
        renderItem={(show, handle) => (
          <ShowLink
            show={show}
            onChange={onChange}
            style={grid ? styles.gridItem : styles.listRow}
          >
            {grid ? (
              <LibraryPoster show={show} width={posterWidth} />
            ) : (
              <>
                <ListPoster show={show} />
                <View style={styles.listInfo}>
                  <ListDetails show={show} />
                </View>
              </>
            )}
            {handle}
          </ShowLink>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: FAVORITES_CARD_PADDING,
    paddingBottom: FAVORITES_CARD_PADDING,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  gridItem: {
    width: "100%",
    height: "100%",
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    width: "100%",
    height: "100%",
  },
  listInfo: {
    flex: 1,
  },
});
