import { connection, NextResponse } from "next/server";
import { handleRouteError } from "@/lib/api";
import { searchUniversities } from "@/lib/db/queries";
import { parseUniversitySearchQuery } from "@/lib/schemas";

/** GET /api/universities — the filtered list behind the results page. */
export async function GET(request: Request) {
  // `connection()` is how a route opts out of prerendering when `cacheComponents`
  // is on (`export const dynamic` is no longer allowed alongside it).
  await connection();

  try {
    const query = parseUniversitySearchQuery(new URL(request.url).searchParams);
    const result = await searchUniversities(query);

    return NextResponse.json(result, {
      // University data changes rarely; the contract allows a short public cache.
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
