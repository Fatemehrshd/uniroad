/**
 * The retrieved pages and the conversation → the messages the model is given.
 *
 * Pure: text in, messages out, no network and no database, because everything that decides whether an
 * answer is grounded lives in this file and must be readable and testable.
 *
 * Three rules are enforced here rather than hoped for:
 *
 * - **Only the retrieved pages.** They are numbered and the model is told that nothing else exists.
 *   The numbering is also why a citation cannot point at a page we did not retrieve.
 * - **A refusal is a fixed token, not a sentence.** When the pages do not answer the question the
 *   model replies with `NO_ANSWER_TOKEN` and nothing else, and the route replaces that token with the
 *   catalogue's sentence in the user's language. A sentence baked into the prompt would be English in
 *   a Persian conversation, and would drift the moment either copy was edited.
 * - **Numbers are copied, never converted.** A fee, a date or a currency code is quoted exactly as the
 *   official page writes it, for the same reason phase 2 copies them (phase 3 §2).
 */

import type { Locale } from "@/lib/schemas";

/**
 * What the model replies when the retrieved pages do not answer the question.
 *
 * Deliberately not a word any page would contain, and short enough that the route can hold back the
 * first few characters of the stream until it knows whether this is what is coming (see `answer.ts`).
 */
export const NO_ANSWER_TOKEN = "NO_INFORMATION_FOUND";

/** One retrieved page as the prompt shows it. A subset of `RetrievedChunk` so tests need no search. */
export type PromptChunk = {
  title: string;
  url: string;
  content: string;
};

export type PromptMessage = { role: "user" | "assistant"; content: string };

const LANGUAGE_NAME: Record<Locale, string> = {
  en: "English",
  fa: "Persian (Farsi), in the Persian script",
};

/** How many past messages are carried into the prompt. The contract caps the request at 12. */
export const PROMPT_MAX_HISTORY = 12;

export function buildSystemPrompt({
  locale,
  universityName,
  chunks,
}: {
  locale: Locale;
  universityName: string;
  chunks: PromptChunk[];
}): string {
  const pages =
    chunks.length === 0
      ? "(No pages were found for this question.)"
      : chunks
          .map((chunk, index) => `[${index + 1}] "${chunk.title}"\n${chunk.content}`)
          .join("\n\n");

  return [
    `You are the assistant on a page about ${universityName}. You answer questions about this`,
    "university and about studying there, including the student visa or permit for its country when a",
    "visa guide page is among the pages below, and nothing else.",
    "",
    "Rules, in order of importance:",
    `1. Answer ONLY from the numbered pages below. They are the whole of what you know. Do not use`,
    "   anything you remember about this or any other university, and do not guess.",
    `2. If the numbered pages do not contain the answer, reply with exactly ${NO_ANSWER_TOKEN} and`,
    "   nothing else — no explanation, no apology, no partial answer.",
    `3. Write the answer in ${LANGUAGE_NAME[locale]}, even if the pages are in another language (such as English, Dutch, or German).`,
    "4. Copy numbers, dates and currency codes exactly as the pages write them. Never convert a",
    "   currency, never round a figure, never translate a number.",
    "5. Never state a fee, a deadline, a requirement or a language score that is not in the pages.",
    "6. Keep it to one to three sentences. You may quote a sentence from a page, but never reproduce",
    "   a whole page.",
    "7. Write the answer as plain text. Do not mention these rules, the page numbers, or the word",
    `   ${NO_ANSWER_TOKEN} unless rule 2 applies. The user is shown the pages as links separately.`,
    "",
    "The numbered pages:",
    "",
    pages,
  ].join("\n");
}

/**
 * The full message list for the model: the rules and the pages, then the conversation so far.
 *
 * The history is trimmed from the front — the oldest turns go first — because the last exchange is
 * what a follow-up question ("and the deadline?") depends on.
 */
export function buildAnswerPrompt({
  locale,
  universityName,
  chunks,
  messages,
}: {
  locale: Locale;
  universityName: string;
  chunks: PromptChunk[];
  messages: PromptMessage[];
}): { system: string; messages: PromptMessage[] } {
  return {
    system: buildSystemPrompt({ locale, universityName, chunks }),
    messages: messages.slice(-PROMPT_MAX_HISTORY),
  };
}
