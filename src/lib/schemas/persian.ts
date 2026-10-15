import { z } from "zod";
import { slugSchema } from "./common";

/* ------------------------------------------------------------------ *
 * The shape of `data/staged/persian.json` — the Persian side of the imported data.
 *
 * Phase 2 splits the two languages by **who writes them**, and this file is the hand-written half:
 *
 * - `countries`, `fields`, `universities.name_fa`/`city_fa` are **written by hand**. A name is the
 *   one thing that must not be paraphrased (§4 Q18), so it is reviewed content, not a translation.
 * - `translations` is a **content-addressed map** from the English text to its Persian rendering.
 *   The key is the SHA-256 of the English, so a source page that changes simply has a key nobody has
 *   translated yet: the importer refuses to fall back to the old Persian, which is what keeps stale
 *   prose out of the database (§4 Q5).
 *
 * Numbers, dates, currencies and enum labels never appear here. They are copied between languages,
 * never translated, so a translated sentence can never restate a fee (§4 Q5).
 * ------------------------------------------------------------------ */

export const persianNameSchema = z.object({
  name_fa: z.string().min(2).max(200),
  /** Written by hand, and absent when the source states no city — never filled with a guess. */
  city_fa: z.string().min(2).max(120).nullable().default(null),
});
export type PersianName = z.infer<typeof persianNameSchema>;

export const persianFieldSchema = z.object({
  name_en: z.string().min(2).max(80),
  name_fa: z.string().min(2).max(80),
});
export type PersianField = z.infer<typeof persianFieldSchema>;

/** A hash of an English string, as `node:crypto` produces it. */
export const englishHashSchema = z.string().regex(/^[0-9a-f]{64}$/, {
  message: "must be a lowercase SHA-256 hex digest",
});

export const persianFileSchema = z
  .object({
    /** Why the file exists and what its rules are — read by whoever edits it next. */
    note: z.string().min(1).max(2000),
    /** ISO code → Persian country name. Hand-written. */
    countries: z.record(z.string().length(2), z.string().min(2).max(80)),
    /** Field slug → both names. Covers the four MVP fields and any extra the pipeline added. */
    fields: z.record(slugSchema, persianFieldSchema),
    /** University slug → its hand-written Persian name and city. */
    universities: z.record(slugSchema, persianNameSchema),
    /** SHA-256 of the English text → the Persian rendering of it. */
    translations: z.record(englishHashSchema, z.string().min(1).max(6000)),
  })
  .superRefine((file, ctx) => {
    for (const [hash, persian] of Object.entries(file.translations)) {
      if (persian.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["translations", hash],
          message: "a translation may not be blank; delete the entry so the importer reports it missing",
        });
      }
    }
  });
export type PersianFile = z.infer<typeof persianFileSchema>;
