"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * The `EN / فارسی` language pill from the design.
 *
 * Query parameters are carried over, so switching language on a filtered results page
 * keeps the filters (the T2 stub dropped them — fixed here).
 */
export function LocaleSwitcher() {
  const t = useTranslations("LocaleSwitcher");
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = Object.fromEntries(searchParams.entries());
  const hasQuery = searchParams.size > 0;

  return (
    <nav
      aria-label={t("label")}
      className="inline-flex items-center gap-0.5 rounded-pill bg-surface-muted p-1"
    >
      {routing.locales.map((candidate) => {
        const isActive = candidate === locale;
        const className = cn(
          "rounded-pill px-3 py-1.5 text-label transition-colors",
          isActive
            ? "bg-surface text-ink"
            : "text-muted hover:text-primary",
        );

        if (isActive) {
          return (
            <span key={candidate} aria-current="true" className={className}>
              {t(candidate)}
            </span>
          );
        }

        return (
          <Link
            key={candidate}
            href={{ pathname, query: hasQuery ? query : undefined }}
            locale={candidate}
            className={cn(
              className,
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
            )}
          >
            {t(candidate)}
          </Link>
        );
      })}
    </nav>
  );
}
