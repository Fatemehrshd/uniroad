import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  or,
  sql,
  type Column,
  type SQL,
} from "drizzle-orm";
import { pickFeaturedProgram } from "@/lib/filters";
import { bandToRange } from "@/lib/format";
import { imageUrl } from "@/lib/images";
import type {
  CardProgram,
  DegreeLevel,
  Locale,
  SortOption,
  UniversityCard,
  UniversityDeadline,
  UniversityDetail,
  UniversitySearchQuery,
  UniversitySearchResponse,
} from "@/lib/schemas";
import {
  universityCardSchema,
  universityDetailSchema,
  universitySearchResponseSchema,
} from "@/lib/schemas";
import { getDb } from "./index";
import {
  admissionRequirements,
  countries,
  programDeadlines,
  programs,
  rankings,
  studyFields,
  universities,
  universityCosts,
  universityImages,
} from "./schema";

/* ------------------------------------------------------------------ *
 * The only place that reads university data. Pages (server components) and the
 * API routes both call these functions, and every result is validated with the
 * shared Zod schemas before it leaves — so the contract cannot drift.
 * ------------------------------------------------------------------ */

/** Picks the column that matches the requested language. Never returns the wrong one. */
function pick(locale: Locale, en: string | null, fa: string | null): string | null {
  return locale === "fa" ? fa : en;
}

/** `date` columns go through to_char so the payload is always `YYYY-MM-DD` (never a Date object). */
function dateOnly(column: Column): SQL<string | null> {
  return sql<string | null>`to_char(${column}, 'YYYY-MM-DD')`;
}

const DEGREE_ORDER: DegreeLevel[] = ["bachelor", "master", "phd"];

/* ------------------------------------------------------------------ *
 * Filter options (home + results filter panel)
 * ------------------------------------------------------------------ */

export type FilterOptions = {
  countries: { code: string; slug: string; name: string }[];
  fields: { slug: string; name: string }[];
  /**
   * The degree levels that actually have programmes, in the order the design shows them.
   *
   * This is why the filter can be honest: phase 2 stages master's and bachelor's programmes and
   * defers doctoral ones (§4 Q12), so offering "PhD" in the degree control would be offering a choice
   * that returns nothing. A degree appears here when a programme exists for it, and a hand-typed
   * `?degree=phd` still reaches the honest empty state.
   */
  degrees: DegreeLevel[];
};

export async function getFilterOptions(locale: Locale): Promise<FilterOptions> {
  const db = getDb();

  // Ordered by the name the reader sees. Ordering by the English name put the Persian list in an order
  // that looks random to a Persian reader — "آلمان" sitting between "سوئد" and "هلند" because the
  // sort was happening on "Germany" and "Netherlands".
  const countryName = locale === "fa" ? countries.nameFa : countries.nameEn;
  const fieldName = locale === "fa" ? studyFields.nameFa : studyFields.nameEn;

  const [countryRows, fieldRows, degreeRows] = await Promise.all([
    db
      .select()
      .from(countries)
      .where(eq(countries.isActive, true))
      .orderBy(asc(countryName)),
    db
      .select()
      .from(studyFields)
      .where(eq(studyFields.isActive, true))
      .orderBy(asc(studyFields.sortOrder), asc(fieldName)),
    db.selectDistinct({ degreeLevel: programs.degreeLevel }).from(programs),
  ]);

  const presentDegrees = new Set(degreeRows.map((row) => row.degreeLevel));

  return {
    countries: countryRows.map((row) => ({
      code: row.code,
      slug: row.slug,
      name: pick(locale, row.nameEn, row.nameFa) ?? row.nameEn,
    })),
    fields: fieldRows.map((row) => ({
      slug: row.slug,
      name: pick(locale, row.nameEn, row.nameFa) ?? row.nameEn,
    })),
    degrees: DEGREE_ORDER.filter((degree) => presentDegrees.has(degree)),
  };
}

/* ------------------------------------------------------------------ *
 * Search / filter
 * ------------------------------------------------------------------ */

