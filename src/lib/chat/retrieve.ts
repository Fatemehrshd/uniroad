import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { embedQuestions } from "./embed";
import type { PromptMessage } from "./prompt";
import { getDb } from "@/lib/db";
import { docChunks, sources, universities } from "@/lib/db/schema";

/**
 * Finding the few stored pages that could answer a question.
 *
 * Three decisions live here, and all of them are deliberately small enough to test without a database.
 *
 * **The search is always filtered to one university.** The product's promise is that the assistant
 * answers about *this* university from *its* official pages, so the filter is part of retrieval rather
 * than a refinement of it — a chunk from another university is not a worse answer, it is a different
 * one, and no score makes it admissible.
 *
 * **There is a floor.** Similarity search always returns its top *k*, even when the closest thing in
 * the index has nothing to do with the question, so "the top six chunks" is not the same as "six
 * useful chunks". Below the floor, nothing is returned and the assistant says it does not know — which
 * is the mechanism that makes that a decision rather than a hope (phase 3 §4 Q3).
 *
 * **A question that asks two things is searched as two questions.** This one was added after an audit
 * measured the failure rather than guessing at it: «شهریه و بیمه چقدر است؟» — the example in
 * `docs/api-contract.md` §4, and the most natural way a person asks — scores **0.312** against Delft,
 * *below* the 0.380 that an unanswerable question scores. A single embedding of two topics is the
 * average of them, and the average of "tuition" and "insurance" is close to neither, so the question
 * was refused while both answers sat on pages we had stored. Since 0.312 sits under 0.380, **no floor
 * can separate them** — lowering the threshold would only start answering questions the corpus cannot
 * answer. Splitting the query is the fix that keeps the floor meaningful: each clause is embedded and
 * searched on its own, and a clause must clear the floor on its own merit.
 */

/** How many chunks are considered. Six is enough context for a fee, a date and a requirement. */
export const RETRIEVAL_TOP_K = 6;

/**
 * The most searches one question may turn into, **including the question itself**.
 *
 * Three, because the embedding account allows three requests a minute and one question should not be
 * able to spend more than one window. A question that asks one thing costs one search, exactly as
 * before; only a question that genuinely asks several things pays for it.
 */
export const MAX_SUB_QUERIES = 3;

/**
 * How similar a chunk must be to be worth answering from.
 *
 * **0.45, chosen by measurement in T9** rather than from the spec's opening guess of 0.35. On this
 * corpus the *highest*-scoring unrelated chunk of a question the pages cannot answer sits at 0.380, while
 * every answerable question in the evaluation matches its page at 0.564 or above — so a floor of 0.35
 * retrieves text for every unanswerable question and leaves the refusal resting on the prompt alone, and
 * anything near 0.55 starts refusing answers the corpus does hold.
 *
 * Balanced rather than strict on purpose (phase 3 §4 Q3): the corpus is English while a question may be
 * Persian, and a Persian question scores lower than the same question in English, so refusing a
 * knowable answer is its own kind of wrong answer.
 */
export const SIMILARITY_FLOOR = 0.45;

export type RetrievedChunk = {
  sourceId: string;
  url: string;
  title: string;
  docType: string;
  chunkIndex: number;
  content: string;
  /** Cosine similarity, 0–1 in practice: 1 is identical, 0 is unrelated. */
  similarity: number;
};

/**
 * Whether a similarity is high enough to answer from.
 *
 * Its own function so the threshold can be tested without a database and changed in one place — and
 * so that "the floor rejected this" is visible in the code rather than buried in a `WHERE` clause.
 */
export function passesFloor(similarity: number, floor: number = SIMILARITY_FLOOR): boolean {
  return Number.isFinite(similarity) && similarity >= floor;
}

/** The university a conversation is about, or `null` when the slug is unknown (the route's 404). */
export async function findUniversity(slug: string): Promise<{ id: string; name: string } | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: universities.id, name: universities.nameEn })
    .from(universities)
    .where(eq(universities.slug, slug))
    .limit(1);
  return row ?? null;
}

/**
 * Whether this university has anything to search: at least one embedded chunk from an active page.
 *
 * Checked before a question is embedded, so a university whose pages have not been embedded yet does
 * not spend one of the embedding account's few requests per minute on a search that cannot find
 * anything — and cannot fail with a rate-limit error for the same reason.
 */
