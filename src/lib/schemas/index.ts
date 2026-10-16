/**
 * One import point for every shared schema.
 * API route handlers, server-side queries and forms all use these, so the
 * request shape and the response shape can never drift apart.
 *
 * [`staged.ts`](./staged.ts) is deliberately **not** re-exported here: it describes the pipeline's
 * JSON file at the import boundary, not anything the app or its API contract exchanges. The
 * importer imports it by path, and keeping it out of this barrel keeps that boundary visible.
 */
export * from "./common";
export * from "./university";
export * from "./search";
export * from "./chat";
export * from "./admin";