/** Universities that own at least one programme matching the predicate. */
function withPrograms(predicates: SQL[]): SQL {
  return sql`${universities.id} in (select distinct ${programs.universityId} from ${programs} where ${and(...predicates)})`;
}

/** "Best match" = verified first, then the best ranking, then the name. */
function orderFor(sort: SortOption): SQL[] {
  const euroTuition = sql`(select min(p.tuition_amount) from programs p where p.university_id = ${universities.id} and p.tuition_currency = 'EUR')`;
  const bestRank = sql`(select min(r.rank) from rankings r where r.university_id = ${universities.id})`;

  switch (sort) {
    case "name_asc":
      return [asc(universities.nameEn)];
    case "tuition_asc":
      return [sql`${euroTuition} asc nulls last`, asc(universities.nameEn)];
    case "best_match":
    default:
      return [desc(universities.verified), sql`${bestRank} asc nulls last`, asc(universities.nameEn)];
  }
}

function buildConditions(input: UniversitySearchQuery): SQL[] {
  const conditions: SQL[] = [];

  /**
   * Field, degree, language and tuition all live on a **programme** row, so they have to be
   * satisfied by one and the same programme. Asking for "Computer Science · Master" with one
   * EXISTS per filter would also match a university that has a computer-science *bachelor* and
   * an unrelated master's — and the card would then lead with that bachelor's programme under a
   * master's filter. One EXISTS, one row: what the filters promise is what the card shows.
   */
  const programPredicates: SQL[] = [];

  if (input.countries && input.countries.length > 0) {
    conditions.push(inArray(countries.code, input.countries));
  }

  // Exact slugs. The Saved page holds slugs and asks for exactly those cards; the reader's own order
  // is applied where the list is (the page), not here — the database is not asked to guess it.
  if (input.slugs && input.slugs.length > 0) {
    conditions.push(inArray(universities.slug, input.slugs));
  }

  if (input.q) {
    const pattern = `%${input.q}%`;
    const match = or(
      ilike(universities.nameEn, pattern),
      ilike(universities.nameFa, pattern),
      ilike(universities.cityEn, pattern),
      ilike(universities.cityFa, pattern),
    );
    if (match) conditions.push(match);
  }

  if (input.fields && input.fields.length > 0) {
    programPredicates.push(
      sql`${programs.fieldId} in (select ${studyFields.id} from ${studyFields} where ${inArray(studyFields.slug, input.fields)})`,
    );
  }

  if (input.degrees && input.degrees.length > 0) {
    programPredicates.push(inArray(programs.degreeLevel, input.degrees));
  }

  if (input.language) {
    programPredicates.push(sql`${programs.languages} && ARRAY[${input.language}]::text[]`);
  }

  if (input.tuition !== "any") {
    const band = bandToRange(input.tuition);
    programPredicates.push(eq(programs.tuitionCurrency, "EUR"));
    programPredicates.push(isNotNull(programs.tuitionAmount));
    if (band.min !== null) programPredicates.push(sql`${programs.tuitionAmount} >= ${band.min}`);
    if (band.max !== null) programPredicates.push(sql`${programs.tuitionAmount} < ${band.max}`);
  }

  if (programPredicates.length > 0) {
    conditions.push(withPrograms(programPredicates));
  }

  return conditions;
}

export async function searchUniversities(
  input: UniversitySearchQuery,
): Promise<UniversitySearchResponse> {
  const db = getDb();
  const conditions = buildConditions(input);
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (input.page - 1) * input.pageSize;

  const [idRows, countRows] = await Promise.all([
    db
      .select({ id: universities.id })
      .from(universities)
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .where(where)
      .orderBy(...orderFor(input.sort))
      .limit(input.pageSize)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(universities)
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .where(where),
  ]);

  const total = countRows[0]?.total ?? 0;
  const items = await loadCards(
    idRows.map((row) => row.id),
    input,
  );

  return universitySearchResponseSchema.parse({
    items,
    page: input.page,
    pageSize: input.pageSize,
    total,
    hasMore: offset + items.length < total,
  });
}

