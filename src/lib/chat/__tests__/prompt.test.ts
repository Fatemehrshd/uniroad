import { describe, expect, it } from "vitest";
import { NO_ANSWER_TOKEN, PROMPT_MAX_HISTORY, buildAnswerPrompt, buildSystemPrompt } from "../prompt";

/* ------------------------------------------------------------------ *
 * The prompt is the only place the grounding rules exist, so these tests are about the two ways it
 * could fail silently: letting the model answer from something that was not retrieved, and letting a
 * refusal become a sentence (which would then be English in a Persian conversation, and would drift
 * the moment either copy was edited).
 * ------------------------------------------------------------------ */

const chunk = (title: string, content: string) => ({ title, url: `https://example.org/${title}`, content });

describe("the system prompt", () => {
  it("carries the retrieved pages, numbered, and nothing else", () => {
    const prompt = buildSystemPrompt({
      locale: "en",
      universityName: "TU Delft",
      chunks: [
        chunk("Tuition & fees", "The institutional fee for BSc is € 19.906."),
        chunk("Insurance", "You must take out Dutch basic health insurance."),
      ],
    });

    expect(prompt).toContain('[1] "Tuition & fees"');
    expect(prompt).toContain("The institutional fee for BSc is € 19.906.");
    expect(prompt).toContain('[2] "Insurance"');
    expect(prompt).toContain("You must take out Dutch basic health insurance.");
    // A fact belonging to no retrieved page must have no way in.
    expect(prompt).not.toContain("swimming pool");
  });

  it("asks for the refusal token, not a sentence, when the pages do not answer", () => {
    const prompt = buildSystemPrompt({ locale: "en", universityName: "TU Delft", chunks: [] });

    expect(prompt).toContain(NO_ANSWER_TOKEN);
    expect(prompt).toContain("(No pages were found for this question.)");
  });

  it("names the language the answer must be written in", () => {
    const english = buildSystemPrompt({ locale: "en", universityName: "X", chunks: [] });
    const persian = buildSystemPrompt({ locale: "fa", universityName: "X", chunks: [] });

    expect(english).toContain("Write the answer in English");
    expect(persian).toContain("Write the answer in Persian");
    // The pages stay in English either way; only the answer changes language.
    expect(persian).not.toContain("Write the answer in English");
  });

  it("forbids converting a figure, which is the commonest way a grounded answer drifts", () => {
    const prompt = buildSystemPrompt({ locale: "fa", universityName: "X", chunks: [] });
    expect(prompt).toContain("Never convert a");
    expect(prompt).toContain("Never state a fee, a deadline, a requirement or a language score");
  });
});

describe("the message list", () => {
  it("keeps the most recent turns when the conversation is longer than the cap", () => {
    const messages = Array.from({ length: PROMPT_MAX_HISTORY + 6 }, (_, index) => ({
      role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: `turn ${index}`,
    }));

    const { messages: built } = buildAnswerPrompt({
      locale: "en",
      universityName: "X",
      chunks: [],
      messages,
    });

    expect(built).toHaveLength(PROMPT_MAX_HISTORY);
    // Trimmed from the front: a follow-up question depends on the most recent exchange.
    expect(built.at(-1)?.content).toBe(`turn ${PROMPT_MAX_HISTORY + 5}`);
    expect(built.map((message) => message.content)).not.toContain("turn 0");
  });

  it("passes a single question through untouched", () => {
    const { system, messages } = buildAnswerPrompt({
      locale: "en",
      universityName: "TU Delft",
      chunks: [chunk("Fees", "€ 19.906")],
      messages: [{ role: "user", content: "How much is the tuition?" }],
    });

    expect(messages).toEqual([{ role: "user", content: "How much is the tuition?" }]);
    expect(system).toContain("€ 19.906");
  });
});
