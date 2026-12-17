import { beforeAll, expect, test } from "@jest/globals";
import { addShow, newId } from "../../../test/fixtures";
import { initializeDatabase } from "../database/db";
import { getShowById } from "../database/trackedShow";
import { getWatchEventsForShow } from "../database/watchEvent";
import { logWatchedNow } from "../watch-actions";

beforeAll(() => initializeDatabase());

test("logs each episode as watched now", () => {
  const showId = addShow();
  const episodes = [1, 2].map((episodeNumber) => ({
    tvmazeId: newId(),
    seasonNumber: 3,
    episodeNumber,
  }));

  const before = new Date().toISOString();
  logWatchedNow(showId, episodes);
  const after = new Date().toISOString();

  const watches = getWatchEventsForShow(showId);
  expect(watches).toHaveLength(2);
  expect(watches).toEqual(
    expect.arrayContaining(
      episodes.map((episode) =>
        expect.objectContaining({
          tvmaze_episode_id: episode.tvmazeId,
          season_number: 3,
          episode_number: episode.episodeNumber,
        }),
      ),
    ),
  );
  for (const { watch_date } of watches) {
    expect(watch_date >= before && watch_date <= after).toBe(true);
  }
  expect(getShowById(showId).last_watch_date).not.toBeNull();
});

test("logs nothing without episodes", () => {
  const showId = addShow();
  logWatchedNow(showId, []);
  expect(getWatchEventsForShow(showId)).toHaveLength(0);
  expect(getShowById(showId).last_watch_date).toBeNull();
});
