import { notFound } from "next/navigation";

/**
 * Catches every path inside a locale that no other route matched, so an unknown URL
 * renders `[locale]/not-found.tsx` (with our `lang`/`dir`) instead of Next's built-in
 * default 404 page. Without this, `/en/nope` would bypass the locale segment.
 */
export default function CatchAllNotFound() {
  notFound();
}
