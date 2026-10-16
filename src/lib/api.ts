import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ErrorCode } from "@/lib/schemas";
import { HTTP_STATUS_BY_ERROR_CODE, buildApiError } from "@/lib/schemas";

/**
 * Every failure in every route goes through here, so the `{ code, message }` shape and
 * the HTTP status can never be invented twice (docs/api-contract.md §1.1).
 *
 * `headers` exists for the one error that carries more than a code: a rate limit tells the client when
 * to come back. Routes use this even then, rather than hand-building the body, because a hand-built one
 * skips the shape check and is how a route slowly grows its own error format.
 */
export function apiErrorResponse(
  code: ErrorCode,
  message: string,
  init?: { headers?: HeadersInit },
) {
  return NextResponse.json(buildApiError(code, message), {
    status: HTTP_STATUS_BY_ERROR_CODE[code],
    headers: init?.headers,
  });
}

/**
 * Route wrapper: Zod failures become `400 VALIDATION_ERROR`, anything else becomes
 * `500 INTERNAL_ERROR` and is logged server-side only — never sent to the user.
 */
export function handleRouteError(error: unknown) {
  if (error instanceof ZodError) {
    return apiErrorResponse("VALIDATION_ERROR", "The request did not match the contract.");
  }

  console.error("[api]", error);
  return apiErrorResponse("INTERNAL_ERROR", "Unexpected error.");
}
