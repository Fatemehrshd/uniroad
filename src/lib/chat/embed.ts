/**
 * The embedding provider — the one file to change if the provider changes.
 *
 * Phase 3 Q1 answered *“Gemini `text-embedding-004`”*, and neither half of that survived contact with
 * this machine:
 *
 * 1. Google **retired** `text-embedding-004`; the API answers `models/text-embedding-004 is not found
 *    for API version v1beta` and offers `gemini-embedding-001` in its place.
 * 2. `gemini-embedding-001` then answers **“User location is not supported for the API use.”** Google
 *    serves the model *list* from here but refuses *inference*, so no key fixes it. Mistral's and
 *    Cohere's APIs do not answer at all (TLS failures).
 *
 * Every other embedding provider was probed and **is** reachable: Hugging Face, Voyage, Jina, Nomic,
 * DeepInfra, Together, Fireworks, OpenAI. This file uses **Hugging Face Inference** because it meets
 * every constraint the project has without a compromise:
 *
 * | constraint | this choice |
 * |---|---|
 * | `doc_chunks.embedding` is `vector(768)` | `intfloat/multilingual-e5-base` returns **768** natively — no migration, no truncation |
 * | the corpus is English, the questions may be Persian | the model is **multilingual** |
 * | free tiers only | the free Inference tier covers this ingest (~42 batched requests) |
 * | one provider, one secret if possible (Q3) | the same account can serve the chat, so the project can hold **one** token |
 *
 * Swapping providers is a change to this file: `embedPassages`, `embedQuestion`, the two constants and
 * the key name. Nothing else in the project knows who computes the vectors.
 */
import { EMBEDDING_DIMENSIONS as DIMENSIONS } from "./dimensions";

export { EMBEDDING_DIMENSIONS } from "./dimensions";

/** The model, as the provider names it. */
export const EMBEDDING_MODEL = "intfloat/multilingual-e5-base";

/**
 * The e5 family is trained with a **prefix**, and retrieval degrades noticeably without it: a stored
 * passage is embedded as `passage: …` and a question as `query: …`. It is the same matched pair as
 * Gemini's `taskType` and the same reason for stating it here rather than at each call site.
 */
const PASSAGE_PREFIX = "passage: ";
const QUERY_PREFIX = "query: ";

const ENDPOINT = (model: string) => `https://router.huggingface.co/hf-inference/models/${model}`;

function token(): string {
  const value = process.env.HF_TOKEN ?? process.env.HUGGINGFACE_API_KEY;
  if (!value || value.trim() === "") {
    throw new Error(
      "HF_TOKEN is not set. Create a free read token at https://huggingface.co/settings/tokens and put " +
        "it in .env (see .env.example) — it is what embeds the stored pages and answers the questions.",
    );
  }
  return value;
}

/** Answers worth waiting for rather than failing on — quota and flaky network alike. */
const TRANSIENT = /429|rate.?limit|quota|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|socket|TLS|fetch failed|network|disconnected|503/i;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One batched request, with a bounded retry.
 *
 * `wait_for_model` is sent because a free-tier model may be cold: without it the first request of a
 * day answers `503` while the model loads, and an ingest that stops there looks like a failure when it
 * only needed a moment.
 */
async function embedBatch(texts: string[]): Promise<number[][]> {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const response = await fetch(ENDPOINT(EMBEDDING_MODEL), {
        method: "POST",
        headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ inputs: texts, options: { wait_for_model: true } }),
      });

      if (!response.ok) {
        const body = await response.text();
        if (TRANSIENT.test(String(response.status)) || TRANSIENT.test(body)) {
          throw new Error(`${response.status} ${body.slice(0, 120)}`);
        }
        throw Object.assign(new Error(`${response.status} ${body.slice(0, 200)}`), { fatal: true });
      }

      const payload = (await response.json()) as number[][] | number[];
      // A single input comes back as one vector rather than a list of one; normalise it here so the
      // caller always gets a list, one per text.
      return Array.isArray(payload[0]) ? (payload as number[][]) : [payload as unknown as number[]];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const fatal = (error as { fatal?: boolean }).fatal === true;
      if (attempt === 6 || (fatal && !TRANSIENT.test(message))) throw error;
      const wait = Math.min(30_000, 2000 * 2 ** (attempt - 1));
      console.log(`    transient (${message.slice(0, 60)}); waiting ${wait / 1000}s — attempt ${attempt} of 6`);
      await sleep(wait);
    }
  }
  throw new Error("unreachable: the retry loop always returns or throws");
}

/** Vectors for stored page text, to be written into `doc_chunks`. */
export async function embedPassages(texts: string[]): Promise<number[][]> {
  return embedBatch(texts.map((text) => PASSAGE_PREFIX + text));
}

/** The vector for a question, to be searched against the stored passages. */
export async function embedQuestion(question: string): Promise<number[]> {
  const [vector] = await embedBatch([QUERY_PREFIX + question]);
  if (!vector) throw new Error("the embedding provider returned no vector for the question");
  return vector;
}

export { DIMENSIONS as EMBEDDING_WIDTH_INTERNAL };
