"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * `Discover · Visa guides · Compare · Saved`.
 *
 * Each carries `aria-current="page"` on its own path, so a reader using a screen reader is told
 * which section they are in rather than having to infer it from colour.
 */
const ITEMS = [
  { key: "discover", href: "/", isActive: (path: string) => path === "/" || path.startsWith("/universities") },
  { key: "visaGuides", href: "/visa-guides", isActive: (path: string) => path.startsWith("/visa-guides") },
  { key: "compare", href: "/compare", isActive: (path: string) => path.startsWith("/compare") },
  { key: "saved", href: "/saved", isActive: (path: string) => path.startsWith("/saved") },
] as const;

export function NavLinks({ className }: { className?: string }) {
  const t = useTranslations("Nav");
  const pathname = usePathname();

  return (
    <nav aria-label={t("label")} className={className}>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {ITEMS.map((item) => {
          const active = item.isActive(pathname);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-md px-1 py-1 text-body transition-colors",
                  active ? "text-primary" : "text-muted hover:text-ink",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                )}
              >
                {t(item.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
