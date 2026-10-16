import { routing } from "@/i18n/routing";

/**
 * Which university a URL is about, for anything that has to know without being inside the page (the
 * floating chat widget is the reason this exists).
 *
 * The locale prefix is stripped rather than assumed away. `usePathname` from `next/navigation` keeps
 * `/en/…` while next-intl's own hook drops it, and the first version of this matched only the bare
 * path — so the widget offered to "browse universities" *on a university page*, which is how this was
 * found. Both spellings work here, and the locale list comes from `routing` so the two cannot drift
 * apart when a third language arrives.
 */
const LOCALE_PREFIX = new RegExp(`^/(?:${routing.locales.join("|")})(?=/|$)`);

export function universitySlugFromPath(pathname: string): string | null {
  const path = pathname.replace(LOCALE_PREFIX, "") || "/";
  const match = /^\/universities\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(path);
  return match?.[1] ?? null;
}
