import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SavedContent } from "@/components/saved/SavedContent";
import { routing } from "@/i18n/routing";

/**
 * Saved. The list itself lives in the reader's browser, so the title and the lead are the only parts
 * the server can render; [`SavedContent`](../../../components/saved/SavedContent.tsx) reads the store
 * and asks for the cards.
 */
export default async function SavedPage({ params }: PageProps<"/[locale]/saved">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  const t = await getTranslations("Saved");

  return (
    <main id="top" className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-display text-ink lg:text-display-lg">{t("title")}</h1>
        <p className="max-w-prose text-body text-muted lg:text-body-lg">{t("lead")}</p>
      </header>

      <SavedContent locale={locale} />
    </main>
  );
}
