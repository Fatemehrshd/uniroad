"use client";

import { SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * "No universities match these filters" — deliberately calmer than `ErrorState`:
 * nothing failed, the filters are simply too narrow.
 *
 * A client component since phase 4, because the saved list is built in the browser and its own empty
 * state is this same block.
 *
 * `title`/`description` let a caller say something narrower than "no results" — the saved list's empty
 * state is "nothing saved yet", which is a different sentence about the same shape.
 */
export function EmptyState({
  title,
  description,
  actions,
  className,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  const t = useTranslations("Errors");

  return (
    <div
      className={cn(
        "flex flex-col items-start gap-4 rounded-xl border border-border bg-surface p-6 sm:p-8",
        className,
      )}
    >
      <span className="inline-flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
        <SearchX aria-hidden="true" className="size-5" />
      </span>
      <div className="flex flex-col gap-2">
        <h2 className="text-h3 text-ink">{title ?? t("empty.title")}</h2>
        <p className="max-w-prose text-body text-muted">{description ?? t("empty.body")}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