/** Hydrates up to `pageSize` universities in five batched queries (no N+1). */
async function loadCards(
  ids: string[],
  input: Pick<UniversitySearchQuery, "locale" | "fields" | "degrees" | "tuition" | "language">,
): Promise<UniversityCard[]> {
  if (ids.length === 0) return [];

  const db = getDb();
  const [uniRows, programRows, imageRows, deadlineRows, rankingRows] = await Promise.all([
    db
      .select({
        id: universities.id,
        slug: universities.slug,
        nameEn: universities.nameEn,
        nameFa: universities.nameFa,
        cityEn: universities.cityEn,
        cityFa: universities.cityFa,
        summaryEn: universities.summaryEn,
        summaryFa: universities.summaryFa,
        sourceUrl: universities.sourceUrl,
        verified: universities.verified,
        isSample: universities.isSample,
        textTranslated: universities.textTranslated,
        lastVerified: dateOnly(universities.lastVerified).as("last_verified"),
        countryCode: countries.code,
        countryNameEn: countries.nameEn,
        countryNameFa: countries.nameFa,
      })
      .from(universities)
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .where(inArray(universities.id, ids)),
    db
      .select({
        id: programs.id,
        universityId: programs.universityId,
        nameEn: programs.nameEn,
        nameFa: programs.nameFa,
        degreeLevel: programs.degreeLevel,
        durationMonths: programs.durationMonths,
        languages: programs.languages,
        tuitionAmount: programs.tuitionAmount,
        tuitionCurrency: programs.tuitionCurrency,
        tuitionPeriod: programs.tuitionPeriod,
        tuitionScope: programs.tuitionScope,
        sourceUrl: programs.sourceUrl,
        fieldSlug: studyFields.slug,
        fieldNameEn: studyFields.nameEn,
        fieldNameFa: studyFields.nameFa,
      })
      .from(programs)
      .innerJoin(studyFields, eq(studyFields.id, programs.fieldId))
      .where(inArray(programs.universityId, ids))
      .orderBy(asc(programs.degreeLevel), asc(programs.nameEn)),
    db
      .select()
      .from(universityImages)
      .where(inArray(universityImages.universityId, ids))
      .orderBy(desc(universityImages.isPrimary), asc(universityImages.sortOrder)),
    db
      .select({
        universityId: programDeadlines.universityId,
        audience: programDeadlines.audience,
        termLabel: programDeadlines.termLabel,
        closesOn: dateOnly(programDeadlines.closesOn).as("closes_on"),
        isSample: programDeadlines.isSample,
        sourceUrl: programDeadlines.sourceUrl,
      })
      .from(programDeadlines)
      .where(inArray(programDeadlines.universityId, ids)),
    db
      .select({
        universityId: rankings.universityId,
        rank: rankings.position,
        year: rankings.year,
        sourceName: rankings.sourceName,
        sourceUrl: rankings.sourceUrl,
        notes: rankings.notes,
      })
      .from(rankings)
      .where(inArray(rankings.universityId, ids))
      .orderBy(asc(rankings.position)),
  ]);

  const byId = new Map(uniRows.map((row) => [row.id, row]));
  const { locale } = input;

  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];

    const universityPrograms = programRows.filter((program) => program.universityId === id);
    const featured = chooseFeaturedProgram(universityPrograms, input);
    const primaryImage = imageRows.find((image) => image.universityId === id && image.isPrimary)
      ?? imageRows.find((image) => image.universityId === id);
    const ranking = rankingRows.find((item) => item.universityId === id);
    const deadline = chooseDeadline(
      deadlineRows.filter((item) => item.universityId === id),
    );

    const card: UniversityCard = {
      id: row.id,
      slug: row.slug,
      name: pick(locale, row.nameEn, row.nameFa) ?? row.nameEn,
      country: {
        code: row.countryCode,
        name: pick(locale, row.countryNameEn, row.countryNameFa) ?? row.countryNameEn,
      },
      city: pick(locale, row.cityEn, row.cityFa),
      summary: pick(locale, row.summaryEn, row.summaryFa),
      image: primaryImage
        ? {
            id: primaryImage.id,
            url: imageUrl(primaryImage.storagePath),
            alt: pick(locale, primaryImage.altEn, primaryImage.altFa) ?? primaryImage.altEn,
            width: primaryImage.width,
            height: primaryImage.height,
            credit: {
              author: primaryImage.creditAuthor,
              license: primaryImage.creditLicense,
              licenseUrl: primaryImage.creditUrl,
            },
            isPrimary: primaryImage.isPrimary,
          }
        : null,
      degrees: DEGREE_ORDER.filter((degree) =>
        universityPrograms.some((program) => program.degreeLevel === degree),
      ),
      fields: uniqueFields(universityPrograms, locale),
      bestRanking: ranking
        ? {
            rank: ranking.rank,
            year: ranking.year,
            sourceName: ranking.sourceName,
            sourceUrl: ranking.sourceUrl,
            notes: ranking.notes,
          }
        : null,
      featuredProgram: featured,
      nextDeadline: deadline,
      trust: {
        sourceUrl: row.sourceUrl,
        lastVerified: row.lastVerified,
        verified: row.verified,
        isSample: row.isSample,
        textTranslated: row.textTranslated,
      },
    };

    return [universityCardSchema.parse(card)];
  });
}

