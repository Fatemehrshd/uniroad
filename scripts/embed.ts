/**
 * `npm run db:embed` — cut every stored official page into chunks and embed them.
 *
 *   npm run db:embed                 # embed what this model has not embedded yet
 *   npm run db:embed -- --dry-run    # chunk and report, without calling the model
 *   npm run db:embed -- --limit 3    # the first three pending pages, for a smoke test
 *   npm run db:embed -- --refresh    # re-embed everything, ignoring what is already there
 *
 * This is the phase-2 importer's counterpart: it is the only thing that writes `doc_chunks`, and it
 * does not touch `sources` — the corpus belongs to the importer, the index belongs to this script.
 *
 * Three promises are kept here rather than assumed:
 *
 * - **A chunk records the model that embedded it.** Vectors from different models are not comparable,
 *   so knowing which model made them is what lets a later phase re-embed deliberately instead of
 *   searching a mixed index and returning confident nonsense.
 * - **A chunk knows its university.** `doc_chunks.university_id` is the column the chat filters on, and
 *   `sources` stores a publisher's *name* rather than an id, so the join happens here and fails loudly
 *   rather than writing a chunk nobody can find.
 * - **Re-running is safe.** A page's chunks are replaced inside one transaction, so a page that changed
 *   is re-chunked rather than duplicated beside its old text.
 *
 * Ingestion is unhurried: pages are embedded one at a time, in batches, with a pause between batches
 * and a bounded retry on a rate-limit answer. The free tier's quota is the constraint, and this runs
 * once per corpus change rather than per request.
 */
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { chunkText } from "../src/lib/chat/chunk";
import { EMBEDDING_DIMENSIONS } from "../src/lib/chat/dimensions";
import { embedPassages, embeddingModelName } from "../src/lib/chat/embed";
import * as schema from "../src/lib/db/schema";

/** Chunks per request: under the provider's per-request limit. */
const BATCH = 100;
/** A pause between batches — the free tier counts requests per minute and this run has no deadline. */
const PAUSE_MS = 1200;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL (or DATABASE_URL) is not set. Copy .env.example to .env and run `docker compose up -d`.");
  process.exit(1);
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const refresh = args.includes("--refresh");
const limitArg = args.indexOf("--limit");
const limit = limitArg === -1 ? null : Number(args[limitArg + 1]);
if (limitArg !== -1 && (!Number.isInteger(limit) || (limit ?? 0) < 1)) {
  console.error("--limit needs a positive whole number, e.g. --limit 3");
  process.exit(1);
}

