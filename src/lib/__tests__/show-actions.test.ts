import { beforeAll, beforeEach, expect, jest, test } from "@jest/globals";
import { addShow, newId } from "../../../test/fixtures";
import { tvmazeEpisode, tvmazeShow } from "../../../test/tvmaze";
import { findTmdbId } from "../api/tmdb";
import { getEpisodes, getShow } from "../api/tvmaze";
import { initializeDatabase } from "../database/db";
import { getEpisodesForShow } from "../database/episodeCache";
import { getShowById, getShowByTvmazeId } from "../database/trackedShow";
import { ensureShowStored } from "../show-actions";

jest.mock("expo-notifications", () => ({}));
jest.mock("../api/tvmaze", () => ({
  getShow: jest.fn(),
  getEpisodes: jest.fn(),
  getUpdates: jest.fn(),
}));
jest.mock("../api/tmdb", () => ({
  findTmdbId: jest.fn(),
  getTmdbArtwork: jest.fn(),
}));

beforeAll(() => initializeDatabase());
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(findTmdbId).mockResolvedValue(null);
});

test("a stored show is used as it is, without asking TVmaze", async () => {
  const tvmazeId = newId();
  const id = addShow({ tvmaze_id: tvmazeId });
  expect(await ensureShowStored(tvmazeId)).toBe(id);
  expect(getShowById(id).tracking_state).toBe("active");
  expect(getShow).not.toHaveBeenCalled();
});

test("a new show is saved as not tracked, without its episodes", async () => {
  const tvmazeId = newId();
  jest.mocked(getShow).mockResolvedValue(tvmazeShow(tvmazeId));
  jest.mocked(getEpisodes).mockResolvedValue([tvmazeEpisode(newId(), 1, 1)]);

  const id = await ensureShowStored(tvmazeId);
  expect(getShowById(id)).toMatchObject({
    tvmaze_id: tvmazeId,
    tracking_state: "not_tracking",
  });
  expect(getEpisodesForShow(id)).toHaveLength(0);
});

test("a show that can't be fetched isn't saved", async () => {
  const tvmazeId = newId();
  jest.mocked(getShow).mockRejectedValue(new Error("offline"));
  jest.mocked(getEpisodes).mockResolvedValue([]);

  await expect(ensureShowStored(tvmazeId)).rejects.toThrow("offline");
  expect(getShowByTvmazeId(tvmazeId)).toBeNull();
});