type ProgramRow = {
  id: string;
  nameEn: string;
  nameFa: string;
  degreeLevel: DegreeLevel;
  durationMonths: number | null;
  languages: string[];
  tuitionAmount: string | null;
  tuitionCurrency: string | null;
  tuitionPeriod: "year" | "semester" | "month" | "one_time" | null;
  tuitionScope: "programme" | "university" | null;
  sourceUrl: string;
  fieldSlug: string;
  fieldNameEn: string;
  fieldNameFa: string;
};

function uniqueFields(rows: ProgramRow[], locale: Locale) {
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (!seen.has(row.fieldSlug)) {
      seen.set(row.fieldSlug, pick(locale, row.fieldNameEn, row.fieldNameFa) ?? row.fieldNameEn);
    }
  }
  return [...seen].map(([slug, name]) => ({ slug, name }));
}

/**
 * The programme the card leads with: the one the user filtered for when there is one
 * (that is what makes the results feel like an answer rather than a list), otherwise the
 * first programme in the database order (bachelor → master → phd, then name).
 *
 * The rule itself lives in [`filters.ts`](src/lib/filters.ts) with the rest of the filter
 * logic, so it can be unit-tested without a database.
 */
function chooseFeaturedProgram(
  rows: ProgramRow[],
  input: Pick<UniversitySearchQuery, "locale"> &
    Partial<Pick<UniversitySearchQuery, "fields" | "degrees" | "tuition" | "language">>,
): CardProgram | null {
  const chosen = pickFeaturedProgram(rows, {
    fields: input.fields ?? [],
    degrees: input.degrees ?? [],
    tuition: input.tuition ?? "any",
    language: input.language,
  });
  if (!chosen) return null;

  return {
    id: chosen.id,
    name: pick(input.locale, chosen.nameEn, chosen.nameFa) ?? chosen.nameEn,
    degreeLevel: chosen.degreeLevel,
    fieldSlug: chosen.fieldSlug,
    fieldName: pick(input.locale, chosen.fieldNameEn, chosen.fieldNameFa) ?? chosen.fieldNameEn,
    durationMonths: chosen.durationMonths,
    languages: chosen.languages,
    tuition:
      chosen.tuitionAmount !== null
        ? {
            amount: Number(chosen.tuitionAmount),
            currency: chosen.tuitionCurrency ?? "EUR",
            period: chosen.tuitionPeriod ?? "year",
          }
        : null,
    tuitionScope: chosen.tuitionScope ?? null,
    sourceUrl: chosen.sourceUrl,
  };
}

