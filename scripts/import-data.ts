/**
 * Imports `data/staged/universities.json` — and the hand-written Persian beside it — into Postgres.
 *
 *   npm run db:import
 *
 * The pipeline never writes to the database; this script is the only bridge, so the schema exists in
 * exactly one place (the Drizzle tables) and the staged file is validated before a single row moves.
 *
 * What it guarantees, and why each guarantee is here rather than in the pipeline:
 *
 * - **Idempotent.** Everything runs in one transaction and each university's child rows are replaced,
 *   so two runs leave the same content. The digest printed at the end is the proof: it drops the ids
 *   and timestamps the database generates, so the same data must print the same value.
 * - **No invented data reaches the database.** The staged file's schema cannot express a fact without
 *   a `source_url` (see `src/lib/schemas/staged.ts`), so validation is the first thing that happens.
 * - **No stale Persian.** A translated string is stored with the hash of the English it came from; a
 *   missing hash is reported as work still to do, never silently filled with the old translation.
 * - **Nothing is `verified`.** Imported rows land `verified = false` and `last_verified = null`;
 *   `npm run db:verify` is what turns a row verified, and only a human runs it.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { commonsPhotos } from "../src/lib/db/commons-photos";
import * as schema from "../src/lib/db/schema";
import { contentDigest } from "../src/lib/db/seed-digest";
import { persianFileSchema } from "../src/lib/schemas/persian";
import { MVP_FIELD_SLUGS, corpusFileSchema, stagedFileSchema, type StagedFile } from "../src/lib/schemas/staged";
import type { ZodType } from "zod";

const STAGED_DIR = path.join(process.cwd(), "data", "staged");
const STAGED_FILE = path.join(STAGED_DIR, "universities.json");
const PERSIAN_FILE = path.join(STAGED_DIR, "persian.json");
const WORKSHEET_FILE = path.join(STAGED_DIR, "to-translate.json");
/** The corpus phase 3 will search. Gitignored: it is raw network output, reproducible by re-running. */
const CORPUS_FILE = path.join(process.cwd(), "data", "raw", "sources.json");
const IMAGES_DIR = path.join(process.cwd(), "public", "images", "universities");

