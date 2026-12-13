import { describe, expect, test } from "@jest/globals";
import { buildLibrary, type LibraryEntry, type LibraryShow } from "../library";
import {
  DEFAULT_CATEGORY_ORDER,
  type LibraryPreferences,
  type ShowCategory,
} from "../library-preferences";

let lastId = 0;

function show(
  name: string,
  category: LibraryShow["category"],
  extra: Partial<LibraryShow> = {},
): LibraryShow {
  return {
    id: ++lastId,
    name,
    category,
    is_favorite: 0,
    last_watch_date: null,
    first_watch_date: null,
    ...extra,
  } as LibraryShow;
}

const everyCategory = Object.fromEntries(
  DEFAULT_CATEGORY_ORDER.map((category) => [category, true]),
) as Record<ShowCategory, boolean>;

function preferences(
  overrides: Partial<LibraryPreferences> = {},
): LibraryPreferences {
  return {
    sort: "alphabetical",
    grouped: true,
    view: "grid",
    filters: everyCategory,
    categoryOrder: DEFAULT_CATEGORY_ORDER,
    favoriteOrder: [],
    ...overrides,
  };
}

/** The entries in short: "header:finished", "shows:finished=A,B" and so on. */
function outline(entries: LibraryEntry[]) {
  return entries.map((entry) =>
    entry.type === "header"
      ? `header:${entry.category}`
      : `${entry.type}${entry.type === "shows" ? `:${entry.category ?? "all"}` : ""}=${entry.shows.map((s) => s.name).join(",")}`,
  );
}

const dune = show("Dune", "watching", { is_favorite: 1 });
const archer = show("Archer", "finished", {
  is_favorite: 1,
  last_watch_date: "2026-01-01",
});
const bluey = show("Bluey", "casual");
const cheers = show("Cheers", "finished", { last_watch_date: "2026-03-01" });
const shows = [dune, archer, bluey, cheers];

describe("grouped", () => {
  test("each group, in the user's order, each sorted", () => {
    expect(outline(buildLibrary(shows, preferences(), new Set()))).toEqual([
      "header:favorite",
      "favorites=Archer,Dune",
      "header:watching",
      "shows:watching=Dune",
      "header:finished",
      "shows:finished=Archer,Cheers",
      "header:casual",
      "shows:casual=Bluey",
    ]);
  });

  test("leaves out hidden and empty groups; collapsed ones keep a header", () => {
    const prefs = preferences({
      filters: { ...everyCategory, watching: false },
    });
    expect(outline(buildLibrary(shows, prefs, new Set(["finished"])))).toEqual([
      "header:favorite",
      "favorites=Archer,Dune",
      "header:finished",
      "header:casual",
      "shows:casual=Bluey",
    ]);
  });
});

test("not grouped: favourites lead, casual trails, the rest is one run", () => {
  const prefs = preferences({ grouped: false, sort: "last-watched" });
  expect(outline(buildLibrary(shows, prefs, new Set()))).toEqual([
    "header:favorite",
    "favorites=Archer,Dune",
    // Most recently watched first; never watched last.
    "shows:all=Cheers,Archer,Dune",
    "header:casual",
    "shows:casual=Bluey",
  ]);
});

test("favourites follow the dragged order, new ones after A–Z", () => {
  const zed = show("Zed", "watching", { is_favorite: 1 });
  const prefs = preferences({ favoriteOrder: [zed.id, archer.id] });
  const [, favorites] = buildLibrary([...shows, zed], prefs, new Set());
  expect(outline([favorites])).toEqual(["favorites=Zed,Archer,Dune"]);
});
