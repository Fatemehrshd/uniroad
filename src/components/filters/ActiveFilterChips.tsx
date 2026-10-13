import { X } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { FilterOptions } from "@/lib/db/queries";
import { activeFilterCount, buildFilterChips, filtersToSearchString } from "@/lib/filters";
import type { SearchFilters } from "@/lib/filters";
import type { Locale } from "@/lib/schemas";

/**
 * The active-filter chips above the results. Each chip is a link to the same page with
 * that one filter removed — no client state, so Back and sharing both work.
 *
 * The row carries the design's "Filters · 5 active" summary first: it counts filter
 * *values* (two countries count as two), which is why it can be higher than the number
 * of chips — countries collapse into a single chip on purpose.
 */
export async function ActiveFilterChips({
  filters,
  locale,
  options,
}: {
  filters: SearchFilters;
  locale: Locale;
  options: FilterOptions;
}) {
  const t = await getTranslations("Filters");
  const tDegrees = await getTranslations("Filters.degreeLevels");

  const chips = buildFilterChips(filters, {
    fieldName: (slug) => options.fields.find((field) => field.slug === slug)?.name ?? slug,
    countryCount: (count) => t("countryCount", { count }),
    degreeLevel: (degree) => tDegrees(degree),
    tuition: (band) =>
      band === "lt15000"
        ? t("tuitionLt15000")
        : band === "lt25000"
          ? t("tuitionLt25000")
          : t("tuitionGt25000"),
    language: (code) =>
      code === "en" ? t("languages.en") : code === "de" ? t("languages.de") : code.toUpperCase(),
  });

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-label font-semibold text-primary">
        {t("activeCount", { count: activeFilterCount(filters) })}
      </p>
      <ul className="flex flex-wrap items-center gap-2">
        {chips.map((chip) => {
          const query = filtersToSearchString(chip.filters);
          const href = query ? `/${locale}/universities?${query}` : `/${locale}/universities`;

          return (
            <li key={chip.key}>
              <a
                href={href}
                aria-label={t("removeFilter", { label: chip.label })}
                className="inline-flex items-center gap-1.5 rounded-pill bg-primary-soft px-3 py-1.5 text-label text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>{chip.label}</span>
                <X aria-hidden="true" className="size-3.5" />
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
