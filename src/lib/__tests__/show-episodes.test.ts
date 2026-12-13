import { describe, expect, test } from "@jest/globals";
import type { WatchEvent } from "../database/watchEvent";
import {
  airedProgress,
  buildSeasons,
  buildWatchMap,
  getUnwatchedPriorEpisodes,
  type ShowEpisode,
  toShowEpisode,
} from "../show-episodes";

function episode(
  tvmazeId: number,
  season: number,
  number: number,
  airsAt: string | null = "2020-01-01",
): ShowEpisode {
  return toShowEpisode({
    tvmaze_id: tvmazeId,
    season_number: season,
    season_name: season === 0 ? "Specials" : null,
    episode_number: number,
    name: null,
    airs_at: airsAt,
    image_url: null,
    runtime: null,
  });
}

const watches = (...ids: number[]) =>
  buildWatchMap(
    ids.map(
      (tvmazeId, i) =>
        ({ id: i + 1, tvmaze_episode_id: tvmazeId }) as WatchEvent,
    ),
  );

// Two seasons and a special; season 2's last episode hasn't aired.
const special = episode(9, 0, 1);
const s1 = [episode(1, 1, 1), episode(2, 1, 2)];
const s2 = [episode(3, 2, 1), episode(4, 2, 2, "2999-01-01")];
const all = [special, ...s1, ...s2];

test("a season without a name is called by its number", () => {
  expect(s1[0].seasonName).toBe("Season 1");
  expect(special.seasonName).toBe("Specials");
});

test("watches count per episode, keeping the latest to undo", () => {
  expect(watches(1, 2, 1).get(1)).toEqual({ count: 2, latestEventId: 3 });
});

describe("seasons", () => {
  test("come in order with specials last", () => {
    const seasons = buildSeasons(all, new Map(), "Running");
    expect(seasons.map((s) => s.name)).toEqual([
      "Season 1",
      "Season 2",
      "Specials",
    ]);
  });

  test("count what's aired, so a running season can be complete", () => {
    const [first, second] = buildSeasons(all, watches(1, 2, 3), "Running");
    expect(first).toMatchObject({ watchedCount: 2, allWatched: true });
    expect(second.episodes).toHaveLength(2);
    expect(second).toMatchObject({ watchedCount: 1, allWatched: true });
  });
});

test("progress leaves out specials and what hasn't aired", () => {
  expect(airedProgress(all, watches(9, 1), "Running")).toEqual({
    airedCount: 3,
    watchedCount: 1,
  });
});

describe("unwatched episodes before one", () => {
  test("are the aired, unwatched ones earlier in the show", () => {
    const before = getUnwatchedPriorEpisodes(s2[0], all, watches(1), "Running");
    expect(before.map((ep) => ep.tvmazeId)).toEqual([2]);
  });

  test("never sweep in specials for a regular episode", () => {
    expect(getUnwatchedPriorEpisodes(s1[0], all, new Map(), "Running")).toEqual(
      [],
    );
  });
});
