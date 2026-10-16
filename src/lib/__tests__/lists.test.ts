import { describe, expect, it } from "vitest";
import {
  COMPARE_LIMIT,
  EMPTY_LISTS,
  addSaved,
  addToCompare,
  canAddToCompare,
  clearCompare,
  compareIsFull,
  isComparing,
  isSaved,
  parseLists,
  removeFromCompare,
  removeSaved,
  serializeLists,
  sortSaved,
  toggleCompare,
  toggleSaved,
  type Lists,
} from "../lists";

const T1 = "2026-10-17T09:00:00.000Z";
const T2 = "2026-10-17T10:00:00.000Z";

describe("reading the browser's stored bytes", () => {
  it("reads nothing, and anything unreadable, as an empty list", () => {
    expect(parseLists(null)).toEqual(EMPTY_LISTS);
    expect(parseLists("")).toEqual(EMPTY_LISTS);
    expect(parseLists("not json")).toEqual(EMPTY_LISTS);
    expect(parseLists("42")).toEqual(EMPTY_LISTS);
    expect(parseLists('{"saved":"nope","compare":7}')).toEqual(EMPTY_LISTS);
  });

  it("drops entries that are not a slug, and collapses duplicates", () => {
    const lists = parseLists(
      JSON.stringify({
        name: "  ",
        saved: [
          { slug: "a", savedAt: T1 },
          { slug: "a", savedAt: T2 }, // duplicate — the first (most recent) wins
          { slug: "", savedAt: T1 },
          { slug: "b" }, // no date
          "c", // not an object
        ],
        compare: ["x", "x", "y", "", 5],
      }),
    );

    expect(lists.name).toBeNull();
    expect(lists.saved).toEqual([{ slug: "a", savedAt: T1 }]);
    expect(lists.compare).toEqual(["x", "y"]);
  });

  it("will not read more than three into compare, however many were stored", () => {
    const lists = parseLists(JSON.stringify({ compare: ["a", "b", "c", "d", "e"] }));
    expect(lists.compare).toEqual(["a", "b", "c"]);
  });

  it("round-trips through serialize", () => {
    const lists: Lists = { name: "My shortlist", saved: [{ slug: "a", savedAt: T1 }], compare: ["a"] };
    expect(parseLists(serializeLists(lists))).toEqual(lists);
  });
});

describe("saved", () => {
  it("adds the newest first, and saving again refreshes the date instead of duplicating", () => {
    const first = addSaved(EMPTY_LISTS, "a", T1);
    const second = addSaved(first, "b", T2);
    const again = addSaved(second, "a", T2);

    expect(second.saved.map((entry) => entry.slug)).toEqual(["b", "a"]);
    expect(again.saved).toEqual([
      { slug: "a", savedAt: T2 },
      { slug: "b", savedAt: T2 },
    ]);
  });

  it("toggles both ways and reports what is saved", () => {
    const saved = toggleSaved(EMPTY_LISTS, "a", T1);
    expect(isSaved(saved, "a")).toBe(true);
    const removed = toggleSaved(saved, "a", T2);
    expect(removed.saved).toEqual([]);
    expect(isSaved(removed, "a")).toBe(false);
  });

  it("removing something that was never saved changes nothing", () => {
    expect(removeSaved(EMPTY_LISTS, "ghost")).toEqual(EMPTY_LISTS);
  });

  it("orders by name for 'All saved' and keeps the saved order for 'Recently saved'", () => {
    const entries = [
      { slug: "z", savedAt: T2 },
      { slug: "a", savedAt: T1 },
    ];
    const nameOf = (slug: string) => (slug === "z" ? "Zebra" : "Aardvark");

    expect(sortSaved(entries, "recent", nameOf).map((entry) => entry.slug)).toEqual(["z", "a"]);
    expect(sortSaved(entries, "name", nameOf).map((entry) => entry.slug)).toEqual(["a", "z"]);
  });
});

describe("compare", () => {
  it("holds three and refuses a fourth", () => {
    let lists = EMPTY_LISTS;
    for (const slug of ["a", "b", "c"]) lists = addToCompare(lists, slug);

    expect(lists.compare).toEqual(["c", "b", "a"]); // most recently added first
    expect(compareIsFull(lists)).toBe(true);
    expect(canAddToCompare(lists, "d")).toBe(false);
    expect(addToCompare(lists, "d")).toEqual(lists); // refused, not swapped
  });

  it("adding one that is already there is a no-op, so it cannot be used to reorder around the cap", () => {
    const lists: Lists = { ...EMPTY_LISTS, compare: ["a", "b", "c"] };
    expect(addToCompare(lists, "b")).toEqual(lists);
    expect(canAddToCompare(lists, "b")).toBe(true);
  });

  it("removes, toggles and clears", () => {
    const lists: Lists = { ...EMPTY_LISTS, compare: ["a", "b"] };

    expect(removeFromCompare(lists, "a").compare).toEqual(["b"]);
    expect(toggleCompare(lists, "a").compare).toEqual(["b"]);
    expect(toggleCompare(lists, "c").compare).toEqual(["c", "a", "b"]);
    expect(isComparing(lists, "a")).toBe(true);
    expect(clearCompare(lists).compare).toEqual([]);
  });

  it("the limit is the design's three", () => {
    expect(COMPARE_LIMIT).toBe(3);
  });
});
