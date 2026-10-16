import { Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { FilterOptions } from "@/lib/db/queries";
import type { SearchFilters } from "@/lib/filters";
import { TUITION_BANDS } from "@/lib/filters";
import type { DegreeLevel, Locale } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const DEGREE_ORDER: DegreeLevel[] = ["bachelor", "master", "phd"];

/**
 * The filter card (home) and the filter panel (results).
 *
 * It is a plain **GET form**: the filters live in the URL, the browser builds the query
 * string, and the results page reads the same parameters. No client state, so a filtered
 * list survives a reload, a share and a language switch.
 */
export async function FilterPanel({
  locale,
  options,
  filters,
  variant,
  resultCount,
}: {
  locale: Locale;
  options: FilterOptions;
  filters: SearchFilters;
  variant: "home" | "results";
  resultCount?: number;
}) {
  const t = await getTranslations("Filters");
  const tDegrees = await getTranslations("Filters.degreeLevels");
  const isResults = variant === "results";

  // Only the degrees that have programmes, in the design's order. The data decides, not the enum —
  // so the control never offers a level that would return an empty list (§4 Q12, task T13).
  const degrees = DEGREE_ORDER.filter((degree) => options.degrees.includes(degree));

  return (
    <form
      id="filters"
      action={`/${locale}/universities`}
      method="get"
      className={cn(
        "flex flex-col gap-5 rounded-xl border border-border bg-surface p-5 sm:p-6",
        isResults && "gap-6",
      )}
    >
      {isResults && (
        <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
          <h2 className="text-panel lg:text-panel-lg text-ink">{t("title")}</h2>
          <a
            href={`/${locale}/universities`}
            className="rounded-xs text-label text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {t("reset")}
          </a>
        </div>
      )}

      {/* Field of study — a closed list, so a select tells the truth about what we can filter. */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-label text-ink">
          {/* The home card asks a question (the design's wording); the results panel labels the
              control. Either way the first option is an honest "any", never the name of a field. */}
          {isResults ? t("field") : t("fieldPrompt")}
        </legend>
        <div className="relative">
          <select
            name="field"
            defaultValue={filters.fields[0] ?? ""}
            className="h-11 w-full appearance-none rounded-md border border-border bg-surface ps-10 pe-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <option value="">{t("fieldAny")}</option>
            {options.fields.map((field) => (
              <option key={field.slug} value={field.slug}>
                {field.name}
              </option>
            ))}
          </select>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          />
        </div>
      </fieldset>

      {/* Countries · Select multiple — checkboxes that look like the design's pills. */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-label text-ink">{t("countries")}</legend>
        <div className="flex flex-wrap gap-2">
          {options.countries.map((country) => (
            <label key={country.code} className="cursor-pointer">
              <input
                type="checkbox"
                name="country"
                value={country.code}
                defaultChecked={filters.countries.includes(country.code)}
                className="peer sr-only"
              />
              <span className="inline-block rounded-pill bg-surface-muted px-3 py-1.5 text-label text-ink transition-colors peer-checked:bg-primary-soft peer-checked:text-primary peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
                {country.name}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Degree — segmented control, radios so the value travels with the form. */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-label text-ink">{t("degree")}</legend>
        <div className="inline-flex w-fit items-center gap-1 rounded-pill bg-surface-muted p-1">
          {degrees.map((degree) => (
            <label key={degree} className="cursor-pointer">
              <input
                type="radio"
                name="degree"
                value={degree}
                defaultChecked={filters.degrees.includes(degree)}
                className="peer sr-only"
              />
              <span className="inline-block rounded-pill px-3 py-1.5 text-label text-muted transition-colors peer-checked:bg-surface peer-checked:text-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
                {tDegrees(degree)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {isResults && (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-label text-ink">{t("tuition")}</legend>
            <select
              name="tuition"
              defaultValue={filters.tuition}
              className="h-11 w-full rounded-md border border-border bg-surface px-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <option value="any">{t("tuitionAny")}</option>
              {TUITION_BANDS.filter((band) => band !== "any").map((band) => (
                <option key={band} value={band}>
                  {t(
                    band === "lt15000"
                      ? "tuitionLt15000"
                      : band === "lt25000"
                        ? "tuitionLt25000"
                        : "tuitionGt25000",
                  )}
                </option>
              ))}
            </select>
            <p className="text-caption text-muted">{t("tuitionNote")}</p>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-label text-ink">{t("language")}</legend>
            <select
              name="language"
              defaultValue={filters.language ?? ""}
              className="h-11 w-full rounded-md border border-border bg-surface px-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <option value="">{t("languageAny")}</option>
              {/* Every language the corpus contains: Dutch programmes were filterable by nothing. */}
              <option value="en">{t("languages.en")}</option>
              <option value="de">{t("languages.de")}</option>
              <option value="nl">{t("languages.nl")}</option>
            </select>
          </fieldset>

          {/*
            `sort` deliberately has **no hidden input here**. `SortSelect` already submits its own
            `sort` into this form (through `form="filters"`), and a hidden copy alongside it submits
            twice: the browser sends both values, `readFilters` reads the first, and the hidden one —
            the value from *before* the change — always won. The control looked live and did nothing.
          */}
        </>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="submit"
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-body font-semibold text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Search aria-hidden="true" className="size-4" />
          {isResults ? t("showCount", { count: resultCount ?? 0 }) : t("submit")}
        </button>
        <p className="text-caption text-muted">
          {isResults ? t("noLive") : t("helper")}
        </p>
      </div>
    </form>
  );
}
