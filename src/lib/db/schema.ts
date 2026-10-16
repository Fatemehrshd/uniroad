import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

/**
 * Drizzle mirror of [`docs/db-schema.md`](../../docs/db-schema.md).
 * 6 enums, 12 tables: 9 data tables (+ trust columns), 2 chatbot tables, 1 feedback table.
 */

// --- enums ---------------------------------------------------------------------

export const degreeLevelEnum = pgEnum("degree_level", [
  "bachelor",
  "master",
  "phd",
]);

export const audienceEnum = pgEnum("audience", ["domestic", "international"]);

export const costCategoryEnum = pgEnum("cost_category", [
  "tuition",
  "living",
  "insurance",
  "application_fee",
  "other",
]);

export const costPeriodEnum = pgEnum("cost_period", [
  "year",
  "semester",
  "month",
  "one_time",
]);

export const docTypeEnum = pgEnum("doc_type", [
  "official_page",
  "wikipedia",
  "wikidata",
  "commons",
  "other",
]);

export const feedbackRatingEnum = pgEnum("feedback_rating", [
  "helpful",
  "not_helpful",
]);

/**
 * What a programme's tuition figure is. `programme` = the university publishes a fee for this
 * programme; `university` = the figure is its published one for this level (which is how a German
 * university that charges only a Semesterbeitrag is recorded). An enum rather than free text, like
 * every other fixed list here, so the database cannot hold a third answer.
 */
export const tuitionScopeEnum = pgEnum("tuition_scope", ["programme", "university"]);

// --- shared pieces -------------------------------------------------------------

/**
 * The trust block every data table ends with (db-schema.md §1.2). It powers the
 * `Source ↗ · Last verified: …` line under every block in the UI.
 *
 * `is_sample` defaults to **true** on purpose: the safe failure mode is showing the
 * "sample data" warning on a row somebody forgot to mark, never silently presenting
 * an unverified row as real data.
 */
const trustColumns = {
  sourceUrl: text("source_url").notNull(),
  lastVerified: date("last_verified"),
  verified: boolean("verified").notNull().default(false),
  isSample: boolean("is_sample").notNull().default(true),
};

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

/**
 * The machine-translation flag, on the four tables that carry free-text `_fa` columns
 * (phase-2 spec §2 "Database").
 *
 * `textTranslated` is what lets the UI say "machine-translated" beside `Source ↗`: the reader's real
 * question is whether the university wrote that Persian, and the answer is no. `translatedFromHash`
 * is the hash of the English text the Persian was produced from, so a source page that changes
 * **invalidates** the translation instead of leaving stale Persian prose behind — the importer
 * refuses a translation whose hash no longer matches rather than quietly keeping it.
 *
 * Names and cities do not use it: those are written by hand and are not translations.
 */
const translationColumns = {
  textTranslated: boolean("text_translated").notNull().default(false),
  translatedFromHash: text("translated_from_hash"),
};

// --- data tables ---------------------------------------------------------------

/** Tiny lookup table — only active countries appear in the filter. */
export const countries = pgTable("countries", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: char("code", { length: 2 }).notNull().unique(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameFa: text("name_fa").notNull(),
  isActive: boolean("is_active").notNull().default(true),
});

/** The "field of study" filter chips, in `sortOrder`. */
export const studyFields = pgTable("study_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameFa: text("name_fa").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
});

export const universities = pgTable(
  "universities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    /**
     * The Wikidata QID the identity values came from, e.g. `Q752` for TU Delft.
     *
     * Two jobs: provenance (the "Source ↗" of a university's own facts) and re-run dedupe —
     * the same institution matched twice must stay one row. Nullable because phase-1 sample
     * rows predate it.
     */
    wikidataId: text("wikidata_id").unique(),
    nameEn: text("name_en").notNull(),
    nameFa: text("name_fa").notNull(),
    countryId: uuid("country_id")
      .notNull()
      .references(() => countries.id),
    /**
     * Where the university is. Nullable because Wikidata does not always say: Wageningen has
     * coordinates and no `P131`, and inventing its city would break the phase's first rule. The card
     * and the page already render without it.
     */
    cityEn: text("city_en"),
    cityFa: text("city_fa"),
    websiteUrl: text("website_url").notNull(),
    /** public / private — null when the official source does not say. */
    institutionType: text("institution_type"),
    foundedYear: integer("founded_year"),
    studentCount: integer("student_count"),
    summaryEn: text("summary_en"),
    summaryFa: text("summary_fa"),
    descriptionEn: text("description_en"),
    descriptionFa: text("description_fa"),
    logoUrl: text("logo_url"),
    ...translationColumns,
    ...trustColumns,
    ...timestamps,
  },
  (table) => [index("universities_country_id_idx").on(table.countryId)],
);

