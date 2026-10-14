/**
 * Marks one university verified — the only thing in the project that can.
 *
 *   npm run db:verify -- --slug=delft-university-of-technology
 *
 * An import always lands rows `verified = false` with `last_verified = null`, because no machine
 * checked anything against the source: it fetched, it parsed, and it says so with a `source_url`.
 * Turning that into "a human looked at this and it matches" is a different act, and this script is
 * where it happens — the same action phase 4's admin panel will call, so "verified means a person
 * checked" stays enforceable rather than being a convention in a Markdown file (§4 Q6).
 *
 * It refuses a record with no source: a row nobody can check is not a row anybody may mark checked.
 */
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL (or DATABASE_URL) is not set. Copy .env.example to .env and run `docker compose up -d`.");
  process.exit(1);
}

const slug = readSlug(process.argv.slice(2));
if (!slug) {
  console.error("Usage: npm run db:verify -- --slug=<university-slug>");
  process.exit(1);
}

function readSlug(args: string[]): string | null {
  const inline = args.find((argument) => argument.startsWith("--slug="));
  if (inline) return inline.slice("--slug=".length).trim() || null;
  const index = args.indexOf("--slug");
  const next = index === -1 ? undefined : args[index + 1];
  return next?.trim() || null;
}

async function main() {
  const client = postgres(url!, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema });

  const [university] = await db
    .select()
    .from(schema.universities)
    .where(eq(schema.universities.slug, slug!))
    .limit(1);

  if (!university) {
    console.error(`No university with slug ${slug}. Nothing was verified.`);
    await client.end();
    process.exit(1);
  }

  if (!university.sourceUrl || university.sourceUrl.trim() === "") {
    console.error(
      `${slug} has no source_url, so there is nothing to check it against. Nothing was verified.`,
    );
    await client.end();
    process.exit(1);
  }

  // `last_verified` is a date, not a timestamp: the claim is "a person checked this on this day",
  // and a time of day would imply a precision the claim does not have.
  const today = new Date().toISOString().slice(0, 10);
  const trust = { verified: true, lastVerified: today };

  const counts = await db.transaction(async (tx) => {
    await tx.update(schema.universities).set(trust).where(eq(schema.universities.id, university.id));

    // The whole profile is the unit a person reviews (§4 Q17: "three profiles in full"), so the
    // child rows are verified with it — otherwise every block on the page would still read
    // "Not yet verified" under a hero that says otherwise.
    const tables = [
      ["programs", schema.programs],
      ["university_images", schema.universityImages],
      ["university_costs", schema.universityCosts],
      ["admission_requirements", schema.admissionRequirements],
      ["program_deadlines", schema.programDeadlines],
    ] as const;

    const counts: Record<string, number> = { universities: 1 };
    for (const [name, table] of tables) {
      const rows = await tx
        .update(table)
        .set(trust)
        .where(inArray(table.universityId, [university.id]))
        .returning({ id: table.id });
      counts[name] = rows.length;
    }

    // Rankings carry a bare `verified` and their own source, and are hand-entered rather than
    // imported, so they are verified here too but keep their own shape.
    const rankingRows = await tx
      .update(schema.rankings)
      .set({ verified: true })
      .where(inArray(schema.rankings.universityId, [university.id]))
      .returning({ id: schema.rankings.id });
    counts.rankings = rankingRows.length;

    return counts;
  });

  console.log(`verified ${slug} on ${today}`);
  console.log(`source: ${university.sourceUrl}`);
  for (const [name, count] of Object.entries(counts)) console.log(`  ${name}: ${count}`);
  console.log("\nThe page now reads “Last verified: <date>” under each of these blocks.");

  await client.end();
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
