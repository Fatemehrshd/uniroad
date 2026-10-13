import { SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * "No universities match these filters" — deliberately calmer than `ErrorState`:
 * nothing failed, the filters are simply too narrow.
 */
export async function EmptyState({
  actions,
  className,
}: {
  actions?: ReactNode;
  className?: string;
}) {
  const t = await getTranslations("Errors");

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
        <h2 className="text-h3 text-ink">{t("empty.title")}</h2>
        <p className="max-w-prose text-body text-muted">{t("empty.body")}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
