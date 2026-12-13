import { expect, test } from "@jest/globals";
import { showState } from "../show-state";

const progress = (airedCount: number, watchedCount: number) => ({
  airedCount,
  watchedCount,
});

test("the user's choice decides, except for shows being watched", () => {
  expect(showState("later", "Running", progress(5, 5))).toBe("later");
  expect(showState("stopped", "Ended", progress(5, 0))).toBe("stopped");
  expect(showState("casual", "Running", progress(5, 1))).toBe("casual");
  expect(showState("not_tracking", "Running", progress(5, 5))).toBe(
    "not-tracking",
  );
});

test("a show being watched reads by progress and what's coming", () => {
  expect(showState("active", "Running", progress(5, 4))).toBe("watching");
  expect(showState("active", "Running", progress(5, 5))).toBe(
    "up-to-date-renewed",
  );
  expect(showState("active", "In Development", progress(5, 5))).toBe(
    "up-to-date-renewed",
  );
  expect(showState("active", "To Be Determined", progress(5, 5))).toBe(
    "up-to-date-pending",
  );
  expect(showState("active", "Ended", progress(5, 5))).toBe("finished");
});

test("nothing aired yet is still watching, not up to date", () => {
  expect(showState("active", "Running", progress(0, 0))).toBe("watching");
});
