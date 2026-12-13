import { connection, NextResponse } from "next/server";
import { adminToken, isAdminRequest } from "@/lib/admin/session";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { verifyUniversityProfile, unverifyUniversityProfile } from "@/lib/db/admin";
import { adminVerifyResponseSchema } from "@/lib/schemas";

/**
 * `POST /api/admin/universities/{slug}/verify` — the review act, over HTTP.
 *
 * The same function `npm run db:verify` calls, so there is one implementation of "a person checked
 * this". A profile with no source is refused in the body rather than as an error, because refusing is
 * the correct answer for a row nobody can check.
 */
export async function POST(_request: Request, context: { params: Promise<{ slug: string }> }) {
  await connection();

  if (adminToken() === null) {
    return apiErrorResponse("NOT_FOUND", "The admin panel is not configured.");
  }

  if (!(await isAdminRequest())) {
    return apiErrorResponse("UNAUTHORIZED", "Sign in first.");
  }

  try {
    const { slug } = await context.params;
    const result = await verifyUniversityProfile(slug);

    if (!result.ok) {
      if (result.refused === "not_found") {
        return apiErrorResponse("NOT_FOUND", "No university with that slug.");
      }
      return NextResponse.json(
        adminVerifyResponseSchema.parse({
          verified: false,
          lastVerified: null,
          refused: "no_source",
          counts: null,
        }),
      );
    }

    return NextResponse.json(
      adminVerifyResponseSchema.parse({
        verified: true,
        lastVerified: result.lastVerified,
        refused: null,
        counts: result.counts,
      }),
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

/** `DELETE /api/admin/universities/{slug}/verify` — marks a profile as not verified. */
export async function DELETE(_request: Request, context: { params: Promise<{ slug: string }> }) {
  await connection();

  if (adminToken() === null) {
    return apiErrorResponse("NOT_FOUND", "The admin panel is not configured.");
  }

  if (!(await isAdminRequest())) {
    return apiErrorResponse("UNAUTHORIZED", "Sign in first.");
  }

  try {
    const { slug } = await context.params;
    const found = await unverifyUniversityProfile(slug);
    if (!found) {
      return apiErrorResponse("NOT_FOUND", "No university with that slug.");
    }

    return NextResponse.json(
      adminVerifyResponseSchema.parse({
        verified: false,
        lastVerified: null,
        refused: null,
        counts: null,
      }),
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
