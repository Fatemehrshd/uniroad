import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit tests only (docs/design/tech.md): filtering, formatting, the shared Zod
 * schemas and the seed dataset. The `@/*` alias mirrors tsconfig.json so tests import
 * the same modules the app does.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
