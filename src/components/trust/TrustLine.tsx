"use client";

import { useTranslations } from "next-intl";
import { formatDate } from "@/lib/format";
import type { Locale, Trust } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { SampleBadge } from "./SampleBadge";

/**
 * The one line that carries the data-trust promise, under **every** data block:
 * `SAMPLE DATA · …  ·  Source ↗  ·  machine-translated  ·  Last verified: …`
 *
 * A row with `verified: false` reads "Not yet verified" — we never print a date we cannot stand
 * behind. And a row whose Persian came from the translator says so, because the reader's question
 * is whether the university wrote those words, and the answer is no (§4 Q5).
 *
 * A client component since phase 4: it is the line under every compare row and every saved card, and
 * those are built in the browser.
 */
export function TrustLine({
  trust,
  locale,
  className,
}: {
  trust: Trust;
  locale: Locale;
  className?: string;
}) {
  const t = useTranslations("Trust");

  const verifiedLabel =
    trust.verified && trust.lastVerified
      ? t("verifiedOn", { date: formatDate(trust.lastVerified, locale) })
      : t("notVerified");

  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted",
        className,
      )}
    >
      {trust.isSample && (
        <>
          <SampleBadge label={t("sampleData")} />
          <span aria-hidden="true">·</span>
        </>
      )}
      <a
        href={trust.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-xs underline-offset-2 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {t("source")}
      </a>
      {trust.textTranslated && (
        <>
          <span aria-hidden="true">·</span>
          <span>{t("machineTranslated")}</span>
        </>
      )}
      <span aria-hidden="true">·</span>
      <span>{verifiedLabel}</span>
    </p>
  );
}
