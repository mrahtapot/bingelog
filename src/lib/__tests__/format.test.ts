import { describe, expect, jest, test } from "@jest/globals";
import { formatEpisodeCode, formatYearRange } from "../format";
import { buildDayNotification } from "../notifications";

// Only the text is under test; the real module warns about Expo Go on load.
jest.mock("expo-notifications", () => ({}));

test("episode codes pad both numbers, with an optional separator", () => {
  expect(formatEpisodeCode(1, 5)).toBe("S01E05");
  expect(formatEpisodeCode(12, 105, " · ")).toBe("S12 · E105");
});

describe("year ranges", () => {
  test("stay open while a show is running", () => {
    expect(formatYearRange("2013-12-02", "2025-06-01", "Running")).toBe(
      "2013–",
    );
  });

  test("close once it has ended, one year when it ran for one", () => {
    expect(formatYearRange("2013-12-02", "2017-05-01", "Ended")).toBe(
      "2013–2017",
    );
    expect(formatYearRange("2019-01-01", "2019-03-01", "Ended")).toBe("2019");
  });

  test("are left out without a first air date", () => {
    expect(formatYearRange(null, null, "Ended")).toBeNull();
  });
});

describe("a day's notification", () => {
  const episode = (showName: string, episodeNumber = 1) => ({
    showName,
    seasonNumber: 2,
    episodeNumber,
  });

  test("names a lone episode", () => {
    expect(buildDayNotification([episode("Severance", 3)])).toEqual({
      title: "New episode today",
      body: "Severance S02E03 is out today",
    });
  });

  test("counts a show's episodes once it has several", () => {
    expect(
      buildDayNotification([episode("Severance", 1), episode("Severance", 2)])
        .body,
    ).toBe("Severance has 2 new episodes today");
  });

  test("lists up to three shows, then how many more", () => {
    const shows = ["A", "B", "C", "D", "E"].map((name) => episode(name));
    expect(buildDayNotification(shows.slice(0, 2)).body).toBe(
      "A and B have new episodes today",
    );
    expect(buildDayNotification(shows).body).toBe(
      "A, B, C and 2 more have new episodes today",
    );
  });
});
