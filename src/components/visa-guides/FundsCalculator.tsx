"use client";

import { Calculator } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { VisaFunds } from "@/lib/schemas/visa-guide";
import { livingCostFor, MAX_FAMILY_SIZE, totalToShow } from "@/lib/visa-guides/funds";

/**
 * "How much money do I have to show?" on a university page: the government's living-cost figure for
 * the family size, plus one year of tuition. Tuition starts from the university's own yearly figure
 * when we have one, and the reader can type their programme's figure instead.
 */
export function FundsCalculator({
  funds,
  initialTuition,
  guideSlug,
  countryName,
  sourceUrl,
  locale,
}: {
  funds: VisaFunds;
  initialTuition: number | null;
  guideSlug: string;
  countryName: string;
  sourceUrl: string;
  locale: "en" | "fa";
}) {
  const t = useTranslations("VisaGuides.calculator");
  const id = useId();
  const [familySize, setFamilySize] = useState(1);
  const [tuition, setTuition] = useState(initialTuition === null ? "" : String(initialTuition));

  const money = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US", { maximumFractionDigits: 0 });
  const format = (value: number) => `${funds.currency} ${money.format(value)}`;
  const tuitionValue = Number(tuition.replace(/[,\s٬]/g, ""));
  const living = livingCostFor(funds, familySize);
  const total = totalToShow(funds, familySize, tuitionValue);

  const field =
    "h-11 w-full rounded-md border border-border bg-surface px-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-xl border border-border-primary bg-primary-soft p-5 sm:p-6"
    >
      <div className="flex items-center gap-2">
        <Calculator aria-hidden="true" className="size-5 text-primary" />
        <h2 id={`${id}-title`} className="text-panel text-ink lg:text-panel-lg">
          {t("title")}
        </h2>
      </div>
      <p className="text-body text-muted">{t("lead", { country: countryName })}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-label text-ink" htmlFor={`${id}-family`}>
          {t("familySize")}
          <select
            id={`${id}-family`}
            value={familySize}
            onChange={(event) => setFamilySize(Number(event.target.value))}
            className={field}
          >
            {Array.from({ length: MAX_FAMILY_SIZE }, (_, index) => index + 1).map((size) => (
              <option key={size} value={size}>
                {size === 1 ? t("justMe") : t("people", { count: size, n: money.format(size) })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label text-ink" htmlFor={`${id}-tuition`}>
          {t("tuition", { currency: funds.currency })}
          <input
            id={`${id}-tuition`}
            inputMode="numeric"
            dir="ltr"
            value={tuition}
            placeholder="0"
            onChange={(event) => setTuition(event.target.value)}
            className={field}
          />
        </label>
      </div>
      {initialTuition === null && <p className="text-caption text-muted">{t("noTuition")}</p>}

      <dl className="flex flex-col gap-2 rounded-lg bg-surface p-4">
        <div className="flex items-center justify-between gap-3 text-body">
          <dt className="text-muted">{t("living")}</dt>
          <dd className="text-ink" dir="ltr">{format(living)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 text-body">
          <dt className="text-muted">{t("tuitionLine")}</dt>
          <dd className="text-ink" dir="ltr">{format(Number.isFinite(tuitionValue) && tuitionValue > 0 ? tuitionValue : 0)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-2 text-body-lg font-semibold">
          <dt className="text-ink">{t("total")}</dt>
          <dd className="text-primary" dir="ltr" aria-live="polite">{format(total)}</dd>
        </div>
      </dl>

      <p className="text-caption text-muted">
        {t("note")} {funds.exception ? funds.exception[locale] : null}{" "}
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
          {t("source")}
        </a>
        {" · "}
        <Link href={`/visa-guides/${guideSlug}`} className="text-primary hover:underline">
          {t("guide")}
        </Link>
      </p>
    </section>
  );
}
