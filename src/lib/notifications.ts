import * as Notifications from "expo-notifications";
import { Alert, Platform } from "react-native";
import { dateFromKey } from "./airing";
import { getUpcomingEpisodes } from "./database/episodeCache";
import { getAllActiveShows } from "./database/trackedShow";
import { formatEpisodeCode } from "./format";
import { groupByDay, type UpcomingEpisode } from "./upcoming";

/** Local hour at which the daily digest fires. */
const NOTIFICATION_HOUR = 10;

/**
 * iOS keeps only the soonest 64 pending local notifications and silently drops
 * the rest, so we schedule at most that many and top up on every app open.
 */
const MAX_SCHEDULED = 64;

/** Show names listed by name before collapsing into "and N more". */
const MAX_NAMED_SHOWS = 3;

const ANDROID_CHANNEL_ID = "episode-releases";

/** The pieces of an episode the digest text needs. */
type NotifiableEpisode = {
  showName: string;
  seasonNumber: number;
  episodeNumber: number;
};

/**
 * "A", "A and B", "A, B and C", "A, B, C and 2 more" — capped at
 * `MAX_NAMED_SHOWS` so the body stays readable in a notification banner.
 */
function formatShowList(names: string[]): string {
  const listed = names.slice(0, MAX_NAMED_SHOWS);
  const remaining = names.length - listed.length;

  if (remaining > 0) return `${listed.join(", ")} and ${remaining} more`;
  if (listed.length === 1) return listed[0];
  return `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}`;
}

/**
 * The digest for a single day. Grouped by show, so a show dropping a whole
 * season counts once; a lone episode gets named outright.
 */
export function buildDayNotification(episodes: NotifiableEpisode[]): {
  title: string;
  body: string;
} {
  const names = [...new Set(episodes.map((episode) => episode.showName))];

  if (names.length === 1) {
    const [episode] = episodes;
    return episodes.length === 1
      ? {
          title: "New episode today",
          body: `${episode.showName} ${formatEpisodeCode(
            episode.seasonNumber,
            episode.episodeNumber,
          )} is out today`,
        }
      : {
          title: "New episodes today",
          body: `${episode.showName} has ${episodes.length} new episodes today`,
        };
  }

  return {
    title: "New episodes today",
    body: `${formatShowList(names)} have new episodes today`,
  };
}

/**
 * Keeps the digest from popping up while the app is open, where what's new is
 * already on screen. Without a handler, Expo shows it.
 */
export function hideNotificationsWhileOpen(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Clears already-delivered digests from the notification tray. Once you're in
 * the app you can see what's new, so leaving them piled up serves no purpose.
 */
export async function dismissDeliveredNotifications(): Promise<void> {
  await Notifications.dismissAllNotificationsAsync();
}

async function hasPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/**
 * Offers release notifications when there's first something to notify about:
 * right after the user tracks a show. A short note says what they are first,
 * since the system prompt can't. Once the user has answered the system prompt
 * either way this does nothing; "Not Now" asks again with the next show.
 */
export async function offerNotifications(): Promise<void> {
  try {
    const permission = await Notifications.getPermissionsAsync();
    // A denied permission can't be asked again; only Settings can change it.
    if (permission.granted || !permission.canAskAgain) return;

    const wanted = await new Promise<boolean>((resolve) =>
      Alert.alert(
        "Get Notified About New Episodes?",
        "On days the shows you're watching have new episodes, you'll get one notification in the morning listing them.",
        [
          { text: "Not Now", style: "cancel", onPress: () => resolve(false) },
          { text: "Turn On", onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );
    if (!wanted) return;

    if ((await Notifications.requestPermissionsAsync()).granted) {
      await refreshEpisodeNotifications();
    }
  } catch (error) {
    console.warn("Couldn't offer notifications:", error);
  }
}

function toNotifiable(episode: UpcomingEpisode): NotifiableEpisode {
  return {
    showName: episode.show.name,
    seasonNumber: episode.season_number,
    episodeNumber: episode.episode_number,
  };
}

/**
 * Rebuilds every pending release notification from the current cache.
 *
 * Each day's text is baked in at scheduling time, so the OS can deliver it
 * without the app running — no background execution, which iOS never
 * guarantees. Cheap enough to redo wholesale rather than diff. Never asks
 * for permission itself — see offerNotifications.
 */
export async function refreshEpisodeNotifications(): Promise<void> {
  if (!(await hasPermission())) return;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: "Episode releases",
      // The rule misses this export; TypeScript checks it's there.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  await Notifications.cancelAllScheduledNotificationsAsync();

  const shows = getAllActiveShows();
  const showsById = new Map(shows.map((show) => [show.id, show]));
  const episodes = getUpcomingEpisodes(
    shows.map((show) => show.id),
    { excludeWatched: true },
  ).map((episode) => ({ ...episode, show: showsById.get(episode.show_id)! }));

  const now = new Date();
  const days = groupByDay(episodes)
    .map((day) => {
      const fireAt = dateFromKey(day.date);
      fireAt.setHours(NOTIFICATION_HOUR, 0, 0, 0);
      return { ...day, fireAt };
    })
    // Today's slot may already have passed; there's no point scheduling it.
    // Episodes arrive air-date ascending, so this keeps the soonest 64.
    .filter((day) => day.fireAt > now)
    .slice(0, MAX_SCHEDULED);

  for (const day of days) {
    const { title, body } = buildDayNotification(day.data.map(toNotifiable));

    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: day.fireAt,
        channelId: ANDROID_CHANNEL_ID,
      },
    });
  }
}
