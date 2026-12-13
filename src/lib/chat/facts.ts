/**
 * The university's own structured record, written out as one extra "page" for the assistant.
 *
 * Retrieval only finds text in `doc_chunks`, and that table is empty until `npm run db:embed` has run
 * for the university — which, on a free embedding tier, can take hours for the whole corpus. Until
 * then every question was answered "I don't know", even "Which master's programmes are there?" on a
 * page that lists them. The same rows the detail page shows (programmes, costs, admission rules,
 * deadlines, rankings) are already in Postgres, verified or sourced, so they are given to the model as
 * a page of their own. The grounding rules do not change: the model may still only answer from what
 * it is shown, and this page is something it is shown.
 *
 * Sample rows (`isSample`) are left out: they are placeholders, and the assistant must never state one.
 */

import type { UniversityDetail } from "@/lib/schemas";
import { getUniversityDetail } from "@/lib/db/queries";
import { getVisaGuideByCountry } from "@/lib/visa-guides";
import { isVisaQuestion, visaGuideChunk } from "@/lib/visa-guides/chat";
import type { RetrievedChunk } from "./retrieve";

/** The most programmes written into the page, so a large university cannot flood the prompt. */
export const FACTS_MAX_PROGRAMS = 60;

const LEVEL: Record<string, string> = { bachelor: "Bachelor", master: "Master", phd: "PhD" };
const PERIOD: Record<string, string> = {
  year: "per year",
  semester: "per semester",
  month: "per month",
  one_time: "one-time",
};

function money(amount: number | null, currency: string | null, period: string | null): string | null {
  if (amount === null || currency === null) return null;
  return [String(amount), currency, period ? PERIOD[period] ?? period : null].filter(Boolean).join(" ");
}

/**
 * The page's text. Even a university with no programmes imported yet has a city, a founding year and
 * an official website worth answering from.
 *
 * Pure, so what the model is shown can be tested without a database.
 */
export function formatUniversityFacts(detail: UniversityDetail): string {
  const lines: string[] = [];
  const about = [
    `Name: ${detail.name}`,
    `Country: ${detail.country.name}`,
    detail.city ? `City: ${detail.city}` : null,
    detail.institutionType ? `Type: ${detail.institutionType}` : null,
    detail.foundedYear ? `Founded: ${detail.foundedYear}` : null,
    detail.studentCount ? `Students: ${detail.studentCount}` : null,
    `Official website: ${detail.websiteUrl}`,
  ].filter((line): line is string => line !== null);
  lines.push(...about);
  if (detail.description) lines.push("", `About: ${detail.description.slice(0, 1200)}`);

  const programs = detail.programs.filter((program) => !program.trust.isSample);
  if (programs.length > 0) {
    lines.push("", `Programmes (${programs.length}${programs.length > FACTS_MAX_PROGRAMS ? `, first ${FACTS_MAX_PROGRAMS} listed` : ""}):`);
    for (const program of programs.slice(0, FACTS_MAX_PROGRAMS)) {
      const parts = [
        LEVEL[program.degreeLevel] ?? program.degreeLevel,
        program.fieldName,
        program.durationMonths ? `${program.durationMonths} months` : null,
        program.languages.length > 0 ? `taught in ${program.languages.join("/")}` : null,
        program.tuition
          ? `tuition ${money(program.tuition.amount, program.tuition.currency, program.tuition.period)}`
          : null,
        program.officialUrl,
      ].filter(Boolean);
      lines.push(`- ${program.name} (${parts.join("; ")})`);
    }
  }

  const costs = detail.costs.filter((cost) => !cost.trust.isSample);
  if (costs.length > 0) {
    lines.push("", "Costs:");
    for (const cost of costs) {
      const value = money(cost.amount, cost.currency, cost.period) ?? "amount not published";
      const who = cost.audience ? ` (${cost.audience} students)` : "";
      lines.push(`- ${cost.label}${who}: ${value}${cost.notes ? ` — ${cost.notes}` : ""}`);
    }
  }

  const admission = [...detail.admission.international, ...detail.admission.domestic].filter(
    (rule) => !rule.trust.isSample,
  );
  if (admission.length > 0) {
    lines.push("", "Admission requirements:");
    for (const rule of admission) {
      const extras = [
        `${rule.audience} students`,
        rule.degreeLevel ? LEVEL[rule.degreeLevel] : null,
        rule.languageTest && rule.minLanguageScore !== null
          ? `${rule.languageTest} ${rule.minLanguageScore}`
          : null,
        rule.minGpa !== null ? `minimum GPA ${rule.minGpa}` : null,
        rule.isRequired ? "required" : "optional",
      ].filter(Boolean);
      lines.push(`- ${rule.title} (${extras.join("; ")}): ${rule.description.slice(0, 400)}`);
    }
  }

  const deadlines = detail.deadlines.filter((deadline) => !deadline.isSample);
  if (deadlines.length > 0) {
    lines.push("", "Application deadlines:");
    for (const deadline of deadlines) {
      lines.push(
        `- ${deadline.termLabel} (${deadline.audience} students): ${deadline.closesOn ?? "date not published"} — ${deadline.sourceUrl}`,
      );
    }
  }

  if (detail.rankings.length > 0) {
    lines.push("", "Rankings:");
    for (const ranking of detail.rankings) {
      lines.push(`- ${ranking.sourceName} ${ranking.year}: #${ranking.rank}`);
    }
  }

  return lines.join("\n");
}

/** The facts page as a chunk the prompt and the sources list already know how to use. */
export function factsChunk(detail: UniversityDetail): RetrievedChunk {
  const content = formatUniversityFacts(detail);
  return {
    sourceId: `facts:${detail.id}`,
    url: detail.websiteUrl,
    title: `${detail.name} — key facts (programmes, costs, admission, deadlines)`,
    docType: "official_page",
    chunkIndex: 0,
    content,
    // Not a search result: it is always relevant to a question about this university.
    similarity: 1,
  };
}

/** Loads the university's record and returns its facts page, or `null` if there is none. */
export async function loadUniversityFacts(slug: string): Promise<RetrievedChunk | null> {
  const detail = await getUniversityDetail(slug, "en");
  return detail ? factsChunk(detail) : null;
}

/**
 * The university's facts page plus, for a visa question, its country's visa guide (see
 * `lib/visa-guides/chat.ts`). One database read serves both, since the guide is chosen by the
 * university's country.
 */
export async function loadUniversityPages(
  slug: string,
  question: string,
): Promise<{ facts: RetrievedChunk | null; visaGuide: RetrievedChunk | null }> {
  const detail = await getUniversityDetail(slug, "en");
  if (!detail) return { facts: null, visaGuide: null };
  const guide = isVisaQuestion(question) ? getVisaGuideByCountry(detail.country.code) : null;
  return { facts: factsChunk(detail), visaGuide: guide ? visaGuideChunk(guide) : null };
}
