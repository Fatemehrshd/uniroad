import { getTranslations } from "next-intl/server";

/** Footer from the design: the confirmation line, then the small print. */
export async function Footer() {
  const t = await getTranslations("Footer");

  return (
    <footer className="mt-16 border-t border-border bg-surface">
      <div className="mx-auto flex max-w-[1312px] flex-col gap-2 px-4 py-6 text-center sm:px-6 lg:text-start">
        <p className="text-label text-muted">{t("confirm")}</p>
        <p className="text-caption text-muted">{t("copyright")}</p>
      </div>
    </footer>
  );
}