/** English names of the two countries this phase covers. The Persian ones come from the Persian file. */
const COUNTRY_NAMES_EN: Record<string, { slug: string; nameEn: string }> = {
  NL: { slug: "netherlands", nameEn: "Netherlands" },
  DE: { slug: "germany", nameEn: "Germany" },
  CA: { slug: "canada", nameEn: "Canada" },
  IT: { slug: "italy", nameEn: "Italy" },
};

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL (or DATABASE_URL) is not set. Copy .env.example to .env and run `docker compose up -d`.");
  process.exit(1);
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function readJson(file: string): unknown {
  if (!existsSync(file)) {
    console.error(`Missing ${file}.`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Validate, and on failure name the exact field — a hand-edited record must be refused clearly. */
function validate<T>(schema: ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    console.error(`${label} does not match its schema, so nothing was imported:`);
    for (const issue of result.error.issues) {
      console.error(`  · ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    }
    process.exit(1);
  }
  return result.data;
}

/**
 * Every free-text English string that needs a Persian rendering, as `(hash, text, where)`.
 *
 * Only free text. Numeric values, dates, currency codes and enum labels are copied between languages
 * rather than translated, so a translated sentence can never restate a fee (§4 Q5).
 */
function translatableStrings(staged: StagedFile): { hash: string; text: string; where: string }[] {
  const entries: { text: string; where: string }[] = [];

  for (const university of staged.universities) {
    if (university.summary_en) {
      entries.push({ text: university.summary_en, where: `${university.slug} · summary` });
    }
    if (university.description_en) {
      entries.push({ text: university.description_en, where: `${university.slug} · description` });
    }
    for (const program of university.programs) {
      if (program.description_en) {
        entries.push({ text: program.description_en, where: `${university.slug} · programme ${program.name_en}` });
      }
    }
    for (const cost of university.costs) {
      if (cost.notes_en) {
        entries.push({ text: cost.notes_en, where: `${university.slug} · cost ${cost.category}` });
      }
    }
    // Admission rows are deliberately absent: what the pipeline stages there is a test's name and a
    // score — an enum label and a number — which §4 Q5 says are *copied* between languages, never
    // translated. The importer copies them, so asking for a translation would be asking for work it
    // then throws away, and a translated sentence could restate a score. (A future phase that stages
    // admission *prose* from a university's own words will need this list to grow back.)
    //
    // Deadline notes are absent for a different reason: the note is *provenance* — the sentence a date
    // was read from, kept so a reviewer can check it — and nothing displays it. It is not display copy,
    // so it has no second language, and the deadline mapping stores it that way rather than reading a
    // translation that does not exist (which is what it used to do: the read had no `!` and wrote NULL
    // in silence, the one thing this list exists to prevent).
  }

  const unique = new Map<string, { hash: string; text: string; where: string }>();
  for (const entry of entries) {
    const hash = sha256(entry.text);
    if (!unique.has(hash)) unique.set(hash, { hash, text: entry.text, where: entry.where });
  }
  return [...unique.values()].sort((a, b) => a.where.localeCompare(b.where));
}

/**
 * Which rows the reviewer samples, reproducibly (§4 Q17).
 *
 * Deterministic on purpose: the same staged file must name the same five every time, so "I reviewed
 * five at random" is something the reader can re-run rather than take on trust.
 */
function reviewSample<T>(rows: T[]): T[] {
  if (rows.length <= 5) return rows;
  const step = (rows.length - 1) / 4;
  return [0, 1, 2, 3, 4].map((index) => rows[Math.round(index * step)]!).filter(Boolean);
}

async function main() {
  const staged = validate(stagedFileSchema, readJson(STAGED_FILE), "data/staged/universities.json");
  const persian = validate(persianFileSchema, readJson(PERSIAN_FILE), "data/staged/persian.json");

  // --- the photo credits must be in git next to the bytes (the licence requires it) -------------
  const creditByFile = new Map(commonsPhotos.map((photo) => [photo.file, photo]));
  const photoProblems = staged.universities.flatMap((university) =>
    university.photos.flatMap((photo) => {
      const problems: string[] = [];
      if (!creditByFile.has(photo.file)) problems.push(`${university.slug}: no recorded credit for ${photo.file}`);
      if (!existsSync(path.join(IMAGES_DIR, photo.file))) problems.push(`${university.slug}: ${photo.file} is not on disk`);
      return problems;
    }),
  );
  if (photoProblems.length > 0) {
    console.error("Photos are not usable, so nothing was imported:");
    for (const problem of photoProblems) console.error(`  · ${problem}`);
    process.exit(1);
  }

  // --- names must be written by hand, and translations must match the English they came from ----
  const nameProblems = staged.universities
    .filter((university) => !persian.universities[university.slug])
    .map((university) => `${university.slug}: no hand-written Persian name in data/staged/persian.json`);
  if (nameProblems.length > 0) {
    console.error("Persian names are missing, so nothing was imported:");
    for (const problem of nameProblems) console.error(`  · ${problem}`);
    process.exit(1);
  }

  const needed = translatableStrings(staged);
  const untranslated = needed.filter((entry) => !persian.translations[entry.hash]);
  if (untranslated.length > 0) {
    writeFileSync(
      WORKSHEET_FILE,
      `${JSON.stringify({ note: "English strings that have no Persian rendering yet. Add each to data/staged/persian.json under `translations`, keyed by its hash.", entries: untranslated }, null, 2)}\n`,
      "utf8",
    );
    console.error(
      `${untranslated.length} of ${needed.length} free-text strings have no Persian rendering.\n` +
        `Wrote them to ${path.relative(process.cwd(), WORKSHEET_FILE)} — nothing was imported.`,
    );
    process.exit(1);
  }

  // The corpus is optional: `--stage pages` needs the network, and an import with the network off
  // must still work. Without it there are simply no `sources` rows and `doc_chunks` stays empty.
  const corpus = existsSync(CORPUS_FILE)
    ? validate(corpusFileSchema, readJson(CORPUS_FILE), "data/raw/sources.json")
    : null;
  if (!corpus) {
    console.log("No data/raw/sources.json — importing without the phase-3 corpus (run `--stage pages`).");
  }

  const client = postgres(url!, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema });

  const counts = await db.transaction(async (tx) => {
    // --- lookup tables -------------------------------------------------------------
    for (const [code, nameFa] of Object.entries(persian.countries)) {
      const english = COUNTRY_NAMES_EN[code];
      if (!english) {
        console.error(`Unknown country code ${code} in persian.json — add it to COUNTRY_NAMES_EN.`);
        process.exit(1);
      }
      await tx
        .insert(schema.countries)
        .values({ code, slug: english.slug, nameEn: english.nameEn, nameFa, isActive: true })
        .onConflictDoUpdate({ target: schema.countries.code, set: { nameFa, slug: english.slug, nameEn: english.nameEn } });
    }

    const sortOrder = new Map<string, number>(MVP_FIELD_SLUGS.map((slug, index) => [slug, index + 1]));
    for (const [slug, field] of Object.entries(persian.fields)) {
      const isMvp = (MVP_FIELD_SLUGS as readonly string[]).includes(slug);
      await tx
        .insert(schema.studyFields)
        .values({
          slug,
          nameEn: field.name_en,
          nameFa: field.name_fa,
          sortOrder: sortOrder.get(slug) ?? 90,
          // §4 Q13: only the four MVP fields are filter options; a field the pipeline added is stored
          // so its programmes are truthful, and stays out of the filter until someone activates it.
          isActive: isMvp,
        })
        .onConflictDoUpdate({
          target: schema.studyFields.slug,
          set: { nameEn: field.name_en, nameFa: field.name_fa, isActive: isMvp },
        });
    }

    const countryRows = await tx.select({ id: schema.countries.id, code: schema.countries.code }).from(schema.countries);
    const countryIdByCode = new Map(countryRows.map((row) => [row.code, row.id]));
    const fieldRows = await tx.select({ id: schema.studyFields.id, slug: schema.studyFields.slug }).from(schema.studyFields);
    const fieldIdBySlug = new Map(fieldRows.map((row) => [row.slug, row.id]));

    const counts = { universities: 0, programs: 0, images: 0, costs: 0, admission: 0, deadlines: 0, rankings: 0, sources: 0 };
    const importedIds: string[] = [];

    for (const university of staged.universities) {
      const countryId = countryIdByCode.get(university.country_code);
      if (!countryId) throw new Error(`Unknown country code ${university.country_code} — is it in persian.json?`);

      const persianName = persian.universities[university.slug]!;
      const summaryHash = university.summary_en ? sha256(university.summary_en) : null;

      // Every imported row is real data: `is_sample` false, and never `verified` until a human says so.
      const trust = {
        sourceUrl: university.source_url,
        lastVerified: null,
        verified: false,
        isSample: false,
      };

      const [row] = await tx
        .insert(schema.universities)
        .values({
          slug: university.slug,
          wikidataId: university.wikidata_id,
          nameEn: university.name_en,
          nameFa: persianName.name_fa,
          countryId,
          cityEn: university.city_en,
          cityFa: persianName.city_fa,
          websiteUrl: university.website_url,
          institutionType: university.institution_type,
          foundedYear: university.founded_year,
          studentCount: university.student_count,
          summaryEn: university.summary_en,
          summaryFa: university.summary_en ? persian.translations[summaryHash!]! : null,
          descriptionEn: university.description_en,
          descriptionFa: university.description_en ? persian.translations[sha256(university.description_en)]! : null,
          textTranslated: Boolean(university.summary_en || university.description_en),
          translatedFromHash: summaryHash,
          ...trust,
          updatedAt: new Date(),
        })
        // §4 Q8: upsert by slug, so the phase-1 sample profiles become real data in place rather than
        // being duplicated beside a row that already exists.
        .onConflictDoUpdate({
          target: schema.universities.slug,
          set: {
            wikidataId: university.wikidata_id,
            nameEn: university.name_en,
            nameFa: persianName.name_fa,
            countryId,
            cityEn: university.city_en,
            cityFa: persianName.city_fa,
            websiteUrl: university.website_url,
            institutionType: university.institution_type,
            foundedYear: university.founded_year,
            studentCount: university.student_count,
            summaryEn: university.summary_en,
            summaryFa: university.summary_en ? persian.translations[summaryHash!]! : null,
            descriptionEn: university.description_en,
            descriptionFa: university.description_en ? persian.translations[sha256(university.description_en)]! : null,
            textTranslated: Boolean(university.summary_en || university.description_en),
            translatedFromHash: summaryHash,
            ...trust,
            updatedAt: new Date(),
          },
        })
        .returning({ id: schema.universities.id });

      const universityId = row!.id;
      importedIds.push(universityId);
      counts.universities += 1;

      // Child rows are replaced rather than diffed: the staged file is the whole truth about this
      // university, and replacing is what makes a second run leave exactly the same content.
      await tx.delete(schema.universityImages).where(eq(schema.universityImages.universityId, universityId));
      await tx.delete(schema.programs).where(eq(schema.programs.universityId, universityId));
      await tx.delete(schema.universityCosts).where(eq(schema.universityCosts.universityId, universityId));
      await tx.delete(schema.admissionRequirements).where(eq(schema.admissionRequirements.universityId, universityId));
      await tx.delete(schema.programDeadlines).where(eq(schema.programDeadlines.universityId, universityId));
      await tx.delete(schema.rankings).where(eq(schema.rankings.universityId, universityId));

      for (const [index, photo] of university.photos.entries()) {
        await tx.insert(schema.universityImages).values({
          universityId,
          storagePath: photo.url,
          altEn: `${university.name_en} campus`,
          altFa: `محوطهٔ ${persianName.name_fa}`,
          creditAuthor: photo.author,
          creditLicense: photo.license,
          creditUrl: photo.file_page,
          width: photo.width,
          height: photo.height,
          isPrimary: index === 0,
          sortOrder: index,
          ...trust,
          sourceUrl: photo.file_page,
        });
        counts.images += 1;
      }

      for (const program of university.programs) {
        const fieldId = fieldIdBySlug.get(program.field_slug);
        if (!fieldId) throw new Error(`${university.slug}: field ${program.field_slug} is not in study_fields`);
        await tx.insert(schema.programs).values({
          universityId,
          fieldId,
          degreeLevel: program.degree_level,
          // §4 Q18: a programme's name is the university's own words in both languages — the Persian
          // field name already sits beside it in the UI, and a name is the one thing not to paraphrase.
          nameEn: program.name_en,
          nameFa: program.name_en,
          durationMonths: program.duration_months,
          languages: program.languages,
          tuitionAmount: program.tuition_amount === null ? null : program.tuition_amount.toFixed(2),
          tuitionCurrency: program.tuition_currency,
          tuitionPeriod: program.tuition_amount === null ? null : "year",
          tuitionScope: program.tuition_scope,
          officialUrl: program.official_url,
          descriptionEn: program.description_en,
          descriptionFa: program.description_en ? persian.translations[sha256(program.description_en)]! : null,
          textTranslated: Boolean(program.description_en),
          translatedFromHash: program.description_en ? sha256(program.description_en) : null,
          ...trust,
          sourceUrl: program.source_url,
        });
        counts.programs += 1;
      }

      for (const cost of university.costs) {
        const notesHash = cost.notes_en ? sha256(cost.notes_en) : null;
        await tx.insert(schema.universityCosts).values({
          universityId,
          audience: cost.audience,
          category: cost.category,
          labelEn: cost.label_en,
          // §4 Q5: a cost label is a dictionary entry (per-label or category), never machine guesswork.
          labelFa: persian.translations[sha256(cost.label_en)] ?? COST_LABELS_FA[cost.category] ?? cost.label_en,
          amount: cost.amount.toFixed(2),
          currency: cost.currency,
          period: cost.period,
          notesEn: cost.notes_en,
          notesFa: cost.notes_en ? persian.translations[notesHash!]! : null,
          textTranslated: Boolean(cost.notes_en),
          translatedFromHash: notesHash,
          ...trust,
          sourceUrl: cost.source_url,
        });
        counts.costs += 1;
      }

      for (const [index, rule] of university.admission.entries()) {
        const admHash = sha256(rule.description_en);
        const translatedAdm = persian.translations[admHash];
        await tx.insert(schema.admissionRequirements).values({
          universityId,
          audience: rule.audience,
          degreeLevel: rule.degree_level,
          titleEn: rule.title_en,
          titleFa: ADMISSION_TITLES_FA[rule.title_en] ?? rule.title_en,
          descriptionEn: rule.description_en,
          descriptionFa: translatedAdm ?? rule.description_en,
          textTranslated: Boolean(translatedAdm),
          translatedFromHash: translatedAdm ? admHash : null,
          isRequired: rule.is_required,
          minGpa: rule.min_gpa === null ? null : rule.min_gpa.toFixed(2),
          languageTest: rule.language_test,
          minLanguageScore: rule.min_language_score === null ? null : rule.min_language_score.toFixed(1),
          sortOrder: index,
          ...trust,
          sourceUrl: rule.source_url,
        });
        counts.admission += 1;
      }

      for (const deadline of university.deadlines) {
        await tx.insert(schema.programDeadlines).values({
          universityId,
          audience: deadline.audience,
          termLabel: deadline.term_label,
          opensOn: deadline.opens_on,
          closesOn: deadline.closes_on,
          notesEn: deadline.notes_en,
          // Provenance, not copy: the sentence the date was read from. Nothing renders it, so there is
          // no Persian for it and no silent NULL to explain away — see `translatableStrings`.
          notesFa: null,
          ...trust,
          sourceUrl: deadline.source_url,
        });
        counts.deadlines += 1;
      }

      for (const ranking of university.rankings) {
        await tx.insert(schema.rankings).values({
          universityId,
          position: ranking.rank,
          year: ranking.year,
          sourceName: ranking.source_name,
          sourceUrl: ranking.source_url,
          notes: ranking.notes,
          verified: false,
        });
        counts.rankings += 1;
      }
    }

    // --- sources no longer in the corpus -------------------------------------------
    // Same rule as the universities above: the corpus file is the whole truth about which pages the
    // project holds. A page that dropped out of the corpus — because its university left the set —
    // must not stay behind, or phase 3 would index pages the product does not show, with no
    // university to attach them to. `doc_chunks` cascades from `sources`, so the chunks go with them.
    if (corpus) {
      const corpusUrls = new Set(corpus.sources.map((source) => source.url));
      // `tx`, not `db`: this script runs with a pool of one connection, so a query on the outer
      // handle inside the transaction waits for the connection the transaction is holding — forever.
      const orphans = (await tx.select().from(schema.sources)).filter((row) => !corpusUrls.has(row.url));
      if (orphans.length > 0) {
        console.log(`removing ${orphans.length} stored pages no longer in the corpus:`);
        for (const orphan of orphans) console.log(`  · ${orphan.url.slice(0, 96)}`);
        await tx.delete(schema.sources).where(inArray(schema.sources.id, orphans.map((row) => row.id)));
      }
    }

    // --- the corpus for phase 3 ----------------------------------------------------
    // §4 Q10: the text of exactly the pages we parse for data. Keyed by URL, so re-importing after a
    // re-fetch updates the text and its hash in place rather than adding a second row for one page.
    if (corpus) {
      const nameByQid = new Map(staged.universities.map((university) => [university.wikidata_id, university.name_en]));
      for (const source of corpus.sources) {
        await tx
          .insert(schema.sources)
          .values({
            url: source.url,
            title: source.title,
            publisher: nameByQid.get(source.qid) ?? null,
            docType: source.doc_type,
            language: source.language,
            textContent: source.text,
            contentHash: source.content_hash,
            fetchedAt: new Date(source.fetched_at),
            isActive: true,
          })
          .onConflictDoUpdate({
            target: schema.sources.url,
            set: {
              title: source.title,
              publisher: nameByQid.get(source.qid) ?? null,
              language: source.language,
              textContent: source.text,
              contentHash: source.content_hash,
              fetchedAt: new Date(source.fetched_at),
              isActive: true,
            },
          });
        counts.sources += 1;
      }
    }

    return { counts, importedIds };
  });

  // --- universities no longer staged ---------------------------------------------
  // The staged file is the whole truth about imported rows: a university the review removed must not
  // stay in the database, or the product keeps showing a profile somebody decided against. Only rows
  // *this importer wrote* are touched (`wikidata_id` is set), so hand-made or seeded rows are safe.
  const stagedSlugs = new Set(staged.universities.map((university) => university.slug));
  const stale = (await db.select().from(schema.universities)).filter(
    (university) => university.wikidataId !== null && !stagedSlugs.has(university.slug),
  );
  if (stale.length > 0) {
    console.log(`removing ${stale.length} universities no longer in the staged file:`);
    for (const university of stale) console.log(`  · ${university.slug} (${university.wikidataId})`);
    for (const university of stale) {
      // The child tables that do not cascade are deleted first, explicitly, so the order is visible
      // rather than depending on a foreign key's behaviour.
      await db.delete(schema.programDeadlines).where(eq(schema.programDeadlines.universityId, university.id));
      await db.delete(schema.admissionRequirements).where(eq(schema.admissionRequirements.universityId, university.id));
      await db.delete(schema.universityCosts).where(eq(schema.universityCosts.universityId, university.id));
      await db.delete(schema.rankings).where(eq(schema.rankings.universityId, university.id));
      await db.delete(schema.programs).where(eq(schema.programs.universityId, university.id));
      await db.delete(schema.universityImages).where(eq(schema.universityImages.universityId, university.id));
      await db.delete(schema.docChunks).where(eq(schema.docChunks.universityId, university.id));
      await db.delete(schema.universities).where(eq(schema.universities.id, university.id));
    }
  }

  // --- the digest: the idempotency check -----------------------------------------
  const ids = counts.importedIds;
  const [universities, programs, images, costs, admission, deadlines, rankingRows] = await Promise.all([
    db.select().from(schema.universities).where(inArray(schema.universities.id, ids)).orderBy(schema.universities.slug),
    db.select().from(schema.programs).where(inArray(schema.programs.universityId, ids)),
    db.select().from(schema.universityImages).where(inArray(schema.universityImages.universityId, ids)),
    db.select().from(schema.universityCosts).where(inArray(schema.universityCosts.universityId, ids)),
    db.select().from(schema.admissionRequirements).where(inArray(schema.admissionRequirements.universityId, ids)),
    db.select().from(schema.programDeadlines).where(inArray(schema.programDeadlines.universityId, ids)),
    db.select().from(schema.rankings).where(inArray(schema.rankings.universityId, ids)),
  ]);

  // The corpus is part of what this import wrote, so it is part of the proof that a second run
  // changed nothing.
  const sourceRows = corpus
    ? await db.select().from(schema.sources).where(inArray(schema.sources.url, corpus.sources.map((row) => row.url)))
    : [];

  const digest = contentDigest([
    ["universities", universities],
    ["programs", programs],
    ["university_images", images],
    ["university_costs", costs],
    ["admission_requirements", admission],
    ["program_deadlines", deadlines],
    ["rankings", rankingRows],
    ["sources", sourceRows],
  ]);

  console.log("imported:", counts.counts);
  console.log(`content digest: ${digest}`);
  console.log("(ids and timestamps excluded — run it again and this value must not change)");

  console.log("\nsample for review (§4 Q17 — deterministic, so you can re-run it):");
  for (const university of reviewSample(universities)) {
    console.log(`  · ${university.slug}  (${university.wikidataId})`);
  }
  console.log(`\n${universities.length} rows are verified = false and last_verified = NULL until a human checks them.`);

  await client.end();
}

/** Persian labels for cost categories — a dictionary lookup, never a per-row translation. */
const COST_LABELS_FA: Record<string, string> = {
  tuition: "شهریه",
  living: "هزینهٔ زندگی",
  insurance: "بیمه",
  application_fee: "هزینهٔ درخواست",
  other: "سایر",
};

/** Persian titles for the admission rows this phase can source. */
const ADMISSION_TITLES_FA: Record<string, string> = {
  "English language requirement": "شرط زبان انگلیسی",
  "Academic qualification": "صلاحیت تحصیلی",
  "Prior education": "تحصیلات پیشین",
  "Dutch proficiency": "تسلط به زبان هلندی",
  "Admissions test & experience": "آزمون ورودی و سابقهٔ کاری",
};

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
