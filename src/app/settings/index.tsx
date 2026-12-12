import { GroupedRow, GroupedSection } from "@/src/components/grouped-list";
import { useColors } from "@/src/hooks/use-colors";
import { exportData, importData } from "@/src/lib/database/backup";
import {
  getIncludeSkipped,
  setIncludeSkipped,
} from "@/src/lib/database/preferences";
import * as DocumentPicker from "expo-document-picker";
import { Stack } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Switch } from "react-native";

export default function SettingsScreen() {
  const colors = useColors();
  const [includeSkipped, setIncludeSkippedState] = useState(getIncludeSkipped);
  const [busy, setBusy] = useState<"export" | "import" | null>(null);

  const toggleIncludeSkipped = (include: boolean) => {
    setIncludeSkipped(include);
    setIncludeSkippedState(include);
  };

  const handleExport = async () => {
    setBusy("export");
    try {
      await exportData();
    } catch (error) {
      Alert.alert(
        "Export failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;

    setBusy("import");
    try {
      await importData(result.assets[0].uri);
      Alert.alert("Import complete", "Your shows, watches and lists are in.");
    } catch (error) {
      Alert.alert(
        "Import failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(null);
    }
  };

  const handleImport = () =>
    Alert.alert(
      "Replace your data?",
      "Importing replaces all your shows, watches and lists with the ones in the file. Settings stay as they are.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Choose File", style: "destructive", onPress: runImport },
      ],
    );

  const spinner = (key: typeof busy) =>
    busy === key && <ActivityIndicator color={colors.icon} />;

  return (
    <ScrollView
      style={{ backgroundColor: colors.groupedBackground }}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: "Settings" }} />

      <GroupedSection
        title="Watch Next"
        footer="Suggests unwatched episodes you skipped past before continuing."
      >
        <GroupedRow
          icon="skip"
          label="Include Skipped Episodes"
          right={
            <Switch
              value={includeSkipped}
              onValueChange={toggleIncludeSkipped}
            />
          }
        />
      </GroupedSection>

      <GroupedSection
        title="Data"
        footer="An export holds your shows, watches and lists. Importing one replaces them; settings stay as they are."
      >
        <GroupedRow
          icon="export"
          label="Export Data"
          onPress={handleExport}
          disabled={busy !== null}
          right={spinner("export")}
        />
        <GroupedRow
          icon="import"
          label="Import Data"
          onPress={handleImport}
          disabled={busy !== null}
          right={spinner("import")}
        />
      </GroupedSection>
    </ScrollView>
  );
}
