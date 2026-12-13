import { connection, NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  adminToken,
  checkToken,
  sessionValue,
} from "@/lib/admin/session";
import { apiErrorResponse, handleRouteError } from "@/lib/api";
import { clientKey, createRateLimiter } from "@/lib/chat/rate-limit";
import { adminOkResponseSchema, adminSignInSchema } from "@/lib/schemas";

const loginLimiter = createRateLimiter({ windowSeconds: 300, maxRequests: 10 });

/**
 * `POST /api/admin/session` — sign in with the token, `DELETE` — sign out.
 *
 * With no `ADMIN_TOKEN` configured both answer `404`: the panel does not exist on a build that was not
 * given a way in, rather than existing and refusing. A wrong token answers `401 UNAUTHORIZED` in the
 * app's one error shape, and the cookie written on success carries an HMAC-signed expiry, never the token.
 */
export async function POST(request: Request) {
  await connection();

  if (adminToken() === null) {
    return apiErrorResponse("NOT_FOUND", "The admin panel is not configured.");
  }

  const decision = loginLimiter.check(clientKey(request));
  if (!decision.allowed) {
    return apiErrorResponse("RATE_LIMITED", "Too many sign-in attempts.", {
      headers: { "Retry-After": String(decision.retryAfterSeconds) },
    });
  }

  try {
    const body = adminSignInSchema.parse(await request.json());

    if (!checkToken(body.token)) {
      return apiErrorResponse("UNAUTHORIZED", "That admin token was not right.");
    }

    const response = NextResponse.json(adminOkResponseSchema.parse({ ok: true }));
    response.cookies.set({
      name: ADMIN_COOKIE,
      value: sessionValue(body.token),
      ...adminCookieOptions(),
    });
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE() {
  await connection();

  if (adminToken() === null) {
    return apiErrorResponse("NOT_FOUND", "The admin panel is not configured.");
  }

  const response = NextResponse.json(adminOkResponseSchema.parse({ ok: true }));
  response.cookies.set({
    name: ADMIN_COOKIE,
    value: "",
    ...adminCookieOptions(),
    maxAge: 0,
  });
  return response;
}
