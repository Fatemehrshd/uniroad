/**
 * A stored official page → the pieces the chatbot searches.
 *
 * Retrieval works on pieces, not pages: a whole university page is several thousand characters of
 * navigation, fees, deadlines and prose, and an embedding of the whole thing points at its average
 * meaning rather than at the sentence that answers the question. Cutting it up is what makes
 * "how much is the tuition" find the fee paragraph.
 *
 * Two decisions are in the numbers below.
 *
 * **About 800 characters.** Small enough that one piece is usually about one thing, large enough that
 * a fee table and the sentence introducing it stay together.
 *
 * **About 100 characters of overlap.** Facts straddle boundaries — a table's caption is at the end of
 * one piece and its figures at the start of the next — so each piece begins with the tail of the one
 * before it. The overlap is why two neighbouring pieces can both match a question, which is the
 * intended behaviour rather than a duplicate.
 *
 * The chunker is pure: it takes text and gives pieces. Which page they came from, and which university,
 * is the caller's business — see `scripts/embed.ts`.
 */

export const CHUNK_CHARS = 800;
export const CHUNK_OVERLAP = 100;

export type Chunk = {
  /** Position within the page, from zero. Half of the `(source_id, chunk_index)` key. */
  index: number;
  content: string;
  /**
   * A **rough** count, kept for reporting and for spotting a page that produced an odd shape.
   *
   * It is `characters / 4` rather than a real tokeniser: the project's only token budget is the
   * model's context, and spending a dependency on an exact count for a field nothing decides on would
   * be the wrong trade. Never used to truncate.
   */
  tokenCount: number;
};

/** Blank lines separate blocks in the text the pipeline stored; single newlines separate table cells. */
function blocks(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);
}

/**
 * One block, cut into pieces of at most `budget`, preferring a sentence end and never a word.
 *
 * A fee table arrives as one enormous block with no full stops in it, so sentence ends run out and the
 * cut falls to the last space — a piece may end mid-sentence, which is what the overlap is for, but it
 * must never end mid-word or the embedding sees a fragment of a term.
 */
function cut(block: string, budget: number): string[] {
  const pieces: string[] = [];
  let rest = block;

  while (rest.length > budget) {
    const window = rest.slice(0, budget);
    const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf(".\n"));
    const space = window.lastIndexOf(" ");
    const at = sentence > budget / 2 ? sentence + 1 : space > 0 ? space : budget;

    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }

  if (rest.length > 0) pieces.push(rest);
  return pieces;
}

/**
 * The tail of a piece, to start the next one with — cut at a word boundary so the overlap never
 * begins mid-word either.
 */
function tail(text: string, size: number): string {
  if (text.length <= size) return text;
  const window = text.slice(text.length - size);
  const space = window.indexOf(" ");
  return space === -1 ? window : window.slice(space + 1);
}

export function chunkText(text: string): Chunk[] {
  const pieces: string[] = [];

  for (const block of blocks(text)) {
    for (const piece of cut(block, CHUNK_CHARS)) {
      const previous = pieces.at(-1);

      // A piece shorter than the overlap is appended to its predecessor rather than kept: alone it
      // would be a fragment with no context to embed, and the overlap would duplicate most of it.
      if (previous && piece.length <= CHUNK_OVERLAP / 2) {
        const merged = `${previous} ${piece}`;
        if (merged.length <= CHUNK_CHARS + CHUNK_OVERLAP) {
          pieces[pieces.length - 1] = merged;
          continue;
        }
      }

      pieces.push(previous ? `${tail(previous, CHUNK_OVERLAP)} ${piece}` : piece);
    }
  }

  return pieces
    .filter((content) => content.length > 0)
    .map((content, index) => ({
      index,
      content,
      tokenCount: Math.ceil(content.length / 4),
    }));
}
