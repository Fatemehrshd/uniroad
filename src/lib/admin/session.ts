import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/* ------------------------------------------------------------------ *
 * The admin panel's door.
 *
 * The project has no login by decision, and the panel needs exactly one operator, so the credential is
 * a single token in `.env` rather than a user table. Two properties make it a door rather than a label:
 *
 * 1. **The cookie never carries the token.** It carries an HMAC of the token, so a leaked cookie is not
 *    a leaked secret and the token never has to be compared byte-for-byte on the way in.
 * 2. **Unconfigured means closed.** With no `ADMIN_TOKEN` the panel and its routes answer `404` — a
 *    build with no token must not expose writes on an unconfigured machine. The honest default is that
 *    the panel does not exist.
 * ------------------------------------------------------------------ */

export const ADMIN_COOKIE = "uniroad_admin";
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8;

const SESSION_MESSAGE = "uniroad-admin-v1";

/** The configured token, or `null` when the panel is closed. */
export function adminToken(): string | null {
  const token = process.env.ADMIN_TOKEN?.trim();
  return token && token.length > 0 ? token : null;
}

function signExpiry(token: string, expiresAtSec: number): string {
  return createHmac("sha256", token).update(`${SESSION_MESSAGE}:${expiresAtSec}`).digest("hex");
}

/**
 * The cookie's value for a given token, carrying a server-verified expiry timestamp so a stolen
 * cookie expires on the server after `ADMIN_SESSION_TTL_SECONDS` even if replayed without `maxAge`.
 */
export function sessionValue(token: string, nowMs: number = Date.now()): string {
  const expiresAtSec = Math.floor(nowMs / 1000) + ADMIN_SESSION_TTL_SECONDS;
  return `${expiresAtSec}.${signExpiry(token, expiresAtSec)}`;
}

/** Length-safe comparison, so a wrong token cannot be found a byte at a time. */
export function constantTimeEquals(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** True when the given cookie value is this build's unexpired session. */
export function checkSessionValue(
  value: string | undefined | null,
  nowMs: number = Date.now(),
): boolean {
  const token = adminToken();
  if (token === null || !value) return false;
  const dot = value.indexOf(".");
  if (dot <= 0) return false;
  const expiresAtSec = Number(value.slice(0, dot));
  const signature = value.slice(dot + 1);
  if (!Number.isInteger(expiresAtSec) || expiresAtSec <= Math.floor(nowMs / 1000) || signature === "") {
    return false;
  }
  return constantTimeEquals(signature, signExpiry(token, expiresAtSec));
}

/** True when the caller's token is the configured one. */
export function checkToken(candidate: string): boolean {
  const token = adminToken();
  if (token === null) return false;
  return constantTimeEquals(candidate, token);
}

/** The guard every admin page and route calls first. */
export async function isAdminRequest(): Promise<boolean> {
  const store = await cookies();
  return checkSessionValue(store.get(ADMIN_COOKIE)?.value);
}

/** The cookie options, in one place so the set and the clear can never disagree. */
export function adminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  };
}
