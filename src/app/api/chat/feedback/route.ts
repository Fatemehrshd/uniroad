/**
 * `POST /api/chat/feedback` — the design's "Was this helpful?" button.
 *
 * One anonymous row. There is no login in the MVP and no user id column, so the row records *what was
 * asked and how the answer landed*, never who asked (phase 3 §1 — "Nothing about the user is stored").
 *
 * The university is resolved from the slug rather than trusted as an id, and an unknown slug is a 404
 * for the same reason it is on `/api/chat`: the two endpoints must agree about what exists.
 */

import { eq } from "drizzle-orm";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { clientKey, createRateLimiter } from "@/lib/chat/rate-limit";
import { getDb } from "@/lib/db";
import { chatFeedback, universities } from "@/lib/db/schema";
import { CHAT_RATE_LIMIT, chatFeedbackRequestSchema } from "@/lib/schemas/chat";

/**
 * The feedback endpoint writes an anonymous row for anyone who can reach it, so it needs the same
 * protection the chat does — otherwise the table is an open, unauthenticated write target. Its own
 * limiter, not the chat's: giving feedback should not spend the reader's question quota.
 */
const limiter = createRateLimiter(CHAT_RATE_LIMIT);

export async function POST(request: Request) {
  try {
    const decision = limiter.check(clientKey(request));
    if (!decision.allowed) {
      return apiErrorResponse("RATE_LIMITED", "Too much feedback.", {
        headers: { "Retry-After": String(decision.retryAfterSeconds) },
      });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiErrorResponse("VALIDATION_ERROR", "The request body is not JSON.");
    }

    const parsed = chatFeedbackRequestSchema.safeParse(body);
    if (!parsed.success) {
      return apiErrorResponse("VALIDATION_ERROR", "The request did not match the contract.");
    }
    const { universitySlug, locale, rating, question, answerExcerpt, comment } = parsed.data;

    const db = getDb();
    const [university] = await db
      .select({ id: universities.id })
      .from(universities)
      .where(eq(universities.slug, universitySlug))
      .limit(1);
    if (!university) {
      return apiErrorResponse("NOT_FOUND", "No university with that slug.");
    }

    await db.insert(chatFeedback).values({
      universityId: university.id,
      question,
      // The column is 300 characters wide by contract; the schema already refuses anything longer.
      answerExcerpt: answerExcerpt ?? null,
      rating,
      comment: comment ?? null,
      locale,
    });

    return Response.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
