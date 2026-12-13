import { connection, NextResponse } from "next/server";
import { adminToken, isAdminRequest } from "@/lib/admin/session";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { syncUniversitySources } from "@/lib/db/sync";
import { adminSyncResponseSchema } from "@/lib/schemas";

/**
 * `POST /api/admin/universities/{slug}/sync` — fetches this university's official pages into
 * `sources` so updated content is stored and flagged for `db:embed`.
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
    const result = await syncUniversitySources(slug);
    if (!result) {
      return apiErrorResponse("NOT_FOUND", "No university with that slug.");
    }
    return NextResponse.json(adminSyncResponseSchema.parse(result));
  } catch (error) {
    return handleRouteError(error);
  }
}
