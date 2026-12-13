import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import type { UpcomingEpisode } from "../upcoming";
import {
  formatDayDistance,
  formatDayLabel,
  groupByDay,
  nextUpcomingChange,
} from "../upcoming";

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 5, 15, 12) });
});
afterEach(() => {
  jest.useRealTimers();
});

describe("day labels", () => {
  test("name today and tomorrow", () => {
    expect(formatDayLabel("2026-06-15")).toBe("Today");
    expect(formatDayLabel("2026-06-16")).toBe("Tomorrow");
  });

  test("give later days a date, with the year only when it differs", () => {
    const later = formatDayLabel("2026-06-20");
    expect(later).not.toMatch(/2026/);
    expect(formatDayLabel("2027-01-04")).toMatch(/2027/);
  });

  test("say how far away the coming week's days are", () => {
    expect(formatDayDistance("2026-06-16")).toBeNull();
    expect(formatDayDistance("2026-06-18")).toBe("in 3 days");
    expect(formatDayDistance("2026-06-22")).toBeNull();
  });
});

describe("the list's next change by itself", () => {
  const at = (airs_at: string) => ({ airs_at }) as UpcomingEpisode;
  const now = new Date(2026, 5, 15, 12).getTime();

  test("is the next timed episode airing, if before midnight", () => {
    const tonight = new Date(2026, 5, 15, 21).toISOString();
    expect(nextUpcomingChange([at("2026-06-15"), at(tonight)], now)).toBe(
      Date.parse(tonight),
    );
  });

  test("is midnight otherwise", () => {
    const tomorrow = new Date(2026, 5, 16, 21).toISOString();
    expect(nextUpcomingChange([at(tomorrow)], now)).toBe(
      new Date(2026, 5, 16).getTime(),
    );
  });
});

test("episodes group by the local day they air", () => {
  const episode = (airs_at: string | null) => ({ airs_at }) as UpcomingEpisode;
  const sections = groupByDay([
    episode("2026-06-15"),
    episode("2026-06-15"),
    episode(null),
    episode("2026-06-17"),
  ]);
  expect(sections.map((s) => [s.date, s.data.length])).toEqual([
    ["2026-06-15", 2],
    ["2026-06-17", 1],
  ]);
});
