import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import { tvmazeEpisode, tvmazeShow } from "../../../test/tvmaze";
import { findTmdbId, getTmdbArtwork } from "../api/tmdb";
import { getEpisodes, getShow } from "../api/tvmaze";
import { ApiError } from "../errors";
import { initializeDatabase } from "../database/db";
import { getEpisodesForShow } from "../database/episodeCache";
import {
  getDefaultArtwork,
  getShowById,
  setMarkedEnded,
} from "../database/trackedShow";
import { tmdbImageUrl } from "../images";
import { syncShow, trackNewShow } from "../sync/sync-show";

jest.mock("../api/tvmaze", () => ({
  getShow: jest.fn(),
  getEpisodes: jest.fn(),
  getUpdates: jest.fn(),
}));
jest.mock("../api/tmdb", () => ({
  findTmdbId: jest.fn(),
  getTmdbArtwork: jest.fn(),
}));

const mocked = {
  getShow: jest.mocked(getShow),
  getEpisodes: jest.mocked(getEpisodes),
  findTmdbId: jest.mocked(findTmdbId),
  getTmdbArtwork: jest.mocked(getTmdbArtwork),
};

const artwork = (name: string) => ({
  poster_path: `/${name}-poster.jpg`,
  backdrop_path: `/${name}-backdrop.jpg`,
});

let nextTvmazeId = 1;

/** Tracks a new show TVmaze and TMDB both know; returns its local ID. */
async function trackShow(seasons = 1) {
  const tvmazeId = nextTvmazeId++;
  mocked.getShow.mockResolvedValue(tvmazeShow(tvmazeId, { seasons }));
  mocked.getEpisodes.mockResolvedValue([
    tvmazeEpisode(tvmazeId * 100 + 1, 1, 1),
    tvmazeEpisode(tvmazeId * 100 + 2, 1, 2),
  ]);
  mocked.findTmdbId.mockResolvedValue(tvmazeId * 1000);
  mocked.getTmdbArtwork.mockResolvedValue(artwork("first"));
  return { id: await trackNewShow(tvmazeId), tvmazeId };
}

beforeAll(() => initializeDatabase());
beforeEach(() => {
  jest.clearAllMocks();
  // Sync errors are logged as they're thrown; the tests check what's stored.
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.mocked(console.warn).mockRestore();
});

test("tracking a show stores it, its episodes and TMDB's artwork", async () => {
  const { id, tvmazeId } = await trackShow();
  expect(getShowById(id)).toMatchObject({
    tvmaze_id: tvmazeId,
    tmdb_id: tvmazeId * 1000,
    status: "Running",
    tracking_state: "active",
    poster_url: tmdbImageUrl("/first-poster.jpg"),
  });
  expect(getEpisodesForShow(id)).toHaveLength(2);
});

describe("the user's ended mark", () => {
  test("goes when a new season is announced", async () => {
    const { id, tvmazeId } = await trackShow(1);
    setMarkedEnded(id, true);
    mocked.getShow.mockResolvedValue(tvmazeShow(tvmazeId, { seasons: 2 }));
    await syncShow(id);
    expect(getShowById(id).marked_ended).toBe(0);
  });

  test("goes when TVmaze calls the show ended too", async () => {
    const { id, tvmazeId } = await trackShow();
    setMarkedEnded(id, true);
    mocked.getShow.mockResolvedValue(tvmazeShow(tvmazeId, { status: "Ended" }));
    await syncShow(id);
    expect(getShowById(id).marked_ended).toBe(0);
  });

  test("stays while nothing new has come", async () => {
    const { id } = await trackShow();
    setMarkedEnded(id, true);
    await syncShow(id);
    expect(getShowById(id)).toMatchObject({ marked_ended: 1, status: "Ended" });
  });
});

test("a failed sync marks the show to be fetched again", async () => {
  const { id } = await trackShow();
  mocked.getEpisodes.mockRejectedValue(new ApiError("down", "tvmaze", 503));
  await expect(syncShow(id)).rejects.toThrow('Failed to sync show "Show');
  expect(getShowById(id).tvmaze_updated).toBeNull();
});

describe("artwork on sync", () => {
  test("a TMDB ID TMDB has dropped is looked up again", async () => {
    const { id, tvmazeId } = await trackShow();
    mocked.getTmdbArtwork.mockImplementation(async (tmdbId) =>
      tmdbId === tvmazeId * 1000 ? null : artwork("found"),
    );
    mocked.findTmdbId.mockResolvedValue(42);
    await syncShow(id);
    expect(getDefaultArtwork(id)).toEqual({
      tmdb_id: 42,
      poster_url: tmdbImageUrl("/found-poster.jpg"),
      backdrop_url: tmdbImageUrl("/found-backdrop.jpg"),
    });
  });

  test("a dropped TMDB ID that TMDB's lookup still gives is asked about once", async () => {
    const { id, tvmazeId } = await trackShow();
    // The lookup still gives the show's ID (see trackShow), now dropped.
    mocked.getTmdbArtwork.mockClear().mockResolvedValue(null);
    await syncShow(id);
    expect(mocked.getTmdbArtwork).toHaveBeenCalledTimes(1);
    expect(getDefaultArtwork(id)).toMatchObject({
      tmdb_id: null,
      poster_url: `https://tvmaze.test/${tvmazeId}/medium.jpg`,
    });
  });

  test("a show TMDB no longer has gets TVmaze's", async () => {
    const { id, tvmazeId } = await trackShow();
    mocked.getTmdbArtwork.mockResolvedValue(null);
    mocked.findTmdbId.mockResolvedValue(null);
    await syncShow(id);
    expect(getDefaultArtwork(id)).toMatchObject({
      tmdb_id: null,
      poster_url: `https://tvmaze.test/${tvmazeId}/medium.jpg`,
    });
  });

  test("an unreachable TMDB keeps the artwork already stored", async () => {
    const { id } = await trackShow();
    const before = getDefaultArtwork(id);
    mocked.getTmdbArtwork.mockRejectedValue(new ApiError("down", "tmdb", 502));
    await syncShow(id);
    expect(getDefaultArtwork(id)).toEqual(before);
  });
});
