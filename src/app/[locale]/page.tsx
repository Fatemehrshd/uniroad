import { Suspense } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { HomeContent } from "@/components/home/HomeContent";
import { HomeSkeleton } from "@/components/states/skeletons";
import { routing } from "@/i18n/routing";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  const t = await getTranslations("Home");

  return (
    <main className="flex flex-col">
      <section className="mx-auto w-full max-w-[1312px] px-4 pt-10 sm:px-6 lg:pt-16">
        <p className="text-label text-primary">{t("eyebrow")}</p>
        <h1 className="mt-3 text-display text-ink lg:text-display-lg">{t("title")}</h1>
        <p className="mt-4 max-w-prose text-lead text-muted lg:text-lead-lg">
          {t("lead")}
        </p>
      </section>

      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent locale={locale} />
      </Suspense>
    </main>
  );
}
