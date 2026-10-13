"use client";

import { useTranslations } from "next-intl";
import { SORT_OPTIONS } from "@/lib/filters";

/**
 * `Sort by` in the results toolbar. It belongs to the filter form (via the HTML `form`
 * attribute), so with JavaScript it re-submits as soon as the value changes; without
 * JavaScript the form's own button still applies it.
 */
export function SortSelect({ value }: { value: string }) {
  const t = useTranslations("Filters");

  return (
    <label className="flex items-center gap-2 text-label text-ink">
      <span className="whitespace-nowrap">{t("sort")}</span>
      <select
        name="sort"
        form="filters"
        defaultValue={value}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-9 rounded-md border border-border bg-surface px-2 text-label text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option === "name_asc"
              ? t("sortNameAsc")
              : option === "tuition_asc"
                ? t("sortTuitionAsc")
                : t("sortBestMatch")}
          </option>
        ))}
      </select>
    </label>
  );
}
