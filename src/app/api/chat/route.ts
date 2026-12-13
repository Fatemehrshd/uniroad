/**
 * `POST /api/chat` — a streamed answer about one university, grounded in its stored official pages.
 *
 * The route owns the HTTP conversation and nothing else: validate the body, count the message against
 * the rate limit, resolve the slug, retrieve, and hand the rest to `answer.ts`. Every failure *before*
 * the first byte is plain JSON in the app's one `{ code, message }` shape (contract §1.1); a failure
 * afterwards has to travel inside the stream, because the status line is long gone by then.
 *
 * Two orderings here are deliberate:
 *
 * - **The rate limit is checked before the slug is looked up**, so a script cannot use the 404 to
 *   probe which universities exist for free.
 * - **Retrieval happens before the stream opens.** Embedding the question is an upstream call that can
 *   fail, and a failure there is a `502` the user can act on — much better than a `200` stream that
 *   dies halfway with nothing in it.
 */

import { getTranslations } from "next-intl/server";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { createAnswerStream, retrieveContext } from "@/lib/chat/answer";
import { UpstreamError } from "@/lib/chat/chat";
import { loadUniversityPages } from "@/lib/chat/facts";
import { createRateLimiter, clientKey } from "@/lib/chat/rate-limit";
import { findUniversity } from "@/lib/chat/retrieve";
import {
  CHAT_NO_ANSWER_KEY,
  CHAT_RATE_LIMIT,
  chatRequestSchema,
  type ChatRequest,
} from "@/lib/schemas/chat";

/**
 * One limiter for the process, so the window survives between requests. See `rate-limit.ts` for the
 * recorded limitation of counting in memory (phase 3 §4 Q4).
 */
const limiter = createRateLimiter(CHAT_RATE_LIMIT);

/** The sentence used when the pages do not answer the question, from the message catalogue. */
async function noAnswerSentence(locale: ChatRequest["locale"]): Promise<string> {
  const path = CHAT_NO_ANSWER_KEY.split(".");
  const key = path.pop()!;
  const t = await getTranslations({ locale, namespace: path.join(".") });
  return t(key);
}

export async function POST(request: Request) {
  try {
    const decision = limiter.check(clientKey(request));
    if (!decision.allowed) {
      return apiErrorResponse("RATE_LIMITED", "Too many messages.", {
        headers: { "Retry-After": String(decision.retryAfterSeconds) },
      });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiErrorResponse("VALIDATION_ERROR", "The request body is not JSON.");
    }

    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return apiErrorResponse("VALIDATION_ERROR", "The request did not match the contract.");
    }
    const { universitySlug, locale, messages } = parsed.data;

    const university = await findUniversity(universitySlug);
    if (!university) {
      return apiErrorResponse("NOT_FOUND", "No university with that slug.");
    }

    // The pages found by search, plus the university's own record (programmes, costs, admission,
    // deadlines) as a page of its own, so the assistant can answer before the corpus is embedded.
    // A visa question also gets the country's checked visa guide as a page (see `lib/visa-guides`).
    // The last three turns are read, so a follow-up ("and how much money?") keeps the guide.
    const question = messages.slice(-3).map((message) => message.content).join("\n");
    const [retrieved, { facts, visaGuide }] = await Promise.all([
      retrieveContext(university.id, messages),
      loadUniversityPages(universitySlug, question),
    ]);
    const chunks = visaGuide ? [...retrieved, visaGuide] : retrieved;

    const stream = createAnswerStream({
      universityName: university.name,
      locale,
      messages,
      chunks,
      facts,
      noAnswerSentence: await noAnswerSentence(locale),
    });

    return new Response(stream, {
      headers: {
        // `text/event-stream` is what the parts are; `no-store` because a chat answer is never cached
        // (contract §1.7), and the buffering header stops a proxy from holding the stream back.
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    // An unreachable model or embedding service is the contract's `UPSTREAM_ERROR`, not a bug on our
    // side; anything else is ours and is logged without leaking it to the user.
    if (error instanceof UpstreamError) {
      console.error("[chat] upstream:", error.message);
      return apiErrorResponse(
        "UPSTREAM_ERROR",
        "The assistant could not answer right now. Please try again.",
      );
    }
    return handleRouteError(error);
  }
}
