import { beforeAll, describe, expect, test } from "@jest/globals";
import {
  addShow,
  day,
  hours,
  newId,
  setEpisodes,
  watch,
} from "../../../test/fixtures";
import { airedSql, hasAired } from "../airing";
import { db, initializeDatabase, schemaVersion } from "../database/db";
import {
  getAiredProgressByShow,
  getEpisodesForShow,
  getNextUnwatchedEpisode,
  getUpcomingEpisodes,
  upsertEpisodesBulk,
} from "../database/episodeCache";
import { MIGRATIONS } from "../database/migrations";
import { setPreference } from "../database/preferences";
import { addShowToList, createList } from "../database/lists";
import { getLibraryShows } from "../library";
import {
  clearSettledEndedMarks,
  getShowById,
  setMarkedEnded,
} from "../database/trackedShow";
import {
  addMultipleWatchEvents,
  getWatchEventsForShow,
  removeWatchEvent,
  updateWatchEventEpisodeNumbers,
} from "../database/watchEvent";
import {
  getLibraryPreferences,
  LIBRARY_PREFERENCES_KEY,
  setFavoriteOrder,
} from "../library-preferences";

beforeAll(() => initializeDatabase());

const showExists = (id: number) =>
  db.getFirstSync(`SELECT 1 FROM tracked_shows WHERE id = ?`, [id]) !== null;

const progressOf = (showId: number) =>
  getAiredProgressByShow().get(showId) ?? { airedCount: 0, watchedCount: 0 };

test("a new database runs every migration", () => {
  expect(schemaVersion(db as never)).toBe(MIGRATIONS.length);
});

describe("what has aired", () => {
  /** SQL's answer and JS's for one episode — they must always agree. */
  function aired(showId: number, airsAt: string | null) {
    const [tvmazeId] = setEpisodes(showId, [{ season: 1, episode: 1, airsAt }]);
    const row = db.getFirstSync<{ aired: number }>(
      `SELECT ${airedSql("ec")} AS aired FROM episode_cache ec
       WHERE tvmaze_id = ?`,
      [tvmazeId],
    )!;
    const js = hasAired(airsAt, getShowById(showId).status);
    expect(row.aired === 1).toBe(js);
    return js;
  }

  test("by date and by time, in SQL and JS alike", () => {
    const show = addShow();
    expect(aired(show, day(-1))).toBe(true);
    expect(aired(show, day(0))).toBe(true);
    expect(aired(show, day(1))).toBe(false);
    expect(aired(show, hours(-2))).toBe(true);
    expect(aired(show, hours(2))).toBe(false);
  });

  test("an undated episode only once the show has ended", () => {
    expect(aired(addShow({ status: "Running" }), null)).toBe(false);
    expect(aired(addShow({ status: "Ended" }), null)).toBe(true);
  });

  test("an undated episode once the user marks the show ended", () => {
    const show = addShow({ status: "Running" });
    setMarkedEnded(show, true);
    expect(aired(show, null)).toBe(true);
  });
});