export const universityImages = pgTable(
  "university_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id, { onDelete: "cascade" }),
    /** Path inside the storage bucket; phase 1 ships files under `public/`. */
    storagePath: text("storage_path").notNull(),
    altEn: text("alt_en").notNull(),
    altFa: text("alt_fa").notNull(),
    /** Required by the Commons licence — never optional. */
    creditAuthor: text("credit_author").notNull(),
    creditLicense: text("credit_license").notNull(),
    creditUrl: text("credit_url").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...trustColumns,
  },
  (table) => [
    index("university_images_university_id_idx").on(table.universityId),
  ],
);

/** One row per field × degree × university. */
export const programs = pgTable(
  "programs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id, { onDelete: "cascade" }),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => studyFields.id),
    degreeLevel: degreeLevelEnum("degree_level").notNull(),
    nameEn: text("name_en").notNull(),
    nameFa: text("name_fa").notNull(),
    durationMonths: integer("duration_months"),
    /** ISO 639-1 codes, e.g. `{en}` or `{en,nl}`. */
    languages: text("languages")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    /** Empty when the official page does not state a fee. */
    tuitionAmount: numeric("tuition_amount", { precision: 10, scale: 2 }),
    tuitionCurrency: char("tuition_currency", { length: 3 }),
    tuitionPeriod: costPeriodEnum("tuition_period"),
    /**
     * `programme` = the university publishes a fee for this programme; `university` = the figure is
     * its published one for this level. The page says which, because a level-wide figure presented as
     * a programme's own price is a claim the university never made.
     */
    tuitionScope: tuitionScopeEnum("tuition_scope"),
    /** The official program page — the link the user clicks. */
    officialUrl: text("official_url").notNull(),
    descriptionEn: text("description_en"),
    descriptionFa: text("description_fa"),
    ...translationColumns,
    ...trustColumns,
    ...timestamps,
  },
  (table) => [
    index("programs_university_id_idx").on(table.universityId),
    index("programs_field_degree_idx").on(table.fieldId, table.degreeLevel),
  ],
);

export const programDeadlines = pgTable(
  "program_deadlines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Always set, so university-wide deadlines have somewhere to live. */
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id),
    programId: uuid("program_id").references(() => programs.id),
    audience: audienceEnum("audience").notNull(),
    termLabel: text("term_label").notNull(),
    opensOn: date("opens_on"),
    closesOn: date("closes_on"),
    notesEn: text("notes_en"),
    notesFa: text("notes_fa"),
    ...trustColumns,
  },
  (table) => [
    index("program_deadlines_university_id_idx").on(table.universityId),
  ],
);

/** `audience` is what makes the Domestic / International tabs. */
export const admissionRequirements = pgTable(
  "admission_requirements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id),
    /** null = applies to the whole university. */
    programId: uuid("program_id").references(() => programs.id),
    audience: audienceEnum("audience").notNull(),
    /** null = applies to every level. */
    degreeLevel: degreeLevelEnum("degree_level"),
    titleEn: text("title_en").notNull(),
    titleFa: text("title_fa").notNull(),
    descriptionEn: text("description_en").notNull(),
    descriptionFa: text("description_fa").notNull(),
    isRequired: boolean("is_required").notNull().default(false),
    minGpa: numeric("min_gpa", { precision: 4, scale: 2 }),
    languageTest: text("language_test"),
    minLanguageScore: numeric("min_language_score", {
      precision: 4,
      scale: 1,
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    ...translationColumns,
    ...trustColumns,
  },
  (table) => [
    index("admission_requirements_university_audience_idx").on(
      table.universityId,
      table.audience,
    ),
  ],
);

/** Powers the "Costs" and "Insurance" blocks, including the application fee row. */
export const universityCosts = pgTable(
  "university_costs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id),
    /** null = the same for everyone. */
    audience: audienceEnum("audience"),
    category: costCategoryEnum("category").notNull(),
    labelEn: text("label_en").notNull(),
    labelFa: text("label_fa").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }),
    currency: char("currency", { length: 3 }),
    period: costPeriodEnum("period"),
    notesEn: text("notes_en"),
    notesFa: text("notes_fa"),
    ...translationColumns,
    ...trustColumns,
  },
  (table) => [
    index("university_costs_university_id_idx").on(table.universityId),
  ],
);

