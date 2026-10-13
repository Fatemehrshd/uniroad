import { Suspense } from "react";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { NotFoundState } from "@/components/states/NotFoundState";
import { UniversitySkeleton } from "@/components/states/skeletons";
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
 * The database read sits inside Suspense, which is what lets `cacheComponents`
 * prerender the shell and stream the profile at request time.
 *
 * An unknown slug renders the shared 404 screen **as markup** rather than through
 * `notFound()`: a thrown `notFound()` in a partially prerendered route only reaches the
 * browser through the client payload, so the screen needed JavaScript to appear.
 *
 * Known limitation, measured rather than assumed: that response still carries status
 * `200`, because a partially prerendered route flushes its shell before the profile is
 * read and the status can no longer change — verified with the read inside Suspense and
 * with the read awaited before rendering (`export const dynamic = "force-dynamic"` is
 * rejected by `cacheComponents`). The screen therefore ships `<meta name="robots"
 * content="noindex">`. Truly unmatched URLs (`/en/nope`, handled by `[...rest]`) answer a
 * hard `404`; turning this soft 404 into a hard one belongs to phase 5 (SEO), and the
 * phase-1 criterion only asks for the screen.
 */
export default async function UniversityPage({
  params,
  searchParams,
}: PageProps<"/[locale]/universities/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);

  const query = await searchParams;
  const tab = readTab(query.tab);
  const audience: Audience = query.audience === "domestic" ? "domestic" : "international";

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-8 sm:px-6">
      <Suspense fallback={<UniversitySkeleton />}>
        <UniversityContent
          slug={slug}
          locale={locale}
          tab={tab}
          audience={audience}
        />
      </Suspense>
    </main>
  );
}

async function UniversityContent({
  slug,
  locale,
  tab,
  audience,
}: {
  slug: string;
  locale: string;
  tab: UniversityTab;
  audience: Audience;
}) {
  const university = await getUniversityDetail(slug, locale as "en" | "fa");
  if (!university) return <NotFoundState />;

  const typedLocale = locale as "en" | "fa";

  return (
    <>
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

        <div className="lg:sticky lg:top-4">
          <NextStepsCard university={university} locale={typedLocale} />
        </div>
      </div>
    </>
  );
}
