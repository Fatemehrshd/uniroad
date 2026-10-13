import { ArrowRight, Globe } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { FilterPanel } from "@/components/filters/FilterPanel";
import { EmptyState } from "@/components/states/EmptyState";
import { TrustBanner } from "@/components/trust/TrustBanner";
import { TrustLine } from "@/components/trust/TrustLine";
import { UniversityCard } from "@/components/universities/UniversityCard";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getFilterOptions, searchUniversities } from "@/lib/db/queries";
import { filtersToSearchQuery, filtersToSearchString, HOME_STARTER_FILTERS } from "@/lib/filters";
import type { Locale } from "@/lib/schemas";

const PLACES_TO_SHOW = 3;

/**
 * Everything on the home page that needs data, fetched once:
 * filter options, the featured campus photo, the three starter universities and the
 * trust banner. One fetch keeps the page to two queries instead of five.
 */
export async function HomeContent({ locale }: { locale: Locale }) {
  const t = await getTranslations("Home");
  const tDegrees = await getTranslations("Filters.degreeLevels");

  const [options, results] = await Promise.all([
    getFilterOptions(locale),
    searchUniversities({
      ...filtersToSearchQuery(HOME_STARTER_FILTERS, locale),
      pageSize: PLACES_TO_SHOW,
    }),
  ]);

  const featured = results.items[0];

  // "Computer Science · Master · Europe" — read from the same selection the card and the
  // query use, so the line under the heading can never describe a different result set.
  const starterSummary = [
    options.fields.find((field) => field.slug === HOME_STARTER_FILTERS.fields[0])?.name,
    ...HOME_STARTER_FILTERS.degrees.map((degree) => tDegrees(degree)),
    t("places.region"),
  ]
    .filter(Boolean)
    .join(" · ");

  const seeAllHref = `/universities?${filtersToSearchString(HOME_STARTER_FILTERS)}`;

  return (
    <div className="mx-auto flex max-w-[1312px] flex-col gap-12 px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <FilterPanel
          locale={locale}
          options={options}
          filters={HOME_STARTER_FILTERS}
          variant="home"
        />

        <section className="flex flex-col gap-3">
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            {featured?.image ? (
              <Image
                src={featured.image.url}
                alt={featured.image.alt}
                width={featured.image.width}
                height={featured.image.height}
                sizes="(min-width: 1024px) 50vw, 100vw"
                priority
                className="h-64 w-full object-cover sm:h-80"
              />
            ) : (
              <div className="h-64 w-full bg-surface-muted sm:h-80" aria-hidden="true" />
            )}
            <div className="flex items-start justify-between gap-4 p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-lead font-semibold text-ink lg:text-panel-lg">
                  {t("featured.title")}
                </h2>
                <p className="text-label text-muted">
                  {t("featured.caption", {
                    name: featured?.name ?? "",
                    country: featured?.country.name ?? "",
                  })}
                </p>
              </div>
              <Globe aria-hidden="true" className="size-5 shrink-0 text-muted" />
            </div>
          </div>
          {featured && <TrustLine trust={featured.trust} locale={locale} />}
        </section>
      </div>

      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-h2 text-ink lg:text-h2-lg">{t("places.title")}</h2>
            <p className="text-body text-muted">{starterSummary}</p>
          </div>
          <Link
            href={seeAllHref}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("places.seeAll")}
            <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          </Link>
        </div>

        {results.total === 0 ? (
          <EmptyState />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {results.items.map((university) => (
              <UniversityCard
                key={university.id}
                university={university}
                locale={locale}
              />
            ))}
          </div>
        )}
      </section>

      {featured && <TrustBanner trust={featured.trust} locale={locale} />}
    </div>
  );
}
