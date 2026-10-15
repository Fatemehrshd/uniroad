import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { embedQuestion } from "./embed";
import { getDb } from "@/lib/db";
import { docChunks, sources, universities } from "@/lib/db/schema";

/**
 * Finding the few stored pages that could answer a question.
 *
 * Two decisions live here, and both are deliberately small enough to test without a database.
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
 */

/** How many chunks are considered. Six is enough context for a fee, a date and a requirement. */
export const RETRIEVAL_TOP_K = 6;

/**
 * How similar a chunk must be to be worth answering from.
 *
 * Balanced rather than strict, from phase 3 §4 Q3: the corpus is English while a question may be
 * Persian, so the same question can score lower than it would in English, and refusing a knowable
 * answer is its own kind of wrong answer. Tuned against the ten evaluation questions in T9.
 */
export const SIMILARITY_FLOOR = 0.35;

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
 * The chunks closest to `question`, from `universityId`'s pages only.
 *
 * The question is embedded as a **query**, against pages embedded as **documents**: Gemini's embedding
 * models are trained on that pair, and embedding both sides the same way is the commonest way to make a
 * good model retrieve badly. The pair lives in [`embeddingOptions`](model.ts).
 */
export async function retrieve(universityId: string, question: string): Promise<RetrievedChunk[]> {
  const embedding = await embedQuestion(question);

  const db = getDb();
  // `<=>` is pgvector's cosine *distance*; similarity is its complement, so ordering by the distance
  // ascending and by the similarity descending are the same order — this spells out the one we store.
  const distance = sql<number>`${docChunks.embedding} <=> ${JSON.stringify(embedding)}::vector`;
  const similarity = sql<number>`(1 - (${distance}))::float8`;

  const rows = await db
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
    .where(and(eq(docChunks.universityId, universityId), isNotNull(docChunks.embedding)))
    .orderBy(desc(similarity))
    .limit(RETRIEVAL_TOP_K);

  return rows.filter((row) => passesFloor(row.similarity));
}
