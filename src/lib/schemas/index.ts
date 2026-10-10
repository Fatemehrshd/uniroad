/**
 * One import point for every shared schema.
 * API route handlers, server-side queries and forms all use these, so the
 * request shape and the response shape can never drift apart.
 */
export * from "./common";
export * from "./university";
export * from "./search";
export * from "./chat";
