import { z } from "zod";

/* ------------------------------------------------------------------ *
 * Shared building blocks used by every API route and every page.
 * ------------------------------------------------------------------ */

/** The only two UI languages in the MVP. */
export const localeSchema = z.enum(["en", "fa"]);
export type Locale = z.infer<typeof localeSchema>;

/**
 * Every API error in the whole app has exactly this shape: `{ code, message }`.
 *
 * - `code` is stable and machine-readable. The UI looks up a Persian/English
 *   message by this code, so users never see a raw technical error.
 * - `message` is a short, safe English fallback for logs and debugging.
 *   It must never contain a stack trace, SQL text or a secret.
 */
export const errorCodeSchema = z.enum([
  "VALIDATION_ERROR", // 400 — the request body or query was wrong
  "UNAUTHORIZED", // 401 — the admin token was missing or wrong
  "NOT_FOUND", // 404 — e.g. unknown university slug, or the admin panel when no token is configured
  "RATE_LIMITED", // 429 — too many chat messages
  "UPSTREAM_ERROR", // 502 — the AI model or another external service failed
  "INTERNAL_ERROR", // 500 — anything unexpected on our side
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const apiErrorSchema = z.object({
  code: errorCodeSchema,
  message: z.string().min(1).max(300),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** The single place that maps an error code to its HTTP status. */
export const HTTP_STATUS_BY_ERROR_CODE = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  UPSTREAM_ERROR: 502,
  INTERNAL_ERROR: 500,
} as const satisfies Record<ErrorCode, number>;

/** Helper so route handlers never hand-build an error object. */
export function buildApiError(code: ErrorCode, message: string): ApiError {
  return apiErrorSchema.parse({ code, message });
}

/** Only http(s) links are acceptable as official sources. */
export const httpUrlSchema = z
  .url()
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "must be an http(s) URL",
  });

/** URL-safe identifier, e.g. `university-of-amsterdam`. */
export const slugSchema = z
  .string()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "must be a lowercase slug like university-of-amsterdam",
  });

/**
 * The data-trust block. Every data block in the UI shows "Source" and
 * "Last verified" from these four values. `isSample` drives the extra
 * "sample data" note while the data is hand-made.
 */
export const trustSchema = z.object({
  sourceUrl: httpUrlSchema,
  lastVerified: z.iso.date().nullable(), // YYYY-MM-DD; null until a source has been verified
  verified: z.boolean(),
  isSample: z.boolean(),
  /**
   * Whether this row's Persian is a machine translation of the English above it.
   *
   * It belongs on this line because that is the reader's question: the source link says *where* the
   * fact came from, and this says *whose words* the Persian is. A row whose Persian came from the
   * translator is labelled machine-translated in both languages (phase-2 spec §4 Q5) — "the reader
   * can always tell official text from our rendering of it".
   */
  textTranslated: z.boolean(),
});
export type Trust = z.infer<typeof trustSchema>;

/** Fixed lists that exist both in the database and in the UI. */
export const degreeLevelSchema = z.enum(["bachelor", "master", "phd"]);
export type DegreeLevel = z.infer<typeof degreeLevelSchema>;

export const audienceSchema = z.enum(["domestic", "international"]);
export type Audience = z.infer<typeof audienceSchema>;

export const costCategorySchema = z.enum([
  "tuition",
  "living",
  "insurance",
  "application_fee", // the design shows an explicit "Application fee" row
  "other",
]);
export type CostCategory = z.infer<typeof costCategorySchema>;

export const costPeriodSchema = z.enum(["year", "semester", "month", "one_time"]);
export type CostPeriod = z.infer<typeof costPeriodSchema>;

export const docTypeSchema = z.enum([
  "official_page",
  "wikipedia",
  "wikidata",
  "commons",
  "other",
]);
export type DocType = z.infer<typeof docTypeSchema>;
