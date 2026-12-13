/**
 * Where the vectors come from — the one file to change if the provider changes.
 *
 * Phase 3 Q1 answered *“Gemini `text-embedding-004`”*, and neither half of that survived this machine:
 * Google retired that model (`… is not found for API version v1beta`), and its successor refuses
 * inference from here — *“User location is not supported for the API use”* — while Mistral's and
 * Cohere's APIs do not answer at all. Every other provider was probed and **is** reachable.
 *
 * So the provider is **configuration, not code**: an OpenAI-compatible endpoint given by
 * `EMBEDDING_BASE_URL` + `EMBEDDING_API_KEY` + `EMBEDDING_MODEL` in `.env`. That one shape covers the
 * providers this project is likely to use — Hugging Face's router, Voyage, Jina, DeepInfra, Together,
 * Fireworks, OpenAI and most self-hosted gateways all speak it — so switching between them is three
 * environment values rather than a change to the phase.
 *
 * **It is currently Voyage** (`voyage-4`), chosen by measurement rather than by preference: on this
 * corpus, with the same questions, Voyage's `input_type` pair separated answerable questions from
 * unanswerable ones by 0.17 of cosine similarity where the alternatives managed 0.08 or less —
 * `scripts/`-time measurements are recorded in `docs/progress.md`. Two consequences of that choice are
 * configuration below rather than assumptions, because getting either wrong is silent:
 *
 * - **`input_type`.** Voyage (like the `e5` family, whose equivalent is a literal `passage: ` / `query: `
 *   prefix) trains the two sides of a search *asymmetrically*: a stored page must be embedded as a
 *   document and a question as a query. Embedding both sides the same way retrieves measurably worse —
 *   on this corpus it was the difference between a usable floor and none at all. Providers with no such
 *   convention reject the field, so it is sent only when configured, defaulting from the model name.
 * - **The output width.** `doc_chunks.embedding` is `vector(1024)`. A model that can be asked for a
 *   width is asked for 1024 when `EMBEDDING_OUTPUT_DIMENSIONS` is set; a model that returns something
 *   else is caught by the ingest's width check **before** anything is written, rather than filling the
 *   index with vectors nothing can query.
 */

import { UpstreamError } from "./chat";

const TRANSIENT =
  /429|rate.?limit|quota|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|socket|TLS|fetch failed|network|disconnected|50[0-9]/i;

/** How many times one batch is retried before the run gives up. A free tier needs patience. */
const MAX_ATTEMPTS = 10;

/**
 * How many times a request that never reached the provider is tried again, and how fast.
 *
 * A *dropped connection* and a *rate limit* are different failures and want opposite treatment. A rate
 * limit is a statement about the account and the honest answer is to wait out the minute; a connection
 * that never opened cost the provider nothing and can be retried almost immediately. Treating them the
 * same is how a single network blip — measured on this machine during the phase-3 evaluation, where it
 * took out three of ten questions in one run — becomes a failed answer with a fifteen-second stare in
 * front of it.
 */
const CONNECT_ATTEMPTS = 4;
const CONNECT_PAUSE_MS = 250;

/**
 * How patient a **question** is.
 *
 * Much less than a batch, and deliberately so: ingest is unhurried — nobody is waiting, and waiting
 * out a rate-limit window is how a long run gets finished — while a question is asked by a person
 * looking at a spinner. The measured cost of getting this wrong was a request that sat for two minutes
 * after its embedding was refused, because the ingest was using the same free-tier minute. A person is
 * better served by a quick, honest failure they can retry than by a request that never answers.
 */
const QUESTION_ATTEMPTS = 4;
const QUESTION_MAX_WAIT_MS = 15_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The provider's base URL, without the path this file appends.
 *
 * Written to accept the endpoint as a person writes it in a dashboard: `.env` may hold the bare
 * `/v1` root or the full `/v1/embeddings`, and both must work. A base URL that ended in
 * `/embeddings` while this file appended `/embeddings` again produced `…/embeddings/embeddings`,
 * which the provider answers with a 404 that says nothing about the cause.
 */
