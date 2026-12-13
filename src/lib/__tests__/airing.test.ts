import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import {
  dateFromKey,
  dateKey,
  formatAirTime,
  hasAired,
  isDateOnly,
  localDayKey,
} from "../airing";

describe("air times", () => {
  test("come as a bare date or a full timestamp", () => {
    expect(isDateOnly("2026-03-05")).toBe(true);
    expect(isDateOnly("2026-03-05T01:00:00+00:00")).toBe(false);
  });

  test("a date-only episode keeps its date as the local day", () => {
    expect(localDayKey("2026-03-05")).toBe("2026-03-05");
  });

  test("a timestamp lands on the local day it airs", () => {
    const airsAt = "2026-03-05T01:00:00+00:00";
    expect(localDayKey(airsAt)).toBe(dateKey(new Date(airsAt)));
  });

  test("a date-only episode has no time to show", () => {
    expect(formatAirTime("2026-03-05")).toBeNull();
    expect(formatAirTime(null)).toBeNull();
    expect(formatAirTime("2026-03-05T01:00:00+00:00")).not.toBeNull();
  });

  test("date keys round-trip through local midnight", () => {
    const date = dateFromKey("2026-12-31");
    expect([date.getHours(), date.getMinutes()]).toEqual([0, 0]);
    expect(dateKey(date)).toBe("2026-12-31");
  });
});

describe("hasAired", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 5, 15, 12) });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test("a date-only episode airs for the whole of its day", () => {
    expect(hasAired("2026-06-15", "Running")).toBe(true);
    expect(hasAired("2026-06-16", "Running")).toBe(false);
  });

  test("a timed episode once its moment has passed", () => {
    const hour = 3_600_000;
    expect(hasAired(new Date(Date.now() - hour).toISOString(), "Running")).toBe(
      true,
    );
    expect(hasAired(new Date(Date.now() + hour).toISOString(), "Running")).toBe(
      false,
    );
  });

  test("an undated episode only for an ended show", () => {
    expect(hasAired(null, "Running")).toBe(false);
    expect(hasAired(null, "Ended")).toBe(true);
  });
});
