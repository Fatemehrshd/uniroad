"use client";

import { Fragment } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/**
 * Phase 1 · T2: minimal language switch, matching the design's `EN / فارسی` text.
 * Query parameters are intentionally not carried over yet — T4 builds the real
 * header and T11 the results page, where the filtered URL must survive a switch.
 */
export default function LocaleSwitcher() {
  const t = useTranslations("LocaleSwitcher");
  const locale = useLocale();
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("label")}
      className="flex items-center gap-2 text-xs text-[#707183]"
    >
      {routing.locales.map((candidate, index) => (
        <Fragment key={candidate}>
          {index > 0 && <span aria-hidden="true">/</span>}
          {candidate === locale ? (
            <span aria-current="true" className="font-semibold text-[#202137]">
              {t(candidate)}
            </span>
          ) : (
            <Link
              href={pathname}
              locale={candidate}
              className="rounded transition-colors hover:text-[#3730A3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3730A3]"
            >
              {t(candidate)}
            </Link>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
