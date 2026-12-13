import type {
  DegreeLevel,
  Locale,
  TuitionBand,
  UniversityDeadline,
  UniversitySearchQuery,
} from "@/lib/schemas";
import {
  degreeLevelSchema,
  slugSchema,
  sortSchema,
  tuitionBandSchema,
  universitySearchQuerySchema,
} from "@/lib/schemas";
import { bandToRange, localIsoDate } from "./format";

/* ------------------------------------------------------------------ *
 * The results page owns its state in the URL. Everything that turns a filter
 * object into query parameters (and back) lives here, so the chips, the filter
 * panel, the sort control and the language switcher can never disagree.
 * ------------------------------------------------------------------ */

export type SearchFilters = {
  q?: string;
  countries: string[]; // ISO codes, e.g. ["NL","DE"]
  fields: string[]; // field slugs
  degrees: DegreeLevel[];
  tuition: TuitionBand;
  language?: string; // ISO 639-1
  sort: "best_match" | "name_asc" | "tuition_asc";
  page: number;
};

export const EMPTY_FILTERS: SearchFilters = {
  countries: [],
  fields: [],
  degrees: [],
  tuition: "any",
  sort: "best_match",
  page: 1,
};

/**
 * The home page's starting selection, exactly as the design shows it: the field reads
 * "Computer Science", the degree control has **Master** on. One constant feeds the filter
 * card's defaults, the featured card, "A few places to begin" and the "See all results"
 * link, so those four can never disagree (the design's own subtitle is
 * "Computer Science · Master · Europe").
 */
export const HOME_STARTER_FILTERS: SearchFilters = {
  ...EMPTY_FILTERS,
  fields: ["computer-science"],
  degrees: ["master"],
};

export const TUITION_BANDS = tuitionBandSchema.options;
export const SORT_OPTIONS = sortSchema.options;

function firstValue(value: string | string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "" ? undefined : raw;
}

