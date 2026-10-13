import { describe, expect, it } from "vitest";
import { contentDigest } from "../seed-digest";

/** A row shaped like the ones Drizzle returns from the sample tables. */
function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    universityId: "22222222-2222-4222-8222-222222222222",
    slug: "tu-delft",
    nameEn: "TU Delft",
    createdAt: new Date("2026-10-11T10:00:00.000Z"),
    updatedAt: new Date("2026-10-11T10:00:00.000Z"),
    ...overrides,
  };
}

describe("contentDigest", () => {
  it("is stable when only the generated ids change", () => {
    const first = contentDigest([["universities", [row()]]]);
    const second = contentDigest([
      ["universities", [row({ id: "99999999-9999-4999-8999-999999999999" })]],
    ]);

    expect(second).toBe(first);
  });

  it("is stable when universityId (the generated foreign key) changes", () => {
    const first = contentDigest([["programs", [row()]]]);
    const second = contentDigest([
      ["programs", [row({ universityId: "33333333-3333-4333-8333-333333333333" })]],
    ]);

    expect(second).toBe(first);
  });

  it("is stable when the timestamps move", () => {
    const first = contentDigest([["universities", [row()]]]);
    const second = contentDigest([
      [
        "universities",
        [
          row({
            createdAt: new Date("2026-10-12T23:59:59.000Z"),
            updatedAt: new Date("2026-10-12T23:59:59.000Z"),
          }),
        ],
      ],
    ]);

    expect(second).toBe(first);
  });

  it("is stable when the rows come back in a different order", () => {
    const rows = [row({ slug: "a" }), row({ slug: "b" }), row({ slug: "c" })];

    expect(contentDigest([["universities", [...rows].reverse()]])).toBe(
      contentDigest([["universities", rows]]),
    );
  });

  it("is stable when the columns come back in a different order", () => {
    const first = contentDigest([["universities", [row()]]]);
    const second = contentDigest([
      [
        "universities",
        [{ nameEn: "TU Delft", slug: "tu-delft", id: "11111111-1111-4111-8111-111111111111" }],
      ],
    ]);

    expect(second).toBe(first);
  });

  it("changes when a real value changes", () => {
    const first = contentDigest([["universities", [row()]]]);
    const second = contentDigest([["universities", [row({ nameEn: "TU Delft (renamed)" })]]]);

    expect(second).not.toBe(first);
  });

  it("changes when a row is added or removed", () => {
    const one = contentDigest([["universities", [row()]]]);
    const two = contentDigest([["universities", [row(), row({ slug: "tum" })]]]);

    expect(two).not.toBe(one);
  });

  it("changes when a row moves to another table", () => {
    expect(contentDigest([["universities", [row()]]])).not.toBe(
      contentDigest([["programs", [row()]]]),
    );
  });

  it("covers every section, not just the first", () => {
    const first = contentDigest([
      ["universities", [row()]],
      ["programs", [row({ slug: "msc-cs" })]],
    ]);
    const second = contentDigest([
      ["universities", [row()]],
      ["programs", [row({ slug: "msc-cs-changed" })]],
    ]);

    expect(second).not.toBe(first);
  });

  it("normalises dates so a timestamp-shaped string and a Date agree", () => {
    const asDate = contentDigest([["rankings", [{ position: 1, fetched: new Date("2026-01-02T03:04:05.000Z") }]]]);
    const asString = contentDigest([["rankings", [{ position: 1, fetched: "2026-01-02T03:04:05.000Z" }]]]);

    expect(asString).toBe(asDate);
  });

  it("digests nested arrays (like programs.languages) by value", () => {
    const first = contentDigest([["programs", [{ languages: ["en", "de"] }]]]);
    const second = contentDigest([["programs", [{ languages: ["de", "en"] }]]]);

    expect(second).not.toBe(first);
  });

  it("handles an empty dataset", () => {
    expect(contentDigest([])).toHaveLength(64);
  });
});
