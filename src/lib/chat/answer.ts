/**
 * Retrieval, the model, and the stream — in one place the route calls.
 *
 * The route's job is the HTTP conversation (validation, rate limit, 404, headers). This file is the
 * assistant's: find the pages, build the prompt, watch the model, and produce the parts the panel
 * reads (see `stream.ts` for the wire shape).
 *
 * The two ways an answer becomes "I don't know" both end here, and neither of them invents anything:
 *
 * - **Nothing was retrieved.** Every chunk scored below the similarity floor, so there is no page to
 *   answer from. The model is not called at all — asking it a question whose context is empty is
 *   exactly how a bot ends up answering from memory.
 * - **The pages do not contain the answer.** The model says so with `NO_ANSWER_TOKEN`, which is
 *   replaced by the catalogue's sentence in the user's language.
 *
 * The second case is why the answer text passes through `RefusalGuard` rather than going straight to
 * the browser: the guard holds the first few characters back until it is certain they are not the
 * token, so a refusal is never shown to the user as the literal string `NO_INFORMATION_FOUND`.
 */

import type { Locale } from "@/lib/schemas";
import { UpstreamError, streamAnswer } from "./chat";
import { buildAnswerPrompt, type PromptMessage } from "./prompt";
import { hasEmbeddedChunks, retrieve, type RetrievedChunk } from "./retrieve";
import { RefusalGuard, encodePart, sourcesFromChunks, type AnswerPart } from "./stream";

/**
 * The retrieved pages for a conversation, filtered to one university and to the floor (see `retrieve`).
 *
 * Two cases return no pages instead of failing, because the university's facts page (see `facts.ts`)
 * can still answer many questions:
 *
 * - **Nothing has been embedded for this university yet.** The question is not embedded at all, so it
 *   costs none of the embedding account's per-minute budget.
 * - **The embedding provider refused or was unreachable** (on a 3-requests-a-minute tier, a 429 is
 *   routine). The failure is logged; `npm run chat:eval` calls `retrieve` directly, so it still sees it.
 */
export async function retrieveContext(
  universityId: string,
  questionOrMessages: string | PromptMessage[],
): Promise<RetrievedChunk[]> {
  if (!(await hasEmbeddedChunks(universityId))) return [];
  try {
    return await retrieve(universityId, questionOrMessages);
  } catch (error) {
    if (!(error instanceof UpstreamError)) throw error;
    console.warn("[chat] retrieval skipped, answering from the facts page:", error.message);
    return [];
  }
}
/**
 * The streamed answer: sources (only when answered from pages), then the text, then `done`.
 *
 * The refusal sentence arrives as an argument rather than as a constant, so the wording stays in
 * `src/messages/{en,fa}.json` where the rest of the copy lives and where it is translated.
 */
export function createAnswerStream({
  universityName,
  locale,
  messages,
  chunks,
  facts = null,
  noAnswerSentence,
}: {
  universityName: string;
  locale: Locale;
  /** The conversation so far, ending with the question being answered. */
  messages: PromptMessage[];
  chunks: RetrievedChunk[];
  /** The university's structured record as one page (see `facts.ts`), shown after the retrieved ones. */
  facts?: RetrievedChunk | null;
  noAnswerSentence: string;
}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  const pages = facts ? [...chunks, facts] : chunks;
  const sources = sourcesFromChunks(pages);
  const prompt = buildAnswerPrompt({
    locale,
    universityName,
    chunks: pages,
    messages,
  });

  // Encoded before the stream opens, so a sources part that does not match the contract fails as a
  // plain JSON error the route can report, rather than as a `200` stream whose first line is broken.
  const sourcesLine = encodePart({ type: "sources", sources });
  const emptySourcesLine = encodePart({ type: "sources", sources: [] });

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (part: AnswerPart) => controller.enqueue(encoder.encode(encodePart(part)));

      try {
        if (pages.length === 0) {
          // Nothing cleared the floor: the honest answer, without asking the model to guess,
          // and with no sources so the UI links to the university's official site instead.
          controller.enqueue(encoder.encode(emptySourcesLine));
          emit({ type: "delta", text: noAnswerSentence });
          emit({ type: "done" });
          controller.close();
          return;
        }

        const guard = new RefusalGuard();
        let sourcesSent = false;

        for await (const delta of streamAnswer({ system: prompt.system, messages: prompt.messages })) {
          const safe = guard.push(delta);
          if (safe !== "") {
            if (!sourcesSent) {
              controller.enqueue(encoder.encode(sourcesLine));
              sourcesSent = true;
            }
            emit({ type: "delta", text: safe });
          }
        }

        const end = guard.finish();
        if (end.refused) {
          controller.enqueue(encoder.encode(emptySourcesLine));
          emit({ type: "delta", text: noAnswerSentence });
        } else {
          if (!sourcesSent) {
            controller.enqueue(encoder.encode(sourcesLine));
            sourcesSent = true;
          }
          if (end.text !== "") emit({ type: "delta", text: end.text });
        }

        emit({ type: "done" });
      } catch (error) {
        // The stream has already started, so the failure has to travel inside it: the panel shows the
        // safe localised sentence for the code without exposing raw provider error details.
        const message = error instanceof Error ? error.message : String(error);
        console.error("[chat] stream failed:", message);
        emit({
          type: "error",
          code: "UPSTREAM_ERROR",
          message: "The assistant could not answer right now. Please try again.",
        });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by the browser disconnecting.
        }
      }
    },
  });
}
