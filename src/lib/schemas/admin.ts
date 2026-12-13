import { z } from "zod";
import { slugSchema } from "./common";

/* ------------------------------------------------------------------ *
 * The admin panel's own request shapes.
 *
 * The panel writes data, so its schemas are stricter than the read shapes: every field that the
 * importer would refuse is refused here too, and `source_url` stays required — a row nobody can check
 * is not a row anybody may mark checked.
 *
 * These are **shared**: the panel's form sends exactly this shape and the route parses exactly this
 * shape, so a field the form never shows cannot be written by a crafted request, and the form cannot
 * send something the server would refuse.
 * ------------------------------------------------------------------ */

/** `POST /api/admin/session` — the token, and nothing else. */
export const adminSignInSchema = z.object({
  token: z.string().min(1).max(200),
});
export type AdminSignIn = z.infer<typeof adminSignInSchema>;

/** The answer for "the request was fine" — signing in, signing out, saving a profile. */
export const adminOkResponseSchema = z.object({ ok: z.literal(true) });

/**
 * `PATCH /api/admin/universities/{slug}` — the university profile's own fields.
 *
 * Only the columns the panel edits, and **not** `verified`/`lastVerified`: turning a row into "a person
 * checked this" is its own act with its own cascade (the Verify button, `db:verify`), and a form that
 * could set the flag alone would happily produce a page whose hero says verified while every block under
 * it says not.
 */
export const adminUniversityUpdateSchema = z.object({
  nameEn: z.string().trim().min(1).max(200),
  nameFa: z.string().trim().min(1).max(200),
  cityEn: z.string().trim().max(120).nullable(),
  cityFa: z.string().trim().max(120).nullable(),
  websiteUrl: z.url().refine((value) => /^https?:\/\//i.test(value), {
    message: "must be an http(s) URL",
  }),
  /** `null` = the source does not say. Only the two values the page can render are accepted. */
  institutionType: z.enum(["public", "private"]).nullable(),
  foundedYear: z.int().min(1000).max(2100).nullable(),
  studentCount: z.int().positive().nullable(),
  summaryEn: z.string().trim().max(300).nullable(),
  summaryFa: z.string().trim().max(300).nullable(),
  descriptionEn: z.string().trim().max(6000).nullable(),
  descriptionFa: z.string().trim().max(6000).nullable(),
  sourceUrl: z.url().refine((value) => /^https?:\/\//i.test(value), {
    message: "must be an http(s) URL",
  }),
});
export type AdminUniversityUpdate = z.infer<typeof adminUniversityUpdateSchema>;

/**
 * One university as the editor loads it: both languages' text as stored, plus the trust state.
 *
 * It lives here rather than beside the query so the panel's client components can import the **type**
 * without pulling the database module into the browser bundle.
 */
export const adminUniversityRecordSchema = z.object({
  slug: slugSchema,
  nameEn: z.string(),
  nameFa: z.string(),
  cityEn: z.string().nullable(),
  cityFa: z.string().nullable(),
  websiteUrl: z.string(),
  institutionType: z.string().nullable(),
  foundedYear: z.int().nullable(),
  studentCount: z.int().nullable(),
  summaryEn: z.string().nullable(),
  summaryFa: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  descriptionFa: z.string().nullable(),
  sourceUrl: z.string(),
  verified: z.boolean(),
  lastVerified: z.iso.date().nullable(),
  countryName: z.string(),
});
export type AdminUniversityRecord = z.infer<typeof adminUniversityRecordSchema>;


/* ------------------------------------------------------------------ *
 * Verifying a profile
 * ------------------------------------------------------------------ */

/**
 * What `POST /api/admin/universities/{slug}/verify` answers.
 *
 * A refusal is **not** an error: a profile with no source cannot be verified, and saying so is the
 * correct outcome rather than a failure — so it travels in the body (`refused: "no_source"`) and the
 * panel can explain it, while a real failure still uses the app's `{ code, message }` shape.
 */
export const adminVerifyResponseSchema = z.object({
  verified: z.boolean(),
  lastVerified: z.iso.date().nullable(),
  refused: z.enum(["not_found", "no_source"]).nullable(),
  counts: z.record(z.string(), z.int().nonnegative()).nullable(),
});
export type AdminVerifyResponse = z.infer<typeof adminVerifyResponseSchema>;

/** What `POST /api/admin/universities/{slug}/sync` answers. */
export const adminSyncResponseSchema = z.object({
  checkedPages: z.int().nonnegative(),
  updatedPages: z.int().nonnegative(),
  unchangedPages: z.int().nonnegative(),
  failedPages: z.int().nonnegative(),
  syncedAt: z.string(),
});
export type AdminSyncResponse = z.infer<typeof adminSyncResponseSchema>;

