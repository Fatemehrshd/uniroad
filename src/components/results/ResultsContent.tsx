import { ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CompareSelectionBar } from "@/components/compare/CompareSelectionBar";
import { ActiveFilterChips } from "@/components/filters/ActiveFilterChips";
import { FilterPanel } from "@/components/filters/FilterPanel";
import { SortSelect } from "@/components/filters/SortSelect";
import { EmptyState } from "@/components/states/EmptyState";
import { UniversityCard } from "@/components/universities/UniversityCard";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getFilterOptions, searchUniversities } from "@/lib/db/queries";
import { filtersToSearchQuery, filtersToSearchString } from "@/lib/filters";
import type { SearchFilters } from "@/lib/filters";
import type { Locale } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * The results list. Every filter, the sort order and the page come from the URL, so a
 * reload, a shared link and a language switch all keep the same selection.
 */
export async function ResultsContent({
  locale,
  filters,
}: {
  locale: Locale;
  filters: SearchFilters;
}) {
  const t = await getTranslations("Results");
  const tDegrees = await getTranslations("Filters.degreeLevels");

  const [options, results] = await Promise.all([
    getFilterOptions(locale),
    searchUniversities(filtersToSearchQuery(filters, locale)),
  ]);

  // The one-line summary under the title: field · degree, plus anything else that is on.
  const summaryParts = [
    ...options.fields
      .filter((field) => filters.fields.includes(field.slug))
      .map((field) => field.name),
    ...filters.degrees.map((degree) => tDegrees(degree)),
  ];

  return (
    <div className="mx-auto grid max-w-[1312px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
      {/* On a phone the design puts the title, chips and cards first and the filter controls
          below them; from `lg` up the panel sits in its own column. Order, not duplication. */}
      <div className="order-2 lg:order-1 lg:sticky lg:top-[calc(var(--app-header-h)+1rem)]">
        <FilterPanel
          locale={locale}
          options={options}
          filters={filters}
          variant="results"
          resultCount={results.total}
        />
      </div>

      <div className="order-1 flex flex-col gap-6 lg:order-2">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <p className="text-h3 text-ink lg:text-panel-lg">
              {t("count", { count: results.total })}
            </p>
            <SortSelect value={filters.sort} />
          </div>
          <ActiveFilterChips filters={filters} locale={locale} options={options} />
          <p className="text-caption text-muted">{summaryParts.join(" · ")}</p>
        </div>

        {results.total === 0 ? (
          <EmptyState
            actions={
              <Link
                href="/universities"
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                {t("backToTop")}
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-6">
            {results.items.map((university) => (
              <li key={university.id}>
                <UniversityCard
                  university={university}
                  locale={locale}
                  layout="row"
                />
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
          <p className="text-label text-muted">
            {results.page === 1 && !results.hasMore
              ? // The design's copy was written against a three-university sample, where "Showing all 3"
                // was true. At nineteen rows, twelve a page, it was not: seven universities could not be
                // reached from the UI at all while the page said it was showing all of them. The sentence
                // survives for the one case it is accurate in — everything on a single page — and the
                // last page is a range too, because "showing all 19" while showing rows 13–19 is the
                // same lie in a different place.
                t("showingAll", { count: results.total })
              : t("showingRange", {
                  from: (results.page - 1) * results.pageSize + 1,
                  to: (results.page - 1) * results.pageSize + results.items.length,
                  total: results.total,
                })}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {results.page > 1 && (
              <Link
                href={`/universities?${filtersToSearchString({ ...filters, page: results.page - 1 })}`}
                className="inline-flex items-center gap-1.5 rounded-xs text-label text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <ArrowLeft aria-hidden="true" className="size-3.5 rtl:-scale-x-100" />
                {t("previousPage")}
              </Link>
            )}
            {results.hasMore && (
              <Link
                href={`/universities?${filtersToSearchString({ ...filters, page: results.page + 1 })}`}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
              >
                {t("nextPage")}
                <ArrowRight aria-hidden="true" className="size-3.5 rtl:-scale-x-100" />
              </Link>
            )}
            <a
              href="#top"
              className="inline-flex items-center gap-1.5 rounded-xs text-label text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {t("backToTop")}
              <ArrowUp aria-hidden="true" className="size-3.5" />
            </a>
          </div>
        </div>

        {/* The compare bar the design draws: it appears when something is selected, and it is the way
            to the compare table. Nothing about it is server-side — the selection is in the browser. */}
        <CompareSelectionBar locale={locale} />
      </div>
    </div>
  );
}