function listValue(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  const raw = Array.isArray(value) ? value : [value];
  return raw
    .flatMap((item) => item.split(","))
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Reads the filters out of a page's `searchParams` (the shape Next hands to a page). */
export function readFilters(
  searchParams: Record<string, string | string[] | undefined>,
): SearchFilters {
  const page = Number(firstValue(searchParams.page) ?? 1);

  return {
    q: readQuery(firstValue(searchParams.q)),
    countries: keep(listValue(searchParams.country).map((code) => code.toUpperCase()), isCountryCode, MAX_ACTIVE.countries),
    fields: keep(listValue(searchParams.field), isSlug, MAX_ACTIVE.fields),
    degrees: keep(listValue(searchParams.degree), isDegree, MAX_ACTIVE.degrees) as DegreeLevel[],
    tuition: oneOf(firstValue(searchParams.tuition), TUITION_BANDS, "any"),
    language: readLanguage(firstValue(searchParams.language)),
    sort: oneOf(firstValue(searchParams.sort), SORT_OPTIONS, "best_match"),
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
  };
}

/**
 * The same limits `universitySearchQuerySchema` enforces, applied here by **dropping** what does not
 * fit rather than by rejecting the whole URL.
 *
 * Everything in the query string is hand-editable, and a shared or crawled link is not a bug in the
 * reader's typing: `?q=a`, `?degree=diploma`, `?country=USA`, `?language=english`, `?page=9999` all
 * used to reach the search schema, throw a `ZodError` inside a server component, and render the
 * full-page "Something went wrong" screen with no way back except editing the URL. An unusable value
 * is a filter that was not applied — which is what the filter row already says.
 */
const MAX_ACTIVE = { countries: 10, fields: 10, degrees: 3 };
const MAX_PAGE = 1000;

function keep<T>(values: T[], ok: (value: T) => boolean, max: number): T[] {
  return values.filter(ok).slice(0, max);
}

function isCountryCode(value: string): boolean {
  return /^[A-Z]{2}$/.test(value);
}

function isSlug(value: string): boolean {
  return slugSchema.safeParse(value).success;
}

function isDegree(value: string): value is DegreeLevel {
  return (degreeLevelSchema.options as readonly string[]).includes(value);
}

/** Free text the schema accepts: 2–80 characters once trimmed. */
function readQuery(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed !== undefined && trimmed.length >= 2 && trimmed.length <= 80 ? trimmed : undefined;
}

/** An ISO 639-1 code, or nothing. */
function readLanguage(value: string | undefined): string | undefined {
  const lower = value?.trim().toLowerCase();
  return lower !== undefined && /^[a-z]{2}$/.test(lower) ? lower : undefined;
}

/** Filters → query object. Unset filters are omitted so URLs stay short and shareable. */
export function filtersToQuery(filters: SearchFilters): Record<string, string> {
  const query: Record<string, string> = {};

  if (filters.q) query.q = filters.q;
  if (filters.countries.length > 0) query.country = filters.countries.join(",");
  if (filters.fields.length > 0) query.field = filters.fields.join(",");
  if (filters.degrees.length > 0) query.degree = filters.degrees.join(",");
  if (filters.tuition !== "any") query.tuition = filters.tuition;
  if (filters.language) query.language = filters.language;
  if (filters.sort !== "best_match") query.sort = filters.sort;
  if (filters.page > 1) query.page = String(filters.page);

  return query;
}

/** Same, as a query string (no leading `?`), for `Link` hrefs and the API call. */
export function filtersToSearchString(filters: SearchFilters): string {
  const params = new URLSearchParams(filtersToQuery(filters));
  return params.toString();
}

/**
 * The filter state the pages hold, turned into the query object the database layer wants.
 * The UI state and the DB query therefore come from one source, never two parsers.
 */
export function filtersToSearchQuery(
  filters: SearchFilters,
  locale: Locale,
): UniversitySearchQuery {
  return universitySearchQuerySchema.parse({
    q: filters.q,
    countries: filters.countries,
    fields: filters.fields,
    degrees: filters.degrees,
    tuition: filters.tuition,
    language: filters.language,
    sort: filters.sort,
    page: filters.page,
    locale,
  });
}

/** Adds or removes one value of a multi-select filter and resets to page 1. */
export function toggleValue<T extends string>(values: T[], value: T): T[] {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];
}

export function toggleCountry(filters: SearchFilters, code: string): SearchFilters {
  return { ...filters, countries: toggleValue(filters.countries, code.toUpperCase()), page: 1 };
}

export function toggleField(filters: SearchFilters, slug: string): SearchFilters {
  return { ...filters, fields: toggleValue(filters.fields, slug), page: 1 };
}

export function toggleDegree(filters: SearchFilters, degree: DegreeLevel): SearchFilters {
  return { ...filters, degrees: toggleValue(filters.degrees, degree), page: 1 };
}

/**
 * The programme a card leads with. Every filter the card could otherwise contradict narrows
 * the pool — field, degree, tuition band, language — because a university matched by
 * "over €25,000" must not lead with a €12,500 programme. Each step falls back to the pool it
 * started from, so a university that matched the query always shows some programme.
 *
 * The database row satisfies this shape, which keeps the rule unit-testable without a database.
 */
export type FeaturedProgramCandidate = {
  fieldSlug: string;
  degreeLevel: DegreeLevel;
  languages: string[];
  tuitionAmount: string | number | null;
  tuitionCurrency?: string | null;
};

