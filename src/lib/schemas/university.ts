import { z } from "zod";
import {
  audienceSchema,
  costCategorySchema,
  costPeriodSchema,
  degreeLevelSchema,
  httpUrlSchema,
  slugSchema,
  trustSchema,
} from "./common";

/* ------------------------------------------------------------------ *
 * Shapes returned by the API. Text is already resolved to the locale
 * that was asked for (the database keeps both `_en` and `_fa` columns).
 * ------------------------------------------------------------------ */

/** Photographer + license credit, required by Wikimedia Commons. */
/**
 * Where a photo lives. Phase 1 stores the files under `public/` and passes a site-relative
 * path; phase 2 switches the same field to an absolute URL on whichever file store it adopts.
 * Both are accepted so the pages do not change when the storage moves.
 */
export const imageSrcSchema = z
  .string()
  .min(1)
  .max(500)
  .refine((value) => value.startsWith("/") || /^https?:\/\//i.test(value), {
    message: "must be a site-relative path or an http(s) URL",
  });

export const imageCreditSchema = z.object({
  author: z.string().min(1).max(200),
  license: z.string().min(1).max(80), // e.g. "CC BY-SA 4.0"
  licenseUrl: httpUrlSchema, // the Commons file page
});
export type ImageCredit = z.infer<typeof imageCreditSchema>;

export const universityImageSchema = z.object({
  id: z.uuid(),
  url: imageSrcSchema, // `/images/…` in phase 1, an absolute Storage URL from phase 2
  alt: z.string().min(1).max(200),
  width: z.int().positive(),
  height: z.int().positive(),
  credit: imageCreditSchema,
  isPrimary: z.boolean(),
});
export type UniversityImage = z.infer<typeof universityImageSchema>;

export const countryRefSchema = z.object({
  code: z.string().length(2), // ISO 3166-1 alpha-2, e.g. NL
  name: z.string().min(1).max(80),
});
export type CountryRef = z.infer<typeof countryRefSchema>;

/** Manual ranking entry — never scraped (see the project rules). */
export const rankingSchema = z.object({
  rank: z.int().positive(),
  year: z.int().min(2000).max(2100),
  sourceName: z.string().min(1).max(120), // e.g. "QS World University Rankings"
  sourceUrl: httpUrlSchema,
  notes: z.string().max(300).nullable(),
});
export type Ranking = z.infer<typeof rankingSchema>;

export const tuitionSchema = z.object({
  amount: z.number().nonnegative(),
  currency: z.string().length(3), // ISO 4217, e.g. EUR
  period: costPeriodSchema,
});

export const programSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  degreeLevel: degreeLevelSchema,
  fieldSlug: slugSchema,
  fieldName: z.string().min(1).max(80),
  durationMonths: z.int().positive().nullable(),
  /**
   * ISO 639-1 codes, e.g. `["en"]`. **May be empty**, and that is a real answer: the pipeline
   * stages a programme it read from the official list, and the language of instruction is a
   * separate fact that the list may not state. An empty array renders as nothing, never as
   * "English" — the page must not claim a language nobody published.
   */
  languages: z.array(z.string().length(2)),
  tuition: tuitionSchema.nullable(), // null = not published, never invented
  /**
   * Whether `tuition` is the programme's own published fee or the university's published figure for
   * that level. The page prints the difference, because presenting a level-wide figure as the price
   * of this programme would be a claim the university did not make.
   */
  tuitionScope: z.enum(["programme", "university"]).nullable(),
  officialUrl: httpUrlSchema, // the official program page
  description: z.string().max(2000).nullable(),
  trust: trustSchema,
});
export type Program = z.infer<typeof programSchema>;

/**
 * One admission requirement. `audience` is what builds the two tabs on the
 * university page: domestic students vs international students.
 */
