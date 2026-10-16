"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { DeadlineChip } from "@/components/trust/DeadlineChip";
import { TrustLine } from "@/components/trust/TrustLine";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { durationInYears, formatAmount, formatDate } from "@/lib/format";
import type { Locale, UniversityCard as UniversityCardData } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { CardActions } from "./CardActions";

/** The tuition period, so a semester fee is not labelled "/ year" (the card hardcoded that). */
const PERIOD_KEYS = {
  year: "perYear",
  semester: "perSemester",
  month: "perMonth",
  one_time: "oneTime",
} as const;

/**
 * The university card, in the two shapes the design uses:
 * - `card` — photo on top (home, "A few places to begin", saved list);
 * - `row` — photo beside the text (results page).
 *
 * A client component since phase 4. The saved list is built in the browser from slugs in
 * `localStorage`, so the card has to render there too — and one card used by the results page, the
 * home page and the saved list cannot drift from itself. It is still server-rendered for the first
 * paint; only its `Save` / `Compare` state is client-side.
 */
export function UniversityCard({
  university,
  locale,
  layout = "card",
}: {
  university: UniversityCardData;
  locale: Locale;
  layout?: "card" | "row";
}) {
  const t = useTranslations("Card");
  const tDegrees = useTranslations("Filters.degreeLevels");
  const tFilters = useTranslations("Filters");

  const isRow = layout === "row";
  const program = university.featuredProgram;
  const years = durationInYears(program?.durationMonths ?? null);
  const languageNames = (program?.languages ?? [])
    .map((code) =>
      code === "en"
        ? tFilters("languages.en")
        : code === "de"
          ? tFilters("languages.de")
          : code === "nl"
            ? tFilters("languages.nl")
            : code.toUpperCase(),
    )
    .join(" / ");

  return (
    <article
      className={cn(
        "flex overflow-hidden rounded-xl border border-border bg-surface",
        isRow ? "flex-col sm:flex-row" : "flex-col",
      )}
    >
      {university.image ? (
        <Image
          src={university.image.url}
          alt={university.image.alt}
          width={university.image.width}
          height={university.image.height}
          sizes={isRow ? "(min-width: 640px) 224px, 100vw" : "(min-width: 1024px) 33vw, 100vw"}
          className={cn(
            "object-cover",
            isRow ? "h-44 w-full sm:h-44 sm:w-56 sm:shrink-0" : "h-44 w-full",
          )}
        />
      ) : (
        <div
          className={cn("bg-surface-muted", isRow ? "h-44 w-full sm:w-56 sm:shrink-0" : "h-44 w-full")}
          aria-hidden="true"
        />
      )}

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <h3 className="text-body text-ink">
            <Link
              href={`/universities/${university.slug}`}
              className="rounded-xs hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {university.name}
            </Link>
          </h3>
          {university.city && (
            /* "City, Country" — Latin comma in English, Arabic comma in Persian. */
            <p className="text-label text-muted">
              <bdi>
                {university.city}
                {locale === "fa" ? "، " : ", "}
                {university.country.name}
              </bdi>
            </p>
          )}
        </div>

        {program && <p className="text-body-sm text-ink">{program.name}</p>}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {program && <Badge>{tDegrees(program.degreeLevel)}</Badge>}
          {(years !== null || languageNames) && (
            <span className="text-label text-muted">
              {years !== null && <bdi>{t("duration", { years })}</bdi>}
              {years !== null && languageNames && " · "}
              {languageNames && <bdi>{languageNames}</bdi>}
            </span>
          )}
        </div>

        {program?.tuition && (
          <p className="text-body-sm font-semibold text-ink">
            {t("tuition")}{" "}
            {/* The figure is a fact with a page behind it — its own programme page, or the fees
                page when the university publishes tuition by level — so it is the link. */}
            <a
              href={program.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t("tuitionSourceTitle")}
              className="rounded-xs underline-offset-2 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <bdi dir="ltr">
                {formatAmount(program.tuition.amount, program.tuition.currency, locale)}{" "}
                {t(PERIOD_KEYS[program.tuition.period])}
              </bdi>
            </a>
            {program.tuitionScope === "university" && (
              <span className="font-normal text-muted"> · {t("tuitionUniversityWide")}</span>
            )}
          </p>
        )}

        {university.nextDeadline?.closesOn && (
          <DeadlineChip
            label={t("deadline")}
            value={formatDate(university.nextDeadline.closesOn, locale)}
            href={university.nextDeadline.sourceUrl}
            title={t("deadlineSourceTitle")}
          />
        )}

        <TrustLine trust={university.trust} locale={locale} className="mt-auto" />

        <CardActions
          slug={university.slug}
          className="flex items-center gap-2 border-t border-border pt-3"
        />
      </div>
    </article>
  );
}
