import { createHash } from "node:crypto";

/**
 * Content digest for the sample dataset.
 *
 * `npm run db:seed` deletes and rewrites the rows it owns, so the rows carry values the
 * script does not choose: `gen_random_uuid()` primary keys, the foreign keys that point at
 * them, and `now()` timestamps. Hashing raw rows therefore prints a different digest on
 * every run even though nothing about the *data* changed — which is why the digest here
 * first throws those columns away and sorts what is left.
 *
 * What the digest still proves (and the only thing it should claim):
 * two seeds of the same dataset leave the same **content** — same rows, same values —
 * no matter in which order rows were inserted or what ids and timestamps they were given.
 * So if two runs print different digests, either the dataset changed or the seed wrote
 * something it should not have.
 */
const VOLATILE_KEYS = new Set(["id", "universityId", "createdAt", "updatedAt"]);

function canonicalValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalValue);

  const record = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  // Sorted keys: the digest must not depend on the column order Drizzle happens to return.
  for (const key of Object.keys(record).sort()) {
    if (VOLATILE_KEYS.has(key)) continue;
    out[key] = canonicalValue(record[key]);
  }
  return out;
}

export type DigestSection = readonly [table: string, rows: ReadonlyArray<Record<string, unknown>>];

/**
 * Same rows, same digest — the rows of each section are sorted, so row order cannot leak in,
 * and each row is serialised with sorted keys after the volatile columns are dropped.
 */
export function contentDigest(sections: ReadonlyArray<DigestSection>): string {
  const hash = createHash("sha256");

  for (const [table, rows] of sections) {
    hash.update(`${table}\n`);
    const lines = rows.map((row) => JSON.stringify(canonicalValue(row))).sort();
    for (const line of lines) hash.update(`${line}\n`);
  }

  return hash.digest("hex");
}
