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
 * Two things that are *not* universal are configuration too, because getting either wrong is silent:
 *
 * - **The prefix.** The `e5` family was trained with `passage: ` / `query: ` in front of its inputs and
 *   retrieves noticeably worse without them; other models have no such convention and would be hurt by
 *   it. The default follows the model *name* — an `e5` model gets the prefixes, anything else gets none
 *   — and both can be set explicitly.
 * - **The output width.** `doc_chunks.embedding` is `vector(768)`. A model that can be asked for a width
 *   is asked for 768 when `EMBEDDING_OUTPUT_DIMENSIONS` is set; a model that returns something else is
 *   caught by the ingest's width check **before** anything is written, rather than filling the index
 *   with vectors nothing can query.
 */

/** What the column was built with. Whatever the provider returns is checked against this. */
export const EMBEDDING_DIMENSIONS = 768;

function baseUrl(): string {
  const value = process.env.EMBEDDING_BASE_URL ?? process.env.LLM_BASE_URL;
  if (!value || value.trim() === "") {
    throw new Error(
      "EMBEDDING_BASE_URL is not set — the OpenAI-compatible base URL of the provider, for example " +
        "https://router.huggingface.co/hf-inference/v1 (see .env.example).",
    );
  }
  return value.trim().replace(/\/+$/, "");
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

/** The model, as the provider names it. */
export function embeddingModelName(): string {
  return (process.env.EMBEDDING_MODEL ?? "").trim() || "intfloat/multilingual-e5-base";
}

/** The model's own prefix convention, defaulted from its name. */
function prefixes(): { passage: string; query: string } {
  const wantsE5 = embeddingModelName().toLowerCase().includes("e5");
  return {
    passage: process.env.EMBEDDING_PASSAGE_PREFIX ?? (wantsE5 ? "passage: " : ""),
    query: process.env.EMBEDDING_QUERY_PREFIX ?? (wantsE5 ? "query: " : ""),
  };
}

/** Answers worth waiting for rather than failing on — a quota answer, or a flaky link. */
const TRANSIENT =
  /429|rate.?limit|quota|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|socket|TLS|fetch failed|network|disconnected|50[0-9]/i;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One batched request, with a bounded retry.
 *
 * `dimensions` is sent **only** when `EMBEDDING_OUTPUT_DIMENSIONS` is set: providers that support it use
 * it to truncate a Matryoshka model (e5, Jina, OpenAI's `text-embedding-3-*`), and providers that do not
 * reject an unknown field — so the project asks only when told to.
 */
async function embedBatch(inputs: string[]): Promise<number[][]> {
  const dimensions = Number(process.env.EMBEDDING_OUTPUT_DIMENSIONS ?? "");
  const body: Record<string, unknown> = { model: embeddingModelName(), input: inputs };
  if (Number.isInteger(dimensions) && dimensions > 0) body.dimensions = dimensions;

  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl()}/embeddings`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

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

      const payload = (await response.json()) as { data?: { embedding: number[] }[] };
      const vectors = (payload.data ?? []).map((item) => item.embedding);
      if (vectors.length !== inputs.length) {
        throw Object.assign(
          new Error(`asked for ${inputs.length} embeddings and the provider returned ${vectors.length}`),
          { fatal: true },
        );
      }
      return vectors;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const fatal = (error as { fatal?: boolean }).fatal === true;
      if (attempt === 6 || (fatal && !TRANSIENT.test(message))) throw error;
      const wait = Math.min(30_000, 2000 * 2 ** (attempt - 1));
      console.log(`    transient (${message.slice(0, 70)}); waiting ${wait / 1000}s — attempt ${attempt} of 6`);
      await sleep(wait);
    }
  }
  throw new Error("unreachable: the retry loop always returns or throws");
}

/** Vectors for stored page text, to be written into `doc_chunks`. */
export async function embedPassages(texts: string[]): Promise<number[][]> {
  const { passage } = prefixes();
  return embedBatch(texts.map((text) => passage + text));
}

/** The vector for a question, to be searched against the stored passages. */
export async function embedQuestion(question: string): Promise<number[]> {
  const { query } = prefixes();
  const [vector] = await embedBatch([query + question]);
  if (!vector) throw new Error("the embedding provider returned no vector for the question");
  return vector;
}
