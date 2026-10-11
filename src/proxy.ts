import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

/**
 * Next.js 16 renamed the middleware file convention to `proxy.ts`.
 * next-intl's middleware negotiates the locale and redirects `/` to `/en`.
 */
export default createMiddleware(routing);

export const config = {
  // Everything except API routes, Next internals and static files.
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
