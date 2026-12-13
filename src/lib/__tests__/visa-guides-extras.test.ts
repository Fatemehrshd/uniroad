import { describe, expect, it } from "vitest";
import { canadaGuide } from "@/content/visa-guides/canada";
import {
  checklistItemKey,
  checklistStorageKey,
  parseChecklist,
  serializeChecklist,
} from "@/lib/visa-guides/checklist";
import { livingCostFor, totalToShow, yearlyTuitionFrom } from "@/lib/visa-guides/funds";
import { compareSourceDate, extractModifiedDate } from "@/lib/visa-guides/source-check";

const funds = canadaGuide.funds!;

describe("funds calculator", () => {
  it("reads the official table, then adds the per-person step past its end", () => {
    expect(livingCostFor(funds, 1)).toBe(23448);
    expect(livingCostFor(funds, 4)).toBe(43572);
    expect(livingCostFor(funds, 7)).toBe(62054);
    expect(livingCostFor(funds, 9)).toBe(62054 + 2 * 6318);
    expect(livingCostFor(funds, 0)).toBe(23448);
  });

  it("adds one year of tuition and ignores a half-typed or negative figure", () => {
    expect(totalToShow(funds, 1, 40000)).toBe(63448);
    expect(totalToShow(funds, 1, Number.NaN)).toBe(23448);
    expect(totalToShow(funds, 1, -5)).toBe(23448);
  });

  it("starts from a real yearly international tuition row in the right currency only", () => {
    const row = (over: object) => ({
      category: "tuition", audience: "international", amount: 50000, currency: "CAD", period: "year",
      trust: { isSample: false }, ...over,
    });
    expect(yearlyTuitionFrom([row({})], "CAD")).toBe(50000);
    expect(yearlyTuitionFrom([row({ audience: "domestic" })], "CAD")).toBeNull();
    expect(yearlyTuitionFrom([row({ currency: "EUR" })], "CAD")).toBeNull();
    expect(yearlyTuitionFrom([row({ period: "semester" })], "CAD")).toBeNull();
    expect(yearlyTuitionFrom([row({ trust: { isSample: true } })], "CAD")).toBeNull();
  });
});

describe("document checklist storage", () => {
  it("keys items by their text, stably", () => {
    expect(checklistItemKey("A police clearance certificate.")).toBe(checklistItemKey("A police clearance certificate."));
    expect(checklistItemKey("a")).not.toBe(checklistItemKey("b"));
    expect(checklistStorageKey("ca")).toBe("uniroad:visa-checklist:CA");
  });

  it("round-trips, and treats anything unreadable as empty", () => {
    expect([...parseChecklist(serializeChecklist(new Set(["b", "a"])))]).toEqual(["a", "b"]);
    expect(parseChecklist("not json").size).toBe(0);
    expect(parseChecklist('{"a":1}').size).toBe(0);
    expect(parseChecklist(null).size).toBe(0);
  });
});

describe("official page change check", () => {
  it("reads the dates canada.ca and travel.gc.ca print", () => {
    expect(extractModifiedDate('<meta name="dcterms.modified" content="2026-09-02"/>')).toBe("2026-09-02");
    expect(extractModifiedDate('<dl><dt>Date modified:</dt><dd><time property="dateModified">2026-10-06</time></dd></dl>')).toBe("2026-10-06");
    expect(extractModifiedDate("<p>Last updated: <time>October 3, 2026 14:25 ET</time></p>")).toBe("2026-10-03");
    expect(extractModifiedDate("<p>nothing here</p>")).toBeNull();
  });

  it("flags a changed date, and a page that lost its date", () => {
    expect(compareSourceDate("2026-09-02", "2026-09-02")).toEqual({ kind: "unchanged" });
    expect(compareSourceDate("2026-09-02", "2026-11-01")).toEqual({ kind: "changed", stored: "2026-09-02", current: "2026-11-01" });
    expect(compareSourceDate("2026-09-02", null).kind).toBe("error");
    expect(compareSourceDate(null, "2026-09-02").kind).toBe("no-date");
  });
});
