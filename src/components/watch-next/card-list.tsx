import { FlatList, StyleSheet, View, type ListRenderItem } from "react-native";
import { ThemedText } from "../themed-text";

interface CardListProps<T> {
  data: T[];
  keyExtractor: (item: T) => string;
  renderItem: ListRenderItem<T>;
  emptyText: string;
}

export function CardList<T>({
  data,
  keyExtractor,
  renderItem,
  emptyText,
}: CardListProps<T>) {
  return (
    <FlatList
      data={data}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      ListEmptyComponent={
        <View style={styles.center}>
          <ThemedText style={styles.emptyText}>{emptyText}</ThemedText>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  list: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  emptyText: {
    opacity: 0.6,
  },
});
