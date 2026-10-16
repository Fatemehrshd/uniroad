import { asc, eq, inArray, sql } from "drizzle-orm";
import { localIsoDate } from "@/lib/format";
import { getDb } from "./index";
import {
  admissionRequirements,
  countries,
  programDeadlines,
  programs,
  rankings,
  universities,
  universityCosts,
  universityImages,
} from "./schema";

/* ------------------------------------------------------------------ *
 * The admin panel's writes (phase 4).
 *
 * `scripts/verify-record.ts` and the panel's Verify button call **the same function**, which is what
 * keeps "verified means a person checked the page" enforceable: there is one implementation of the
 * act, not two that can drift.
 * ------------------------------------------------------------------ */

export type VerifyResult =
  | { ok: true; lastVerified: string; counts: Record<string, number> }
  | { ok: false; refused: "not_found" | "no_source" };

/**
 * Marks one university verified — and with it its whole profile.
 *
 * The whole profile is the unit a person reviews ("three profiles in full", phase-2 §4 Q17), so the
 * child rows are verified too; otherwise every block on the page would still read "Not yet verified"
 * under a hero that says otherwise.
 *
 * It **refuses a profile with no source**: a row nobody can check is not a row anybody may mark checked.
 */
export async function verifyUniversityProfile(slug: string): Promise<VerifyResult> {
  const db = getDb();

  const [university] = await db
    .select()
    .from(universities)
    .where(eq(universities.slug, slug))
    .limit(1);

  if (!university) return { ok: false, refused: "not_found" };
  if (university.sourceUrl.trim() === "") return { ok: false, refused: "no_source" };

  // `last_verified` is a date, not a timestamp: the claim is "a person checked this on this day", and a
  // time of day would imply a precision the claim does not have.
  //
  // The day is the **reviewer's**, not UTC's. `toISOString().slice(0, 10)` (which this used to do) turned
  // a person verifying at 01:00 in Tehran into "verified yesterday", because UTC was still on the 16th —
  // measured on this machine, +03:30, where the panel said 2026-10-16 on the 17th.
  const today = localIsoDate(new Date());
  const trust = { verified: true, lastVerified: today };
  const id = university.id;

  const counts = await db.transaction(async (tx) => {
    await tx.update(universities).set(trust).where(eq(universities.id, id));

    // Written out rather than looped: five tables whose `universityId` columns are the same shape, but a
    // union of table types is where a loop stops telling the reader which table it is on.
    const programRows = await tx
      .update(programs)
      .set(trust)
      .where(eq(programs.universityId, id))
      .returning({ id: programs.id });
    const imageRows = await tx
      .update(universityImages)
      .set(trust)
      .where(eq(universityImages.universityId, id))
      .returning({ id: universityImages.id });
    const costRows = await tx
      .update(universityCosts)
      .set(trust)
      .where(eq(universityCosts.universityId, id))
      .returning({ id: universityCosts.id });
    const admissionRows = await tx
      .update(admissionRequirements)
      .set(trust)
      .where(eq(admissionRequirements.universityId, id))
      .returning({ id: admissionRequirements.id });
    const deadlineRows = await tx
      .update(programDeadlines)
      .set(trust)
      .where(eq(programDeadlines.universityId, id))
      .returning({ id: programDeadlines.id });

    // Rankings carry a bare `verified` and their own source, and are hand-entered rather than imported.
    const rankingRows = await tx
      .update(rankings)
      .set({ verified: true })
      .where(eq(rankings.universityId, id))
      .returning({ id: rankings.id });

    return {
      universities: 1,
      programs: programRows.length,
      university_images: imageRows.length,
      university_costs: costRows.length,
      admission_requirements: admissionRows.length,
      program_deadlines: deadlineRows.length,
      rankings: rankingRows.length,
    };
  });

  return { ok: true, lastVerified: today, counts };
}

/** The one university row the editor loads, with both languages' text as stored. */
export type AdminUniversityRecord = {
  slug: string;
  nameEn: string;
  nameFa: string;
  cityEn: string | null;
  cityFa: string | null;
  websiteUrl: string;
  institutionType: string | null;
  foundedYear: number | null;
  studentCount: number | null;
  summaryEn: string | null;
  summaryFa: string | null;
  descriptionEn: string | null;
  descriptionFa: string | null;
  sourceUrl: string;
  verified: boolean;
  lastVerified: string | null;
  countryName: string;
};

export async function getUniversityForAdmin(slug: string): Promise<AdminUniversityRecord | null> {
  const db = getDb();

  const [row] = await db
    .select({
      slug: universities.slug,
      nameEn: universities.nameEn,
      nameFa: universities.nameFa,
      cityEn: universities.cityEn,
      cityFa: universities.cityFa,
      websiteUrl: universities.websiteUrl,
      institutionType: universities.institutionType,
      foundedYear: universities.foundedYear,
      studentCount: universities.studentCount,
      summaryEn: universities.summaryEn,
      summaryFa: universities.summaryFa,
      descriptionEn: universities.descriptionEn,
      descriptionFa: universities.descriptionFa,
      sourceUrl: universities.sourceUrl,
      verified: universities.verified,
      lastVerified: sql<string | null>`to_char(${universities.lastVerified}, 'YYYY-MM-DD')`,
      countryName: countries.nameEn,
    })
    .from(universities)
    .innerJoin(countries, eq(countries.id, universities.countryId))
    .where(eq(universities.slug, slug))
    .limit(1);

  return row ?? null;
}

/**
 * Saves the university profile's own fields.
 *
 * Only the columns the schema in [`schemas/admin.ts`](../schemas/admin.ts) allows, so a field the form
 * never shows cannot be written by a crafted request. `verified` and `lastVerified` can be set here too,
 * because a reviewer correcting a profile should be able to say so on the same screen.
 */
export async function updateUniversityProfile(
  slug: string,
  values: {
    nameEn: string;
    nameFa: string;
    cityEn: string | null;
    cityFa: string | null;
    websiteUrl: string;
    institutionType: string | null;
    foundedYear: number | null;
    studentCount: number | null;
    summaryEn: string | null;
    summaryFa: string | null;
    descriptionEn: string | null;
    descriptionFa: string | null;
    sourceUrl: string;
    verified: boolean;
    lastVerified: string | null;
  },
): Promise<boolean> {
  const db = getDb();

  const updated = await db
    .update(universities)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(universities.slug, slug))
    .returning({ id: universities.id });

  return updated.length > 0;
}

/** Every slug, for the admin list's order and the editor's link back. */
export async function listUniversitySlugs(): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ slug: universities.slug })
    .from(universities)
    .orderBy(asc(universities.nameEn));
  return rows.map((row) => row.slug);
}

/** True when a slug exists — used before a write so a typo is a 404 and not a silent no-op. */
export async function universitySlugExists(slug: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select({ id: universities.id })
    .from(universities)
    .where(inArray(universities.slug, [slug]))
    .limit(1);
  return rows.length > 0;
}
