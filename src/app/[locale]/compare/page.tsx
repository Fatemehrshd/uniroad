import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CompareContent } from "@/components/compare/CompareContent";
import { routing } from "@/i18n/routing";

/**
 * Compare. The selection lives in the reader's browser, so the server renders the title and
 * [`CompareContent`](../../../components/compare/CompareContent.tsx) reads the store and fetches each
 * university's detail.
 */
export default async function ComparePage({ params }: PageProps<"/[locale]/compare">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  const t = await getTranslations("Compare");

  return (
    <main id="top" className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-display text-ink lg:text-display-lg">{t("title")}</h1>
        <p className="max-w-prose text-body text-muted lg:text-body-lg">{t("lead")}</p>
      </header>

      <CompareContent locale={locale} />
    </main>
  );
}