/** The soonest deadline that still has a date; international applicants win a tie. */
function chooseDeadline(rows: UniversityDeadline[]): UniversityDeadline | null {
  const dated = rows.filter((row) => row.closesOn !== null);
  if (dated.length === 0) return null;

  const sorted = [...dated].sort((a, b) => {
    const byDate = (a.closesOn ?? "").localeCompare(b.closesOn ?? "");
    if (byDate !== 0) return byDate;
    if (a.audience !== b.audience) return a.audience === "international" ? -1 : 1;
    return 0;
  });

  return sorted[0] ?? null;
}

/* ------------------------------------------------------------------ *
 * One university — everything the detail page needs
 * ------------------------------------------------------------------ */

export async function getUniversityDetail(
  slug: string,
  locale: Locale,
): Promise<UniversityDetail | null> {
  const db = getDb();

  const [row] = await db
    .select({
      id: universities.id,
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
      isSample: universities.isSample,
      textTranslated: universities.textTranslated,
      lastVerified: dateOnly(universities.lastVerified).as("last_verified"),
      updatedAt: universities.updatedAt,
      countryCode: countries.code,
      countryNameEn: countries.nameEn,
      countryNameFa: countries.nameFa,
    })
    .from(universities)
    .innerJoin(countries, eq(countries.id, universities.countryId))
    .where(eq(universities.slug, slug))
    .limit(1);

  if (!row) return null;

  const [programRows, imageRows, costRows, admissionRows, rankingRows, deadlineRows] =
    await Promise.all([
      db
        .select({
          id: programs.id,
          nameEn: programs.nameEn,
          nameFa: programs.nameFa,
          degreeLevel: programs.degreeLevel,
          durationMonths: programs.durationMonths,
          languages: programs.languages,
          tuitionAmount: programs.tuitionAmount,
          tuitionCurrency: programs.tuitionCurrency,
          tuitionPeriod: programs.tuitionPeriod,
          tuitionScope: programs.tuitionScope,
          sourceUrl: programs.sourceUrl,
          officialUrl: programs.officialUrl,
          descriptionEn: programs.descriptionEn,
          descriptionFa: programs.descriptionFa,
          verified: programs.verified,
          isSample: programs.isSample,
          textTranslated: programs.textTranslated,
          lastVerified: dateOnly(programs.lastVerified).as("last_verified"),
          fieldSlug: studyFields.slug,
          fieldNameEn: studyFields.nameEn,
          fieldNameFa: studyFields.nameFa,
        })
        .from(programs)
        .innerJoin(studyFields, eq(studyFields.id, programs.fieldId))
        .where(eq(programs.universityId, row.id))
        .orderBy(asc(programs.degreeLevel), asc(programs.nameEn)),
      db
        .select()
        .from(universityImages)
        .where(eq(universityImages.universityId, row.id))
        .orderBy(desc(universityImages.isPrimary), asc(universityImages.sortOrder)),
      db
        .select()
        .from(universityCosts)
        .where(eq(universityCosts.universityId, row.id))
        .orderBy(asc(universityCosts.category)),
      db
        .select()
        .from(admissionRequirements)
        .where(eq(admissionRequirements.universityId, row.id))
        .orderBy(asc(admissionRequirements.sortOrder)),
      db
        .select()
        .from(rankings)
        .where(eq(rankings.universityId, row.id))
        .orderBy(asc(rankings.position)),
      db
        .select({
          audience: programDeadlines.audience,
          termLabel: programDeadlines.termLabel,
          closesOn: dateOnly(programDeadlines.closesOn).as("closes_on"),
          isSample: programDeadlines.isSample,
          sourceUrl: programDeadlines.sourceUrl,
        })
        .from(programDeadlines)
        .where(eq(programDeadlines.universityId, row.id))
        .orderBy(asc(programDeadlines.closesOn)),
    ]);

  const primaryImage = imageRows.find((image) => image.isPrimary) ?? imageRows[0];
  const programsWithFields = programRows.map((program) => ({
    ...program,
    universityId: row.id,
  }));

  const mapImage = (image: (typeof imageRows)[number]): UniversityDetail["images"][number] => ({
    id: image.id,
    url: imageUrl(image.storagePath),
    alt: pick(locale, image.altEn, image.altFa) ?? image.altEn,
    width: image.width,
    height: image.height,
    credit: {
      author: image.creditAuthor,
      license: image.creditLicense,
      licenseUrl: image.creditUrl,
    },
    isPrimary: image.isPrimary,
  });

  const detail: UniversityDetail = {
    id: row.id,
    slug: row.slug,
    name: pick(locale, row.nameEn, row.nameFa) ?? row.nameEn,
    country: {
      code: row.countryCode,
      name: pick(locale, row.countryNameEn, row.countryNameFa) ?? row.countryNameEn,
    },
    city: pick(locale, row.cityEn, row.cityFa),
    summary: pick(locale, row.summaryEn, row.summaryFa),
    image: primaryImage ? mapImage(primaryImage) : null,
    degrees: DEGREE_ORDER.filter((degree) =>
      programRows.some((program) => program.degreeLevel === degree),
    ),
    fields: uniqueFields(programsWithFields, locale),
    bestRanking: rankingRows[0]
      ? {
          rank: rankingRows[0].position,
          year: rankingRows[0].year,
          sourceName: rankingRows[0].sourceName,
          sourceUrl: rankingRows[0].sourceUrl,
          notes: rankingRows[0].notes,
        }
      : null,
    featuredProgram: chooseFeaturedProgram(programsWithFields, {
      locale,
      fields: undefined,
      degrees: undefined,
    }),
    nextDeadline: chooseDeadline(deadlineRows),
    trust: {
      sourceUrl: row.sourceUrl,
      lastVerified: row.lastVerified,
      verified: row.verified,
      isSample: row.isSample,
      textTranslated: row.textTranslated,
    },
    websiteUrl: row.websiteUrl,
    institutionType: row.institutionType,
    foundedYear: row.foundedYear,
    studentCount: row.studentCount,
    description: pick(locale, row.descriptionEn, row.descriptionFa),
    images: imageRows.map(mapImage),
    programs: programRows.map((program) => ({
      id: program.id,
      name: pick(locale, program.nameEn, program.nameFa) ?? program.nameEn,
      degreeLevel: program.degreeLevel,
      fieldSlug: program.fieldSlug,
      fieldName: pick(locale, program.fieldNameEn, program.fieldNameFa) ?? program.fieldNameEn,
      durationMonths: program.durationMonths,
      languages: program.languages,
      tuition:
        program.tuitionAmount !== null
          ? {
              amount: Number(program.tuitionAmount),
              currency: program.tuitionCurrency ?? "EUR",
              period: program.tuitionPeriod ?? "year",
            }
          : null,
      tuitionScope: program.tuitionScope,
      officialUrl: program.officialUrl,
      description: pick(locale, program.descriptionEn, program.descriptionFa),
      trust: {
        sourceUrl: program.sourceUrl,
        lastVerified: program.lastVerified,
        verified: program.verified,
        isSample: program.isSample,
        textTranslated: program.textTranslated,
      },
    })),
    costs: costRows.map((cost) => ({
      id: cost.id,
      category: cost.category,
      audience: cost.audience,
      label: pick(locale, cost.labelEn, cost.labelFa) ?? cost.labelEn,
      amount: cost.amount !== null ? Number(cost.amount) : null,
      currency: cost.currency,
      period: cost.period,
      notes: pick(locale, cost.notesEn, cost.notesFa),
      trust: {
        sourceUrl: cost.sourceUrl,
        lastVerified: cost.lastVerified,
        verified: cost.verified,
        isSample: cost.isSample,
        textTranslated: cost.textTranslated,
      },
    })),
    admission: {
      domestic: admissionRows
        .filter((item) => item.audience === "domestic")
        .map((item) => mapAdmission(item, locale)),
      international: admissionRows
        .filter((item) => item.audience === "international")
        .map((item) => mapAdmission(item, locale)),
    },
    rankings: rankingRows.map((ranking) => ({
      rank: ranking.position,
      year: ranking.year,
      sourceName: ranking.sourceName,
      sourceUrl: ranking.sourceUrl,
      notes: ranking.notes,
    })),
    deadlines: deadlineRows,
    updatedAt: row.updatedAt.toISOString(),
  };

  return universityDetailSchema.parse(detail);
}

