import { ArrowUpRight, Info, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import type { Locale } from "@/lib/schemas";
import type { VisaGuide, VisaItem, VisaSectionId } from "@/lib/schemas/visa-guide";
import { cn } from "@/lib/utils";
import { checklistItemKey } from "@/lib/visa-guides/checklist";
import { DocumentChecklist, type ChecklistEntry } from "./DocumentChecklist";

/** Sections shown as a checklist rather than as plain points. */
const CHECKLIST_SECTIONS: ReadonlySet<VisaSectionId> = new Set(["documents", "iranDocuments"]);

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/**
 * One country's visa guide, in the fixed order every guide follows (see `schemas/visa-guide.ts`).
 *
 * Layout mirrors the university page: the article on the left, a sticky column on the right with the
 * table of contents, the official call to action and the "rules change" note. Every sentence ends in
 * numbered citations; each number opens the government page directly and matches the numbered list
 * of sources at the end, so a reader can check any line in one click.
 */
export async function VisaGuideArticle({ guide, locale }: { guide: VisaGuide; locale: Locale }) {
  const t = await getTranslations("VisaGuides");
  const number = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US");
  const sourceIndex = new Map(guide.sources.map((source, index) => [source.id, index]));

  function Citations({ ids }: { ids: string[] }) {
    return (
      <span className="ms-1 inline-flex gap-0.5 align-super text-caption leading-none">
        {ids.map((id) => {
          const index = sourceIndex.get(id) ?? -1;
          const source = guide.sources[index];
          // The schema guarantees every id is listed; this only narrows the type.
          if (!source) return null;
          const label = t("citation", { n: number.format(index + 1), title: source.title });
          return (
            <a
              key={id}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              title={label}
              aria-label={label}
              className={cn("rounded-xs px-0.5 text-primary hover:underline", focusRing)}
            >
              [{number.format(index + 1)}]
            </a>
          );
        })}
      </span>
    );
  }

  function citationsFor(ids: string[]) {
    return ids.flatMap((id) => {
      const index = sourceIndex.get(id) ?? -1;
      const source = guide.sources[index];
      if (!source) return [];
      const n = number.format(index + 1);
      return [{ number: n, url: source.url, label: t("citation", { n, title: source.title }) }];
    });
  }

  const checklistEntries = (items: VisaItem[]): ChecklistEntry[] =>
    items.map((item) => ({
      key: checklistItemKey(item.text.en),
      text: item.text[locale],
      citations: citationsFor(item.sources),
    }));
  const allChecklistKeys = guide.sections
    .filter((section) => CHECKLIST_SECTIONS.has(section.id))
    .flatMap((section) => section.items.map((item) => checklistItemKey(item.text.en)));
  const firstChecklist = guide.sections.find((section) => CHECKLIST_SECTIONS.has(section.id))?.id;

  function ItemText({ item }: { item: VisaItem }) {
    return (
      <span>
        {item.text[locale]}
        <Citations ids={item.sources} />
      </span>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <Link href="/visa-guides" className={cn("rounded-xs hover:text-primary", focusRing)}>
                {t("breadcrumb")}
              </Link>
            </BreadcrumbItem>
            <BreadcrumbItem>
              <BreadcrumbSeparator />
              <span aria-current="page" className="text-ink">
                {guide.countryName[locale]}
              </span>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <p className="text-label font-semibold text-primary">{guide.permitName[locale]}</p>
        <h1 className="text-title text-ink lg:text-title-lg">{guide.title[locale]}</h1>
        <p className="max-w-prose text-body text-muted lg:text-body-lg">{guide.summary[locale]}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>
            <ShieldCheck aria-hidden="true" className="size-4" />
            {t("officialOnly")}
          </Badge>
          <span className="text-caption text-muted">
            {t("reviewed", { date: formatDate(guide.lastReviewed, locale) })}
          </span>
        </div>
        {locale === "fa" && <p className="text-caption text-muted">{t("translationNote")}</p>}
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6">
          <section aria-labelledby="at-a-glance" className="flex flex-col gap-3">
            <h2 id="at-a-glance" className="text-panel text-ink lg:text-panel-lg">
              {t("atAGlance")}
            </h2>
            <dl className="grid gap-3 sm:grid-cols-2">
              {guide.keyFacts.map((fact) => (
                <div
                  key={fact.label.en}
                  className="flex flex-col gap-1 rounded-lg border border-border-primary bg-primary-soft p-4"
                >
                  <dt className="text-label text-muted">{fact.label[locale]}</dt>
                  <dd className="text-body font-semibold text-ink">
                    {fact.value[locale]}
                    <Citations ids={fact.sources} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {guide.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-title`}
              className="flex scroll-mt-[calc(var(--app-header-h)+1rem)] flex-col gap-3 rounded-xl border border-border bg-surface p-5"
            >
              <h2 id={`${section.id}-title`} className="text-h2 text-ink lg:text-h2-lg">
                {t(`sections.${section.id}`)}
              </h2>
              {section.id === "steps" ? (
                <ol className="flex flex-col gap-3">
                  {section.items.map((item, index) => (
                    <li key={item.text.en} className="flex items-start gap-3 text-body text-ink">
                      <span
                        aria-hidden="true"
                        className="grid size-7 shrink-0 place-items-center rounded-pill bg-primary text-label text-white"
                      >
                        {number.format(index + 1)}
                      </span>
                      <ItemText item={item} />
                    </li>
                  ))}
                </ol>
              ) : CHECKLIST_SECTIONS.has(section.id) ? (
                <DocumentChecklist
                  countryCode={guide.countryCode}
                  entries={checklistEntries(section.items)}
                  allKeys={allChecklistKeys}
                  showProgress={section.id === firstChecklist}
                  locale={locale}
                />
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {section.items.map((item) => (
                    <li key={item.text.en} className="flex items-start gap-2 text-body text-ink">
                      <span aria-hidden="true" className="text-muted">
                        —
                      </span>
                      <ItemText item={item} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section
            id="sources"
            aria-labelledby="sources-title"
            className="flex scroll-mt-[calc(var(--app-header-h)+1rem)] flex-col gap-3 rounded-xl border border-border bg-surface p-5"
          >
            <h2 id="sources-title" className="text-h2 text-ink lg:text-h2-lg">
              {t("sourcesTitle")}
            </h2>
            <ol className="flex flex-col gap-3">
              {guide.sources.map((source, index) => (
                <li key={source.id} className="flex items-start gap-3">
                  <span className="min-w-6 text-label text-muted">[{number.format(index + 1)}]</span>
                  <div className="flex flex-col gap-0.5">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className={cn(
                        "inline-flex items-center gap-1 rounded-xs text-body text-primary hover:underline",
                        focusRing,
                      )}
                    >
                      {source.title}
                      <ArrowUpRight aria-hidden="true" className="size-4" />
                    </a>
                    <span className="text-caption text-muted">
                      <span dir="ltr">{source.publisher}</span>
                      {" · "}
                      {source.lastModified
                        ? t("sourceUpdated", { date: formatDate(source.lastModified, locale) })
                        : t("sourceNoDate")}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--app-header-h)+1rem)]">
          <nav
            aria-labelledby="toc-title"
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5"
          >
            <h2 id="toc-title" className="text-panel text-ink lg:text-panel-lg">
              {t("onThisPage")}
            </h2>
            <ul className="flex flex-col gap-1.5">
              {[...guide.sections.map((section) => section.id), "sources" as const].map((id) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className={cn("rounded-xs text-body text-muted hover:text-primary", focusRing)}
                  >
                    {id === "sources" ? t("sourcesTitle") : t(`sections.${id}`)}
                  </a>
                </li>
              ))}
            </ul>
            <a
              href={guide.officialStartUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ size: "lg" })}
            >
              {t("startCta")}
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          </nav>
          <div className="flex items-start gap-2 rounded-xl bg-warning-soft p-4 text-label text-warning-ink">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>{t("disclaimer")}</p>
          </div>
          <p className="text-caption text-muted">
            {t("askAiHint", { country: guide.countryName[locale] })}
          </p>
        </aside>
      </div>
    </main>
  );
}
