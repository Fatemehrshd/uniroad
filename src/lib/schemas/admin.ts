import { z } from "zod";

/* ------------------------------------------------------------------ *
 * The admin panel's own request shapes.
 *
 * The panel writes data, so its schemas are stricter than the read shapes: every field that the
 * importer would refuse is refused here too, and `source_url` stays required — a row nobody can check
 * is not a row anybody may mark checked.
 * ------------------------------------------------------------------ */

/** `POST /api/admin/session` — the token, and nothing else. */
export const adminSignInSchema = z.object({
  token: z.string().min(1).max(200),
});
export type AdminSignIn = z.infer<typeof adminSignInSchema>;

export const adminSessionResponseSchema = z.object({ ok: z.literal(true) });

/* ------------------------------------------------------------------ *
 * Verifying a profile
 * ------------------------------------------------------------------ */

/**
 * What `POST /api/admin/universities/{slug}/verify` answers.
 *
 * A refusal is **not** an error: a profile with no source cannot be verified, and saying so is the
 * correct outcome rather than a failure — so it travels in the body (`refused: "no_source"`) and the
 * panel can explain it, while a real failure still uses the app's `{ code, message }` shape.
 */
export const adminVerifyResponseSchema = z.object({
  verified: z.boolean(),
  lastVerified: z.iso.date().nullable(),
  refused: z.enum(["not_found", "no_source"]).nullable(),
  counts: z.record(z.string(), z.int().nonnegative()).nullable(),
});
export type AdminVerifyResponse = z.infer<typeof adminVerifyResponseSchema>;

