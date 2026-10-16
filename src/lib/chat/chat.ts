/**
 * Where the answers come from — the one file to change if the chat provider changes.
 *
 * The same shape as `embed.ts`, and for the same reason: phase 3 Q2 chose one provider's model for the
 * answers, and that choice lives in `.env` (`CHAT_BASE_URL` + `CHAT_API_KEY` + `CHAT_MODEL`, each
 * falling back to the `LLM_*` pair when one provider serves both jobs). Whatever the provider, it is
 * spoken to over the OpenAI-compatible `/chat/completions` and read as server-sent events, which every
 * candidate provider supports.
 *
 * This is plain `fetch` rather than the Vercel AI SDK that phase 0's `tech.md` names. The reason is
 * not preference: the answer stream is not raw model output. It is *retrieval metadata first, then
 * text*, with a refusal token intercepted in the middle (see `answer.ts`), and with a provider that is
 * chosen in `.env` rather than in code. Both of those are easier to keep honest against one small
 * parsed stream than to express through a provider abstraction, and the project already talks to the
 * embedding endpoint the same way.
 */

/** The model's own message shape, which is also the shape the prompt builder produces. */
export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

/**
 * The upstream service failed (refused the key, answered 5xx, or dropped the stream).
 *
 * A distinct type so the route can answer `502 UPSTREAM_ERROR` — the contract's entry for "the AI
 * model or another external service failed" — without pattern-matching on a message.
 */
export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "UpstreamError";
  }
}

/** How long to wait for the response headers before giving up. The body may then stream freely. */
const HEADER_TIMEOUT_MS = 30_000;

/**
 * One retry for a connection that never opened.
 *
 * Measured, not defensive habit: during the phase-3 evaluation the chat provider failed to connect
 * outright on roughly one request in five, and the failure is total — no headers mean no stream and
 * nothing to salvage. Retrying only *before* the first byte is safe in a way that retrying a stream is
 * not: nothing has been sent to the reader yet, so the second attempt cannot duplicate an answer.
 */
const CONNECT_RETRIES = 2;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A grounded answer is a few sentences; this bounds the cost of a model that decides to ramble. */
const MAX_ANSWER_TOKENS = 400;

function baseUrl(): string {
  const value = process.env.CHAT_BASE_URL ?? process.env.LLM_BASE_URL;
  if (!value || value.trim() === "") {
    throw new UpstreamError(
      "CHAT_BASE_URL is not set — the OpenAI-compatible base URL of the chat provider (see .env.example).",
    );
  }
  // Accept the endpoint however it was copied from a dashboard: with or without the path appended.
  return value.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}

function apiKey(): string {
  const value = process.env.CHAT_API_KEY ?? process.env.LLM_API_KEY;
  if (!value || value.trim() === "") {
    throw new UpstreamError(
      "CHAT_API_KEY is not set — the token for the chat provider, kept in .env (see .env.example).",
    );
  }
  return value.trim();
}

export function chatModelName(): string {
  const value = (process.env.CHAT_MODEL ?? "").trim();
  if (value === "") {
    throw new UpstreamError(
      "CHAT_MODEL is not set — the chat model's own id, for example deepseek-ai/DeepSeek-V4.1-Flash (see .env.example).",
    );
  }
  return value;
}

/**
 * One server-sent-event line, decoded.
 *
 * The providers in play send `data: {json}` frames, a final `data: [DONE]`, and — when a stream goes
 * wrong halfway — a frame carrying an error object. Anything else (a keep-alive comment, a blank line)
 * is not an event.
 */
function readFrame(line: string): { text?: string; error?: string; done?: boolean } | null {
  if (!line.startsWith("data:")) return null;
  const payload = line.slice("data:".length).trim();
  if (payload === "") return null;
  if (payload === "[DONE]") return { done: true };

  let frame: {
    choices?: { delta?: { content?: string | null; reasoning_content?: string | null } }[];
    error?: { message?: string } | string;
  };
  try {
    frame = JSON.parse(payload);
  } catch {
    return null;
  }

  if (frame.error) {
    return { error: typeof frame.error === "string" ? frame.error : (frame.error.message ?? "upstream error") };
  }

  const delta = frame.choices?.[0]?.delta;
  // A reasoning model may stream its thinking on a separate channel. That is not the answer, and
  // leaking it into the panel would show the user a draft instead of the answer.
  const content = delta?.content;
  return typeof content === "string" && content !== "" ? { text: content } : null;
}

/**
 * Stream a grounded answer, yielding text as it arrives.
 *
 * The generator form is what lets the route pass the deltas straight through to the browser while
 * still watching each one for the refusal token.
 */
export async function* streamAnswer({
  system,
  messages,
  temperature = 0,
}: {
  system: string;
  messages: ChatTurn[];
  temperature?: number;
}): AsyncGenerator<string, void, undefined> {
  let response: Response | null = null;
  for (let attempt = 1; attempt <= CONNECT_RETRIES && response === null; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEADER_TIMEOUT_MS);

    try {
      response = await fetch(`${baseUrl()}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: chatModelName(),
          messages: [{ role: "system", content: system }, ...messages],
          temperature,
          max_tokens: MAX_ANSWER_TOKENS,
          stream: true,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const aborted = controller.signal.aborted;
      const reason = aborted
        ? `the chat provider did not answer within ${HEADER_TIMEOUT_MS / 1000}s`
        : `could not reach the chat provider: ${(error as Error).message}`;
      if (attempt === CONNECT_RETRIES) throw new UpstreamError(reason);
      console.log(`    chat provider: ${reason}; retrying in 500ms`);
      await sleep(500);
    } finally {
      // The headers are here; the body may now take as long as it takes.
      clearTimeout(timer);
    }
  }

  if (!response) throw new UpstreamError("the chat provider could not be reached");

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new UpstreamError(
      `the chat provider answered ${response.status} ${detail.slice(0, 200)}`.trim(),
      response.status,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Frames are newline-delimited; a chunk may end mid-frame, so only whole lines are consumed.
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");

        const frame = readFrame(line);
        if (!frame) continue;
        if (frame.error) throw new UpstreamError(`the chat provider reported: ${frame.error}`);
        if (frame.done) return;
        if (frame.text) yield frame.text;
      }
    }

    // A provider that closes without `[DONE]` has still said what it has to say.
    const frame = readFrame(buffer.trim());
    if (frame?.error) throw new UpstreamError(`the chat provider reported: ${frame.error}`);
    if (frame?.text) yield frame.text;
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw new UpstreamError(`the answer stream broke: ${(error as Error).message}`);
  } finally {
    reader.cancel().catch(() => {});
  }
}
