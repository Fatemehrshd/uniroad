import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MVP_FIELD_SLUGS, stagedFileSchema, stagedUniversitySchema } from "../staged";

/* ------------------------------------------------------------------ *
 * The staged file is the only thing the importer reads, so this is where the phase's
 * data-trust rules stop being prose and start being enforced. The suite runs on the committed
 * `data/staged/universities.json` — no network, and a drifting pipeline fails here first.
 * ------------------------------------------------------------------ */

const STAGED_FILE = path.join(process.cwd(), "data", "staged", "universities.json");

function stagedFile(): unknown {
  return JSON.parse(readFileSync(STAGED_FILE, "utf8"));
}

/** The first university of the real file, so the negative cases below differ from it in one way only. */
function firstUniversity(): Record<string, unknown> {
  const file = stagedFileSchema.parse(stagedFile());
  return JSON.parse(JSON.stringify(file.universities[0])) as Record<string, unknown>;
}

describe("the staged file the pipeline wrote", () => {
  it("parses, so the importer's input is valid before it is read", () => {
    const parsed = stagedFileSchema.safeParse(stagedFile());
    if (!parsed.success) {
      throw new Error(`data/staged/universities.json does not match the schema:\n${parsed.error}`);
    }
    expect(parsed.data.universities.length).toBeGreaterThan(0);
    expect(parsed.data.count).toBe(parsed.data.universities.length);
  });

  it("gives every non-null fact a source, as the phase's central rule requires", () => {
    const file = stagedFileSchema.parse(stagedFile());
    for (const university of file.universities) {
      expect(university.source_url).toMatch(/^https?:\/\//);
      for (const program of university.programs) expect(program.source_url).toMatch(/^https?:\/\//);
      for (const cost of university.costs) expect(cost.source_url).toMatch(/^https?:\/\//);
      for (const rule of university.admission) expect(rule.source_url).toMatch(/^https?:\/\//);
      for (const deadline of university.deadlines) expect(deadline.source_url).toMatch(/^https?:\/\//);
    }
  });

  it("credits every photo, because the licence requires it to travel with the file", () => {
    const file = stagedFileSchema.parse(stagedFile());
    for (const university of file.universities) {
      for (const photo of university.photos) {
        expect(photo.author.length).toBeGreaterThan(0);
        expect(photo.license.length).toBeGreaterThan(0);
        expect(photo.file_page).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
        expect(photo.url.startsWith("/images/universities/")).toBe(true);
      }
    }
  });
});

describe("a record without a source", () => {
  it("fails, and names the offending field", () => {
    const broken = { ...firstUniversity(), source_url: "" };
    const result = stagedUniversitySchema.safeParse(broken);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error)).toContain("source_url");
  });

  it("fails for a child row too, not only the university", () => {
    const university = firstUniversity();
    const programs = university.programs as Record<string, unknown>[];
    if (programs.length === 0) return; // no programme rows in this staging run — nothing to break
    programs[0] = { ...programs[0], source_url: "" };
    expect(stagedUniversitySchema.safeParse(university).success).toBe(false);
  });
});

describe("rules the file itself has to keep", () => {
  it("refuses a field no programme may reference", () => {
    const university = firstUniversity();
    const programs = university.programs as Record<string, unknown>[];
    if (programs.length === 0) return;
    programs[0] = { ...programs[0], field_slug: "underwater-basket-weaving" };

    const result = stagedFileSchema.safeParse({
      ...(stagedFile() as object),
      count: 1,
      universities: [university],
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error)).toContain("field_slug");
  });

  it("accepts the four MVP fields and the declared extra ones", () => {
    expect(MVP_FIELD_SLUGS).toHaveLength(4);
    const parsed = stagedFileSchema.parse(stagedFile());
    const declared = new Set([...MVP_FIELD_SLUGS, ...parsed.study_fields.map((field) => field.slug)]);
    for (const university of parsed.universities) {
      for (const program of university.programs) expect(declared.has(program.field_slug)).toBe(true);
    }
  });

  it("refuses two rows for one institution", () => {
    const university = firstUniversity();
    const result = stagedFileSchema.safeParse({
      ...(stagedFile() as object),
      count: 2,
      universities: [university, university],
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error)).toContain("already used");
  });

  it("refuses a count that disagrees with the rows", () => {
    const file = stagedFile() as Record<string, unknown>;
    const result = stagedFileSchema.safeParse({ ...file, count: (file.count as number) + 1 });
    expect(result.success).toBe(false);
  });

  it("refuses a program whose tuition has an amount but no currency", () => {
    const university = firstUniversity();
    const programs = university.programs as Record<string, unknown>[];
    if (programs.length === 0) return;
    programs[0] = { ...programs[0], tuition_amount: 16000, tuition_currency: null };
    expect(stagedUniversitySchema.safeParse(university).success).toBe(false);
  });

  it("refuses a tuition figure that does not say whose it is", () => {
    // A figure is either the programme's own published fee or the university's for its level; a
    // number that claims neither would reach the page as if the university had priced the programme.
    const university = firstUniversity();
    const programs = university.programs as Record<string, unknown>[];
    if (programs.length === 0) return;
    programs[0] = { ...programs[0], tuition_amount: 21700, tuition_currency: "EUR", tuition_scope: null };
    expect(stagedUniversitySchema.safeParse(university).success).toBe(false);
  });

  it("refuses a wikidata id that is not a QID", () => {
    const broken = { ...firstUniversity(), wikidata_id: "delft" };
    expect(stagedUniversitySchema.safeParse(broken).success).toBe(false);
  });
});
