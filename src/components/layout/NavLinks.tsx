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

export function NavLinks({
  className,
  orientation = "horizontal",
  onNavigate,
}: {
  className?: string;
  /** `vertical` is the mobile menu's stacked list, with larger tap targets. */
  orientation?: "horizontal" | "vertical";
  onNavigate?: () => void;
}) {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const vertical = orientation === "vertical";

  return (
    <nav aria-label={t("label")} className={className}>
      <ul className={vertical ? "flex flex-col gap-1" : "flex items-center gap-5"}>
        {ITEMS.map((item) => {
          const active = item.isActive(pathname);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "text-body transition-colors",
                  vertical ? "block rounded-lg px-3 py-3" : "rounded-md px-1 py-1",
                  active
                    ? vertical
                      ? "bg-primary-soft text-primary"
                      : "text-primary"
                    : "text-muted hover:text-ink",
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
