import { z } from "zod";
import { degreeLevelSchema, slugSchema } from "./common";
import { universityCardSchema } from "./university";

/* ------------------------------------------------------------------ *
 * GET /api/universities — the search / filter endpoint.
 * ------------------------------------------------------------------ */

export const SEARCH_DEFAULT_PAGE_SIZE = 12;
export const SEARCH_MAX_PAGE_SIZE = 24;

/**
 * Annual-tuition bands. The design shows "Any budget"; bands are **euro-only**
 * on purpose — we never convert a currency at a rate we cannot verify, and the UI
 * says so next to the control.
 */
export const tuitionBandSchema = z.enum([
  "any",
  "lt15000", // under €15,000
  "lt25000", // €15,000 – €25,000
  "gt25000", // over €25,000
]);
export type TuitionBand = z.infer<typeof tuitionBandSchema>;

/** How the results page orders the list. `best_match` = verified first, then ranking, then name. */
export const sortSchema = z.enum(["best_match", "name_asc", "tuition_asc"]);
export type SortOption = z.infer<typeof sortSchema>;

/** ISO 639-1 code of the language a programme is taught in, e.g. `en`. */
export const languageCodeSchema = z.string().trim().toLowerCase().length(2);

/** `?country=nl,de` and `?country=nl&country=de` both become ["NL","DE"]. */
function csvToList(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const parts = Array.isArray(value) ? value : [value];
  const items = parts
    .flatMap((part) => String(part).split(","))
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return items.length > 0 ? items : undefined;
}

/** Treat an empty query value (`?page=`) as "not provided". */
function emptyToUndefined(value: unknown): unknown {
  return value === "" ? undefined : value;
}

export const universitySearchQuerySchema = z.object({
  /** Free text, matched against the university name and city. */
  q: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  /**
   * Exact slugs, e.g. `?slug=a&slug=b` or `?slug=a,b`. The Saved page holds slugs (they live in the
   * reader's browser) and needs the same cards the results page renders, so this is a filter on the
   * one search endpoint rather than a second route that would have to be kept in step with it.
   */
  slugs: z.preprocess(csvToList, z.array(slugSchema).max(SEARCH_MAX_PAGE_SIZE).optional()),
  countries: z.preprocess(csvToList, z.array(z.string().trim().toUpperCase().length(2)).max(10).optional()),
  fields: z.preprocess(csvToList, z.array(slugSchema).max(10).optional()),
  degrees: z.preprocess(csvToList, z.array(degreeLevelSchema).max(3).optional()),
  tuition: z.preprocess(emptyToUndefined, tuitionBandSchema.optional().default("any")),
  language: z.preprocess(emptyToUndefined, languageCodeSchema.optional()),
  sort: z.preprocess(emptyToUndefined, sortSchema.optional().default("best_match")),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(1000).default(1)),
  pageSize: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(SEARCH_MAX_PAGE_SIZE).default(SEARCH_DEFAULT_PAGE_SIZE),
  ),
  locale: z.preprocess(emptyToUndefined, z.enum(["en", "fa"]).default("en")),
});
export type UniversitySearchQuery = z.infer<typeof universitySearchQuerySchema>;

export const universitySearchResponseSchema = z.object({
  items: z.array(universityCardSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(SEARCH_MAX_PAGE_SIZE),
  total: z.int().nonnegative(),
  hasMore: z.boolean(),
});
export type UniversitySearchResponse = z.infer<typeof universitySearchResponseSchema>;

/** Turns a query string into the filter object the database query needs. */
export function parseUniversitySearchQuery(searchParams: URLSearchParams): UniversitySearchQuery {
  return universitySearchQuerySchema.parse({
    q: searchParams.get("q") ?? undefined,
    slugs: searchParams.getAll("slug").length > 0 ? searchParams.getAll("slug") : undefined,
    countries: searchParams.getAll("country").length > 0 ? searchParams.getAll("country") : undefined,
    fields: searchParams.getAll("field").length > 0 ? searchParams.getAll("field") : undefined,
    degrees: searchParams.getAll("degree").length > 0 ? searchParams.getAll("degree") : undefined,
    tuition: searchParams.get("tuition") ?? undefined,
    language: searchParams.get("language") ?? undefined,
    sort: searchParams.get("sort") ?? undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
    locale: searchParams.get("locale") ?? undefined,
  });
}
