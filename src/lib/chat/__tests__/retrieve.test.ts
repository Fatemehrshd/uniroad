import { describe, expect, it } from "vitest";
import {
  MAX_SUB_QUERIES,
  RETRIEVAL_TOP_K,
  SIMILARITY_FLOOR,
  conversationSearchQueries,
  mergeChunks,
  passesFloor,
  searchQueries,
  type RetrievedChunk,
} from "../retrieve";

/* ------------------------------------------------------------------ *
 * The floor is what makes "I don't know" a decision rather than a hope, so these tests pin the rule
 * itself: a score at or above the floor is answered from, anything below is not, and a nonsense score
 * is refused rather than compared. The database half of retrieval is deliberately not unit-tested —
 * phase 3 §1 checks it with `npm run chat:eval`, which reaches the real index.
 * ------------------------------------------------------------------ */

describe("the similarity floor", () => {
  it("answers from a score above the floor", () => {
    expect(passesFloor(0.8, 0.45)).toBe(true);
  });

  it("refuses a score below it", () => {
    expect(passesFloor(0.44, 0.45)).toBe(false);
  });

  it("treats the floor itself as high enough — the boundary belongs to the answer", () => {
    expect(passesFloor(0.45, 0.45)).toBe(true);
  });

  it("refuses a score that is not a number at all", () => {
    // A NULL embedding, a division by zero in the distance: neither is a reason to answer.
    expect(passesFloor(Number.NaN, 0.45)).toBe(false);
    expect(passesFloor(Number.NEGATIVE_INFINITY, 0.45)).toBe(false);
  });

  it("ships a floor that is a probability and a top-k that is a short list", () => {
    expect(SIMILARITY_FLOOR).toBeGreaterThan(0);
    expect(SIMILARITY_FLOOR).toBeLessThan(1);
    expect(RETRIEVAL_TOP_K).toBeGreaterThan(0);
    expect(RETRIEVAL_TOP_K).toBeLessThanOrEqual(10);
  });
});

/* ------------------------------------------------------------------ *
 * A question that asks two things has to be searched as two things.
 *
 * This pair is the fix for a measured failure rather than a preference: «شهریه و بیمه چقدر است؟» —
 * the example in the API contract — scored 0.312 against Delft, *below* the 0.380 an unanswerable
 * question scores, because one embedding of two topics is the average of them and close to neither.
 * Since 0.312 sits under 0.380, no floor can separate the two; splitting the query is what keeps the
 * floor meaningful. These tests pin the splitting rules, the merge, and — most importantly — that a
 * question which cannot be usefully split is left exactly as it was.
 * ------------------------------------------------------------------ */

