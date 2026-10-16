/**
 * Marks one university verified — the only thing in the project that can.
 *
 *   npm run db:verify -- --slug=delft-university-of-technology
 *
 * An import always lands rows `verified = false` with `last_verified = null`, because no machine
 * checked anything against the source: it fetched, it parsed, and it says so with a `source_url`.
 * Turning that into "a human looked at this and it matches" is a different act.
 *
 * That act lives in [`src/lib/db/admin.ts`](../src/lib/db/admin.ts) (`verifyUniversityProfile`), and
 * this script and the phase-4 admin panel both call it — one implementation, so "verified means a
 * person checked" cannot mean two different things in two places.
 *
 * It refuses a record with no source: a row nobody can check is not a row anybody may mark checked.
 */
import { verifyUniversityProfile } from "../src/lib/db/admin";
import { closeDb } from "../src/lib/db/index";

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
  const result = await verifyUniversityProfile(slug!);

  if (!result.ok) {
    console.error(
      result.refused === "not_found"
        ? `No university with slug ${slug}. Nothing was verified.`
        : `${slug} has no source_url, so there is nothing to check it against. Nothing was verified.`,
    );
    await closeDb();
    process.exit(1);
  }

  console.log(`verified ${slug} on ${result.lastVerified}`);
  for (const [name, count] of Object.entries(result.counts)) console.log(`  ${name}: ${count}`);
  console.log("\nThe page now reads “Last verified: <date>” under each of these blocks.");

  // The pool keeps Node's event loop alive, so a script that reached the database has to close it or it
  // prints its result and then simply never exits (the bug phase 3's audit found in `chat:eval`).
  await closeDb();
}

await main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await closeDb();
  process.exit(1);
});