async function main() {
  const client = postgres(url!, { max: 1, onnotice: () => {} });
  const model = embeddingModelName();
  const db = drizzle(client, { schema });

  // `sources.publisher` is the university's English name, so this is the join the schema does not
  // hold. A page whose publisher matches nothing is an error below, not a chunk without a university.
  const universityRows = await db
    .select({ id: schema.universities.id, name: schema.universities.nameEn })
    .from(schema.universities);
  const universityIdByPublisher = new Map(universityRows.map((row) => [row.name, row.id]));

  const universityIdOf = (publisher: string | null, page: string): string => {
    const id = publisher ? universityIdByPublisher.get(publisher) : undefined;
    if (!id) {
      throw new Error(
        `${page} is published by ${publisher ?? "nobody"}, which matches no university — ` +
          "so there is no university to file its chunks under",
      );
    }
    return id;
  };

  const rows = await db
    .select({
      id: schema.sources.id,
      url: schema.sources.url,
      publisher: schema.sources.publisher,
      text: schema.sources.textContent,
    })
    .from(schema.sources)
    .orderBy(schema.sources.url);

  // Vectors from **another** model are not comparable with this one's, so they are removed rather than
  // left beside them: a search across two models' vectors returns confident nonsense. This is what the
  // `embedding_model` column is for.
  const strangers = await db
    .select({ model: schema.docChunks.embeddingModel, count: sql<number>`count(*)::int` })
    .from(schema.docChunks)
    .where(sql`coalesce(${schema.docChunks.embeddingModel}, '') <> ${model}`)
    .groupBy(schema.docChunks.embeddingModel);
  for (const stranger of strangers) {
    console.log(
      `to clear: ${stranger.count} chunks embedded by ${stranger.model ?? "an unrecorded model"} — ` +
        `not comparable with ${model}'s`,
    );
  }

  // What this model has already embedded, so a re-run does the new pages and nothing else.
  const done = refresh
    ? []
    : (
        await db
          .selectDistinct({ sourceId: schema.docChunks.sourceId })
          .from(schema.docChunks)
          .where(eq(schema.docChunks.embeddingModel, model))
      ).map((row) => row.sourceId);
  const already = new Set(done);

  const pending = rows.filter((row) => !already.has(row.id));
  const selected = limit ? pending.slice(0, limit) : pending;
  const planned = selected.map((row) => ({ row, chunks: chunkText(row.text) }));

  const totalChunks = planned.reduce((sum, item) => sum + item.chunks.length, 0);
  const batches = planned.reduce((sum, item) => sum + Math.ceil(item.chunks.length / BATCH), 0);

  console.log(`model: ${model} (${EMBEDDING_DIMENSIONS} dimensions)`);
  console.log(`corpus: ${rows.length} pages · already embedded by this model: ${already.size}`);
  console.log(`to embed: ${selected.length} pages → ${totalChunks} chunks → ${batches} requests`);

  if (dryRun) {
    console.log("\n--dry-run: nothing was sent and nothing was written. The first few pages:");
    for (const item of planned.slice(0, 5)) {
      console.log(`  · ${item.row.publisher ?? "?"} — ${item.chunks.length} chunks`);
      console.log(`      ${item.row.url.slice(0, 92)}`);
      console.log(`      “${(item.chunks[0]?.content ?? "").slice(0, 88)}…”`);
    }
    await client.end();
    return;
  }

  // Clearing happens here, after the dry-run branch above: `--dry-run` reports what a run would do and
  // writes nothing, and a flag that quietly deletes would be worse than no flag.
  if (strangers.length > 0) {
    await db.delete(schema.docChunks).where(sql`coalesce(${schema.docChunks.embeddingModel}, '') <> ${model}`);
  }

  if (selected.length === 0) {
    console.log("\nnothing to do — every page is already embedded by this model");
    await client.end();
    return;
  }

  let written = 0;
  let batchesDone = 0;

  for (const item of planned) {
    const embeddings: number[][] = [];
    for (let start = 0; start < item.chunks.length; start += BATCH) {
      const slice = item.chunks.slice(start, start + BATCH);
      if (batchesDone > 0) await sleep(PAUSE_MS);
      embeddings.push(...(await embedPassages(slice.map((chunk) => chunk.content))));
      batchesDone += 1;
    }

    if (embeddings.length !== item.chunks.length) {
      throw new Error(
        `${item.row.url}: asked for ${item.chunks.length} embeddings and got ${embeddings.length}`,
      );
    }
    const wrong = embeddings.find((embedding) => embedding.length !== EMBEDDING_DIMENSIONS);
    if (wrong) {
      throw new Error(
        `${item.row.url}: ${model} returned a ${wrong.length}-wide vector but the column is ` +
          `vector(${EMBEDDING_DIMENSIONS}) — model and schema disagree, so nothing was written`,
      );
    }

    await db.transaction(async (tx) => {
      // Replace this page's chunks: a page that changed may need fewer or more than it had, so
      // inserting beside the old ones would leave the previous text searchable.
      await tx.delete(schema.docChunks).where(eq(schema.docChunks.sourceId, item.row.id));
      await tx.insert(schema.docChunks).values(
        item.chunks.map((chunk, index) => ({
          sourceId: item.row.id,
          universityId: universityIdOf(item.row.publisher, item.row.url),
          chunkIndex: chunk.index,
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          embedding: embeddings[index],
          embeddingModel: model,
        })),
      );
    });

    written += item.chunks.length;
    if (written === totalChunks || written % 500 < item.chunks.length) {
      console.log(`  … ${written} of ${totalChunks} chunks`);
    }
  }

  const [counts] = await db
    .select({
      chunks: sql<number>`count(*)::int`,
      missing: sql<number>`(count(*) filter (where ${schema.docChunks.embedding} is null))::int`,
      universities: sql<number>`(count(distinct ${schema.docChunks.universityId}))::int`,
    })
    .from(schema.docChunks);

  console.log(`\nembedded ${written} chunks across ${selected.length} pages`);
  console.log(
    `index now: ${counts?.chunks ?? 0} chunks across ${counts?.universities ?? 0} universities, ` +
      `${counts?.missing ?? 0} without a vector`,
  );

  await client.end();
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