describe("splitting a question into searches", () => {
  it("leaves a single-topic question alone", () => {
    expect(searchQueries("Is there a swimming pool on campus?")).toEqual([
      "Is there a swimming pool on campus?",
    ]);
    expect(searchQueries("How much is the tuition fee?")).toEqual(["How much is the tuition fee?"]);
  });

  it("adds the clauses of a two-part question, keeping the question itself", () => {
    expect(searchQueries("How much is the tuition fee and what about health insurance?")).toEqual([
      "How much is the tuition fee and what about health insurance?",
      "How much is the tuition fee",
      "what about health insurance?",
    ]);
  });

  it("adds the clauses of a two-part Persian question", () => {
    // "شهریه" on its own is dropped: a bare topic word carries none of the question's shape and scored
    // 0.190 on this corpus, worse than the whole question.
    expect(searchQueries("مهلت درخواست چیست، شهریه چقدر است؟")).toEqual([
      "مهلت درخواست چیست، شهریه چقدر است؟",
      "مهلت درخواست چیست",
      "شهریه چقدر است؟",
    ]);
    expect(searchQueries("شهریه و بیمه چقدر است؟")).toEqual([
      "شهریه و بیمه چقدر است؟",
      "بیمه چقدر است؟",
    ]);
  });

  it("never removes the search that would have run without splitting", () => {
    // The safety property: splitting can add clauses, never replace the question.
    for (const question of [
      "How much is the tuition fee and what about health insurance?",
      "شهریه و بیمه چقدر است؟",
      "Is there a swimming pool on campus?",
      "What are the fees, the deadline, the insurance, the housing and the visa requirements?",
    ]) {
      const searches = searchQueries(question);
      expect(searches[0]).toBe(question.replace(/\s+/g, " ").trim());
      expect(searches.length).toBeGreaterThan(0);
      expect(searches.length).toBeLessThanOrEqual(MAX_SUB_QUERIES);
    }
  });

  it("does not split a figure: a thousands separator and a decimal are not boundaries", () => {
    expect(searchQueries("Is the institutional fee €19,906 per year?")).toEqual([
      "Is the institutional fee €19,906 per year?",
    ]);
    // 19.906 is the university's own way of writing €19,906 — a dot between digits, never a sentence end.
    expect(searchQueries("The institutional rate for BSc is 19.906 euro.")).toEqual([
      "The institutional rate for BSc is 19.906 euro.",
    ]);
  });

  it("caps the searches, question first", () => {
    const searches = searchQueries(
      "What are the fees, the deadline, the insurance, the housing and the visa requirements?",
    );
    expect(searches).toHaveLength(MAX_SUB_QUERIES);
    expect(searches[0]).toBe("What are the fees, the deadline, the insurance, the housing and the visa requirements?");
    expect(searches[1]).toBe("What are the fees");
  });

  it("stays a single search when the clauses cannot stand alone", () => {
    expect(searchQueries("و یا؟")).toEqual(["و یا؟"]);
    expect(searchQueries("How is it and?")).toEqual(["How is it and?"]);
  });

  it("returns nothing for an empty question rather than one empty search", () => {
    expect(searchQueries("")).toEqual([]);
    expect(searchQueries("   ")).toEqual([]);
  });

  it("carries the previous user topic for short follow-up questions", () => {
    const queries = conversationSearchQueries([
      { role: "user", content: "What is the tuition fee for Computer Science?" },
      { role: "assistant", content: "€19,906 per year." },
      { role: "user", content: "And for master's?" },
    ]);
    expect(queries[0]).toBe("And for master's?");
    expect(queries.length).toBe(2);
    expect(queries[1]).toContain("What is the tuition fee for Computer Science");
    expect(queries[1]).toContain("And for master's?");
  });
});

/** A chunk with just enough identity for the merge to work on. */
const chunk = (sourceId: string, chunkIndex: number, similarity: number): RetrievedChunk => ({
  sourceId,
  url: `https://example.org/${sourceId}`,
  title: "A page",
  docType: "official_page",
  chunkIndex,
  content: "…",
  similarity,
});

describe("merging the searches' results", () => {
  it("keeps every search represented instead of letting one topic eat the budget", () => {
    const tuition = Array.from({ length: 6 }, (_, i) => chunk("fees", i, 0.9 - i * 0.01));
    const insurance = [chunk("insurance", 0, 0.55)];

    const merged = mergeChunks([tuition, insurance]);

    expect(merged.some((row) => row.sourceId === "insurance")).toBe(true);
    expect(merged).toHaveLength(RETRIEVAL_TOP_K);
  });

  it("lists a chunk once, from whichever search scored it higher", () => {
    const merged = mergeChunks([
      [chunk("fees", 0, 0.60)],
      [chunk("fees", 0, 0.80)],
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.similarity).toBe(0.8);
  });

  it("comes back in descending similarity, so the prompt still leads with the closest match", () => {
    const merged = mergeChunks([
      [chunk("a", 0, 0.50), chunk("a", 1, 0.90)],
      [chunk("b", 0, 0.70)],
    ]);

    expect(merged.map((row) => row.similarity)).toEqual([0.9, 0.7, 0.5]);
  });

  it("survives an empty list and never loops on it", () => {
    expect(mergeChunks([[], [chunk("a", 0, 0.7)]])).toHaveLength(1);
    expect(mergeChunks([[], []])).toEqual([]);
    expect(mergeChunks([])).toEqual([]);
  });
});
