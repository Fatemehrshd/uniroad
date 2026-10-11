import { defineRouting } from "next-intl/routing";

/**
 * Locale routing for Uniroad.
 *
 * Decisions (T2, phase 1):
 * - `localePrefix: "always"` → every URL carries its locale (`/en/...`, `/fa/...`).
 *   Shareable, unambiguous, and gives phase 5 clean per-locale URLs for SEO.
 * - `localeDetection: false` → `/` always lands on the default locale instead of
 *   guessing from the `Accept-Language` header. Predictable for links, tests and
 *   for a user who later shares a URL.
 */
export const routing = defineRouting({
  locales: ["en", "fa"],
  defaultLocale: "en",
  localePrefix: "always",
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];
