import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * as schema from "./schema";

/**
 * One pooled client per process.
 *
 * It lives on `globalThis` because Next builds two bundles — the React Server Components
 * graph and the route handlers — and a module-level variable would give each of them its own
 * pool, so one page render could hold twice as many connections as `DATABASE_POOL_MAX`
 * promises. The same trick keeps a dev-server reload from leaking the previous pool.
 *
 * `prepare: false` keeps the client compatible with a *transaction* pooler (pgbouncer-style):
 * such connections cannot keep a prepared statement for the next query. The local Docker
 * Postgres (docker-compose.yml) would allow prepared statements, but leaving them off means
 * the same code also works unchanged against a pooled production connection string.
 *
 * `DATABASE_POOL_MAX` (default 5) is only for environments whose Postgres can serve a single
 * session at a time — a local proxy, or a connection limit you want to respect.
 *
 * The pool is created on first use, so importing this module (for example while building)
 * does not need `DATABASE_URL` to be set.
 */
type DbPool = {
  url: string;
  client: ReturnType<typeof postgres>;
  db: PostgresJsDatabase<typeof schema>;
};

const globalForDb = globalThis as unknown as { __uniroadDb?: DbPool };

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and start the local database " +
        "with `docker compose up -d` (see docs/specs/phase-1.md, T7).",
    );
  }

  // Rebuild when the URL changes, so switching databases cannot reuse a stale pool.
  if (globalForDb.__uniroadDb?.url !== url) {
    const client = postgres(url, { prepare: false, max: poolMax() });
    globalForDb.__uniroadDb = { url, client, db: drizzle(client, { schema }) };
  }

  return globalForDb.__uniroadDb.db;
}

/** `DATABASE_POOL_MAX` when it is a positive number, otherwise 5. */
function poolMax(): number {
  const parsed = Number(process.env.DATABASE_POOL_MAX ?? "");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 5;
}
