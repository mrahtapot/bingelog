import { beforeAll, expect, jest, test } from "@jest/globals";
import { addShow, setEpisodes, watch } from "../../../test/fixtures";
import { getTmdbArtwork } from "../api/tmdb";
import { getUpdates } from "../api/tvmaze";
import { initializeDatabase } from "../database/db";
import { addShowToList, createList } from "../database/lists";
import { setPreference } from "../database/preferences";
import { LAST_SYNC_KEY, syncIfDue } from "../database/sync";
import {
  getDefaultArtwork,
  getShowById,
  setCustomArtwork,
  setMarkedEnded,
} from "../database/trackedShow";
import { tmdbImageUrl } from "../images";

jest.mock("../api/tvmaze", () => ({ getUpdates: jest.fn() }));
jest.mock("../api/tmdb", () => ({ getTmdbArtwork: jest.fn() }));

const HOUR = 3_600_000;
// The schedule's own bookkeeping, in user_preferences (see sync.ts).
const DAILY_KEY = "artwork_refreshed_daily_at";

const requested = new Set<number>();
jest.mocked(getUpdates).mockResolvedValue({});
jest.mocked(getTmdbArtwork).mockImplementation(async (tmdbId) => {
  requested.add(tmdbId);
  return { poster_path: `/${tmdbId}-new.jpg`, backdrop_path: null };
});

/** A sync an hour after the last; returns the TMDB IDs it asked about. */
async function syncAnHourLater() {
  requested.clear();
  setPreference(LAST_SYNC_KEY, Date.now() - 2 * HOUR);
  await syncIfDue();
  return [...requested].sort((a, b) => a - b);
}

let shows: Record<string, number>;

beforeAll(() => {
  initializeDatabase();
  shows = {
    watching: addShow({ tmdb_id: 1 }),
    ended: addShow({ tmdb_id: 2, status: "Ended" }),
    listOnly: addShow({ tmdb_id: 3 }, "not_tracking"),
    historyOnly: addShow({ tmdb_id: 4 }, "not_tracking"),
    markedEnded: addShow({ tmdb_id: 5 }),
    customPoster: addShow({ tmdb_id: 6, poster_url: "old.jpg" }),
  };
  addShowToList(createList("Someday", null), shows.listOnly);
  const [episode] = setEpisodes(shows.historyOnly, [
    { season: 1, episode: 1, airsAt: null },
  ]);
  watch(episode);
  setMarkedEnded(shows.markedEnded, true);
  setCustomArtwork(shows.customPoster, "poster", "mine.jpg");
});

test("the first sync of the day and week checks every show kept", async () => {
  expect(await syncAnHourLater()).toEqual([1, 2, 3, 5, 6]);
});

test("later the same day, only library shows that haven't ended", async () => {
  // TVmaze's status decides, not the user's mark: show 5 is still checked.
  expect(await syncAnHourLater()).toEqual([1, 5, 6]);
});

test("a day on, list-only shows again too", async () => {
  setPreference(DAILY_KEY, Date.now() - 25 * HOUR);
  expect(await syncAnHourLater()).toEqual([1, 3, 5, 6]);
});

test("new default artwork is stored; the user's own pick stays", () => {
  expect(getDefaultArtwork(shows.customPoster).poster_url).toBe(
    tmdbImageUrl("/6-new.jpg"),
  );
  expect(getShowById(shows.customPoster).poster_url).toBe("mine.jpg");
});

test("past a hundred unended shows, they're checked daily instead", async () => {
  for (let i = 0; i < 100; i++) addShow({ tmdb_id: 1000 + i });
  expect(await syncAnHourLater()).toEqual([]);

  setPreference(DAILY_KEY, Date.now() - 25 * HOUR);
  expect(await syncAnHourLater()).toHaveLength(104);
});
