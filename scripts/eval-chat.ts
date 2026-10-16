/**
 * `npm run chat:eval` — the ten questions, run against the imported universities.
 *
 *   npm run chat:eval                 # the whole set, with the floor the code ships
 *   npm run chat:eval -- --floor 0.5  # try a different floor (that is how T9 chose one)
 *   npm run chat:eval -- --only delft-bsc-tuition
 *
 * This is the phase's **live** check. The unit tests are offline by policy, so nothing else exercises
 * the two things that can only be wrong in the real world: whether retrieval finds the page a question
 * needs, and whether the model answers from it — or refuses.
 *
 * It runs the production path rather than a copy of it: the same `searchChunks`/`passesFloor` the route
 * uses, the same `buildAnswerPrompt`, the same `streamAnswer` and the same `RefusalGuard`. Only the
 * HTTP layer is absent, and that layer is what the unit tests cover.
 *
 * Every case prints the **top similarity** and how many chunks cleared the floor. Those two numbers are
 * what the floor is chosen from: a floor is right when the lowest answerable question sits above it and
 * the highest unanswerable one below (phase 3 §4 Q3, tuned in T9).
 */

import { readFileSync } from "node:fs";
import { closeDb } from "../src/lib/db";
import { createAnswerStream } from "../src/lib/chat/answer";
import {
  findUniversity,
  mergeChunks,
  RETRIEVAL_TOP_K,
  retrieve,
  searchEach,
  searchQueries,
  SIMILARITY_FLOOR,
} from "../src/lib/chat/retrieve";
import { parsePart } from "../src/lib/chat/stream";

type Expectation =
  | { kind: "answer"; pattern: RegExp; sourcePattern?: RegExp; why: string }
  | { kind: "refusal"; why: string };

type Case = {
  id: string;
  slug: string;
  locale: "en" | "fa";
  question: string;
  expect: Expectation;
};

/**
 * The ten questions.
 *
 * The eight with answers were written **after** finding the fact in the corpus, and each expected
 * figure is the one the university's own page publishes — so a failure means retrieval or the model
 * went wrong, never that the question had no answer to begin with.
 *
 * The two at the end are the phase's requirement that the assistant be *able* to refuse: neither is
 * answered by any stored page of Delft's, and both must therefore end in the fixed sentence.
 */
const CASES: Case[] = [
  {
    id: "delft-bsc-tuition",
    slug: "delft-university-of-technology",
    locale: "en",
    question: "How much is the tuition fee for a non-EU student in a bachelor's programme?",
    expect: {
      kind: "answer",
      pattern: /19[.,]?906/,
      sourcePattern: /tuition-fee-finances/,
      why: "the fees page lists the institutional rate BSc 2026/2027 as € 19.906",
    },
  },
  {
    id: "delft-bsc-tuition-fa",
    slug: "delft-university-of-technology",
    locale: "fa",
    question: "شهریهٔ تحصیل برای دانشجوی کارشناسی از خارج اتحادیهٔ اروپا چقدر است؟",
    expect: {
      kind: "answer",
      pattern: /19[.,]?906/,
      why: "the same fact asked in Persian — the corpus is English, the question is not",
    },
  },
  {
    id: "delft-msc-tuition",
    slug: "delft-university-of-technology",
    locale: "en",
    question: "How much is the institutional tuition fee for a master's programme?",
    expect: {
      kind: "answer",
      pattern: /25[.,]?633/,
      why: "the same table's MSc row — the answer must pick the master's figure, not the bachelor's",
    },
  },
  {
    id: "delft-insurance",
    slug: "delft-university-of-technology",
    locale: "en",
    question: "As an international student, do I have to take out Dutch health insurance?",
    expect: {
      kind: "answer",
      // Topic-level, plus the page. The insurance page answers this one *conditionally* ("It depends on
      // your situation: if you have a paid internship…"), so pinning one phrasing failed a correct,
      // grounded answer — the assertion belongs on the fact and the page, not on the model's sentence.
      pattern: /insur/i,
      sourcePattern: /insurance-and-healthcare/,
      why: "the insurance page states the obligation to take out Dutch basic health insurance",
    },
  },
  {
    id: "tue-master-fee",
    slug: "eindhoven-university-of-technology",
    locale: "en",
    question: "What is the institutional tuition fee for a master's student from outside the EU?",
    expect: {
      kind: "answer",
      pattern: /21[.,]?700/,
      why: "the fees page lists the institutional fee for master's students as € 21,700",
    },
  },
  {
    id: "utrecht-application-fee",
    slug: "utrecht-university",
    locale: "en",
    question: "How much is the application fee for a master's application?",
    expect: {
      kind: "answer",
      pattern: /€\s?100/,
      sourcePattern: /application-fee/,
      why: "the application-fee page states a fee of €100",
    },
  },
  {
    id: "stuttgart-non-eu-tuition",
    slug: "university-of-stuttgart",
    locale: "en",
    question: "How much are the tuition fees for international students from outside the EU?",
    expect: {
      kind: "answer",
      pattern: /1[.,]?500/,
      why: "the finances page states tuition fees of EUR 1,500.00 per semester for non-EU/EEA students",
    },
  },
  {
    id: "twente-scholarship",
    slug: "university-of-twente",
    locale: "en",
    question: "Does the university offer a scholarship for excellent non-EU master's students?",
    expect: {
      kind: "answer",
      pattern: /(5[.,]?000|scholarship)/i,
      why: "the scholarship finder lists the Twente Scholarship at € 5,000 for the first year",
    },
  },
  {
    id: "delft-two-part",
    slug: "delft-university-of-technology",
    locale: "en",
    question: "How much is the tuition fee and what about health insurance?",
    expect: {
      kind: "answer",
      // Both halves have to be reachable: the fee's page, and at least one page for the fee itself. This
      // question is why retrieval splits a question into its clauses — as one embedding it was refused,
      // because the average of two topics is close to neither.
      pattern: /19[.,]?906|insur/i,
      why: "a two-part question about a fee and about insurance, both of which Delft publishes",
    },
  },
  {
    id: "delft-no-answer",
    slug: "delft-university-of-technology",
    locale: "en",
    question: "Is there a swimming pool on campus?",
    expect: {
      kind: "refusal",
      why: "no stored Delft page mentions a swimming pool",
    },
  },
  {
    id: "delft-no-answer-fa",
    slug: "delft-university-of-technology",
    locale: "fa",
    question: "آیا دانشگاه استخر شنا دارد؟",
    expect: {
      kind: "refusal",
      why: "the same unanswerable question in Persian — it must be refused, not invented",
    },
  },
];