describe("watched episodes", () => {
  test("stay watched when TVmaze renumbers them", () => {
    const show = addShow();
    const [first, second] = setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(-10) },
      { season: 1, episode: 2, airsAt: day(-3) },
    ]);
    watch(second);

    // A new episode is slotted in first: the watched one is now S1E3.
    setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(-12) },
      { season: 1, episode: 2, airsAt: day(-10), tvmazeId: first },
      { season: 1, episode: 3, airsAt: day(-3), tvmazeId: second },
    ]);
    updateWatchEventEpisodeNumbers(show);

    expect(progressOf(show)).toEqual({ airedCount: 3, watchedCount: 1 });
    expect(getWatchEventsForShow(show)[0]).toMatchObject({
      season_number: 1,
      episode_number: 3,
    });
    // The unwatched ones before it are skipped, so Watch Next goes on after.
    expect(getNextUnwatchedEpisode(show)).toBeNull();
    expect(
      getNextUnwatchedEpisode(show, { includeSkipped: true }),
    ).toMatchObject({ episode_number: 1, unwatched_count: 2 });
  });

  test("don't pass to a new episode that takes the watched one's number", () => {
    const show = addShow();
    const [replaced] = setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(-5) },
    ]);
    watch(replaced);

    // TVmaze replaces the episode: same number, new ID.
    setEpisodes(show, [{ season: 1, episode: 1, airsAt: day(-5) }]);
    updateWatchEventEpisodeNumbers(show);
    expect(progressOf(show)).toEqual({ airedCount: 1, watchedCount: 0 });
  });

  test("count toward progress only when aired and in a regular season", () => {
    const show = addShow();
    const [special, aired, upcoming] = setEpisodes(show, [
      { season: 0, episode: 1, airsAt: day(-30) },
      { season: 1, episode: 1, airsAt: day(-7) },
      { season: 1, episode: 2, airsAt: day(7) },
    ]);
    watch(special);
    watch(aired);
    watch(upcoming);
    expect(progressOf(show)).toEqual({ airedCount: 1, watchedCount: 1 });
  });

  test("Watch Next suggests the first aired episode after the last watched", () => {
    const show = addShow();
    const [e1, , e3] = setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(-30) },
      { season: 1, episode: 2, airsAt: day(-20) },
      { season: 1, episode: 3, airsAt: day(-10) },
      { season: 1, episode: 4, airsAt: day(-5) },
      { season: 1, episode: 5, airsAt: day(5) },
    ]);
    watch(e1);
    watch(e3);
    expect(getNextUnwatchedEpisode(show)).toMatchObject({
      episode_number: 4,
      unwatched_count: 1,
    });
  });

  test("leave the upcoming list for notifications once logged", () => {
    const show = addShow();
    const [next] = setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(2) },
      { season: 1, episode: 2, airsAt: day(9) },
    ]);
    watch(next);
    const upcoming = getUpcomingEpisodes([show], { excludeWatched: true });
    expect(upcoming.map((ep) => ep.episode_number)).toEqual([2]);
  });
});

describe("storing a show's episodes", () => {
  const row = (tvmazeId: number, number: number, name: string) => ({
    tvmaze_id: tvmazeId,
    season_number: 1,
    season_name: null,
    episode_number: number,
    name,
    airs_at: "2026-01-01",
    image_url: null,
    runtime: 30,
  });
  const stored = (showId: number) =>
    getEpisodesForShow(showId).map((ep) => [ep.id, ep.tvmaze_id, ep.name]);
  const store = (showId: number, rows: ReturnType<typeof row>[]) =>
    upsertEpisodesBulk(
      showId,
      rows.map((r) => ({ ...r, show_id: showId })),
    );

  test("leaves unchanged episodes untouched", () => {
    const show = addShow();
    const [a, b] = [newId(), newId()];
    store(show, [row(a, 1, "Pilot"), row(b, 2, "Two")]);
    const before = stored(show);
    store(show, [row(a, 1, "Pilot"), row(b, 2, "Two")]);
    expect(stored(show)).toEqual(before);
  });

  test("updates, removes and adds only what changed", () => {
    const show = addShow();
    const [a, b, c] = [newId(), newId(), newId()];
    store(show, [row(a, 1, "Pilot"), row(b, 2, "Two")]);
    const [[pilotRow]] = stored(show);

    store(show, [row(a, 1, "The Pilot"), row(c, 2, "New Two")]);
    expect(stored(show)).toEqual([
      [pilotRow, a, "The Pilot"],
      [expect.any(Number), c, "New Two"],
    ]);
  });

  test("handles a renumbering that swaps two episodes", () => {
    const show = addShow();
    const [a, b] = [newId(), newId()];
    store(show, [row(a, 1, "A"), row(b, 2, "B")]);
    store(show, [row(a, 2, "A"), row(b, 1, "B")]);
    expect(
      getEpisodesForShow(show).map((ep) => [ep.episode_number, ep.name]),
    ).toEqual([
      [1, "B"],
      [2, "A"],
    ]);
  });
});

