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
 *   is re-chunked rather than duplicated beside its old text. It is also *resumable*: a page already
 *   embedded by this model is skipped, so an interrupted run continues rather than restarting.
 *
 * **Ingestion is paced to the provider's published limits.** The free tier this project runs on allows
 * 3 requests and 10,000 tokens per minute (measured, not assumed — see `docs/progress.md`), and the
 * whole corpus is about a million tokens, so an unpaced run spends most of its time being told 429.
 * `EMBEDDING_REQUESTS_PER_MINUTE` and `EMBEDDING_TOKENS_PER_MINUTE` describe the account; the pacer
 * below holds the run under both, and the retry in `embed.ts` waits out an overshoot. A provider
 * without such limits needs neither value set.
 */
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { chunkText } from "../src/lib/chat/chunk";
import { EMBEDDING_DIMENSIONS } from "../src/lib/chat/dimensions";
import { embedPassages, embeddingModelName } from "../src/lib/chat/embed";
import * as schema from "../src/lib/db/schema";

/**
 * The most chunks one request may carry — an upper bound the pacer then fills as far as the account's
 * remaining budget allows, so the batch actually sent is usually smaller.
 */
const MAX_BATCH = Number(process.env.EMBEDDING_BATCH_SIZE ?? "") || 24;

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

/**
 * Keeps the run inside the account's per-minute budget.
 *
 * Both limits are windows over the *last* minute rather than counters reset on the clock, so this
 * records what was sent and when, and sleeps until the oldest of it falls out of the window.
 *
 * It **hands out its remaining budget** rather than approving a batch someone else sized. That is the
 * difference between using the account and wasting it: a fixed batch has to be small enough for the
 * worst minute, and any page whose chunks are longer than average then leaves part of the minute
 * unused — which on this corpus is a third of the run. The caller asks how much it may send now, packs
 * as many chunks as fit, and comes back.
 *
 * A request is counted twice: an **estimate** is reserved before it goes, so that a request in flight
 * is already paid for, and the **provider's own figure** replaces it when the response arrives. The
 * estimate alone is not good enough to pace on — `chars / 4` is close for prose and wrong by a third
 * for a fee table, which is precisely why an earlier version of this run kept collecting 429s at a
 * nominal 10,000 tokens a minute.
 */
class Pacer {
  private readonly sent: { at: number; tokens: number }[] = [];
  /** Sums over settled requests, which is how the run learns its own estimate's error. */
  private settledEstimates = 0;
  private settledActual = 0;
  private settledRequests = 0;
  private estimatedRequests = 0;

  constructor(
    private readonly requestsPerMinute: number,
    private readonly tokensPerMinute: number,
  ) {}

  get enabled(): boolean {
    return this.requestsPerMinute > 0 || this.tokensPerMinute > 0;
  }

  private sweep(now: number): void {
    while (this.sent.length > 0 && now - this.sent[0]!.at >= 60_000) this.sent.shift();
  }

  /** How many tokens a request started now could carry without breaking either limit. */
  private allowanceNow(now: number): number {
    if (!this.enabled) return Infinity;
    this.sweep(now);

    if (this.requestsPerMinute > 0 && this.sent.length >= this.requestsPerMinute) return 0;

    if (this.tokensPerMinute <= 0) return Infinity;
    const used = this.sent.reduce((sum, entry) => sum + entry.tokens, 0);
    return Math.max(0, Math.floor(this.tokensPerMinute * PACING_TARGET) - used);
  }

  /**
   * Blocks until there is room for a request, and says how much it may carry.
   *
   * Always positive on return: a single chunk may exceed a whole minute's budget on a very long page,
   * and refusing to send anything would deadlock rather than make progress.
   */
  async waitForRoom(): Promise<number> {
    if (!this.enabled) return Infinity;

    for (;;) {
      const now = Date.now();
      const allowance = this.allowanceNow(now);
      if (allowance > 0) return allowance;

      const oldest = this.sent[0];
      const wait = oldest ? Math.max(1000, 60_000 - (now - oldest.at) + 250) : 1000;
      const used = this.sent.reduce((sum, entry) => sum + entry.tokens, 0);
      console.log(
        `    pacing: ${this.sent.length} requests / ${used} tokens in the last minute — waiting ${(wait / 1000).toFixed(0)}s`,
      );
      await sleep(wait);
    }
  }

