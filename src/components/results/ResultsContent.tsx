import { ArrowUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ActiveFilterChips } from "@/components/filters/ActiveFilterChips";
import { FilterPanel } from "@/components/filters/FilterPanel";
import { SortSelect } from "@/components/filters/SortSelect";
import { EmptyState } from "@/components/states/EmptyState";
import { UniversityCard } from "@/components/universities/UniversityCard";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getFilterOptions, searchUniversities } from "@/lib/db/queries";
import { filtersToSearchQuery } from "@/lib/filters";
import type { SearchFilters } from "@/lib/filters";
import type { Locale } from "@/lib/schemas";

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
      <div className="order-2 lg:order-1 lg:sticky lg:top-4">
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
            {t("showingAll", { count: results.total })}
          </p>
          <a
            href="#top"
            className="inline-flex items-center gap-1.5 rounded-xs text-label text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {t("backToTop")}
            <ArrowUp aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