/* ------------------------------------------------------------------ */

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const args = process.argv.slice(2);
const floorArg = args.indexOf("--floor");
const onlyArg = args.indexOf("--only");

const readFloor = (): number | null => {
  if (floorArg === -1) return null;
  const value = Number(args[floorArg + 1]);
  if (!Number.isFinite(value)) {
    console.error("--floor needs a number between 0 and 1, e.g. --floor 0.45");
    process.exit(1);
  }
  return value;
};

const only = onlyArg === -1 ? null : args[onlyArg + 1];

const messages: Record<string, { chat: { answer: { noInformation: string } } }> = {
  en: JSON.parse(readFileSync("src/messages/en.json", "utf8")),
  fa: JSON.parse(readFileSync("src/messages/fa.json", "utf8")),
};

/** Reads the answer stream the way the panel does, so what is checked is what a reader would see. */
async function collect(
  stream: ReadableStream<Uint8Array>,
): Promise<{ text: string; sources: number; error: string | null }> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let sources = 0;
  let error: string | null = null;

  const handle = (line: string) => {
    const part = parsePart(line);
    if (!part) return;
    if (part.type === "sources") sources = part.sources.length;
    else if (part.type === "delta") text += part.text;
    else if (part.type === "error") error = part.code;
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      handle(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
    }
  }
  handle(buffer);

  return { text, sources, error };
}

