import { z } from "zod";
import {
  audienceSchema,
  costCategorySchema,
  costPeriodSchema,
  degreeLevelSchema,
  httpUrlSchema,
  slugSchema,
} from "./common";

/* ------------------------------------------------------------------ *
 * The shape of `data/staged/universities.json`.
 *
 * This is the pipeline's output and the importer's only input, so it is validated here,
 * once, before anything reaches the database. The file's keys are snake_case because Python
 * wrote them; the database's columns are camelCase because Drizzle named them; the importer is
 * the single place those two meet.
 *
 * The rules that matter are not just "is this a string": they are the phase's data-trust rules
 * expressed as types. A row without a `source_url` must not parse — the product's whole promise is
 * that no fact is shown without the page it came from — and a photo without a credit must not
 * parse, because the licence requires the credit to travel with the file.
 * ------------------------------------------------------------------ */

/**
 * The four fields phase 1's filter offers. A staged programme's `field_slug` must be one of these or
 * be declared in the file's `study_fields` section, which is how §4 Q13 keeps every programme while
 * keeping the filter to four options.
 */
export const MVP_FIELD_SLUGS = [
  "computer-science",
  "data-science",
  "mechanical-engineering",
  "business-administration",
] as const;

/** A photo, with the credit the licence requires. Every field is required — none of it is optional. */
export const stagedPhotoSchema = z.object({
  file: z.string().min(5).max(200),
  /** Site-relative, e.g. `/images/universities/delft-university-of-technology-3.jpg`. */
  url: z.string().min(5).max(500).startsWith("/images/universities/"),
  author: z.string().min(1).max(200),
  license: z.string().min(1).max(80),
  license_url: httpUrlSchema,
  file_page: httpUrlSchema,
  width: z.int().positive(),
  height: z.int().positive(),
});
export type StagedPhoto = z.infer<typeof stagedPhotoSchema>;

export const stagedProgramSchema = z
  .object({
    name_en: z.string().min(2).max(200),
    degree_level: degreeLevelSchema,
    field_slug: slugSchema,
    field_name_en: z.string().min(2).max(80),
    duration_months: z.int().positive().max(120).nullable(),
    /** ISO 639-1. Empty is allowed: the pipeline refuses an unlabelled list rather than guessing. */
    languages: z.array(z.string().length(2)),
    tuition_amount: z.number().nonnegative().nullable(),
    tuition_currency: z.string().length(3).nullable(),
    /**
     * What the tuition figure *is*: `programme` when the university publishes a fee for this
     * programme, `university` when the figure is the university's published one for that level —
     * which is the honest answer when a university charges by level (or, in Germany, only a
     * Semesterbeitrag for every programme). Null when there is no figure at all.
     */
    tuition_scope: z.enum(["programme", "university"]).nullable(),
    /** Why that figure was used, for the reviewer. Not imported: the scope is what the page shows. */
    tuition_basis: z.string().max(300).nullable(),
    official_url: httpUrlSchema,
    description_en: z.string().max(2000).nullable(),
    source_url: httpUrlSchema,
  })
  .refine(
    (program) => (program.tuition_amount === null) === (program.tuition_currency === null),
    { message: "tuition_amount and tuition_currency must both be set or both be null" },
  )
  .refine(
    (program) => (program.tuition_amount === null) === (program.tuition_scope === null),
    { message: "a tuition figure must say whether it is the programme's own or the university's" },
  );
export type StagedProgram = z.infer<typeof stagedProgramSchema>;

export const stagedCostSchema = z.object({
  audience: audienceSchema.nullable(),
  category: costCategorySchema,
  label_en: z.string().min(2).max(160),
  amount: z.number().nonnegative(),
  currency: z.string().length(3),
  period: costPeriodSchema,
  notes_en: z.string().max(500).nullable(),
  source_url: httpUrlSchema,
});
export type StagedCost = z.infer<typeof stagedCostSchema>;

export const stagedAdmissionSchema = z.object({
  audience: audienceSchema,
  degree_level: degreeLevelSchema.nullable(),
  title_en: z.string().min(2).max(160),
  description_en: z.string().min(1).max(2000),
  is_required: z.boolean(),
  min_gpa: z.number().min(0).max(20).nullable(),
  language_test: z.string().max(40).nullable(),
  min_language_score: z.number().min(0).max(120).nullable(),
  source_url: httpUrlSchema,
});
export type StagedAdmission = z.infer<typeof stagedAdmissionSchema>;

export const stagedDeadlineSchema = z.object({
  audience: audienceSchema,
  term_label: z.string().min(2).max(80),
  opens_on: z.iso.date().nullable(),
  closes_on: z.iso.date().nullable(),
  notes_en: z.string().max(500).nullable(),
  source_url: httpUrlSchema,
});
export type StagedDeadline = z.infer<typeof stagedDeadlineSchema>;

