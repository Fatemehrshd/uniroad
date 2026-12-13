/**
 * Syncs stored official pages from university websites into the `sources` table.
 *
 *   npm run db:sync
 *   npm run db:sync -- --slug=delft-university-of-technology
 *   npm run db:sync -- --limit=20
 *
 * Any new or changed page updates `sources.content_hash`, so a subsequent `npm run db:embed`
 * automatically re-indexes only the pages whose official text changed.
 */
import { asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { closeDb } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { syncUniversitySources } from "../src/lib/db/sync";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL (or DATABASE_URL) is not set. Copy .env.example to .env.");
  process.exit(1);
}

function argValue(prefix: string): string | null {
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

async function main() {
  const singleSlug = argValue("--slug=");
  const limitRaw = argValue("--limit=");
  const limit = limitRaw ? Number(limitRaw) : null;

  const client = postgres(url!, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema });

  const slugs = singleSlug
    ? [singleSlug]
    : (await db.select({ slug: schema.universities.slug }).from(schema.universities).orderBy(asc(schema.universities.slug)))
        .map((row) => row.slug)
        .slice(0, limit && Number.isFinite(limit) && limit > 0 ? limit : undefined);

  await client.end();

  let totalChecked = 0;
  let totalUpdated = 0;
  let totalUnchanged = 0;
  let totalFailed = 0;

  // Bounded concurrency across universities so distinct university hosts run quickly without spiking one site.
  const CONCURRENCY = 6;
  for (let i = 0; i < slugs.length; i += CONCURRENCY) {
    const batch = slugs.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (slug) => {
        const res = await syncUniversitySources(slug, { maxPages: 8 });
        if (!res) {
          console.log(`· ${slug}: not found`);
          return null;
        }
        return { slug, res };
      }),
    );
    for (const item of results) {
      if (!item) continue;
      totalChecked += item.res.checkedPages;
      totalUpdated += item.res.updatedPages;
      totalUnchanged += item.res.unchangedPages;
      totalFailed += item.res.failedPages;
    }
    if ((i + CONCURRENCY) % 24 === 0 || i + CONCURRENCY >= slugs.length) {
      console.log(
        `progress: ${Math.min(i + CONCURRENCY, slugs.length)}/${slugs.length} unis · checked=${totalChecked} updated=${totalUpdated} unchanged=${totalUnchanged} failed=${totalFailed}`,
      );
    }
  }

  console.log(
    `done: ${slugs.length} universities · checked=${totalChecked} updated=${totalUpdated} unchanged=${totalUnchanged} failed=${totalFailed}`,
  );
  await closeDb();
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
