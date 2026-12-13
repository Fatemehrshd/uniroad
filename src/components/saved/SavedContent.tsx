"use client";

import { Bookmark, Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/states/EmptyState";
import { ErrorState } from "@/components/states/ErrorState";
import { CardsSkeleton } from "@/components/states/skeletons";
import { Button, buttonVariants } from "@/components/ui/button";
import { UniversityCard } from "@/components/universities/UniversityCard";
import { Link, useRouter } from "@/i18n/navigation";
import { COMPARE_LIMIT, sortSaved } from "@/lib/lists";
import {
  SEARCH_MAX_PAGE_SIZE,
  universitySearchResponseSchema,
  type DegreeLevel,
  type Locale,
  type UniversityCard as UniversityCardData,
} from "@/lib/schemas";
import { useLists } from "@/lib/use-lists";
import { cn } from "@/lib/utils";

/**
 * The Saved page's working part. The slugs live in this browser, so the page cannot be rendered from
 * the database on the server: it reads the store, asks the search endpoint for exactly those slugs
 * (the `slug` filter added for this page), and renders the same cards the results page renders.
 *
 * Nothing about the reader leaves the machine except the slugs in that one request — the same request
 * the results page makes, with a filter instead of a query.
 */
export function SavedContent({ locale }: { locale: Locale }) {
  const t = useTranslations("Saved");
  const tErrors = useTranslations("Errors");
  const tDegrees = useTranslations("Filters.degreeLevels");
  const router = useRouter();
  const { lists, update } = useLists();

  /**
   * The cards, tagged with the list they were fetched for.
   *
   * The tag is what lets the render trust them: a payload whose key no longer matches the saved list is
   * "not answered yet" rather than stale cards for universities the reader has since removed. It also
   * keeps the fetch out of the effect's body — an effect that calls `setState` synchronously is a
   * cascading render, which React's lint rule (rightly) refuses.
   */
  const [loaded, setLoaded] = useState<{ key: string; cards: UniversityCardData[] } | null>(null);
  const [failure, setFailure] = useState<{ key: string } | null>(null);
  const [tab, setTab] = useState<"recent" | "all">("recent");
  const [draft, setDraft] = useState<string | null>(null);

  const savedKey = lists.saved.map((entry) => entry.slug).join(",");
  const cards = loaded?.key === savedKey ? loaded.cards : null;
  const failed = failure?.key === savedKey;

  useEffect(() => {
    if (savedKey === "") return;

    const controller = new AbortController();
    const allSlugs = savedKey.split(",");
    const chunks: string[][] = [];
    for (let index = 0; index < allSlugs.length; index += SEARCH_MAX_PAGE_SIZE) {
      chunks.push(allSlugs.slice(index, index + SEARCH_MAX_PAGE_SIZE));
    }

    Promise.all(
      chunks.map((slugChunk) => {
        const params = new URLSearchParams({
          locale,
          pageSize: String(SEARCH_MAX_PAGE_SIZE),
        });
        for (const slug of slugChunk) params.append("slug", slug);
        return fetch(`/api/universities?${params.toString()}`, { signal: controller.signal })
          .then((response) => {
            if (!response.ok) throw new Error(String(response.status));
            return response.json();
          })
          .then((data) => universitySearchResponseSchema.parse(data).items);
      }),
    )
      .then((pages) => {
        setLoaded({ key: savedKey, cards: pages.flat() });
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setFailure({ key: savedKey });
      });

    return () => controller.abort();
  }, [savedKey, locale]);

  /** The saved order and the name order, over the cards we actually got back. */
  const ordered = useMemo(() => {
    if (!cards) return [];
    const bySlug = new Map(cards.map((card) => [card.slug, card]));
    const entries = sortSaved(lists.saved, tab === "recent" ? "recent" : "name", (slug) =>
      bySlug.get(slug)?.name ?? slug,
    );
    return entries.flatMap((entry) => {
      const card = bySlug.get(entry.slug);
      return card ? [card] : [];
    });
  }, [cards, lists.saved, tab]);

  /**
   * `2 universities · Computer Science · Master` — the design's one-line summary.
   *
   * It reads the **featured programme** of each card, not every programme the university offers: a list
   * of two universities was printing "Other fields of study · Mechanical Engineering · Data Science ·
   * Computer Science · Business Administration · Bachelor · Master", measured in the browser. The
   * design's line is a summary of the shortlist, and the card's lead programme is what the reader sees
   * beside it. Capped at two of each, so it stays a line.
   */
  const meta = useMemo(() => {
    const featured = ordered.flatMap((card) => (card.featuredProgram ? [card.featuredProgram] : []));
    const fields = [...new Set(featured.map((program) => program.fieldName))].slice(0, 2);
    const degrees = [...new Set(featured.map((program) => program.degreeLevel))]
      .slice(0, 2)
      .map((degree: DegreeLevel) => tDegrees(degree));

    return [t("metaUniversities", { count: ordered.length }), ...fields, ...degrees].join(" · ");
  }, [ordered, t, tDegrees]);

  const name = draft ?? lists.name ?? "";

  function commitName() {
    const trimmed = name.trim();
    update({ ...lists, name: trimmed === "" ? null : trimmed });
    setDraft(null);
  }

  /**
   * Take the three the reader sees and go to the compare page. Only three can be compared, so when
   * more are saved the truncation is said out loud rather than performed quietly.
   */
  function onCompareSaved() {
    const picked = ordered.slice(0, COMPARE_LIMIT).map((card) => card.slug);
    if (picked.length === 0) return;
    update({ ...lists, compare: picked });
    if (ordered.length > COMPARE_LIMIT) toast.info(t("compareSavedNote"));
    router.push("/compare");
  }

  // Nothing saved needs no fetch and no spinner: the store is the answer.
  if (savedKey === "") {
    return (
      <EmptyState
        title={t("emptyTitle")}
        description={t("emptyBody")}
        actions={
          <Link href="/universities" className={buttonVariants({ size: "lg" })}>
            {t("browse")}
          </Link>
        }
        className="items-start"
      />
    );
  }

  // `cards === null` is "the browser has not answered yet" — the server snapshot is empty, so the
  // fetched cards cannot be in the first client render, which is what keeps it identical to the server's.
  if (cards === null) {
    return <CardsSkeleton />;
  }

  if (failed) {
    return (
      <ErrorState
        inline
        title={tErrors("unexpected.title")}
        description={tErrors("unexpected.body")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <p className="flex items-center gap-2 text-h3 text-ink lg:text-panel-lg">
              <Bookmark aria-hidden="true" className="size-5 text-primary" />
              {/* The name is the reader's, so it is an input rather than a heading: a name nobody can
                  change would be a decoration. `aria-label` keeps it reachable without a visible label. */}
              <input
                value={name}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commitName}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") {
                    setDraft(null);
                    event.currentTarget.blur();
                  }
                }}
                aria-label={t("nameLabel")}
                placeholder={t("namePlaceholder")}
                className="min-w-0 flex-1 rounded-sm bg-transparent text-h3 text-ink outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:text-panel-lg"
              />
            </p>
            <p className="text-label text-muted">{meta}</p>
          </div>

          <Button type="button" onClick={onCompareSaved} className="shrink-0">
            <Scale aria-hidden="true" className="size-4" />
            {t("compareSaved")}
          </Button>
        </div>
        <p className="text-caption text-muted">{t("notAnApplication")}</p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setTab("recent")}
          aria-pressed={tab === "recent"}
          className={cn(
            "rounded-pill px-3 py-1.5 text-label transition-colors",
            tab === "recent"
              ? "bg-primary-soft text-primary"
              : "border border-border bg-surface text-muted hover:text-ink",
          )}
        >
          {t("recentlySaved")}
        </button>
        <button
          type="button"
          onClick={() => setTab("all")}
          aria-pressed={tab === "all"}
          className={cn(
            "rounded-pill px-3 py-1.5 text-label transition-colors",
            tab === "all"
              ? "bg-primary-soft text-primary"
              : "border border-border bg-surface text-muted hover:text-ink",
          )}
        >
          {t("allSaved", { count: ordered.length })}
        </button>
      </div>

      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {ordered.map((card) => (
          <li key={card.id}>
            <UniversityCard university={card} locale={locale} />
          </li>
        ))}
      </ul>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5 sm:p-6">
        <h2 className="text-h3 text-ink lg:text-panel-lg">{t("beforeYouApply")}</h2>
        <p className="max-w-prose text-body text-muted">{t("beforeYouApplyBody")}</p>
      </section>
    </div>
  );
}
