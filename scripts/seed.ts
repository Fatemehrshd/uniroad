/**
 * Seeds the five phase-1 sample universities.
 *
 *   npm run db:seed
 *
 * Idempotency: the script owns exactly the rows marked `is_sample`, deletes them and
 * writes them again inside **one transaction**, so running it twice never duplicates a row
 * and never touches real data. The digest printed at the end is the proof that the second
 * run wrote the same content as the first: it ignores the ids and timestamps the database
 * generates (see [`seed-digest.ts`](src/lib/db/seed-digest.ts)), so two runs of the same
 * dataset must print the same value.
 *
 * The dataset is validated by Zod in `src/lib/db/seed-data.ts`, and every photo must have
 * a Commons credit recorded by `scripts/fetch-commons-photos.mjs` — an image without a
 * licence is a hard failure, not a warning.
 */
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { commonsPhotos } from "../src/lib/db/commons-photos";
import * as schema from "../src/lib/db/schema";
import { contentDigest } from "../src/lib/db/seed-digest";
import { sampleDataset } from "../src/lib/db/seed-data";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error(
    "DIRECT_URL (or DATABASE_URL) is not set. Copy .env.example to .env and run `docker compose up -d`.",
  );
  process.exit(1);
}

const client = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(client, { schema });

async function main() {
  const creditByFile = new Map(commonsPhotos.map((photo) => [photo.file, photo]));

  // Fail before touching the database if a photo has no licence recorded.
  const missingCredits = sampleDataset.universities.flatMap((university) =>
    university.photos
      .filter((photo) => !creditByFile.has(photo.file))
      .map((photo) => `${university.slug}: ${photo.file}`),
  );
  if (missingCredits.length > 0) {
    throw new Error(
      `No Commons credit for: ${missingCredits.join(", ")}\n` +
        "Run `node scripts/fetch-commons-photos.mjs` first.",
    );
  }

  const inserted = await db.transaction(async (tx) => {
    // --- lookup tables (upserted by their natural key) ------------------------
    for (const country of sampleDataset.countries) {
      await tx
        .insert(schema.countries)
        .values({ ...country, isActive: true })
        .onConflictDoUpdate({
          target: schema.countries.code,
          set: { nameEn: country.nameEn, nameFa: country.nameFa, slug: country.slug },
        });
    }

    for (const field of sampleDataset.studyFields) {
      await tx
        .insert(schema.studyFields)
        .values({ ...field, isActive: true })
        .onConflictDoUpdate({
          target: schema.studyFields.slug,
          set: { nameEn: field.nameEn, nameFa: field.nameFa, sortOrder: field.sortOrder },
        });
    }

    const countryRows = await tx
      .select({ id: schema.countries.id, code: schema.countries.code })
      .from(schema.countries)
      .where(inArray(schema.countries.code, sampleDataset.countries.map((c) => c.code)));
    const countryIdByCode = new Map(countryRows.map((row) => [row.code, row.id]));

    const fieldRows = await tx
      .select({ id: schema.studyFields.id, slug: schema.studyFields.slug })
      .from(schema.studyFields)
      .where(inArray(schema.studyFields.slug, sampleDataset.studyFields.map((f) => f.slug)));
    const fieldIdBySlug = new Map(fieldRows.map((row) => [row.slug, row.id]));

    // --- drop the sample rows we own -----------------------------------------
    const previous = await tx
      .select({ id: schema.universities.id })
      .from(schema.universities)
      .where(eq(schema.universities.isSample, true));
    const previousIds = previous.map((row) => row.id);

    if (previousIds.length > 0) {
      await tx.delete(schema.programDeadlines).where(inArray(schema.programDeadlines.universityId, previousIds));
      await tx.delete(schema.admissionRequirements).where(inArray(schema.admissionRequirements.universityId, previousIds));
      await tx.delete(schema.universityCosts).where(inArray(schema.universityCosts.universityId, previousIds));
      await tx.delete(schema.rankings).where(inArray(schema.rankings.universityId, previousIds));
      await tx.delete(schema.programs).where(inArray(schema.programs.universityId, previousIds));
      await tx.delete(schema.universityImages).where(inArray(schema.universityImages.universityId, previousIds));
      await tx.delete(schema.universities).where(inArray(schema.universities.id, previousIds));
    }

    // --- write the dataset ----------------------------------------------------
    const counts = { universities: 0, programs: 0, images: 0, costs: 0, admission: 0, deadlines: 0, rankings: 0 };

    for (const university of sampleDataset.universities) {
      const countryId = countryIdByCode.get(university.countryCode);
      if (!countryId) throw new Error(`Unknown country code ${university.countryCode}`);

      const [row] = await tx
        .insert(schema.universities)
        .values({
          slug: university.slug,
          nameEn: university.nameEn,
          nameFa: university.nameFa,
          countryId,
          cityEn: university.cityEn,
          cityFa: university.cityFa,
          websiteUrl: university.websiteUrl,
          institutionType: university.institutionType,
          foundedYear: university.foundedYear,
          studentCount: university.studentCount,
          summaryEn: university.summaryEn,
          summaryFa: university.summaryFa,
          descriptionEn: university.descriptionEn,
          descriptionFa: university.descriptionFa,
          sourceUrl: university.sourceUrl,
          lastVerified: null,
          verified: false,
          isSample: true,
        })
        .returning({ id: schema.universities.id });

      if (!row) throw new Error(`Insert returned no row for ${university.slug}`);
      const universityId = row.id;
      counts.universities += 1;

      for (const [index, photo] of university.photos.entries()) {
        const credit = creditByFile.get(photo.file);
        if (!credit) throw new Error(`Missing credit for ${photo.file}`);
        await tx.insert(schema.universityImages).values({
          universityId,
          storagePath: credit.url,
          altEn: photo.altEn,
          altFa: photo.altFa,
          creditAuthor: credit.author,
          creditLicense: credit.license,
          creditUrl: credit.filePage,
          width: credit.width,
          height: credit.height,
          isPrimary: index === 0,
          sortOrder: index,
          sourceUrl: credit.filePage,
          lastVerified: null,
          verified: false,
          isSample: true,
        });
        counts.images += 1;
      }

      for (const program of university.programs) {
        const fieldId = fieldIdBySlug.get(program.fieldSlug);
        if (!fieldId) throw new Error(`Unknown field slug ${program.fieldSlug}`);
        await tx.insert(schema.programs).values({
          universityId,
          fieldId,
          degreeLevel: program.degreeLevel,
          nameEn: program.nameEn,
          nameFa: program.nameFa,
          durationMonths: program.durationMonths,
          languages: program.languages,
          tuitionAmount: program.tuitionAmount.toFixed(2),
          tuitionCurrency: program.tuitionCurrency,
          tuitionPeriod: "year",
          officialUrl: program.officialUrl,
          descriptionEn: program.descriptionEn,
          descriptionFa: program.descriptionFa,
          sourceUrl: program.sourceUrl,
          lastVerified: null,
          verified: false,
          isSample: true,
        });
        counts.programs += 1;
      }

      for (const cost of university.costs) {
        await tx.insert(schema.universityCosts).values({
          universityId,
          audience: cost.audience,
          category: cost.category,
          labelEn: cost.labelEn,
          labelFa: cost.labelFa,
          amount: cost.amount.toFixed(2),
          currency: cost.currency,
          period: cost.period,
          notesEn: cost.notesEn,
          notesFa: cost.notesFa,
          sourceUrl: cost.sourceUrl,
          lastVerified: null,
          verified: false,
          isSample: true,
        });
        counts.costs += 1;
      }

      for (const [index, requirement] of university.admission.entries()) {
        await tx.insert(schema.admissionRequirements).values({
          universityId,
          audience: requirement.audience,
          degreeLevel: requirement.degreeLevel,
          titleEn: requirement.titleEn,
          titleFa: requirement.titleFa,
          descriptionEn: requirement.descriptionEn,
          descriptionFa: requirement.descriptionFa,
          isRequired: requirement.isRequired,
          minGpa: requirement.minGpa === null ? null : requirement.minGpa.toFixed(2),
          languageTest: requirement.languageTest,
          minLanguageScore:
            requirement.minLanguageScore === null ? null : requirement.minLanguageScore.toFixed(1),
          sortOrder: index,
          sourceUrl: requirement.sourceUrl,
          lastVerified: null,
          verified: false,
          isSample: true,
        });
        counts.admission += 1;
      }

      for (const deadline of university.deadlines) {
        await tx.insert(schema.programDeadlines).values({
          universityId,
          audience: deadline.audience,
          termLabel: deadline.termLabel,
          opensOn: deadline.opensOn,
          closesOn: deadline.closesOn,
          notesEn: deadline.notesEn,
          notesFa: deadline.notesFa,
          sourceUrl: deadline.sourceUrl,
          lastVerified: null,
          verified: false,
          isSample: true,
        });
        counts.deadlines += 1;
      }

      for (const ranking of university.rankings) {
        await tx.insert(schema.rankings).values({
          universityId,
          position: ranking.position,
          year: ranking.year,
          sourceName: ranking.sourceName,
          sourceUrl: ranking.sourceUrl,
          notes: ranking.notes,
          verified: false,
        });
        counts.rankings += 1;
      }
    }

    return counts;
  });

  console.log("seeded:", inserted);

  // --- digest: the idempotency check -----------------------------------------
  const sampleUniversities = await db
    .select()
    .from(schema.universities)
    .where(eq(schema.universities.isSample, true))
    .orderBy(schema.universities.slug);
  const sampleIds = sampleUniversities.map((university) => university.id);

  const [programs, images, costs, admission, deadlines, rankingRows] = await Promise.all([
    db.select().from(schema.programs).where(inArray(schema.programs.universityId, sampleIds)),
    db.select().from(schema.universityImages).where(inArray(schema.universityImages.universityId, sampleIds)),
    db.select().from(schema.universityCosts).where(inArray(schema.universityCosts.universityId, sampleIds)),
    db.select().from(schema.admissionRequirements).where(inArray(schema.admissionRequirements.universityId, sampleIds)),
    db.select().from(schema.programDeadlines).where(inArray(schema.programDeadlines.universityId, sampleIds)),
    db.select().from(schema.rankings).where(inArray(schema.rankings.universityId, sampleIds)),
  ]);

  const digest = contentDigest([
    ["universities", sampleUniversities],
    ["programs", programs],
    ["university_images", images],
    ["university_costs", costs],
    ["admission_requirements", admission],
    ["program_deadlines", deadlines],
    ["rankings", rankingRows],
  ]);

  console.log(`sample universities: ${sampleUniversities.length}`);
  console.log(`content digest: ${digest}`);
  console.log("(ids and timestamps excluded — run it again and this value must not change)");
}

await main()
  .then(() => client.end())
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    await client.end({ timeout: 5 }).catch(() => {});
    process.exit(1);
  });