function baseUrl(): string {
  const value = process.env.EMBEDDING_BASE_URL ?? process.env.LLM_BASE_URL;
  if (!value || value.trim() === "") {
    throw new Error(
      "EMBEDDING_BASE_URL is not set — the OpenAI-compatible base URL of the provider, for example " +
        "https://api.voyageai.com/v1 (see .env.example).",
    );
  }
  return value.trim().replace(/\/+$/, "").replace(/\/embeddings$/, "");
}

function apiKey(): string {
  const value = process.env.EMBEDDING_API_KEY ?? process.env.LLM_API_KEY;
  if (!value || value.trim() === "") {
    throw new Error(
      "EMBEDDING_API_KEY is not set — the token for that provider, kept in .env (see .env.example).",
    );
  }
  return value.trim();
}

/**
 * The model, as the provider names it.
 *
 * There is deliberately no fallback. A default would let a run embed the whole corpus with a model
 * nobody chose and record that name as its provenance, which is the one promise `db:embed` makes.
 */
export function embeddingModelName(): string {
  const value = (process.env.EMBEDDING_MODEL ?? "").trim();
  if (value === "") {
    throw new Error(
      "EMBEDDING_MODEL is not set — the embedding model's own id, for example voyage-4 " +
        "(see .env.example). Every chunk records this name, so it is never guessed.",
    );
  }
  return value;
}

/** Which side of the search a piece of text is: a stored page, or a question. */
type Side = "document" | "query";

/**
 * The handful of non-universal conventions, read from the environment and defaulted from the model
 * name: the `e5` family wants a literal prefix, Voyage wants `input_type`, most models want neither.
 */
function convention(side: Side): { prefix: string; inputType: string | null } {
  const lower = embeddingModelName().toLowerCase();
  const wantsE5 = lower.includes("e5");
  const wantsInputType = lower.startsWith("voyage");

  const configuredPrefix =
    side === "document"
      ? process.env.EMBEDDING_PASSAGE_PREFIX
      : process.env.EMBEDDING_QUERY_PREFIX;
  const configuredType =
    side === "document"
      ? process.env.EMBEDDING_INPUT_TYPE_DOCUMENT
      : process.env.EMBEDDING_INPUT_TYPE_QUERY;

  const defaultType = wantsInputType ? side : "";
  const inputType = (configuredType ?? defaultType).trim();

  return {
    prefix:
      configuredPrefix ??
      (wantsE5 ? (side === "document" ? "passage: " : "query: ") : ""),
    // An empty value means "this provider does not take the field", never `input_type: ""`.
    inputType: inputType === "" ? null : inputType,
  };
}

/** What one batch cost and produced. */
export type EmbeddingBatch = {
  vectors: number[][];
  /**
   * Tokens as the **provider** counted them, when it says.
   *
   * The ingest paces itself on this rather than on an estimate: `chars / 4` is close for prose and
   * badly wrong for the fee tables these pages are full of, where a number and a currency symbol cost
   * several tokens in a few characters. Pacing on the provider's own figure is the difference between
   * using the account's minute and being told 429 halfway through it.
   */
  tokens: number | null;
};

/**
 * One batched request, with a bounded retry.
 *
 * `dimensions` is sent **only** when `EMBEDDING_OUTPUT_DIMENSIONS` is set: providers that support it use
 * it to truncate a Matryoshka model (e5, Jina, OpenAI's `text-embedding-3-*`), and providers that do not
 * reject an unknown field — so the project asks only when told to.
 *
 * The wait between attempts is deliberately long and grows to a minute. The free tiers this project
 * targets limit *requests per minute* and *tokens per minute*, so the honest answer to a 429 is to wait
 * for the window, not to fail after a few seconds.
 */
