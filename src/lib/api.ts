import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ErrorCode } from "@/lib/schemas";
import { HTTP_STATUS_BY_ERROR_CODE, buildApiError } from "@/lib/schemas";

/**
 * Every failure in every route goes through here, so the `{ code, message }` shape and
 * the HTTP status can never be invented twice (docs/api-contract.md §1.1).
 */
export function apiErrorResponse(code: ErrorCode, message: string) {
  return NextResponse.json(buildApiError(code, message), {
    status: HTTP_STATUS_BY_ERROR_CODE[code],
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
