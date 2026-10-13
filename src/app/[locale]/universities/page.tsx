import { Suspense } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ResultsContent } from "@/components/results/ResultsContent";
import { ResultsSkeleton } from "@/components/states/skeletons";
import { readFilters } from "@/lib/filters";
import { routing } from "@/i18n/routing";

export default async function ResultsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/universities">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  const t = await getTranslations("Results");
  const filters = readFilters(await searchParams);

  return (
    <main id="top" className="flex flex-col">
      <section className="mx-auto w-full max-w-[1312px] px-4 pt-10 sm:px-6">
        <h1 className="text-display text-ink lg:text-display-lg">{t("title")}</h1>
      </section>

      <Suspense fallback={<ResultsSkeleton />}>
        <ResultsContent locale={locale} filters={filters} />
      </Suspense>
    </main>
  );
}
