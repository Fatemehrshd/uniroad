import { durationInYears, formatAmount, formatDate, formatNumber } from "@/lib/format";
import type { CostPeriod, DegreeLevel, Locale, Trust, UniversityDetail } from "@/lib/schemas";

/* ------------------------------------------------------------------ *
 * The compare table's seven rows, built from one university's detail response.
 *
 * The design draws one column per university and the same rows under each:
 * `Program · Degree / duration · Language · Annual tuition · Deadline · IELTS overall · Application fee`.
 *
 * Each row is a **fact with a page behind it**, so each row carries its own `sourceUrl` (and its
 * record's `trust`, where the record has one) — the same promise the `Source ↗ · Last verified` line
 * makes everywhere else. A row whose value we do not hold is `value: null` and renders as empty, never
 * filled with a plausible number.
 *
 * The compare page reads the same `GET /api/universities/{slug}` response the university page reads,
 * so the same fact cannot show two different figures in two places.
 *
 * Pure and label-driven (like `buildFilterChips`), so it is unit-tested without a browser.
 * ------------------------------------------------------------------ */

export const COMPARE_ROW_KEYS = [
  "program",
  "degreeDuration",
  "language",
  "tuition",
  "deadline",
  "ielts",
  "applicationFee",
] as const;
export type CompareRowKey = (typeof COMPARE_ROW_KEYS)[number];

export type CompareRow = {
  key: CompareRowKey;
  /** The row's title, already resolved for the locale (the IELTS row's depends on the test's name). */
  title: string;
  /** The value, already formatted for the locale; `null` = we do not hold it. */
  value: string | null;
  /** The page the value was read from, when we know one. */
  sourceUrl: string | null;
  /** The record's own trust object, when the record carries one (a deadline row does not). */
  trust: Trust | null;
};

/** Everything the rows need from the translation catalogues, passed in so this stays pure. */
export type CompareLabels = {
  program: string;
  degreeDuration: string;
  language: string;
  tuition: string;
  deadline: string;
  applicationFee: string;
  /** `IELTS overall` / `English test overall` when no named test was stored. */
  testOverall: (test: string | null) => string;
  degree: (level: DegreeLevel) => string;
  duration: (years: number) => string;
  months: (months: number) => string;
  languageName: (code: string) => string;
  period: (period: CostPeriod) => string;
  /** ` · ` between parts of one value. */
  join: string;
};

export function buildCompareRows(
  detail: UniversityDetail,
  locale: Locale,
  labels: CompareLabels,
): CompareRow[] {
  const program = detail.featuredProgram;

  // The full programme row carries the `trust` the card shape does not; when the featured programme is
  // not among them (it always is), the university's own trust is the honest fallback.
  const full = program ? (detail.programs.find((item) => item.id === program.id) ?? null) : null;
  const programTrust = program ? (full?.trust ?? detail.trust) : null;
  const programSource = program?.sourceUrl ?? null;

  const years = durationInYears(program?.durationMonths ?? null);
  const durationText =
    program?.durationMonths === null || program?.durationMonths === undefined
      ? null
      : years !== null
        ? labels.duration(years)
        : labels.months(program.durationMonths);
  const degreeText = program ? labels.degree(program.degreeLevel) : null;

  const tuition = program?.tuition ?? null;

  // The deadline chip on a card carries no trust object, only the page it was read from — so the row
  // gets the source link and no "last verified" line, rather than a verified state we do not hold.
  const deadline = detail.nextDeadline;

  const test = detail.admission.international.find(
    (item) => item.languageTest !== null && item.minLanguageScore !== null,
  );
  const fee = detail.costs.find((cost) => cost.category === "application_fee");

  return [
    {
      key: "program",
      title: labels.program,
      value: program?.name ?? null,
      sourceUrl: programSource,
      trust: programTrust,
    },
    {
      key: "degreeDuration",
      title: labels.degreeDuration,
      value: [degreeText, durationText].filter((part) => part !== null).join(labels.join) || null,
      sourceUrl: programSource,
      trust: programTrust,
    },
    {
      key: "language",
      title: labels.language,
      value: (program?.languages ?? []).map(labels.languageName).join(labels.join) || null,
      sourceUrl: programSource,
      trust: programTrust,
    },
    {
      key: "tuition",
      title: labels.tuition,
      value: tuition
        ? `${formatAmount(tuition.amount, tuition.currency, locale)} ${labels.period(tuition.period)}`
        : null,
      sourceUrl: programSource,
      trust: programTrust,
    },
    {
      key: "deadline",
      title: labels.deadline,
      value: deadline?.closesOn ? formatDate(deadline.closesOn, locale) : null,
      sourceUrl: deadline?.sourceUrl ?? null,
      trust: null,
    },
    {
      key: "ielts",
      title: labels.testOverall(test?.languageTest ?? null),
      value: test ? formatNumber(test.minLanguageScore as number, locale) : null,
      sourceUrl: test?.trust.sourceUrl ?? null,
      trust: test?.trust ?? null,
    },
    {
      key: "applicationFee",
      title: labels.applicationFee,
      value:
        fee && fee.amount !== null && fee.currency !== null
          ? formatAmount(fee.amount, fee.currency, locale)
          : null,
      sourceUrl: fee?.trust.sourceUrl ?? null,
      trust: fee?.trust ?? null,
    },
  ];
}