/** A hand-entered ranking. Never scraped (§4 Q7), so it always names where it was read. */
export const stagedRankingSchema = z.object({
  rank: z.int().positive(),
  year: z.int().min(2000).max(2100),
  source_name: z.string().min(2).max(120),
  source_url: httpUrlSchema,
  notes: z.string().max(300).nullable(),
});
export type StagedRanking = z.infer<typeof stagedRankingSchema>;

export const stagedUniversitySchema = z.object({
  slug: slugSchema,
  /** The Wikidata QID — the join key back to `P18`, coordinates and a re-run (§ design). */
  wikidata_id: z.string().regex(/^Q\d+$/, { message: "must be a Wikidata QID like Q752663" }),
  country_code: z.string().length(2),
  name_en: z.string().min(2).max(200),
  city_en: z.string().min(2).max(120).nullable(),
  summary_en: z.string().min(2).max(300).nullable(),
  description_en: z.string().max(6000).nullable(),
  website_url: httpUrlSchema,
  institution_type: z.string().max(60).nullable(),
  founded_year: z.int().min(1000).max(2100).nullable(),
  student_count: z.int().positive().nullable(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  /**
   * The Wikidata item this university's own facts came from. Required, and required to be a URL:
   * a university with no source is a university we must not import.
   */
  source_url: httpUrlSchema,
  photos: z.array(stagedPhotoSchema),
  programs: z.array(stagedProgramSchema),
  costs: z.array(stagedCostSchema),
  admission: z.array(stagedAdmissionSchema),
  deadlines: z.array(stagedDeadlineSchema),
  rankings: z.array(stagedRankingSchema),
});
export type StagedUniversity = z.infer<typeof stagedUniversitySchema>;

/** A field row the pipeline added because a programme needed it (§4 Q13). */
export const stagedFieldSchema = z.object({
  slug: slugSchema,
  name_en: z.string().min(2).max(80),
  is_active: z.boolean(),
});
export type StagedField = z.infer<typeof stagedFieldSchema>;

export const stagedFileSchema = z
  .object({
    generated_at: z.iso.datetime({ offset: true }),
    count: z.int().nonnegative(),
    study_fields: z.array(stagedFieldSchema),
    universities: z.array(stagedUniversitySchema),
  })
  .superRefine((file, ctx) => {
    if (file.count !== file.universities.length) {
      ctx.addIssue({
        code: "custom",
        path: ["count"],
        message: `count is ${file.count} but the file holds ${file.universities.length} universities`,
      });
    }

    const declaredFields = new Set<string>([...MVP_FIELD_SLUGS, ...file.study_fields.map((field) => field.slug)]);

    for (const [index, university] of file.universities.entries()) {
      for (const [programIndex, program] of university.programs.entries()) {
        if (!declaredFields.has(program.field_slug)) {
          ctx.addIssue({
            code: "custom",
            path: ["universities", index, "programs", programIndex, "field_slug"],
            message: `field ${program.field_slug} is neither one of the four MVP fields nor declared in study_fields`,
          });
        }
      }
    }

    for (const key of ["slug", "wikidata_id"] as const) {
      const seen = new Map<string, number>();
      for (const [index, university] of file.universities.entries()) {
        const value = university[key];
        const first = seen.get(value);
        if (first !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["universities", index, key],
            message: `${key} ${value} is already used by row ${first}; an import must not create two rows for one institution`,
          });
        } else {
          seen.set(value, index);
        }
      }
    }
  });
export type StagedFile = z.infer<typeof stagedFileSchema>;

/* ------------------------------------------------------------------ *
 * The corpus: `data/raw/sources.json`, the text of the pages we parse for data.
 *
 * It lives under `data/raw/` — gitignored, reproducible by re-running the pipeline — and it exists
 * for phase 3: the chatbot answers only from official text we stored, so the corpus is collected
 * while the pipeline is already on the page (§4 Q10: the pages we parse, not a crawl).
 *
 * Every row carries the `content_hash` of the text and the time it was fetched, which is what will
 * tell a future refresh job that a page changed instead of re-reading all of them.
 * ------------------------------------------------------------------ */

export const corpusRowSchema = z.object({
  qid: z.string().regex(/^Q\d+$/),
  role: z.string().min(2).max(20),
  url: httpUrlSchema,
  title: z.string().min(1).max(300),
  doc_type: z.literal("official_page"),
  language: z.string().length(2),
  text: z.string().min(1),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/),
  fetched_at: z.iso.datetime({ offset: true }),
});
export type CorpusRow = z.infer<typeof corpusRowSchema>;

export const corpusFileSchema = z.object({
  generated_at: z.iso.datetime({ offset: true }),
  count: z.int().nonnegative(),
  sources: z.array(corpusRowSchema),
});
export type CorpusFile = z.infer<typeof corpusFileSchema>;
