import { ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Locale, Trust } from "@/lib/schemas";
import { TrustLine } from "./TrustLine";

/**
 * Closes the home page: what Uniroad is, and what it is not.
 * It carries its own source line like every other data block.
 */
export async function TrustBanner({
  trust,
  locale,
}: {
  trust: Trust;
  locale: Locale;
}) {
  const t = await getTranslations("Trust");

  return (
    <section className="rounded-xl border border-border bg-surface p-6 sm:p-8">
      <span className="inline-flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
        <ShieldCheck aria-hidden="true" className="size-5" />
      </span>
      <h2 className="mt-4 text-lead font-semibold text-ink lg:text-h2">
        {t("bannerTitle")}
      </h2>
      <p className="mt-2 max-w-prose text-body text-muted">{t("bannerBody")}</p>
      <TrustLine trust={trust} locale={locale} className="mt-4" />
    </section>
  );
}
