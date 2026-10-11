import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";

/**
 * Phase 1 · T2 placeholder. The real home page (hero, filter card, featured
 * university) is T10 — this page only proves the bilingual shell.
 */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "Placeholder" });

  return (
    <main className="mx-auto flex max-w-5xl flex-col items-start gap-6 px-4 py-12 sm:px-6 sm:py-16">
      <div className="w-full max-w-2xl rounded-2xl border border-[#E7E7ED] bg-white p-6 sm:p-8">
        <span className="inline-flex rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#3730A3]">
          {t("badge")}
        </span>
        <h1 className="mt-4 text-3xl font-semibold text-[#202137] sm:text-4xl">
          {t("title")}
        </h1>
        <p className="mt-3 text-base leading-7 text-[#707183]">{t("body")}</p>

        <div className="mt-6 rounded-xl border border-[#E7E7ED] bg-[#FAFAF8] p-4">
          <p className="text-sm text-[#707183]">{t("mixedLabel")}</p>
          <p className="mt-1 text-sm font-semibold text-[#202137]">
            {/* Latin data inside a Persian sentence stays LTR. */}
            <bdi dir="ltr">€22,000 / year</bdi>
          </p>
        </div>

        <p className="mt-6 text-sm text-[#707183]">{t("next")}</p>
      </div>
    </main>
  );
}