export async function hasEmbeddedChunks(universityId: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(docChunks)
    .innerJoin(sources, eq(sources.id, docChunks.sourceId))
    .where(
      and(
        eq(docChunks.universityId, universityId),
        eq(sources.isActive, true),
        isNotNull(docChunks.embedding),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Where one question ends and the next begins.
 *
 * Sentence ends, and the conjunctions that join two *asks* in English and Persian — a comma, a Persian
 * comma, or the word "و". The lookarounds are what keep a decimal and a thousands separator from
 * splitting a figure: `1.5` and `19,906` have a digit on both sides, so neither is a boundary.
 */
const CLAUSE_BOUNDARY = /(?<=[.?!؟;؛])\s+|\s+(?:and|or|plus)\s+|\s*،\s*|\s+و\s+|\s*,\s*(?!\d)/gi;

/** A clause without its edge punctuation, so "…euro." and "…euro" are recognised as the same words. */
function trimClause(clause: string): string {
  return clause.replace(/^[\s.,;،؟?!]+|[\s.,;،]+$/g, "").trim();
}

/** A word long enough to be about something rather than a particle ("and", "the", "و", "است"). */
const CONTENT_WORD = /[\p{L}\p{N}]{4,}/gu;

/**
 * How many such words a clause needs before it is worth searching on its own.
 *
 * Two, measured rather than picked: a single topic word is a *bad* query — «شهریه» on its own scored
 * 0.190 against Delft, well below the whole question it came from — because it carries none of the
 * question's shape. Two content words is where fragments start behaving like questions
 * («بیمه چقدر است؟» = 0.394, "How much is the tuition fee" = 0.566).
 */
const MIN_STANDALONE_WORDS = 2;

/**
 * The searches a question turns into: **always the question itself**, plus its clauses when it asks
 * more than one thing.
 *
 * Keeping the whole question is what makes this safe rather than merely clever. The merge is then a
 * superset of the search that would have run without any splitting, so a split can only *add* pages to
 * the context — it can never lose one the old behaviour would have found. Measured on this corpus, that
 * matters in both directions:
 *
 * - "How much is the tuition fee and what about health insurance?" splits into two clauses scoring
 *   0.566 and 0.512, and both pages reach the model. Unsplit, one diluted embedding of two topics
 *   scores much lower.
 * - «شهریه و بیمه چقدر است؟» splits into «شهریه» at **0.190** and «بیمه چقدر است؟» at 0.394 — the bare
 *   topic word is *worse* than the whole question, because a fragment carries none of the question's
 *   shape. A clause has to be able to stand alone to be searched alone, which is why "شهریه" is not.
 *
 * Anything unusable is dropped: a clause with fewer than two content words (or too few characters) is
 * noise, and the clauses are capped so one question cannot spend more than one of the embedding
 * account's minutes.
 */
export function searchQueries(question: string): string[] {
  const whole = question.replace(/\s+/g, " ").trim();
  if (whole === "") return [];

  const clauses = whole
    .split(CLAUSE_BOUNDARY)
    .map(trimClause)
    .filter((clause) => (clause.match(CONTENT_WORD) ?? []).length >= MIN_STANDALONE_WORDS);

  const chosen: string[] = [];
  // The whole question is compared **trimmed the same way its clauses are**, or a question that is a
  // single sentence ending in a full stop — where the only "clause" is that sentence minus its stop —
  // would be searched twice for the same words.
  const seen = new Set<string>([trimClause(whole).toLowerCase()]);
  for (const clause of clauses) {
    const key = clause.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(clause);
    if (chosen.length === MAX_SUB_QUERIES - 1) break;
  }

  return chosen.length > 0 ? [whole, ...chosen] : [whole];
}

/**
 * One list of chunks per search, merged so that **every search is represented**.
 *
 * Merging by similarity alone would let one clause eat the whole budget: ask about tuition and
 * insurance and, if the tuition page happens to score higher, all six chunks come from it and the
 * insurance half of the question is answered from nothing. Taking the best chunk of each search in
 * turn guarantees the second topic is in front of the model too, and the result is then put back in
 * descending similarity order so the prompt still leads with the closest match.
 */
export function mergeChunks(lists: RetrievedChunk[][], limit = RETRIEVAL_TOP_K): RetrievedChunk[] {
  const keyOf = (chunk: RetrievedChunk) => `${chunk.sourceId}:${chunk.chunkIndex}`;

  // A chunk can be found by more than one clause, and the two searches can score it differently. The
  // **higher** score is the truth about it: the first version of this kept whichever copy came first in
  // the round-robin, so a chunk scored 0.80 by one search was reported at 0.60 from another.
  const best = new Map<string, RetrievedChunk>();
  for (const list of lists) {
    for (const chunk of list) {
      const key = keyOf(chunk);
      const existing = best.get(key);
      if (existing === undefined || chunk.similarity > existing.similarity) best.set(key, chunk);
    }
  }

  const merged: RetrievedChunk[] = [];
  const taken = new Set<string>();
  const cursors = lists.map(() => 0);

  let tookSomething = true;
  while (merged.length < limit && tookSomething) {
    tookSomething = false;
    for (let index = 0; index < lists.length && merged.length < limit; index += 1) {
      const list = lists[index]!;
      while (cursors[index]! < list.length) {
        const key = keyOf(list[cursors[index]!]!);
        cursors[index] = cursors[index]! + 1;
        if (taken.has(key)) continue;
        taken.add(key);
        merged.push(best.get(key)!);
        tookSomething = true;
        break;
      }
    }
  }

  return merged.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

/**
 * Expands a short follow-up question with the previous user question so retrieval keeps the
 * conversation's topic (e.g. "And for master's?" after "What is the CS tuition?"), while keeping the
 * standalone question first and staying within `MAX_SUB_QUERIES` in a single batch embedding call.
 */
export function conversationSearchQueries(messages: PromptMessage[]): string[] {
  const userMessages = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content.replace(/\s+/g, " ").trim())
    .filter((content) => content.length > 0);
  const current = userMessages.at(-1);
  if (!current) return [];

  const queries = searchQueries(current);
  const previous = userMessages.at(-2);
  if (!previous) return queries;

  const contentWords = current.match(CONTENT_WORD) ?? [];
  const looksLikeFollowUp = contentWords.length <= 4 || current.length < 60;
  if (!looksLikeFollowUp || queries.length >= MAX_SUB_QUERIES) return queries;

  const combined = `${trimClause(previous)} — ${current}`;
  if (!queries.some((query) => query.toLowerCase() === combined.toLowerCase())) {
    return [...queries, combined].slice(0, MAX_SUB_QUERIES);
  }
  return queries;
}

/** One search per query string, embedded in a single batch request, unfiltered. */
export async function searchEach(
  universityId: string,
  questionOrMessages: string | PromptMessage[],
): Promise<RetrievedChunk[][]> {
  const queries =
    typeof questionOrMessages === "string"
      ? searchQueries(questionOrMessages)
      : conversationSearchQueries(questionOrMessages);
  if (queries.length === 0) return [];
  const embeddings = await embedQuestions(queries);
  return Promise.all(
    embeddings.map((embedding) => searchChunksByVector(universityId, embedding)),
  );
}

/**
 * The chunks closest to `embedding`, from `universityId`'s active pages only, with their scores.
 * Orders by cosine distance ascending (`<=>`) so pgvector can use the HNSW index.
 */
async function searchChunksByVector(
  universityId: string,
  embedding: number[],
): Promise<RetrievedChunk[]> {
  const db = getDb();
  const distance = sql<number>`${docChunks.embedding} <=> ${JSON.stringify(embedding)}::vector`;
  const similarity = sql<number>`(1 - (${distance}))::float8`;

  return db
    .select({
      sourceId: docChunks.sourceId,
      url: sources.url,
      title: sources.title,
      docType: sources.docType,
      chunkIndex: docChunks.chunkIndex,
      content: docChunks.content,
      similarity,
    })
    .from(docChunks)
    .innerJoin(sources, eq(sources.id, docChunks.sourceId))
    .where(
      and(
        eq(docChunks.universityId, universityId),
        eq(sources.isActive, true),
        isNotNull(docChunks.embedding),
      ),
    )
    .orderBy(asc(distance))
    .limit(RETRIEVAL_TOP_K);
}

/**
 * The chunks closest to `question`, from `universityId`'s active pages only, with their scores.
 *
 * The unfiltered result: the top `RETRIEVAL_TOP_K` whatever they score. `retrieve` is this plus the
 * floor, and the split exists so the floor can be *measured* — `npm run chat:eval` needs the raw
 * similarity of a question the corpus cannot answer in order to know where the floor belongs.
 */
export async function searchChunks(
  universityId: string,
  question: string,
): Promise<RetrievedChunk[]> {
  const [embedding] = await embedQuestions([question]);
  if (!embedding) return [];
  return searchChunksByVector(universityId, embedding);
}

/**
 * The same search, with everything below the floor dropped.
 *
 * The floor is applied **per clause, before the merge**, so every chunk the model is shown has earned
 * its place on its own merit: a question about tuition and insurance cannot smuggle in an irrelevant
 * chunk on the strength of the other half's score.
 */
export async function retrieve(
  universityId: string,
  questionOrMessages: string | PromptMessage[],
  floor: number = SIMILARITY_FLOOR,
): Promise<RetrievedChunk[]> {
  const lists = await searchEach(universityId, questionOrMessages);
  return mergeChunks(lists.map((list) => list.filter((chunk) => passesFloor(chunk.similarity, floor))));
}