async function embedBatch(
  inputs: string[],
  side: Side,
  { attempts = MAX_ATTEMPTS, maxWaitMs = 60_000 }: { attempts?: number; maxWaitMs?: number } = {},
): Promise<EmbeddingBatch> {
  const { prefix, inputType } = convention(side);
  const dimensions = Number(process.env.EMBEDDING_OUTPUT_DIMENSIONS ?? "");

  const body: Record<string, unknown> = {
    model: embeddingModelName(),
    input: inputs.map((text) => prefix + text),
  };
  if (inputType !== null) body.input_type = inputType;
  if (Number.isInteger(dimensions) && dimensions > 0) {
    // Voyage names this field `output_dimension`; the OpenAI shape calls it `dimensions`.
    if (embeddingModelName().toLowerCase().startsWith("voyage")) body.output_dimension = dimensions;
    else body.dimensions = dimensions;
  }

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      // A request that never reaches the provider is retried here, quickly and separately, so the
      // slower ladder below is spent on answers that actually came back.
      let response: Response | null = null;
      for (let connect = 1; connect <= CONNECT_ATTEMPTS && response === null; connect += 1) {
        try {
          response = await fetch(`${baseUrl()}/embeddings`, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        } catch (error) {
          if (connect === CONNECT_ATTEMPTS) throw error;
          console.log(
            `    connection dropped (${(error as Error).message.slice(0, 50)}); retrying in ${CONNECT_PAUSE_MS}ms`,
          );
          await sleep(CONNECT_PAUSE_MS);
        }
      }
      if (!response) throw new Error("the embedding provider could not be reached");

      if (!response.ok) {
        const text = await response.text();
        const message = `${response.status} ${text.slice(0, 200)}`;
        // A refusal we will not retry — a wrong model name, a key without access — is thrown at once;
        // a quota answer or a dropped connection is waited out.
        if (!TRANSIENT.test(String(response.status)) && !TRANSIENT.test(text)) {
          throw Object.assign(new Error(message), { fatal: true });
        }
        throw new Error(message);
      }

      const payload = (await response.json()) as {
        data?: { embedding: number[] }[];
        usage?: { total_tokens?: number };
      };
      const vectors = (payload.data ?? []).map((item) => item.embedding);
      if (vectors.length !== inputs.length) {
        throw Object.assign(
          new Error(`asked for ${inputs.length} embeddings and the provider returned ${vectors.length}`),
          { fatal: true },
        );
      }
      const reported = payload.usage?.total_tokens;
      return { vectors, tokens: Number.isFinite(reported) ? (reported as number) : null };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const fatal = (error as { fatal?: boolean }).fatal === true;
      if (attempt === attempts || (fatal && !TRANSIENT.test(message))) throw error;
      const wait = Math.min(maxWaitMs, 5000 * 2 ** (attempt - 1));
      console.log(`    transient (${message.slice(0, 70)}); waiting ${wait / 1000}s — attempt ${attempt} of ${attempts}`);
      await sleep(wait);
    }
  }
  throw new Error("unreachable: the retry loop always returns or throws");
}

/** Vectors for stored page text, to be written into `doc_chunks`. */
export async function embedPassages(texts: string[]): Promise<EmbeddingBatch> {
  return embedBatch(texts, "document");
}

/** Vectors for multiple question queries in a single upstream embedding request. */
export async function embedQuestions(questions: string[]): Promise<number[][]> {
  if (questions.length === 0) return [];
  try {
    const { vectors } = await embedBatch(questions, "query", {
      attempts: QUESTION_ATTEMPTS,
      maxWaitMs: QUESTION_MAX_WAIT_MS,
    });
    if (vectors.length !== questions.length || vectors.some((vector) => !vector)) {
      throw new UpstreamError("the embedding provider returned an incomplete vector batch");
    }
    return vectors;
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw new UpstreamError(error instanceof Error ? error.message : String(error));
  }
}

/** The vector for a question, to be searched against the stored passages. */
export async function embedQuestion(question: string): Promise<number[]> {
  const [vector] = await embedQuestions([question]);
  if (!vector) throw new UpstreamError("the embedding provider returned no vector for the question");
  return vector;
}
