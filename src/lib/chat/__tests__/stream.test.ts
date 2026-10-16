import { describe, expect, it } from "vitest";
import { chatStreamMetaSchema } from "@/lib/schemas/chat";
import { NO_ANSWER_TOKEN } from "../prompt";
import { RefusalGuard, encodePart, parsePart, sourcesFromChunks } from "../stream";

/* ------------------------------------------------------------------ *
 * The stream is what the panel renders, so these tests are about the three ways it could mislead:
 * a sources part that does not match the contract, a page listed twice (or twenty times), and — the
 * one a reader would actually see — the refusal token arriving as the answer.
 * ------------------------------------------------------------------ */

const chunk = (url: string, title = "A page") => ({ url, title, docType: "official_page" });

describe("the sources part", () => {
  it("lists a page once however many of its chunks were retrieved", () => {
    const sources = sourcesFromChunks([
      chunk("https://a.test/fees"),
      chunk("https://a.test/fees"),
      chunk("https://a.test/fees"),
      chunk("https://b.test/admission"),
    ]);

    expect(sources.map((source) => source.sourceUrl)).toEqual([
      "https://a.test/fees",
      "https://b.test/admission",
    ]);
  });

  it("stops at ten, which is what the contract allows", () => {
    const many = Array.from({ length: 25 }, (_, index) => chunk(`https://a.test/p${index}`));
    expect(sourcesFromChunks(many)).toHaveLength(10);
  });

  it("encodes to a line the contract's own schema accepts", () => {
    const line = encodePart({
      type: "sources",
      sources: sourcesFromChunks([chunk("https://a.test/fees", "Tuition & fees")]),
    });

    expect(line.startsWith("data: ")).toBe(true);
    const parsed = chatStreamMetaSchema.safeParse(JSON.parse(line.slice("data: ".length)));
    expect(parsed.success).toBe(true);
  });

  it("refuses to write a source that is not an http(s) page", () => {
    // A chunk whose publisher stored a relative link is a data error, and it must not reach the panel
    // as a link that goes nowhere.
    expect(() =>
      encodePart({ type: "sources", sources: [{ sourceUrl: "/fees", title: "Fees", docType: "official_page" }] }),
    ).toThrow();
  });
});

describe("parsing a stream line", () => {
  it("round-trips every kind of part", () => {
    expect(parsePart(encodePart({ type: "delta", text: "€19,906 a year" }))).toEqual({
      type: "delta",
      text: "€19,906 a year",
    });
    expect(parsePart(encodePart({ type: "done" }))).toEqual({ type: "done" });
    expect(parsePart(encodePart({ type: "error", code: "UPSTREAM_ERROR", message: "x" }))).toEqual({
      type: "error",
      code: "UPSTREAM_ERROR",
      message: "x",
    });
  });

  it("skips anything that is not a part rather than throwing at the reader", () => {
    expect(parsePart("")).toBeNull();
    expect(parsePart("   ")).toBeNull();
    expect(parsePart(": keep-alive comment")).toBeNull();
    expect(parsePart("data: [DONE]")).toBeNull();
    expect(parsePart("data: {not json")).toBeNull();
    expect(parsePart('data: {"type":"unknown"}')).toBeNull();
  });
});

describe("the refusal guard", () => {
  it("swallows a refusal entirely", () => {
    const guard = new RefusalGuard();
    // Delivered one token at a time, as a real stream does.
    const emitted = [...NO_ANSWER_TOKEN].map((letter) => guard.push(letter)).join("");

    expect(emitted).toBe("");
    expect(guard.finish()).toEqual({ refused: true, text: "" });
  });

  it("recognises a refusal whatever its case, and with surrounding whitespace", () => {
    const guard = new RefusalGuard();
    guard.push(`  ${NO_ANSWER_TOKEN.toLowerCase()}\n`);

    expect(guard.finish().refused).toBe(true);
  });

  it("does not swallow an answer that merely begins like the token", () => {
    const guard = new RefusalGuard();
    // "NO_INFO" is a prefix of NO_INFORMATION_FOUND, so the guard must wait — and then let it through.
    expect(guard.push("NO_INFO")).toBe("");
    const rest = guard.push("RMATION IS NOT THE ANSWER: the fee is €19,906.");
    const end = guard.finish();

    expect(`${rest}${end.text}`).toContain("the fee is €19,906");
    expect(end.refused).toBe(false);
  });

  it("never loses or invents a character of a normal answer", () => {
    const answer = "The institutional fee for a non-EU bachelor's student is € 19,906 per year.";
    const guard = new RefusalGuard();

    // Pushed in awkward five-character pieces, the way a token stream arrives.
    let emitted = "";
    for (let at = 0; at < answer.length; at += 5) emitted += guard.push(answer.slice(at, at + 5));
    const end = guard.finish();

    expect(`${emitted}${end.text}`).toBe(answer);
  });

  it("drops a stray token appended after a real answer", () => {
    const guard = new RefusalGuard();
    const emitted = guard.push(`The fee is €19,906.${NO_ANSWER_TOKEN}`);
    const end = guard.finish();

    expect(`${emitted}${end.text}`).toBe("The fee is €19,906.");
    expect(end.refused).toBe(false);
  });
});