function mapAdmission(
  item: typeof admissionRequirements.$inferSelect,
  locale: Locale,
): UniversityDetail["admission"]["international"][number] {
  return {
    id: item.id,
    audience: item.audience,
    degreeLevel: item.degreeLevel,
    title: pick(locale, item.titleEn, item.titleFa) ?? item.titleEn,
    description: pick(locale, item.descriptionEn, item.descriptionFa) ?? item.descriptionEn,
    isRequired: item.isRequired,
    minGpa: item.minGpa !== null ? Number(item.minGpa) : null,
    languageTest: item.languageTest,
    minLanguageScore:
      item.minLanguageScore !== null ? Number(item.minLanguageScore) : null,
    trust: {
      sourceUrl: item.sourceUrl,
      lastVerified: item.lastVerified as string | null,
      verified: item.verified,
      isSample: item.isSample,
      textTranslated: item.textTranslated,
    },
  };
}

/** True when the database has at least one university — used by the readiness check. */
export async function countUniversities(): Promise<number> {
  const db = getDb();
  const [row] = await db.select({ total: sql<number>`count(*)::int` }).from(universities);
  return row?.total ?? 0;
}

/* ------------------------------------------------------------------ *
 * The admin panel's list (phase 4)
 * ------------------------------------------------------------------ */

