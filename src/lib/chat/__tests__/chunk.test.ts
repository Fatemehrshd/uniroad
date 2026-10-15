import { describe, expect, it } from "vitest";
import { CHUNK_CHARS, CHUNK_OVERLAP, chunkText } from "../chunk";

/* ------------------------------------------------------------------ *
 * The chunker decides what the chatbot can find, so these tests are about the two ways it could
 * quietly make retrieval worse: cutting a word in half, and leaving a fact on the page in no piece
 * at all. The shapes are the real ones — a prose page, and a fee table that arrives from the
 * pipeline as a single block with no full stops in it.
 * ------------------------------------------------------------------ */

/** Collapse whitespace so a piece can be checked against the page it came from. */
function normalise(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** A page long enough that it must be cut, in the shape the pipeline stores prose. */
const prose = Array.from(
  { length: 40 },
  (_, index) => `Paragraph ${index}: the university charges a tuition fee and states a deadline.`,
).join("\n\n");

/** A fee table as these pages really arrive: columns run together, no sentence ends to cut on. */
const table = (
  "BSc & MSc EU/EFTA €2.694 n/a n/a €285 €2.979 " +
  "BSc non-EU (incl UK) €19.906 €14.200 €254 €285 €34.106 " +
  "MSc non-EU (incl UK) €25.633 €14.200 €254 €285 €39.833 " +
  "Surinamese Nationals €2.694 €14.200 €254 €285 €16.894 "
).repeat(6);

describe("a page shorter than one chunk", () => {
  it("comes back as a single piece, unchanged", () => {
    const text = "Tuition for non-EU students is €19,906 a year. Applications close on 1 February.";
    const chunks = chunkText(text);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ index: 0, content: text });
  });

  it("gives an empty page no pieces rather than an empty one", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("\n\n   \n")).toEqual([]);
  });
});

describe("a long page", () => {
  it("is cut into numbered pieces that stay near the budget", () => {
    const chunks = chunkText(prose);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((chunk) => chunk.index)).toEqual(chunks.map((_, index) => index));
    for (const chunk of chunks) {
      // The budget, plus the overlap the next piece was started with.
      expect(chunk.content.length).toBeLessThanOrEqual(CHUNK_CHARS + CHUNK_OVERLAP);
    }
  });

  it("loses no word: everything on the page is in some piece", () => {
    const page = new Set(normalise(prose).split(" "));
    const stored = new Set(chunkText(prose).flatMap((chunk) => chunk.content.split(" ")));
    for (const word of page) expect(stored.has(word), `lost ${word}`).toBe(true);
  });

  it("cuts only at spaces: every piece is a stretch of the page itself", () => {
    // This is the property that rules out a mid-word cut and rules out pieces arriving in a
    // different order — a piece that began inside a word would not be found in the page.
    const page = normalise(prose);
    for (const chunk of chunkText(prose)) {
      expect(page.includes(chunk.content), chunk.content.slice(0, 40)).toBe(true);
    }
  });

  it("starts each piece with the tail of the one before it", () => {
    const chunks = chunkText(prose);
    if (chunks.length < 2) throw new Error("the fixture must produce at least two pieces");
    // The last few words of the first piece are where the second one begins.
    const overlap = chunks[0]!.content.split(" ").slice(-5).join(" ");
    expect(chunks[1]!.content).toContain(overlap);
  });
});

describe("a fee table with no full stops", () => {
  it("is still cut, at spaces", () => {
    const chunks = chunkText(table);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.content.startsWith(" ")).toBe(false);
      expect(chunk.content.endsWith(" ")).toBe(false);
    }
  });

  it("keeps the figures a question would ask for", () => {
    const stored = chunkText(table).map((chunk) => chunk.content).join(" ");
    expect(stored).toContain("MSc non-EU (incl UK)");
    expect(stored).toContain("€25.633");
  });
});

describe("token count", () => {
  it("is stored for every piece, as the estimate it is", () => {
    const chunks = chunkText(prose);
    for (const chunk of chunks) {
      expect(chunk.tokenCount).toBe(Math.ceil(chunk.content.length / 4));
    }
  });
});
