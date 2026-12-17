import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { tvmazeShow } from "../../../test/tvmaze";
import { findTmdbId, getTmdbImages } from "../api/tmdb";
import { getShow } from "../api/tvmaze";
import { getArtworkOptions } from "../artwork-options";
import { tmdbImageUrl } from "../images";

jest.mock("../api/tvmaze", () => ({ getShow: jest.fn() }));
jest.mock("../api/tmdb", () => ({
  findTmdbId: jest.fn(),
  getTmdbImages: jest.fn(),
}));

const show = { name: "A Show", tvmaze_id: 1, tmdb_id: 10 };

const resolution = (url: string) => ({ url, width: 100, height: 100 });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.mocked(getTmdbImages).mockResolvedValue({
    posters: [{ file_path: "/poster.jpg" }],
    backdrops: [{ file_path: "/backdrop.jpg" }],
  });
  jest.mocked(getShow).mockResolvedValue(
    tvmazeShow(1, {
      _embedded: {
        seasons: [],
        images: [
          {
            id: 1,
            type: "poster",
            main: true,
            resolutions: {
              original: resolution("poster-original"),
              medium: resolution("poster-medium"),
            },
          },
          {
            id: 2,
            type: "background",
            main: false,
            resolutions: { original: resolution("background-original") },
          },
        ],
      },
    }),
  );
});
afterEach(() => {
  jest.mocked(console.warn).mockRestore();
});

test("offers TMDB's images of the kind asked for", async () => {
  expect(await getArtworkOptions(show, "poster")).toEqual([
    tmdbImageUrl("/poster.jpg"),
  ]);
  expect(await getArtworkOptions(show, "backdrop")).toEqual([
    tmdbImageUrl("/backdrop.jpg"),
  ]);
  expect(getShow).not.toHaveBeenCalled();
});

test("looks the show up on TMDB when its ID isn't stored", async () => {
  jest.mocked(findTmdbId).mockResolvedValue(20);
  await getArtworkOptions({ ...show, tmdb_id: null }, "poster");
  expect(getTmdbImages).toHaveBeenCalledWith(20);
});

test("falls back to TVmaze's images when TMDB has none", async () => {
  jest.mocked(getTmdbImages).mockResolvedValue({ posters: [], backdrops: [] });
  expect(await getArtworkOptions(show, "poster")).toEqual(["poster-medium"]);
  expect(await getArtworkOptions(show, "backdrop")).toEqual([
    "background-original",
  ]);
});

test("falls back to TVmaze's images when TMDB can't be reached", async () => {
  jest.mocked(getTmdbImages).mockRejectedValue(new Error("offline"));
  expect(await getArtworkOptions(show, "poster")).toEqual(["poster-medium"]);
});
