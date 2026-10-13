import { defineConfig } from "drizzle-kit";

/**
 * Migrations run against `DIRECT_URL`, not `DATABASE_URL`.
 *
 * Locally both point at the same Docker Postgres (docker-compose.yml), but they stay separate
 * because migrations are a long, single-session job: if the app's `DATABASE_URL` is ever a
 * transaction pooler, the schema must still be created over a direct connection.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DIRECT_URL ?? "",
  },
});
