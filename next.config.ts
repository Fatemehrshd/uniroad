import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  /**
   * The dev server is reached over `127.0.0.1`, which Next treats as a different origin than
   * the `localhost` it binds by default; it then blocks `/_next/hmr` and the RSC resume fetch.
   * The visible symptom was a **blank** 404 page in development (`/en/nope` rendered fine in a
   * production build) while `http://localhost:3000/en/nope` worked. Both spellings are allowed
   * here so the preview tab and a hand-typed URL behave the same.
   */
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
