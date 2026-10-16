import { connection, NextResponse } from "next/server";
import { adminToken, isAdminRequest } from "@/lib/admin/session";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { updateUniversityProfile } from "@/lib/db/admin";
import { adminOkResponseSchema, adminUniversityUpdateSchema } from "@/lib/schemas";

/**
 * `PATCH /api/admin/universities/{slug}` — save the university profile's own fields.
 *
 * The body is parsed with the same schema the panel's form obeys, and
 * [`updateUniversityProfile`](../../../../lib/db/admin.ts) writes only the columns that schema names,
 * so a field the form never shows cannot be written by a crafted request.
 */
export async function PATCH(request: Request, context: { params: Promise<{ slug: string }> }) {
  await connection();

  if (adminToken() === null) {
    return apiErrorResponse("NOT_FOUND", "The admin panel is not configured.");
  }

  if (!(await isAdminRequest())) {
    return apiErrorResponse("UNAUTHORIZED", "Sign in first.");
  }

  try {
    const { slug } = await context.params;
    const values = adminUniversityUpdateSchema.parse(await request.json());

    const updated = await updateUniversityProfile(slug, values);
    if (!updated) {
      return apiErrorResponse("NOT_FOUND", "No university with that slug.");
    }

    return NextResponse.json(adminOkResponseSchema.parse({ ok: true }));
  } catch (error) {
    return handleRouteError(error);
  }
}