export function pickFeaturedProgram<T extends FeaturedProgramCandidate>(
  rows: T[],
  filters: Pick<SearchFilters, "fields" | "degrees" | "tuition" | "language">,
): T | null {
  const narrow = (pool: T[], predicate: (row: T) => boolean): T[] => {
    const matching = pool.filter(predicate);
    return matching.length > 0 ? matching : pool;
  };

  let pool = rows;

  if (filters.fields.length > 0) {
    const { fields } = filters;
    pool = narrow(pool, (row) => fields.includes(row.fieldSlug));
  }

  if (filters.degrees.length > 0) {
    const { degrees } = filters;
    pool = narrow(pool, (row) => degrees.includes(row.degreeLevel));
  }

  if (filters.tuition !== "any") {
    // Exactly the comparison the SQL filter makes: euro-priced programmes inside the band.
    const band = bandToRange(filters.tuition);
    pool = narrow(pool, (row) => {
      if (row.tuitionAmount === null || (row.tuitionCurrency ?? "EUR") !== "EUR") return false;
      const amount = Number(row.tuitionAmount);
      if (band.min !== null && amount < band.min) return false;
      if (band.max !== null && amount >= band.max) return false;
      return true;
    });
  }

  if (filters.language) {
    const { language } = filters;
    pool = narrow(pool, (row) => row.languages.includes(language));
  }

  return pool[0] ?? null;
}

/**
 * The soonest upcoming deadline (`closesOn >= today`) that still has a date; international
 * applicants win a tie. Past deadlines are excluded so an expired date never shows as upcoming.
 */
export function pickNextDeadline(
  rows: UniversityDeadline[],
  today: string = localIsoDate(new Date()),
): UniversityDeadline | null {
  const upcoming = rows.filter((row) => row.closesOn !== null && row.closesOn >= today);
  if (upcoming.length === 0) return null;

  const sorted = [...upcoming].sort((a, b) => {
    const byDate = (a.closesOn ?? "").localeCompare(b.closesOn ?? "");
    if (byDate !== 0) return byDate;
    if (a.audience !== b.audience) return a.audience === "international" ? -1 : 1;
    return 0;
  });

  return sorted[0] ?? null;
}

/** How many filters are on — the mobile row reads "Filters · 5 active". */
export function activeFilterCount(filters: SearchFilters): number {
  return (
    (filters.q ? 1 : 0) +
    filters.countries.length +
    filters.fields.length +
    filters.degrees.length +
    (filters.tuition !== "any" ? 1 : 0) +
    (filters.language ? 1 : 0)
  );
}

/** Human descriptions of the active filters, used for the removable chips. */
export type FilterChip = {
  key: string;
  label: string;
  filters: SearchFilters; // the state after removing this chip
};

/**
 * Builds the chip row. Country chips collapse into one "3 countries" chip, exactly like
 * the design, so a long country list does not push the results off the screen.
 */
export function buildFilterChips(
  filters: SearchFilters,
  labels: {
    fieldName: (slug: string) => string;
    countryCount: (count: number) => string;
    degreeLevel: (degree: DegreeLevel) => string;
    tuition: (band: TuitionBand) => string;
    language: (code: string) => string;
  },
): FilterChip[] {
  const chips: FilterChip[] = [];

  if (filters.q) {
    chips.push({
      key: "q",
      label: filters.q,
      filters: { ...filters, q: undefined, page: 1 },
    });
  }

  for (const slug of filters.fields) {
    chips.push({
      key: `field:${slug}`,
      // The localised catalogue name, so the Persian chip reads "علوم کامپیوتر" and not the slug.
      label: labels.fieldName(slug),
      filters: { ...filters, fields: filters.fields.filter((item) => item !== slug), page: 1 },
    });
  }

  for (const degree of filters.degrees) {
    chips.push({
      key: `degree:${degree}`,
      label: labels.degreeLevel(degree),
      filters: { ...filters, degrees: filters.degrees.filter((item) => item !== degree), page: 1 },
    });
  }

  if (filters.countries.length > 0) {
    chips.push({
      key: "countries",
      label: labels.countryCount(filters.countries.length),
      filters: { ...filters, countries: [], page: 1 },
    });
  }

  if (filters.tuition !== "any") {
    chips.push({
      key: "tuition",
      label: labels.tuition(filters.tuition),
      filters: { ...filters, tuition: "any", page: 1 },
    });
  }

  if (filters.language) {
    chips.push({
      key: "language",
      label: labels.language(filters.language),
      filters: { ...filters, language: undefined, page: 1 },
    });
  }

  return chips;
}