/** Manual entry only — rankings are never scraped. */
export const rankings = pgTable(
  "rankings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id),
    position: integer("rank").notNull(),
    year: integer("year").notNull(),
    sourceName: text("source_name").notNull(),
    sourceUrl: text("source_url").notNull(),
    notes: text("notes"),
    verified: boolean("verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("rankings_university_source_year_idx").on(
      table.universityId,
      table.sourceName,
      table.year,
    ),
  ],
);

// --- chatbot memory (RAG) ------------------------------------------------------

/** One row per official page whose text we stored for the chatbot. */
export const sources = pgTable("sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  url: text("url").notNull().unique(),
  title: text("title").notNull(),
  publisher: text("publisher"),
  docType: docTypeEnum("doc_type").notNull(),
  language: char("language", { length: 2 }).notNull(),
  textContent: text("text_content").notNull(),
  /** Detects when the page changed since we stored it. */
  contentHash: text("content_hash").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  isActive: boolean("is_active").notNull().default(true),
});

/**
 * The RAG pieces the chatbot searches.
 *
 * `embedding` is nullable on purpose: a chunk that has not been embedded yet (or is being re-embedded
 * after a model change) is a normal intermediate state, and `NOT NULL` would force a migration later.
 *
 * The width is **1024**, migrated from 768 by `0006`. 768 came from Gemini's `text-embedding-004`,
 * which never ran on this machine; the provider the phase actually uses, Voyage, has no 768-wide model
 * and refuses to truncate to one, so the column follows the model. `EMBEDDING_DIMENSIONS` in
 * `src/lib/chat/dimensions.ts` is the same number, and the ingest refuses to write a vector whose
 * width disagrees with it.
 */
export const docChunks = pgTable(
  "doc_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    /** Denormalised on purpose: lets us search "only this university" fast. */
    universityId: uuid("university_id")
      .notNull()
      .references(() => universities.id),
    programId: uuid("program_id").references(() => programs.id),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    tokenCount: integer("token_count"),
    embedding: vector("embedding", { dimensions: 1024 }),
    /**
     * Which model produced `embedding`.
     *
     * A vector is only comparable with vectors from the same model, so this is what makes "the model
     * changed, re-embed" a query rather than a guess — searching an index holding two models' vectors
     * returns confident nonsense. Nullable because a chunk may exist before it is embedded.
     */
    embeddingModel: text("embedding_model"),
    /**
     * `sources.content_hash` at the moment this chunk was embedded.
     *
     * Without it, "already embedded" could only mean "some chunks of this page were made by this
     * model" — and a page whose text the importer had since replaced was skipped, leaving the index
     * serving vectors of text that is no longer stored. The pair `(source_id, chunk_index)` makes a
     * chunk unique, not current; this column is what makes it current.
     */
    sourceHash: text("source_hash"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("doc_chunks_university_id_idx").on(table.universityId),
    index("doc_chunks_embedding_hnsw_idx")
      .using("hnsw", table.embedding.op("vector_cosine_ops")),
    // One row per position in a source, so re-embedding a page replaces its chunks instead of
    // piling a second copy beside them.
    uniqueIndex("doc_chunks_source_chunk_idx").on(table.sourceId, table.chunkIndex),
  ],
);

// --- chat feedback -------------------------------------------------------------

/** The "Was this helpful?" button. */
export const chatFeedback = pgTable(
  "chat_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    universityId: uuid("university_id").references(() => universities.id),
    question: text("question").notNull(),
    answerExcerpt: text("answer_excerpt"),
    rating: feedbackRatingEnum("rating").notNull(),
    comment: text("comment"),
    locale: char("locale", { length: 2 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("chat_feedback_university_id_idx").on(table.universityId),
  ],
);
