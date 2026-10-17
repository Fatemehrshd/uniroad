"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { COMPARE_LIMIT } from "@/lib/lists";
import { universitySearchResponseSchema, type Locale } from "@/lib/schemas";
import { useLists } from "@/lib/use-lists";

/**
 * The compare bar the design draws on the results page: how many are selected, which ones, and the way
 * to the table. It appears only when there is something to compare, so a reader who never uses Compare
 * never sees it.
 *
 * The names come from the public search endpoint (the selection is only slugs, in the browser); the bar
 * renders without them if that request is slow or fails, because the count and the button are what it is
 * for.
 */
export function CompareSelectionBar({ locale }: { locale: Locale }) {
  const t = useTranslations("Compare");
  const { lists } = useLists();
  // Tagged with the selection the names belong to, so a slower lookup cannot label a newer selection.
  const [named, setNamed] = useState<{ key: string; names: string[] } | null>(null);

  const compareKey = lists.compare.join(",");
  const names = named?.key === compareKey ? named.names : [];

  useEffect(() => {
    if (compareKey === "") return;

    const controller = new AbortController();
    const params = new URLSearchParams({ locale });
    for (const slug of compareKey.split(",")) params.append("slug", slug);

    fetch(`/api/universities?${params.toString()}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data) return;
        const bySlug = new Map(
          universitySearchResponseSchema.parse(data).items.map((item) => [item.slug, item.name]),
        );
        setNamed({
          key: compareKey,
          names: compareKey.split(",").flatMap((slug) => bySlug.get(slug) ?? []),
        });
      })
      .catch(() => {
        // The bar is still usable without the names; the count and the button carry it.
      });

    return () => controller.abort();
  }, [compareKey, locale]);

  // Nothing selected renders nothing — which is also what the server snapshot renders.
  if (lists.compare.length === 0) return null;

  const full = lists.compare.length >= COMPARE_LIMIT;

  return (
    <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-lg">
      <div className="flex flex-col">
        <p className="text-body font-semibold text-primary">
          {t("selected", { count: lists.compare.length })}
        </p>
        <p className="text-label text-muted">
          {names.length > 0 && <bdi>{names.join(" + ")}</bdi>}
          {!full && names.length > 0 && " · "}
          {!full && t("addOneMore")}
        </p>
      </div>
      <Link href="/compare" className={buttonVariants({ size: "md" })}>
        {t("compare")}
      </Link>
    </div>
  );
}
