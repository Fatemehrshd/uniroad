import { connection, NextResponse } from "next/server";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { getUniversityDetail } from "@/lib/db/queries";
import { localeSchema, slugSchema } from "@/lib/schemas";

/** GET /api/universities/{slug} — everything the university page shows, in one response. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  await connection();

  try {
    const { slug } = await params;
    const requestedLocale = new URL(request.url).searchParams.get("locale") ?? "en";

    const parsedSlug = slugSchema.safeParse(slug);
    const parsedLocale = localeSchema.safeParse(requestedLocale);
    if (!parsedSlug.success) {
      return apiErrorResponse("VALIDATION_ERROR", "The slug is not a valid identifier.");
    }
    if (!parsedLocale.success) {
      return apiErrorResponse("VALIDATION_ERROR", "The locale must be `en` or `fa`.");
    }

    const university = await getUniversityDetail(parsedSlug.data, parsedLocale.data);
    if (!university) {
      return apiErrorResponse("NOT_FOUND", "No university with that slug.");
    }

    return NextResponse.json(university, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