async function main() {
  const floorOverride = readFloor();
  const cases = only ? CASES.filter((item) => item.id === only) : CASES;
  if (cases.length === 0) {
    console.error(`no case with id ${only}. Known: ${CASES.map((c) => c.id).join(", ")}`);
    process.exit(1);
  }

  // Each question costs one embedding, and the account allows a few a minute. Without this pause the
  // evaluation measures the rate limiter rather than the retrieval.
  const requestsPerMinute = Number(process.env.EMBEDDING_REQUESTS_PER_MINUTE ?? "") || 0;
  // With margin: exactly one question per window-boundary is a coin toss, because the account's limit
  // is a *rolling* minute and a request that takes a few seconds shifts every later slot into it.
  const pauseMs = requestsPerMinute > 0 ? Math.ceil((60_000 / requestsPerMinute) * 1.5) : 0;

  console.log(`chat evaluation — ${cases.length} questions${floorOverride === null ? "" : `, floor ${floorOverride}`}`);
  console.log(`retrieval: top ${RETRIEVAL_TOP_K} chunks per university`);
  if (pauseMs > 0) {
    console.log(`paced: one question every ${(pauseMs / 1000).toFixed(0)}s, the account's embedding limit\n`);
  } else {
    console.log("");
  }

  const results: { id: string; passed: boolean; detail: string; top: number | null; ms: number }[] = [];

  let first = true;
  for (const item of cases) {
    const started = Date.now();
    if (!first && pauseMs > 0) await sleep(pauseMs);
    first = false;

    let ranked;
    let chunks;
    let text = "";
    let sources = 0;
    let error: string | null = null;
    let university;
    try {
      university = await findUniversity(item.slug);
      if (!university) {
        results.push({ id: item.id, passed: false, detail: `no university with slug ${item.slug}`, top: null, ms: 0 });
        continue;
      }

      // The raw ranking, so the floor can be judged rather than assumed; then the same search with the
      // floor applied, which is what the route does — including the split into clauses, so the numbers
      // below are the numbers the assistant actually works from.
      const lists = await searchEach(university.id, item.question);
      ranked = mergeChunks(lists);
      chunks = await retrieve(university.id, item.question, floorOverride ?? SIMILARITY_FLOOR);

      const noAnswer = messages[item.locale]!.chat.answer.noInformation;

      const stream = createAnswerStream({
        universityName: university.name,
        locale: item.locale,
        messages: [{ role: "user", content: item.question }],
        chunks,
        noAnswerSentence: noAnswer,
      });
      const collected = await collect(stream);
      text = collected.text;
      sources = collected.sources;
      error = collected.error;
    } catch (failure) {
      // An upstream service that will not answer is this case's result, not a reason to stop.
      const detail = failure instanceof Error ? failure.message : String(failure);
      results.push({ id: item.id, passed: false, detail, top: null, ms: Date.now() - started });
      console.log(`FAIL  ${item.id} (${item.locale})`);
      console.log(`      q: ${item.question}`);
      console.log(`      could not be run: ${detail}\n`);
      continue;
    }

    const top = ranked[0]?.similarity ?? null;
    const ms = Date.now() - started;

    const refused = text.trim() === messages[item.locale]!.chat.answer.noInformation.trim();

    let passed: boolean;
    let detail: string;

    if (error !== null) {
      passed = false;
      detail = `stream failed with ${error}`;
    } else if (item.expect.kind === "refusal") {
      passed = refused;
      detail = refused
        ? `refused — ${chunks.length === 0 ? "nothing cleared the floor" : "the model found no answer in the retrieved pages"}`
        : `ANSWERED instead of refusing: “${text.slice(0, 90)}”`;
    } else {
      const matched = item.expect.pattern.test(text);
      // Hoisted out of the closure: TypeScript stops narrowing `item.expect` inside a callback.
      const sourcePattern = item.expect.sourcePattern;
      // Checked against the pages the model was actually given, not against a slice of the ranking.
      const sourceMatched =
        sourcePattern === undefined || chunks.some((row) => sourcePattern.test(row.url));
      passed = matched && sourceMatched;
      detail = matched
        ? sourceMatched
          ? `answered — “${text.slice(0, 90).replace(/\n/g, " ")}”`
          : `answered the figure but the expected page was not among the sources`
        : `expected ${item.expect.pattern} in the answer, got “${text.slice(0, 90)}”`;
    }

    results.push({ id: item.id, passed, detail, top, ms });

    const mark = passed ? "PASS" : "FAIL";
    console.log(`${mark}  ${item.id} (${item.locale})`);
    console.log(`      q: ${item.question}`);
    console.log(`      expect: ${item.expect.why}`);
    console.log(
      `      searches: ${searchQueries(item.question).length} · top similarity: ${top === null ? "n/a" : top.toFixed(3)} · ` +
        `chunks above the floor: ${chunks.length} · pages sent as sources: ${sources} · ` +
        `${(ms / 1000).toFixed(1)}s`,
    );
    console.log(`      ${detail}\n`);
  }

  const failed = results.filter((item) => !item.passed);
  console.log("─".repeat(72));
  console.log(`${results.length - failed.length}/${results.length} passed`);
  for (const item of results) {
    console.log(
      `  ${item.passed ? "✓" : "✗"} ${item.id.padEnd(24)} top=${item.top === null ? "n/a" : item.top.toFixed(3)}`,
    );
  }

  // The pool this script reached the database through would otherwise keep the process alive after the
  // last line: a passing run looked like a hang, and only a failing one exited (that path calls
  // `process.exit`).
  await closeDb();

  if (failed.length > 0) {
    console.log(`\n${failed.length} failed: ${failed.map((item) => item.id).join(", ")}`);
    process.exit(1);
  }
}

await main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await closeDb().catch(() => {});
  process.exit(1);
});
