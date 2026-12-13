import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { VisaGuideArticle } from "@/components/visa-guides/VisaGuideArticle";
import { routing } from "@/i18n/routing";
import { getVisaGuideBySlug, VISA_GUIDES } from "@/lib/visa-guides";

/**
 * One country's student-visa guide. The guides are data in the repository, so every page is built
 * ahead of time for both locales; an unknown country is a genuine 404.
 */
export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    VISA_GUIDES.map((guide) => ({ locale, country: guide.slug })),
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/visa-guides/[country]">): Promise<Metadata> {
  const { locale, country } = await params;
  const guide = getVisaGuideBySlug(country);
  if (!guide || !hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "VisaGuides" });
  return { title: `${guide.title[locale]} — ${t("breadcrumb")}`, description: guide.summary[locale] };
}

export default async function VisaGuidePage({ params }: PageProps<"/[locale]/visa-guides/[country]">) {
  const { locale, country } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const guide = getVisaGuideBySlug(country);
  if (!guide) notFound();

  return <VisaGuideArticle guide={guide} locale={locale} />;
}
