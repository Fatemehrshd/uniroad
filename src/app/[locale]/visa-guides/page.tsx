import { ArrowRight, Landmark } from "lucide-react";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import { VISA_GUIDES } from "@/lib/visa-guides";

export async function generateMetadata({ params }: PageProps<"/[locale]/visa-guides">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "VisaGuides" });
  return { title: t("metaTitle"), description: t("metaDescription") };
}

/** The list of visa guides: one card per country that has one. */
export default async function VisaGuidesPage({ params }: PageProps<"/[locale]/visa-guides">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("VisaGuides");

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-label font-semibold text-primary">{t("eyebrow")}</p>
        <h1 className="text-display text-ink lg:text-display-lg">{t("title")}</h1>
        <p className="max-w-prose text-body text-muted lg:text-body-lg">{t("lead")}</p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {VISA_GUIDES.map((guide) => (
          <li key={guide.slug}>
            <Link
              href={`/visa-guides/${guide.slug}`}
              className="group flex h-full flex-col gap-3 rounded-xl border border-border bg-surface p-5 transition-colors hover:border-border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
                <Landmark aria-hidden="true" className="size-5" />
              </span>
              <span className="text-h3 text-ink">{guide.countryName[locale]}</span>
              <span className="text-body text-muted">{guide.permitName[locale]}</span>
              <span className="text-caption text-muted">
                {t("reviewed", { date: formatDate(guide.lastReviewed, locale) })}
              </span>
              <span className="mt-auto inline-flex items-center gap-1 text-label text-primary group-hover:underline">
                {t("readGuide")}
                <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-body text-muted">{t("moreSoon")}</p>
    </main>
  );
}