  /**
   * What one chunk's estimate should be reserved at.
   *
   * Not a constant: `chars / 4` is close for prose and short by a third for a fee table, and an
   * under-reserved request is one the provider refuses *after* it has counted it — which costs the
   * next request in that minute. The factor is therefore **measured** from the requests the provider
   * has already answered, with a small margin, so the run converges on a pace it can hold instead of
   * collecting 429s for its whole length.
   */
  counted(estimatedTokens: number): number {
    const observed = this.settledEstimates > 0 ? this.settledActual / this.settledEstimates : 0;
    return Math.ceil(estimatedTokens * Math.max(TOKEN_ESTIMATE_FACTOR, observed * 1.05));
  }

  /** How far the estimate is from the provider's count, once there is enough to say. */
  get calibration(): string | null {
    if (this.settledRequests === 0 || this.settledEstimates === 0) return null;
    return `the provider counts ×${(this.settledActual / this.settledEstimates).toFixed(2)} what \`chars / 4\` estimates`;
  }

  /** Books a request that is about to go, at its reserved cost. */
  reserve(countedTokens: number): void {
    if (!this.enabled) return;
    this.estimatedRequests += 1;
    this.sent.push({ at: Date.now(), tokens: countedTokens });
  }

  /**
   * Corrects the reservation with what the provider actually counted.
   *
   * The entry stays in the window — only its size changes — so the correction applies to the minute it
   * belongs to, not to the next one.
   */
  settle(actualTokens: number | null, estimatedTokens: number): void {
    const entry = this.sent.at(-1);
    if (!entry) return;

    const actual = actualTokens ?? entry.tokens;
    entry.tokens = actual;
    this.settledActual += actual;
    this.settledEstimates += estimatedTokens;
    this.settledRequests += 1;
  }

  /** The provider's own count, once it has given one. */
  get spent(): string | null {
    if (this.settledRequests === 0) return null;
    return `${this.settledActual} tokens over ${this.settledRequests} requests, by the provider's count (${this.estimatedRequests} sent)`;
  }
}

/**
 * The margin a **reservation** carries over `chunkText`'s `chars / 4` estimate.
 *
 * Deliberately generous, because the estimate is not equally good everywhere: it is close for prose
 * and badly short for the fee tables these pages are full of, where `€19.906` is two tokens in eight
 * characters. The reservation only exists to stop two requests being sent into a minute at once; the
 * provider's own count replaces it the moment the response arrives.
 */
const TOKEN_ESTIMATE_FACTOR = 1.15;

/**
 * The share of the account's token minute the run aims at.
 *
 * Under it, deliberately. Every request is sized by an *estimate* of what it will cost, and an estimate
 * that comes in 5% short is a request the provider refuses — which costs far more than the 5% it saved,
 * because the retry has to wait out the minute. Measured on this corpus: aiming at the full minute
 * produced a refusal every twenty seconds and 29 chunks a minute; aiming at 90% does the same work
 * faster. The margin is the difference between a pace that holds and one that is renegotiated every
 * minute.
 */
const PACING_TARGET = 0.9;

