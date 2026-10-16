import { ArrowRight, Bookmark, Scale } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { TrustLine } from "@/components/trust/TrustLine";
import { buttonVariants } from "@/components/ui/button";
import { formatPlainNumber } from "@/lib/format";
import { TabList, type TabItem } from "@/components/ui/tabs";
import { Link } from "@/i18n/navigation";
import type { Locale, UniversityDetail } from "@/lib/schemas";

export const UNIVERSITY_TABS = [
  "overview",
  "programs",
  "admission",
  "costs",
  "insurance",
  "ask-ai",
] as const;
export type UniversityTab = (typeof UNIVERSITY_TABS)[number];

const TAB_LABEL_KEYS = {
  overview: "tabs.overview",
  programs: "tabs.programs",
  admission: "tabs.admission",
  costs: "tabs.costs",
  insurance: "tabs.insurance",
  "ask-ai": "tabs.askAi",
} as const;

/** Breadcrumb, hero photo with its credit line, the name, the fact strip and the tabs. */
export async function UniversityHero({
  university,
  locale,
  tab,
}: {
  university: UniversityDetail;
  locale: Locale;
  tab: UniversityTab;
}) {
  const t = await getTranslations("University");

  const host = new URL(university.websiteUrl).hostname.replace(/^www\./, "");
  const institutionType =
    university.institutionType === "public" || university.institutionType === "private"
      ? t(`institutionType.${university.institutionType}`)
      : university.institutionType;

  // Each fact is a value and, where it has one, the page it was read from: the ranking comes from a
  // ranking table rather than the university's site, so it is the one strip item with its own link.
  const facts: { text: string; href?: string }[] = [];
  if (university.foundedYear !== null) {
    facts.push({ text: t("facts.founded", { year: formatPlainNumber(university.foundedYear, locale) }) });
  }
  if (university.studentCount !== null) {
    facts.push({ text: t("facts.students", { count: university.studentCount }) });
  }
  if (university.bestRanking) {
    facts.push({
      text: t("facts.qsRank", {
        rank: formatPlainNumber(university.bestRanking.rank, locale),
        year: formatPlainNumber(university.bestRanking.year, locale),
      }),
      href: university.bestRanking.sourceUrl,
    });
  }
  facts.push({ text: t("facts.website", { host }), href: university.websiteUrl });

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-2 text-label text-muted">
          <li>
            <Link
              href="/"
              className="rounded-xs hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {t("breadcrumbHome")}
            </Link>
          </li>
          <li aria-hidden="true" className="text-border-primary">
            /
          </li>
          <li>{university.country.name}</li>
          <li aria-hidden="true" className="text-border-primary">
            /
          </li>
          <li className="text-ink">{university.name}</li>
        </ol>
      </nav>

      <div className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          {university.image ? (
            <Image
              src={university.image.url}
              alt={university.image.alt}
              width={university.image.width}
              height={university.image.height}
              sizes="(min-width: 1024px) 1312px, 100vw"
              priority
              className="h-56 w-full object-cover sm:h-72"
            />
          ) : (
            <div className="h-56 w-full bg-surface-muted sm:h-72" aria-hidden="true" />
          )}
        </div>
        {university.image && (
          <p className="text-caption text-muted">
            {t("photoCredit", {
              credit: `${university.image.credit.author} · ${university.image.credit.license}`,
            })}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-title text-ink lg:text-title-lg">{university.name}</h1>
          <p className="text-body text-muted">
            {university.city && (
              <bdi>
                {university.city}
                {locale === "fa" ? "، " : ", "}
                {university.country.name}
              </bdi>
            )}
            {institutionType && ` · ${institutionType}`}
          </p>
        </div>
        {/* Save / Add to compare stay inert (phase-4 features), exactly as drawn — and they *say* so:
            they look like buttons, so a reader using a screen reader is told they do nothing rather
            than finding a control that cannot be reached or activated. */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-disabled="true"
            title={t("comingLater")}
            className="inline-flex cursor-default items-center gap-1.5 rounded-md border border-border px-3 py-2 text-label text-primary"
          >
            <Bookmark aria-hidden="true" className="size-3.5" />
            {t("saved")}
          </span>
          <span
            aria-disabled="true"
            title={t("comingLater")}
            className="inline-flex cursor-default items-center gap-1.5 rounded-md border border-border px-3 py-2 text-label text-primary"
          >
            <Scale aria-hidden="true" className="size-3.5" />
            {t("addToCompare")}
          </span>
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-8 gap-y-3 border-y border-border py-4 text-body-lg text-ink">
        {facts.map((fact) => (
          <li key={fact.text}>
            {fact.href ? (
              <a
                href={fact.href}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xs underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <bdi>{fact.text}</bdi>
              </a>
            ) : (
              <bdi>{fact.text}</bdi>
            )}
          </li>
        ))}
      </ul>

      <TrustLine trust={university.trust} locale={locale} />

      <TabList
        label={t("tabs.label")}
        className="border-y border-border py-1"
        items={UNIVERSITY_TABS.map<TabItem>((value) => ({
          value,
          label: t(TAB_LABEL_KEYS[value]),
          href: `?tab=${value}`,
          active: value === tab,
        }))}
      />
    </div>
  );
}

/** The sticky "Your next steps" card beside the tab content. */
export async function NextStepsCard({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");

  const steps = ["eligibility", "tuition", "documents"] as const;

  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5">
      <h2 className="text-panel text-ink lg:text-panel-lg">{t("nextSteps.title")}</h2>
      <ul className="flex flex-col gap-2">
        {steps.map((step) => (
          <li key={step} className="flex items-start gap-2 text-body text-ink">
            <span aria-hidden="true" className="text-muted">
              —
            </span>
            {t(`nextSteps.${step}`)}
          </li>
        ))}
      </ul>
      <a href="?tab=admission" className={buttonVariants({ size: "lg" })}>
        {t("nextSteps.viewAdmission")}
      </a>
      <a href="?tab=ask-ai" className={buttonVariants({ variant: "outline", size: "lg" })}>
        {t("nextSteps.askAi", { name: university.name })}
        <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
      </a>
      <TrustLine trust={university.trust} locale={locale} />
    </aside>
  );
}

/** The "Program spotlight" panel on the overview tab. */
export async function ProgramSpotlight({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");
  const program = university.featuredProgram;
  if (!program) return null;

  const full = university.programs.find((item) => item.id === program.id);

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
      <h2 className="text-panel text-ink lg:text-panel-lg">{t("programSpotlight")}</h2>
      <p className="text-body-lg font-medium text-ink">{program.name}</p>
      <p className="text-body text-muted">{full?.description ?? university.summary}</p>
      <a href="?tab=programs" className="w-fit text-label text-primary hover:underline">
        {t("explorePrograms")}
      </a>
      <TrustLine trust={full?.trust ?? university.trust} locale={locale} />
    </section>
  );
}

/** The "Life in <city>" topic card on the overview tab. */
export async function TopicCard({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");
  const city = university.city ?? university.country.name;

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
      <h2 className="text-panel text-ink lg:text-panel-lg">{t("lifeIn", { city })}</h2>
      <p className="text-body text-muted">{t("lifeInBody")}</p>
      <TrustLine trust={university.trust} locale={locale} />
    </section>
  );
}
