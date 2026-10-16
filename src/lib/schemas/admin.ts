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
