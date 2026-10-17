"use client";

import { Trash2 } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/states/EmptyState";
import { ErrorState } from "@/components/states/ErrorState";
import { SourceLink } from "@/components/trust/SourceLink";
import { TrustLine } from "@/components/trust/TrustLine";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { buildCompareRows, type CompareLabels } from "@/lib/compare";
import { COMPARE_LIMIT, clearCompare, removeFromCompare } from "@/lib/lists";
import {
  universityDetailSchema,
  type CostPeriod,
  type Locale,
  type UniversityDetail,
} from "@/lib/schemas";
import { useLists } from "@/lib/use-lists";

/** The card's period wording, so a semester fee is not labelled a year's. */
const PERIOD_KEYS = {
  year: "perYear",
  semester: "perSemester",
  month: "perMonth",
  one_time: "oneTime",
} as const;

/**
 * The compare table. The selection lives in the browser, so this reads it and asks for each
 * university's detail — the **same** response the university page reads, through the same query and
 * the same schemas, so a figure in this table cannot differ from the figure on the page.
 *
 * Each row carries the page its value came from. A value we do not hold is said to be missing rather
 * than filled with a plausible number, and a row with no page behind it reads only as its own label.
 */
export function CompareContent({ locale }: { locale: Locale }) {
  const t = useTranslations("Compare");
  const tErrors = useTranslations("Errors");
  const tDegrees = useTranslations("Filters.degreeLevels");
  const tLanguages = useTranslations("Filters.languages");
  const tCard = useTranslations("Card");
  const tPrograms = useTranslations("University.programs");

  const { lists, update } = useLists();
  // Tagged with the selection it was fetched for, so a response that no longer matches is "not answered
  // yet" rather than a column for a university the reader has since removed. See `SavedContent` for why
  // the fetch is not a `setState` in the effect body.
  const [loaded, setLoaded] = useState<{ key: string; details: Map<string, UniversityDetail> } | null>(
    null,
  );
  const [failure, setFailure] = useState<{ key: string } | null>(null);

  const compareKey = lists.compare.join(",");
  const details = loaded?.key === compareKey ? loaded.details : null;
  const failed = failure?.key === compareKey;

  useEffect(() => {
    if (compareKey === "") return;

    const controller = new AbortController();
    Promise.all(
      compareKey.split(",").map((slug) =>
        fetch(`/api/universities/${slug}?locale=${locale}`, { signal: controller.signal })
          .then((response) => {
            if (!response.ok) throw new Error(String(response.status));
            return response.json();
          })
          .then((data) => universityDetailSchema.parse(data)),
      ),
    )
      .then((list) => {
        setLoaded({ key: compareKey, details: new Map(list.map((detail) => [detail.slug, detail])) });
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setFailure({ key: compareKey });
      });

    return () => controller.abort();
  }, [compareKey, locale]);

  const labels: CompareLabels = useMemo(
    () => ({
      program: t("row.program"),
      degreeDuration: t("row.degreeDuration"),
      language: t("row.language"),
      tuition: t("row.tuition"),
      deadline: t("row.deadline"),
      applicationFee: t("row.applicationFee"),
      testOverall: (test) =>
        test ? t("row.testOverall", { test }) : t("row.testOverallGeneric"),
      degree: (level) => tDegrees(level),
      duration: (years) => tCard("duration", { years }),
      // A duration that does not divide into whole years (an 18-month master's) reads in months.
      months: (months) => tPrograms("duration", { months }),
      languageName: (code) =>
        code === "en" || code === "de" || code === "nl" ? tLanguages(code) : code.toUpperCase(),
      period: (period: CostPeriod) => tCard(PERIOD_KEYS[period]),
      join: t("join"),
    }),
    [t, tDegrees, tLanguages, tCard, tPrograms],
  );

  const columns = useMemo(() => {
    if (!details) return [];
    return lists.compare.flatMap((slug) => {
      const detail = details.get(slug);
      return detail ? [detail] : [];
    });
  }, [details, lists.compare]);

  // Nothing selected needs no fetch and no spinner: the store is the answer.
  if (lists.compare.length === 0) {
    return (
      <EmptyState
        title={t("emptyTitle")}
        description={t("emptyBody")}
        actions={
          <Link href="/universities" className={buttonVariants({ size: "lg" })}>
            {t("browse")}
          </Link>
        }
        className="items-start"
      />
    );
  }

  // `details === null` is "the browser has not answered yet" — see the note in `SavedContent`.
  if (details === null) {
    return (
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: COMPARE_LIMIT }, (_, index) => (
          <div key={index} className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
        ))}
      </div>
    );
  }

  if (failed) {
    return (
      <ErrorState
        inline
        title={tErrors("unexpected.title")}
        description={tErrors("unexpected.body")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-muted">
          {t("placesFilled", { count: lists.compare.length, limit: COMPARE_LIMIT })}
        </p>
        <button
          type="button"
          onClick={() => update(clearCompare(lists))}
          className="rounded-xs text-label text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {t("clearAll")}
        </button>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {columns.map((detail) => (
          <article
            key={detail.slug}
            className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4"
          >
            {detail.image ? (
              <Image
                src={detail.image.url}
                alt={detail.image.alt}
                width={detail.image.width}
                height={detail.image.height}
                sizes="(min-width: 1024px) 33vw, 100vw"
                className="h-40 w-full rounded-lg object-cover"
              />
            ) : (
              <div className="h-40 w-full rounded-lg bg-surface-muted" aria-hidden="true" />
            )}

            <div className="flex flex-col gap-1">
              <h2 className="text-panel text-ink">
                <Link
                  href={`/universities/${detail.slug}`}
                  className="rounded-xs hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {detail.name}
                </Link>
              </h2>
              <p className="text-label text-muted">
                <bdi>
                  {detail.city}
                  {locale === "fa" ? "، " : ", "}
                  {detail.country.name}
                </bdi>
              </p>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => update(removeFromCompare(lists, detail.slug))}
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
              {t("remove")}
            </Button>

            <dl className="flex flex-col gap-5">
              {buildCompareRows(detail, locale, labels).map((row) => (
                <div key={row.key} className="flex flex-col gap-1">
                  <dt className="text-label text-muted">{row.title}</dt>
                  <dd className="flex flex-col gap-1">
                    {row.value !== null ? (
                      <>
                        <span className="text-body-lg text-ink">
                          <bdi>{row.value}</bdi>
                        </span>
                        {row.trust ? (
                          <TrustLine trust={row.trust} locale={locale} />
                        ) : row.sourceUrl ? (
                          <SourceLink href={row.sourceUrl} />
                        ) : null}
                      </>
                    ) : (
                      // Said, not hidden: the row exists because the table has that shape, and an empty
                      // cell would read as "no value" while "not in our data yet" reads as what it is.
                      <span className="text-body text-muted">{t("missing")}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            <Link
              href={`/universities/${detail.slug}`}
              className={buttonVariants({ variant: "primary", size: "block" })}
            >
              {t("viewUniversity")}
            </Link>
          </article>
        ))}
      </div>

      <p className="text-caption text-muted">{t("note")}</p>
    </div>
  );
}
