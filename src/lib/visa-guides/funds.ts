import type { VisaFunds } from "@/lib/schemas/visa-guide";

/** The largest family size the calculator offers; past the table it grows by a fixed step anyway. */
export const MAX_FAMILY_SIZE = 10;

/**
 * Living costs the government asks a student to show for one year, for a family of `familySize`
 * people including the student. Read from the official table, then the per-person step past its end.
 */
export function livingCostFor(funds: VisaFunds, familySize: number): number {
  const size = Math.max(1, Math.floor(familySize));
  const table = funds.livingCostByFamilySize;
  if (size <= table.length) return table[size - 1] ?? 0;
  const last = table[table.length - 1] ?? 0;
  return last + (size - table.length) * funds.extraPerAdditionalMember;
}

/**
 * The total to show for the first year: living costs plus one year of tuition. Tuition that is not a
 * finite non-negative number counts as zero, so a half-typed field never shows `NaN`.
 */
export function totalToShow(funds: VisaFunds, familySize: number, tuitionPerYear: number): number {
  const tuition = Number.isFinite(tuitionPerYear) && tuitionPerYear > 0 ? tuitionPerYear : 0;
  return livingCostFor(funds, familySize) + tuition;
}

/**
 * A yearly international tuition figure from the university's own records in the guide's currency,
 * to start the calculator from. Sample rows are never used; `null` when there is no such figure.
 */
export function yearlyTuitionFrom(
  costs: { category: string; audience: string | null; amount: number | null; currency: string | null; period: string | null; trust: { isSample: boolean } }[],
  currency: string,
): number | null {
  const row = costs.find(
    (cost) =>
      cost.category === "tuition" &&
      cost.audience !== "domestic" &&
      cost.period === "year" &&
      cost.currency === currency &&
      cost.amount !== null &&
      !cost.trust.isSample,
  );
  return row?.amount ?? null;
}
