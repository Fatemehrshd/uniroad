import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { SourceLink } from "@/components/trust/SourceLink";
import { TrustLine } from "@/components/trust/TrustLine";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatAmount, formatDateLong, formatTermLabel } from "@/lib/format";
import type { Audience, CostItem, Locale, UniversityDetail } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const COST_CATEGORY_KEYS = {
  tuition: "costs.tuition",
  living: "costs.living",
  insurance: "costs.insurance",
  application_fee: "costs.applicationFee",
  other: "costs.other",
} as const;

const COST_PERIOD_KEYS = {
  year: "costs.perYear",
  semester: "costs.perSemester",
  month: "costs.perMonth",
  one_time: "costs.oneTime",
} as const;

/** The label of the Domestic / International toggle, used by the toggle and by each deadline row. */
function audienceKey(audience: Audience): "admission.domestic" | "admission.international" {
  return audience === "domestic" ? "admission.domestic" : "admission.international";
}

/* ------------------------------------------------------------------ *
 * Overview
 * ------------------------------------------------------------------ */

export async function OverviewTab({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");

  return (
    <section className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <h2 className="text-h3 text-ink lg:text-h2-lg">{t("overviewTitle")}</h2>
      <p className="max-w-prose text-body text-muted">
        {university.description ?? university.summary}
      </p>
      <ul className="flex flex-wrap gap-2">
        {university.fields.map((field) => (
          <li key={field.slug}>
            <Badge variant="outline">{field.name}</Badge>
          </li>
        ))}
      </ul>
      <TrustLine trust={university.trust} locale={locale} />
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * Programs
 * ------------------------------------------------------------------ */

export async function ProgramsTab({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");
  const tDegrees = await getTranslations("Filters.degreeLevels");
  const tFilters = await getTranslations("Filters");

  if (university.programs.length === 0) {
    return (
      <section className="rounded-xl border border-border bg-surface p-6">
        <h2 className="text-h3 text-ink">{t("programs.title")}</h2>
        <p className="mt-2 text-body text-muted">{t("programs.empty")}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-h3 text-ink lg:text-h2-lg">{t("programs.title")}</h2>
      <ul className="flex flex-col gap-4">
        {university.programs.map((program) => (
          <li
            key={program.id}
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5"
          >
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-body-lg font-medium text-ink">{program.name}</h3>
              <Badge>{tDegrees(program.degreeLevel)}</Badge>
            </div>
            <ul className="flex flex-wrap gap-x-8 gap-y-2 text-body text-muted">
              {program.durationMonths !== null && (
                <li>
                  <bdi>{t("programs.duration", { months: program.durationMonths })}</bdi>
                </li>
              )}
              {/* Only when the official list states one: an empty list means we did not read a
                  language of instruction, and the page must not answer that with "English". */}
              {program.languages.length > 0 && (
                <li>
                  <bdi>
                    {t("programs.taughtIn", {
                      languages: program.languages
                        .map((code) =>
                          code === "de"
                            ? tFilters("languages.de")
                            : code === "nl"
                              ? tFilters("languages.nl")
                              : tFilters("languages.en"),
                        )
                        .join(" / "),
                    })}
                  </bdi>
                </li>
              )}
              {program.tuition && (
                <li className="font-semibold text-ink">
                  <bdi dir="ltr">
                    {formatAmount(program.tuition.amount, program.tuition.currency, locale)}{" "}
                    {t(COST_PERIOD_KEYS[program.tuition.period])}
                  </bdi>
                </li>
              )}
            </ul>
            {/* A figure the university publishes for the level rather than for this programme is
                labelled as such: presenting it as this programme's own price would be a claim the
                university did not make. */}
            {program.tuition && program.tuitionScope === "university" && (
              <p className="text-caption text-muted">{t("programs.tuitionUniversityWide")}</p>
            )}
            {program.description && (
              <p className="text-body text-muted">{program.description}</p>
            )}
            <a
              href={program.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1.5 text-label text-primary hover:underline"
            >
              {t("programs.officialPage")}
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
            <TrustLine trust={program.trust} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * Admission
 * ------------------------------------------------------------------ */

export async function AdmissionTab({
  university,
  locale,
  audience,
}: {
  university: UniversityDetail;
  locale: Locale;
  audience: Audience;
}) {
  const t = await getTranslations("University");
  const tCommon = await getTranslations("Common");
  const tDegrees = await getTranslations("Filters.degreeLevels");

  const requirements = university.admission[audience];
  const applicationFee = university.costs.find(
    (cost) => cost.category === "application_fee",
  );
  const deadlines = university.deadlines.filter((item) => item.audience === audience);
  const otherDeadlines = university.deadlines.filter((item) => item.audience !== audience);
  const shownDeadlines = deadlines.length > 0 ? deadlines : otherDeadlines;
  const documents = ["degree", "language", "cv", "references", "passport"] as const;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h2 className="text-h2 text-ink lg:text-h2-lg">{t("admission.title")}</h2>
        <p className="text-body text-muted">{t("admission.lead")}</p>
        <ul className="mt-1 inline-flex w-fit items-center gap-1 rounded-pill bg-surface-muted p-1">
          {(["domestic", "international"] as Audience[]).map((value) => (
            <li key={value}>
              <a
                href={`?tab=admission&audience=${value}`}
                aria-current={value === audience ? "page" : undefined}
                className={cn(
                  "inline-block rounded-pill px-3 py-1.5 text-body transition-colors",
                  value === audience
                    ? "bg-surface text-primary"
                    : "text-muted hover:text-ink",
                )}
              >
                {t(audienceKey(value))}
              </a>
            </li>
          ))}
        </ul>
      </header>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5">
        <h3 className="text-panel text-ink lg:text-panel-lg">{t("admission.academic")}</h3>
        {requirements.length === 0 ? (
          <p className="text-body text-muted">{t("admission.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {requirements.map((requirement) => (
              <li key={requirement.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-body text-ink">{requirement.title}</h4>
                  {requirement.degreeLevel && (
                    <Badge variant="outline">{tDegrees(requirement.degreeLevel)}</Badge>
                  )}
                  <Badge variant={requirement.isRequired ? "chip" : "outline"}>
                    {t(
                      requirement.isRequired
                        ? "admission.required"
                        : "admission.recommended",
                    )}
                  </Badge>
                  {requirement.languageTest && requirement.minLanguageScore !== null && (
                    <span className="text-label text-muted">
                      <bdi dir="ltr">
                        {requirement.languageTest} {requirement.minLanguageScore}
                      </bdi>
                    </span>
                  )}
                </div>
                <p className="text-body text-muted">{requirement.description}</p>
                {requirement.minGpa !== null && (
                  <p className="text-label text-muted">
                    {t("admission.gpa", { value: requirement.minGpa })}
                  </p>
                )}
                <TrustLine trust={requirement.trust} locale={locale} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5">
        <h3 className="text-panel text-ink lg:text-panel-lg">{t("admission.fees")}</h3>
        {applicationFee && (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
            <p className="text-body text-muted">{t("costs.applicationFee")}</p>
            <p className="text-h3 text-ink">
              {applicationFee.amount !== null && applicationFee.currency
                ? formatAmount(applicationFee.amount, applicationFee.currency, locale)
                : t("costs.notPublished")}
            </p>
          </div>
        )}
        <ul className="flex flex-col gap-3">
          {shownDeadlines.map((deadline) => (
            <li
              key={`${deadline.audience}-${deadline.termLabel}`}
              className="flex flex-col gap-1"
            >
              {/**
                * `termLabel` is a single free-text column written in English (the row's own language
                * has no second column), so it must never be printed on its own: that is what put
                * "Fall 2027 · international" on the Persian page. The audience comes from the
                * `audience` column instead, and the term appears as the program-start line below.
                */}
              <p className="text-label text-warning-ink">
                {t("admission.deadlineLabel", { audience: t(audienceKey(deadline.audience)) })}
                {deadline.isSample && ` · ${tCommon("sample")}`}
              </p>
              {deadline.closesOn && (
                <p className="text-h3 text-warning-ink">
                  <bdi>{formatDateLong(deadline.closesOn, locale)}</bdi>
                </p>
              )}
              <p className="text-caption text-warning-ink">{t("admission.deadlineWarning")}</p>
              <p className="text-label text-muted">
                {t("admission.programStart", {
                  term: formatTermLabel(deadline.termLabel, locale),
                })}
              </p>
              {/* The date is a collected fact, so its page travels with it. */}
              <SourceLink href={deadline.sourceUrl} />
            </li>
          ))}
        </ul>
        {applicationFee && <TrustLine trust={applicationFee.trust} locale={locale} />}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <h3 className="text-panel text-ink lg:text-panel-lg">{t("admission.documents")}</h3>
        <ul className="flex flex-col gap-2">
          {documents.map((document) => (
            <li key={document} className="flex items-start gap-2 text-body text-ink">
              <span aria-hidden="true" className="text-muted">
                —
              </span>
              {t(`admission.documentsList.${document}`)}
            </li>
          ))}
        </ul>
        <p className="text-caption text-muted">{t("admission.documentsNote")}</p>
        <p className="text-body-sm text-muted">{t("admission.eligibilityNote")}</p>
        <TrustLine trust={university.trust} locale={locale} />
        <a
          href={university.programs[0]?.officialUrl ?? university.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ size: "lg" }), "w-fit")}
        >
          {t("admission.officialRequirements")}
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Costs and insurance share one row renderer
 * ------------------------------------------------------------------ */

async function CostList({
  costs,
  locale,
  emptyLabel,
}: {
  costs: CostItem[];
  locale: Locale;
  emptyLabel: string;
}) {
  const t = await getTranslations("University");

  if (costs.length === 0) {
    return <p className="text-body text-muted">{emptyLabel}</p>;
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {costs.map((cost) => (
        <li key={cost.id} className="flex flex-col gap-2 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-body text-ink">{cost.label}</p>
              <Badge variant="outline">{t(COST_CATEGORY_KEYS[cost.category])}</Badge>
              {cost.audience && (
                <span className="text-caption text-muted">
                  {t(
                    cost.audience === "domestic"
                      ? "admission.domestic"
                      : "admission.international",
                  )}
                </span>
              )}
            </div>
            <p className="text-body-sm font-semibold text-ink">
              {cost.amount !== null && cost.currency ? (
                <bdi dir="ltr">
                  {formatAmount(cost.amount, cost.currency, locale)}
                  {cost.period && ` ${t(COST_PERIOD_KEYS[cost.period])}`}
                </bdi>
              ) : (
                t("costs.notPublished")
              )}
            </p>
          </div>
          {cost.notes && <p className="text-label text-muted">{cost.notes}</p>}
          <TrustLine trust={cost.trust} locale={locale} />
        </li>
      ))}
    </ul>
  );
}

export async function CostsTab({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");
  const costs = university.costs.filter((cost) => cost.category !== "insurance");

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <h2 className="text-h2 text-ink lg:text-h2-lg">{t("costs.title")}</h2>
      <CostList costs={costs} locale={locale} emptyLabel={t("costs.empty")} />
    </section>
  );
}

export async function InsuranceTab({
  university,
  locale,
}: {
  university: UniversityDetail;
  locale: Locale;
}) {
  const t = await getTranslations("University");
  const costs = university.costs.filter((cost) => cost.category === "insurance");

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <h2 className="text-h2 text-ink lg:text-h2-lg">{t("insurance.title")}</h2>
      <p className="max-w-prose text-body text-muted">{t("insurance.intro")}</p>
      <CostList costs={costs} locale={locale} emptyLabel={t("insurance.empty")} />
      <p className="text-caption text-muted">{t("insurance.document")}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * Ask AI — layout now, assistant in phase 3
 * ------------------------------------------------------------------ */

export async function AskAiTab({ university }: { university: UniversityDetail }) {
  const t = await getTranslations("University.askAi");

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-panel text-ink lg:text-panel-lg">{t("title")}</h2>
        <p className="text-label text-muted">{t("about", { name: university.name })}</p>
      </div>
      <p className="max-w-prose text-body text-ink">{t("body")}</p>
      <p className="rounded-lg bg-surface-muted p-4 text-caption text-muted">
        {t("disclaimer")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-muted">{t("tryAsking")}</span>
        <span className="rounded-pill bg-primary-soft px-3 py-1.5 text-label text-primary">
          {t("questionDocuments")}
        </span>
        <span className="rounded-pill bg-primary-soft px-3 py-1.5 text-label text-primary">
          {t("questionDeadline")}
        </span>
      </div>
      <a
        href={university.websiteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex w-fit items-center gap-1.5 text-label text-primary hover:underline"
      >
        {university.websiteUrl}
        <ExternalLink aria-hidden="true" className="size-3.5" />
      </a>
    </section>
  );
}
