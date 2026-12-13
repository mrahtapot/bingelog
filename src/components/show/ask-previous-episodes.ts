import { getShowById, setMarkPrevious } from "@/src/lib/database/trackedShow";
import { Alert, Platform } from "react-native";

/**
 * Marks with or without the unwatched episodes before, asking which unless
 * the show has a remembered answer — which the question offers to save.
 * Android alerts take at most three buttons, so remembering is one step on.
 */
export function askAboutPreviousEpisodes({
  showId,
  count,
  before,
  markWith,
  markWithout,
}: {
  showId: number;
  count: number;
  before: string;
  markWith: () => void;
  markWithout: () => void;
}) {
  const remembered = getShowById(showId).mark_previous;
  if (remembered === "always") return markWith();
  if (remembered === "never") return markWithout();

  const always = () => {
    setMarkPrevious(showId, "always");
    markWith();
  };
  const never = () => {
    setMarkPrevious(showId, "never");
    markWithout();
  };

  const title = "Mark previous episodes?";
  const message = `You have ${count} unwatched episode${count > 1 ? "s" : ""} before ${before}. Mark them as watched too?`;

  if (Platform.OS === "android") {
    Alert.alert(title, message, [
      {
        text: "Remember…",
        onPress: () =>
          Alert.alert("For this show", "Every time, from now on:", [
            { text: "Cancel", style: "cancel" },
            { text: "Never Mark", onPress: never },
            { text: "Always Mark", onPress: always },
          ]),
      },
      { text: "No", onPress: markWithout },
      { text: "Yes", onPress: markWith },
    ]);
    return;
  }

  Alert.alert(title, message, [
    { text: "Yes", onPress: markWith },
    { text: "No", onPress: markWithout },
    { text: "Always for This Show", onPress: always },
    { text: "Never for This Show", onPress: never },
  ]);
}
