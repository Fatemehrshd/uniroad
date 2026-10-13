"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * `Discover · Compare · Saved`.
 *
 * Compare and Saved are phase-4 destinations, so in phase 1 they are rendered exactly
 * as designed but inert (no dead links to a 404 page). Discover stays a real link.
 */
export function NavLinks({ className }: { className?: string }) {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const discoverActive =
    pathname === "/" || pathname.startsWith("/universities");

  const itemClass = (active: boolean) =>
    cn(
      "rounded-md px-1 py-1 text-body transition-colors",
      active ? "text-primary" : "text-muted hover:text-ink",
    );

  return (
    <nav aria-label={t("label")} className={className}>
      <ul className="flex items-center gap-5">
        <li>
          <Link
            href="/"
            aria-current={discoverActive ? "page" : undefined}
            className={cn(
              itemClass(discoverActive),
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
            )}
          >
            {t("discover")}
          </Link>
        </li>
        {(["compare", "saved"] as const).map((key) => (
          <li key={key}>
            <span
              aria-disabled="true"
              title={t("comingLater")}
              className={cn(itemClass(false), "cursor-default")}
            >
              {t(key)}
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
