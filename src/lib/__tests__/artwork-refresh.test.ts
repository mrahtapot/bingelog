import { beforeAll, expect, jest, test } from "@jest/globals";
import { addShow, setEpisodes, watch } from "../../../test/fixtures";
import { tvmazeShow } from "../../../test/tvmaze";
import { findTmdbId, getTmdbArtwork } from "../api/tmdb";
import { getShow, getUpdates } from "../api/tvmaze";
import { initializeDatabase } from "../database/db";
import { addShowToList, createList } from "../database/lists";
import { setPreference } from "../database/preferences";
import {
  getDefaultArtwork,
  getShowById,
  setCustomArtwork,
  setMarkedEnded,
} from "../database/trackedShow";
import { tmdbImageUrl } from "../images";
import { LAST_SYNC_KEY, syncIfDue } from "../sync/sync-library";

jest.mock("../api/tvmaze", () => ({
  getShow: jest.fn(),
  getUpdates: jest.fn(),
}));
jest.mock("../api/tmdb", () => ({
  findTmdbId: jest.fn(),
  getTmdbArtwork: jest.fn(),
}));

const HOUR = 3_600_000;
// The schedule's own bookkeeping, in user_preferences (see sync/artwork.ts).
const DAILY_KEY = "artwork_refreshed_daily_at";
/** A TMDB ID TMDB has dropped, though its lookup still gives it. */
const DROPPED_ID = 99;

const requested = new Set<number>();
jest.mocked(getUpdates).mockResolvedValue({});
jest.mocked(getShow).mockImplementation(async (id) => tvmazeShow(id));
jest.mocked(findTmdbId).mockResolvedValue(DROPPED_ID);
jest.mocked(getTmdbArtwork).mockImplementation(async (tmdbId) => {
  requested.add(tmdbId);
  if (tmdbId === DROPPED_ID) return null;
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

test("a dropped TMDB ID is asked about once, then TVmaze's artwork stands in", async () => {
  const dropped = addShow({ tmdb_id: DROPPED_ID });
  setPreference(DAILY_KEY, Date.now() - 25 * HOUR);
  await syncAnHourLater();

  const askedAbout = jest
    .mocked(getTmdbArtwork)
    .mock.calls.filter(([tmdbId]) => tmdbId === DROPPED_ID);
  expect(askedAbout).toHaveLength(1);
  expect(getDefaultArtwork(dropped).tmdb_id).toBeNull();
});
