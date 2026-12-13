"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useVisaChecklist } from "@/lib/visa-guides/use-checklist";
import { cn } from "@/lib/utils";

export type ChecklistCitation = { number: string; url: string; label: string };
export type ChecklistEntry = { key: string; text: string; citations: ChecklistCitation[] };

/**
 * A guide's document list as boxes the reader can tick. The ticks stay in this browser only (no
 * account), and the progress line counts every checklist on the page, so the extra Iranian documents
 * are part of the same "ready" count.
 */
export function DocumentChecklist({
  countryCode,
  entries,
  allKeys,
  showProgress,
  locale,
}: {
  countryCode: string;
  entries: ChecklistEntry[];
  /** Every checklist key on the page, for the progress count. */
  allKeys: string[];
  showProgress: boolean;
  locale: "en" | "fa";
}) {
  const t = useTranslations("VisaGuides.checklist");
  const { ticked, toggle, reset } = useVisaChecklist(countryCode);
  const number = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US");
  const done = allKeys.filter((key) => ticked.has(key)).length;

  return (
    <div className="flex flex-col gap-3">
      {showProgress && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2">
          <p className="text-label text-ink" aria-live="polite">
            {t("progress", { done: number.format(done), total: number.format(allKeys.length) })}
          </p>
          <div className="flex items-center gap-3">
            <span className="text-caption text-muted">{t("savedHere")}</span>
            {done > 0 && (
              <button
                type="button"
                onClick={reset}
                className="rounded-xs text-caption text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {t("reset")}
              </button>
            )}
          </div>
        </div>
      )}
      <ul className="flex flex-col gap-2.5">
        {entries.map((entry) => {
          const checked = ticked.has(entry.key);
          const id = `doc-${countryCode}-${entry.key}`;
          return (
            <li key={entry.key} className="flex items-start gap-2.5 text-body text-ink">
              <span className="relative mt-0.5 grid size-5 shrink-0 place-items-center">
                <input
                  id={id}
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(entry.key)}
                  className="peer size-5 cursor-pointer appearance-none rounded-sm border border-muted bg-surface checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                />
                <Check
                  aria-hidden="true"
                  className="pointer-events-none absolute size-3.5 text-white opacity-0 peer-checked:opacity-100"
                />
              </span>
              <span>
                <label htmlFor={id} className={cn("cursor-pointer", checked && "text-muted line-through")}>
                  {entry.text}
                </label>
                <span className="ms-1 inline-flex gap-0.5 align-super text-caption leading-none">
                  {entry.citations.map((citation) => (
                    <a
                      key={citation.url + citation.number}
                      href={citation.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={citation.label}
                      aria-label={citation.label}
                      className="rounded-xs px-0.5 text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      [{citation.number}]
                    </a>
                  ))}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