export type AdminUniversityRow = {
  slug: string;
  nameEn: string;
  nameFa: string;
  countryName: string;
  verified: boolean;
  isSample: boolean;
  lastVerified: string | null;
  /** Whether there is a page to check the profile against — the one thing verifying requires. */
  hasSource: boolean;
  programs: number;
  costs: number;
  admission: number;
  deadlines: number;
};

/**
 * Every university, with its verified state and how many child rows we hold for it.
 *
 * One query with counted sub-selects rather than a count per row: the panel lists nineteen profiles
 * today and would list thirty later, and a page that fans out is a page that gets slower as the data
 * grows. This is a read for a person reviewing data, so it is not cached and not paginated — it is
 * meant to be read whole.
 */
export async function listUniversitiesForAdmin(): Promise<AdminUniversityRow[]> {
  const db = getDb();

  const rows = await db
    .select({
      slug: universities.slug,
      nameEn: universities.nameEn,
      nameFa: universities.nameFa,
      countryName: countries.nameEn,
      verified: universities.verified,
      isSample: universities.isSample,
      sourceUrl: universities.sourceUrl,
      lastVerified: dateOnly(universities.lastVerified).as("last_verified"),
      programs: sql<number>`(select count(*)::int from ${programs} where ${programs.universityId} = ${universities.id})`,
      costs: sql<number>`(select count(*)::int from ${universityCosts} where ${universityCosts.universityId} = ${universities.id})`,
      admission: sql<number>`(select count(*)::int from ${admissionRequirements} where ${admissionRequirements.universityId} = ${universities.id})`,
      deadlines: sql<number>`(select count(*)::int from ${programDeadlines} where ${programDeadlines.universityId} = ${universities.id})`,
    })
    .from(universities)
    .innerJoin(countries, eq(countries.id, universities.countryId))
    .orderBy(asc(universities.nameEn));

  return rows.map((row) => ({
    slug: row.slug,
    nameEn: row.nameEn,
    nameFa: row.nameFa,
    countryName: row.countryName,
    verified: row.verified,
    isSample: row.isSample,
    lastVerified: row.lastVerified,
    hasSource: row.sourceUrl.trim() !== "",
    programs: row.programs,
    costs: row.costs,
    admission: row.admission,
    deadlines: row.deadlines,
  }));
}
