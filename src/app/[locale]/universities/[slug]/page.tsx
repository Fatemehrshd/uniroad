import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  NextStepsCard,
  ProgramSpotlight,
  TopicCard,
  UNIVERSITY_TABS,
  UniversityHero,
  type UniversityTab,
} from "@/components/universities/UniversityPage";
import {
  AdmissionTab,
  AskAiTab,
  CostsTab,
  InsuranceTab,
  OverviewTab,
  ProgramsTab,
} from "@/components/universities/tabs";
import { routing } from "@/i18n/routing";
import { getUniversityDetail } from "@/lib/db/queries";
import type { Audience } from "@/lib/schemas";

function readTab(value: string | string[] | undefined): UniversityTab {
  const candidate = Array.isArray(value) ? value[0] : value;
  return UNIVERSITY_TABS.find((tab) => tab === candidate) ?? "overview";
}

/**
 * The university page. Tabs are a query parameter (`?tab=…`) rather than separate
 * routes: one long page in the design, shareable links and a working Back button.
 *
 * `connection()` opts this route into request-time rendering while `loading.tsx` handles the
 * streaming skeleton, so an unknown slug triggers a genuine HTTP 404 via `notFound()`.
 */
export default async function UniversityPage({
  params,
  searchParams,
}: PageProps<"/[locale]/universities/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  await connection();

  const query = await searchParams;
  const tab = readTab(query.tab);
  const audience: Audience = query.audience === "domestic" ? "domestic" : "international";
  const typedLocale = locale as "en" | "fa";

  const university = await getUniversityDetail(slug, typedLocale);
  if (!university) notFound();

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-8 sm:px-6">
      <UniversityHero university={university} locale={typedLocale} tab={tab} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6">
          {tab === "overview" && (
            <>
              <OverviewTab university={university} locale={typedLocale} />
              <ProgramSpotlight university={university} locale={typedLocale} />
              <TopicCard university={university} locale={typedLocale} />
            </>
          )}
          {tab === "programs" && (
            <ProgramsTab university={university} locale={typedLocale} />
          )}
          {tab === "admission" && (
            <AdmissionTab
              university={university}
              locale={typedLocale}
              audience={audience}
            />
          )}
          {tab === "costs" && <CostsTab university={university} locale={typedLocale} />}
          {tab === "insurance" && (
            <InsuranceTab university={university} locale={typedLocale} />
          )}
          {tab === "ask-ai" && <AskAiTab university={university} />}
        </div>

        <div className="lg:sticky lg:top-[calc(var(--app-header-h)+1rem)]">
          <NextStepsCard university={university} locale={typedLocale} />
        </div>
      </div>
    </main>
  );
}