export const admissionRequirementSchema = z.object({
  id: z.uuid(),
  audience: audienceSchema,
  degreeLevel: degreeLevelSchema.nullable(), // null = applies to every level
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(2000),
  isRequired: z.boolean(),
  minGpa: z.number().min(0).max(20).nullable(),
  languageTest: z.string().max(40).nullable(), // e.g. "IELTS"
  minLanguageScore: z.number().min(0).max(120).nullable(), // e.g. 6.5
  trust: trustSchema,
});
export type AdmissionRequirement = z.infer<typeof admissionRequirementSchema>;

/** One money row: tuition, living costs or insurance. */
export const costItemSchema = z.object({
  id: z.uuid(),
  category: costCategorySchema,
  audience: audienceSchema.nullable(), // null = same for everyone
  label: z.string().min(1).max(160), // e.g. "Health insurance, per year"
  amount: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),
  period: costPeriodSchema.nullable(),
  notes: z.string().max(500).nullable(),
  trust: trustSchema,
});
export type CostItem = z.infer<typeof costItemSchema>;

/* ------------------------------------------------------------------ *
 * The two response shapes the pages actually use.
 * ------------------------------------------------------------------ */

/**
 * The one programme a card leads with (the design shows "MSc Computer Science",
 * "Master", "2 years · English", "Tuition: €22,000 / year"). When the user filtered by
 * field or degree we pick the programme that matches; otherwise the first one.
 *
 * Added in T14: the design's card needs these fields, the original contract did not have them.
 */
export const cardProgramSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  degreeLevel: degreeLevelSchema,
  fieldSlug: slugSchema,
  fieldName: z.string().min(1).max(80),
  durationMonths: z.int().positive().nullable(),
  languages: z.array(z.string().length(2)),
  tuition: tuitionSchema.nullable(),
  /** Whether that figure is the programme's own or the university's for this level. */
  tuitionScope: z.enum(["programme", "university"]).nullable(),
  /** The page the tuition figure was read from — its own programme page, or the fees page. */
  sourceUrl: httpUrlSchema,
});
export type CardProgram = z.infer<typeof cardProgramSchema>;

/** The next application deadline shown on a card (amber chip in the design). */
export const universityDeadlineSchema = z.object({
  audience: audienceSchema,
  termLabel: z.string().min(1).max(80),
  closesOn: z.iso.date().nullable(),
  isSample: z.boolean(),
  /** The admissions page the date was read on. A date with no page behind it is not shown. */
  sourceUrl: httpUrlSchema,
});
export type UniversityDeadline = z.infer<typeof universityDeadlineSchema>;

/** What a university looks like on a results-page photo card. */
export const universityCardSchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  name: z.string().min(1).max(200),
  country: countryRefSchema,
  city: z.string().max(120).nullable(),
  summary: z.string().max(300).nullable(), // short text for the card
  image: universityImageSchema.nullable(), // null = we have no usable photo
  degrees: z.array(degreeLevelSchema), // derived from programs
  fields: z.array(z.object({ slug: slugSchema, name: z.string().min(1).max(80) })),
  bestRanking: rankingSchema.nullable(),
  featuredProgram: cardProgramSchema.nullable(), // T14 addition — the card's program line
  nextDeadline: universityDeadlineSchema.nullable(), // T14 addition — the card's deadline chip
  trust: trustSchema,
});
export type UniversityCard = z.infer<typeof universityCardSchema>;

/** Everything the university detail page needs, in one response. */
export const universityDetailSchema = universityCardSchema.extend({
  websiteUrl: httpUrlSchema,
  institutionType: z.string().max(60).nullable(),
  foundedYear: z.int().min(1000).max(2100).nullable(),
  studentCount: z.int().positive().nullable(),
  description: z.string().max(6000).nullable(),
  images: z.array(universityImageSchema).max(12),
  programs: z.array(programSchema).max(200),
  costs: z.array(costItemSchema).max(100),
  admission: z.object({
    domestic: z.array(admissionRequirementSchema).max(100),
    international: z.array(admissionRequirementSchema).max(100),
  }),
  rankings: z.array(rankingSchema).max(20),
  deadlines: z.array(universityDeadlineSchema).max(50),
  updatedAt: z.iso.datetime(),
});
export type UniversityDetail = z.infer<typeof universityDetailSchema>;