async function main() {
  const client = postgres(url!, { max: 1, onnotice: () => {} });
  const model = embeddingModelName();
  const db = drizzle(client, { schema });

  const pacer = new Pacer(
    Number(process.env.EMBEDDING_REQUESTS_PER_MINUTE ?? "") || 0,
    Number(process.env.EMBEDDING_TOKENS_PER_MINUTE ?? "") || 0,
  );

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

  const activeRows = await db
    .select({
      id: schema.sources.id,
      url: schema.sources.url,
      publisher: schema.sources.publisher,
      text: schema.sources.textContent,
      contentHash: schema.sources.contentHash,
    })
    .from(schema.sources)
    .where(eq(schema.sources.isActive, true))
    .orderBy(schema.sources.url);

  // A page whose publisher matches no university has nowhere to be filed. It used to throw from inside
  // the write — after its embedding had already been paid for — and stop the whole run; now it is
  // reported once, up front, and skipped, so one bad row cannot block every other university.
  const unfiled = activeRows.filter((row) => !row.publisher || !universityIdByPublisher.has(row.publisher));
  if (unfiled.length > 0) {
    const names = [...new Set(unfiled.map((row) => row.publisher ?? "(none)"))];
    console.warn(
      `skipping ${unfiled.length} pages whose publisher matches no university: ${names.slice(0, 10).join(", ")}` +
        (names.length > 10 ? ` and ${names.length - 10} more` : ""),
    );
  }
  const rows = activeRows.filter((row) => !unfiled.includes(row));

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

  // What this model has already embedded **from the text that is stored now**, so a re-run does the
  // new pages and nothing else. The hash is the second half of that sentence and was missing: a page
  // the importer had since replaced was skipped, and the index went on answering from vectors of text
  // that no longer exists in `sources`.
  const done = refresh
    ? []
    : (
        await db
          .selectDistinct({ sourceId: schema.docChunks.sourceId })
          .from(schema.docChunks)
          .innerJoin(schema.sources, eq(schema.sources.id, schema.docChunks.sourceId))
          .where(
            and(
              eq(schema.docChunks.embeddingModel, model),
              eq(schema.docChunks.sourceHash, schema.sources.contentHash),
            ),
          )
      ).map((row) => row.sourceId);
  const already = new Set(done);

  const pending = rows.filter((row) => !already.has(row.id));
  const selected = limit ? pending.slice(0, limit) : pending;
  const planned = selected.map((row) => ({ row, chunks: chunkText(row.text) }));

  const totalChunks = planned.reduce((sum, item) => sum + item.chunks.length, 0);
  const totalTokens = planned.reduce(
    (sum, item) => sum + item.chunks.reduce((inner, chunk) => inner + chunk.tokenCount, 0),
    0,
  );

  const requestsPerMinute = Number(process.env.EMBEDDING_REQUESTS_PER_MINUTE ?? "") || 0;
  const tokensPerMinute = Number(process.env.EMBEDDING_TOKENS_PER_MINUTE ?? "") || 0;
  const tokensPerChunk = totalChunks > 0 ? totalTokens / totalChunks : 0;

  console.log(`model: ${model} (${EMBEDDING_DIMENSIONS} dimensions)`);
  console.log(`corpus: ${rows.length} pages · already embedded by this model: ${already.size}`);
  console.log(`to embed: ${selected.length} pages → ${totalChunks} chunks (~${totalTokens} tokens)`);
  if (pacer.enabled) {
    // The token limit is what the run is up against whenever the request limit has room, so this is
    // the honest estimate: how much text one minute of the account can carry.
    const byTokens = tokensPerMinute > 0 ? (tokensPerMinute * PACING_TARGET) / pacer.counted(tokensPerChunk) : Infinity;
    const byRequests = requestsPerMinute > 0 ? requestsPerMinute * MAX_BATCH : Infinity;
    const chunksPerMinute = Math.min(byRequests, byTokens);
    console.log(
      `paced to ~${chunksPerMinute.toFixed(0)} chunks/minute by the account's limits ` +
        `(${requestsPerMinute ? `${requestsPerMinute} requests` : "no request limit"}, ` +
        `${tokensPerMinute ? `${tokensPerMinute} tokens` : "no token limit"} per minute, ` +
        `up to ${MAX_BATCH} chunks a request) — expect about ${Math.ceil(totalChunks / chunksPerMinute)} minutes`,
    );
  }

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

  const startedAt = Date.now();
  let written = 0;
  let pages = 0;

  /**
   * The work list, flattened in page order so that **one request can carry the tail of one page and
   * the head of the next**.
   *
   * Embedding a page at a time looks tidier and costs a third of the run: an account limited to three
   * requests a minute spends one of them on a page that only has five chunks, and the budget it saved
   * on tokens is budget it can no longer use. Packing to the batch size is what makes the request
   * limit stop being the binding constraint.
   */
  type PagePlan = {
    row: (typeof planned)[number]["row"];
    chunks: (typeof planned)[number]["chunks"];
    vectors: number[][];
  };
  const plans: PagePlan[] = planned.map((item) => ({ ...item, vectors: [] }));
  /** Pages already written, so each is written exactly once however many batches it spans. */
  const writtenPages = new Set<PagePlan>();
  const work: { plan: PagePlan; content: string; tokens: number }[] = [];
  for (const plan of plans) {
    for (const chunk of plan.chunks) work.push({ plan, content: chunk.content, tokens: chunk.tokenCount });
  }

  const writePage = async (plan: PagePlan) => {
    await db.transaction(async (tx) => {
      // Replace this page's chunks: a page that changed may need fewer or more than it had, so
      // inserting beside the old ones would leave the previous text searchable.
      await tx.delete(schema.docChunks).where(eq(schema.docChunks.sourceId, plan.row.id));
      await tx.insert(schema.docChunks).values(
        plan.chunks.map((chunk, index) => ({
          sourceId: plan.row.id,
          universityId: universityIdOf(plan.row.publisher, plan.row.url),
          chunkIndex: chunk.index,
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          embedding: plan.vectors[index],
          embeddingModel: model,
          sourceHash: plan.row.contentHash,
        })),
      );
    });
    written += plan.chunks.length;
    pages += 1;
  };

  for (let start = 0; start < work.length; ) {
    const allowance = await pacer.waitForRoom();

    // As many chunks as the account's remaining budget can carry, up to the per-request ceiling. At
    // least one is always taken: a chunk longer than a whole minute's allowance must still go, or the
    // run would wait for a budget it can never fit inside.
    let count = 0;
    let reserved = 0;
    let rawEstimate = 0;
    while (count < MAX_BATCH && start + count < work.length) {
      const chunkEstimate = work[start + count]!.tokens;
      const next = pacer.counted(chunkEstimate);
      if (count > 0 && reserved + next > allowance) break;
      reserved += next;
      rawEstimate += chunkEstimate;
      count += 1;
    }

    const slice = work.slice(start, start + count);
    pacer.reserve(reserved);
    const { vectors, tokens: actualTokens } = await embedPassages(slice.map((item) => item.content));
    pacer.settle(actualTokens, rawEstimate);

    if (vectors.length !== slice.length) {
      throw new Error(`asked for ${slice.length} embeddings and got ${vectors.length}`);
    }
    const wrong = vectors.find((embedding) => embedding.length !== EMBEDDING_DIMENSIONS);
    if (wrong) {
      throw new Error(
        `${model} returned a ${wrong.length}-wide vector but the column is ` +
          `vector(${EMBEDDING_DIMENSIONS}) — model and schema disagree, so nothing was written`,
      );
    }

    // Appending in slice order is what keeps a page's vectors lined up with its chunks, including for
    // the page a slice straddles.
    slice.forEach((item, index) => item.plan.vectors.push(vectors[index]!));
    start += count;

    // Whichever pages are now complete are written at once, so an interrupted run resumes from here
    // rather than from the beginning.
    for (const plan of plans) {
      if (writtenPages.has(plan)) continue;
      if (plan.chunks.length === 0 || plan.vectors.length < plan.chunks.length) continue;
      await writePage(plan);
      writtenPages.add(plan);
    }

    const elapsed = (Date.now() - startedAt) / 1000;
    const rate = written / elapsed;
    const remaining = Math.max(0, (totalChunks - written) / rate);
    console.log(
      `  ${String(pages).padStart(3)}/${selected.length} pages · ${written}/${totalChunks} chunks · ` +
        `${(elapsed / 60).toFixed(1)}m elapsed · ~${(remaining / 60).toFixed(1)}m left`,
    );
  }

  const [counts] = await db
    .select({
      chunks: sql<number>`count(*)::int`,
      missing: sql<number>`(count(*) filter (where ${schema.docChunks.embedding} is null))::int`,
      universities: sql<number>`(count(distinct ${schema.docChunks.universityId}))::int`,
    })
    .from(schema.docChunks);

  console.log(`\nembedded ${written} chunks across ${selected.length} pages in ${((Date.now() - startedAt) / 60000).toFixed(1)} minutes`);
  const spent = pacer.spent;
  if (spent) console.log(`spent: ${spent}${pacer.calibration ? ` — ${pacer.calibration}` : ""}`);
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