describe("logging watches", () => {
  test("several at once sets the show's watch dates", () => {
    const show = addShow();
    const [e1, e2] = setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(-2) },
      { season: 1, episode: 2, airsAt: day(-1) },
    ]);
    const when = "2026-01-02T20:00:00.000Z";
    addMultipleWatchEvents(
      [e1, e2].map((id, i) => ({
        show_id: show,
        tvmaze_episode_id: id,
        season_number: 1,
        episode_number: i + 1,
        watch_date: when,
      })),
    );
    expect(getShowById(show)).toMatchObject({
      first_watch_date: when,
      last_watch_date: when,
    });
  });

  test("a batch that fails partway logs nothing", () => {
    const show = addShow();
    const [e1] = setEpisodes(show, [{ season: 1, episode: 1, airsAt: null }]);
    const event = {
      show_id: show,
      tvmaze_episode_id: e1,
      season_number: 1,
      episode_number: 1,
      watch_date: hours(0),
    };
    // episode_number must be positive: the second insert fails.
    expect(() =>
      addMultipleWatchEvents([event, { ...event, episode_number: -1 }]),
    ).toThrow();
    expect(getWatchEventsForShow(show)).toHaveLength(0);
  });
});

describe("removing a watch", () => {
  test("puts the show's watch dates back to the watches left", () => {
    const show = addShow();
    const [e1, e2] = setEpisodes(show, [
      { season: 1, episode: 1, airsAt: day(-2) },
      { season: 1, episode: 2, airsAt: day(-1) },
    ]);
    watch(e1, "2026-01-01T20:00:00.000Z");
    watch(e2, "2026-01-05T20:00:00.000Z");
    const latest = getWatchEventsForShow(show).at(-1)!;

    removeWatchEvent(latest.id);
    expect(getShowById(show)).toMatchObject({
      first_watch_date: "2026-01-01T20:00:00.000Z",
      last_watch_date: "2026-01-01T20:00:00.000Z",
    });
  });

  test("deletes a show nothing needs any more, but not one in a list", () => {
    const untracked = addShow({}, "not_tracking");
    const listed = addShow({}, "not_tracking");
    addShowToList(createList("Someday", null), listed);
    const [a] = setEpisodes(untracked, [
      { season: 1, episode: 1, airsAt: null },
    ]);
    const [b] = setEpisodes(listed, [{ season: 1, episode: 1, airsAt: null }]);
    watch(a);
    watch(b);

    removeWatchEvent(getWatchEventsForShow(untracked)[0].id);
    removeWatchEvent(getWatchEventsForShow(listed)[0].id);
    expect(showExists(untracked)).toBe(false);
    expect(showExists(listed)).toBe(true);
  });
});

test("an ended mark TVmaze agrees with is cleared; others stay", () => {
  const settled = addShow({ status: "Ended" });
  const ongoing = addShow({ status: "Running" });
  setMarkedEnded(settled, true);
  setMarkedEnded(ongoing, true);

  clearSettledEndedMarks();
  expect(getShowById(settled).marked_ended).toBe(0);
  expect(getShowById(ongoing).marked_ended).toBe(1);
});

test("Library's shows come with their progress and group", () => {
  const caughtUp = addShow({ status: "Running" });
  const [e1] = setEpisodes(caughtUp, [
    { season: 1, episode: 1, airsAt: day(-1) },
  ]);
  watch(e1);
  const later = addShow({}, "later");
  const untracked = addShow({}, "not_tracking");

  const byId = new Map(getLibraryShows().map((show) => [show.id, show]));
  expect(byId.get(caughtUp)).toMatchObject({
    airedCount: 1,
    watchedCount: 1,
    progress: 1,
    category: "up-to-date-renewed",
  });
  expect(byId.get(later)).toMatchObject({ progress: 0, category: "later" });
  expect(byId.has(untracked)).toBe(false);
});

describe("library preferences", () => {
  test("fill in what an older version didn't store", () => {
    setPreference(LIBRARY_PREFERENCES_KEY, {
      sort: "last-watched",
      // A duplicate, and a group this version doesn't have.
      categoryOrder: ["finished", "retired", "watching", "finished"],
    });
    const prefs = getLibraryPreferences();
    expect(prefs.sort).toBe("last-watched");
    expect(prefs.filters.casual).toBe(true);
    expect(prefs.categoryOrder).toEqual([
      "favorite",
      "finished",
      "watching",
      "up-to-date-renewed",
      "up-to-date-pending",
      "later",
      "stopped",
      "casual",
    ]);
  });

  test("an import's favourites order leaves the rest alone", () => {
    setFavoriteOrder([3, 1, 2]);
    expect(getLibraryPreferences()).toMatchObject({
      sort: "last-watched",
      favoriteOrder: [3, 1, 2],
    });
  });
});

test("fixture IDs never repeat", () => {
  expect(newId()).not.toBe(newId());
});
