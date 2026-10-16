/**
 * The shape of the answer stream that `POST /api/chat` writes and the Ask AI panel reads.
 *
 * It lives in its own file, apart from `answer.ts`, for one practical reason: the panel is a client
 * component, and a module that also imports the database and the provider adapters would drag
 * server-only code into the browser bundle.
 *
 * The protocol is one part per line, each line prefixed `data: ` as `docs/api-contract.md` §4 draws it:
 *
 * ```
 * data: {"type":"sources","sources":[…]}
 * data: {"type":"delta","text":"The institutional fee is "}
 * data: {"type":"delta","text":"€19,906 per year."}
 * data: {"type":"done"}
 * ```
 *
 * **The sources come first, on purpose.** They are the retrieval result, not the model's output: they
 * are known before the first token and they must be shown under the answer whether or not the answer
 * was useful — which is the phase's rule that every answer links the page it used.
 */

import type { ErrorCode } from "@/lib/schemas";
import { NO_ANSWER_TOKEN } from "./prompt";
import { chatStreamMetaSchema, type ChatSource } from "@/lib/schemas/chat";

/** Retrieval metadata: which official pages this answer is allowed to use. */
export type SourcesPart = { type: "sources"; sources: ChatSource[] };
/** A piece of the answer text. */
export type DeltaPart = { type: "delta"; text: string };
/** The answer is complete. */
export type DonePart = { type: "done" };
/** The stream ended early: the panel shows the catalogue sentence for `code`. */
export type ErrorPart = { type: "error"; code: ErrorCode; message: string };

export type AnswerPart = SourcesPart | DeltaPart | DonePart | ErrorPart;

/**
 * The sources part for a retrieval result: the pages, deduplicated by URL and capped.
 *
 * A page is one source however many of its chunks were retrieved — the reader is being offered a page
 * to check, and the same page listed three times says nothing extra. The cap matches
 * `chatStreamMetaSchema`, which allows ten.
 *
 * Two fields are given a fallback rather than passed through, because `chatStreamMetaSchema` rejects an
 * empty title and an unknown `doc_type`, and a throw here would take the whole answer down over a
 * metadata field. A page with no title still gets a working link; a page with an unexpected type is
 * labelled `other` rather than dropped, so nothing silently disappears from the list a reader checks.
 */
export function sourcesFromChunks(
  chunks: { url: string; title: string; docType: string }[],
): ChatSource[] {
  const seen = new Set<string>();
  const sources: ChatSource[] = [];

  for (const chunk of chunks) {
    if (seen.has(chunk.url)) continue;
    seen.add(chunk.url);
    const known = DOC_TYPES.has(chunk.docType as ChatSource["docType"]);
    sources.push({
      sourceUrl: chunk.url,
      title: chunk.title.trim().slice(0, 200) || chunk.url.slice(0, 200),
      docType: (known ? chunk.docType : "other") as ChatSource["docType"],
    });
    if (sources.length === 10) break;
  }

  return sources;
}

/** The document types the contract knows, so an unexpected one can be reported as `other`. */
const DOC_TYPES = new Set<ChatSource["docType"]>(["official_page", "wikipedia", "wikidata", "commons", "other"]);

/** One line of the stream. Built through the schema so a malformed sources part cannot be written. */
export function encodePart(part: AnswerPart): string {
  if (part.type === "sources") {
    return `data: ${JSON.stringify(chatStreamMetaSchema.parse(part))}\n`;
  }
  return `data: ${JSON.stringify(part)}\n`;
}

/** The inverse of `encodePart`, for the panel. Anything that is not a part is skipped, not thrown on. */
export function parsePart(line: string): AnswerPart | null {
  const trimmed = line.trim();
  if (trimmed === "" || !trimmed.startsWith("data:")) return null;

  const payload = trimmed.slice("data:".length).trim();
  if (payload === "" || payload === "[DONE]") return null;

  let value: unknown;
  try {
    value = JSON.parse(payload);
  } catch {
    return null;
  }

  if (typeof value !== "object" || value === null) return null;
  const type = (value as { type?: unknown }).type;

  if (type === "sources") {
    const parsed = chatStreamMetaSchema.safeParse(value);
    return parsed.success ? (parsed.data as SourcesPart) : null;
  }
  if (type === "delta") {
    const text = (value as { text?: unknown }).text;
    return typeof text === "string" ? { type: "delta", text } : null;
  }
  if (type === "done") return { type: "done" };
  if (type === "error") {
    const code = (value as { code?: unknown }).code;
    const message = (value as { message?: unknown }).message;
    return {
      type: "error",
      code: (typeof code === "string" ? code : "INTERNAL_ERROR") as ErrorCode,
      message: typeof message === "string" ? message : "",
    };
  }

  return null;
}

/**
 * Holds back the beginning of an answer while it could still turn into `NO_ANSWER_TOKEN`.
 *
 * A refusal is a whole-answer fact but arrives as a stream, and the token itself must never reach the
 * panel. This keeps a rolling tail un-emitted until the answer has clearly diverged from the token —
 * which is also what would catch a model that answered and then appended the token.
 *
 * Three shapes have to be handled honestly, and each was found by trying it rather than by reasoning:
 * the token alone; the token followed by whitespace or a sentence, which is what a chatty model does
 * when it disobeys "and nothing else" (a newline after it was enough to defeat a plain prefix test);
 * and an answer that merely *begins* with the token's first letters, which must not be swallowed.
 *
 * Pure and synchronous, so all three are unit-tested.
 */
export class RefusalGuard {
  private pending = "";
  /** True once the answer is known to be real text rather than a possible refusal. */
  private answered = false;
  /** True once the answer is known to be a refusal. */
  private refused = false;

  constructor(private readonly token: string = NO_ANSWER_TOKEN) {}

  /** Text that is now safe to send. Often empty for the first few chunks. */
  push(chunk: string): string {
    this.pending += chunk;

    if (!this.answered && !this.refused) {
      const token = this.token.toUpperCase();
      // Whitespace is trimmed on both sides: "  no_information_found\n" is the same refusal, and a
      // trailing newline is the commonest thing a model adds to it.
      const head = this.pending.trim().toUpperCase();

      if (token.startsWith(head)) return ""; // still could be the whole answer
      if (head.startsWith(token)) {
        // A refusal that then carries on talking. The refusal wins: a sentence after it is not an
        // answer from the pages, and showing it would be showing the model's words, not the corpus's.
        this.refused = true;
        this.pending = "";
        return "";
      }
      this.answered = true;
    }

    if (this.refused) {
      this.pending = "";
      return "";
    }

    if (this.pending.length <= this.token.length) return "";
    const safe = this.pending.slice(0, this.pending.length - this.token.length);
    this.pending = this.pending.slice(-this.token.length);
    return safe;
  }

  /**
   * The end of the answer: whether it was a refusal, and the last held-back characters.
   *
   * A refusal is decided by what the answer actually was: if nothing was sent and what is held is the
   * token, the answer was `NO_ANSWER_TOKEN` and nothing else.
   */
  finish(): { refused: boolean; text: string } {
    const held = this.pending;
    this.pending = "";

    if (this.refused) return { refused: true, text: "" };

    if (!this.answered) {
      this.answered = true;
      return { refused: held.trim().toUpperCase() === this.token.toUpperCase(), text: "" };
    }

    // Real text was already sent, so a trailing token is dropped and the rest kept.
    return {
      refused: false,
      text: held.trim().toUpperCase() === this.token.toUpperCase() ? "" : held,
    };
  }
}
