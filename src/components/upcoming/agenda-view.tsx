import { ThemedText } from "@/src/components/themed-text";
import { UpcomingEpisodeRow } from "@/src/components/upcoming/episode-row";
import { useColors } from "@/src/hooks/use-colors";
import {
  formatDayDistance,
  formatDayLabel,
  type DaySection,
} from "@/src/lib/upcoming";
import { SectionList, StyleSheet, View } from "react-native";

/**
 * Every episode under a sticky day header. Nothing is hidden behind a tap, and
 * days with no episodes simply don't appear.
 */
export function AgendaView({ sections }: { sections: DaySection[] }) {
  const colors = useColors();

  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => `${item.show_id}-${item.id}`}
      // Episodes sharing a day read as one block; only the last row carries a
      // rule, to close the group off before the next day's header.
      renderItem={({ item, index, section }) => (
        <UpcomingEpisodeRow
          episode={item}
          divider={index === section.data.length - 1}
        />
      )}
      renderSectionHeader={({ section }) => {
        const distance = formatDayDistance(section.date);
        return (
          <View
            style={[styles.header, { backgroundColor: colors.background }]}
          >
            <ThemedText style={styles.headerLabel}>
              {formatDayLabel(section.date).toUpperCase()}
            </ThemedText>
            {distance && (
              <ThemedText style={[styles.headerMeta, { color: colors.icon }]}>
                {distance}
              </ThemedText>
            )}
          </View>
        );
      }}
      stickySectionHeadersEnabled
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
    />
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerLabel: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  headerMeta: {
    fontSize: 12,
  },
});
