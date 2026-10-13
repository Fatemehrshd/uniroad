import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { TokenRadius, TokenSwatch } from "@/components/design/TokenSwatch";
import { routing } from "@/i18n/routing";

/** The T3 check: every colour, type step and radius on one page. */

const COLOURS = [
  { token: "--page", className: "bg-page" },
  { token: "--surface", className: "bg-surface" },
  { token: "--surface-muted", className: "bg-surface-muted" },
  { token: "--ink", className: "bg-ink" },
  { token: "--muted", className: "bg-muted" },
  { token: "--primary", className: "bg-primary" },
  { token: "--primary-soft", className: "bg-primary-soft" },
  { token: "--border", className: "bg-border" },
  { token: "--border-primary", className: "bg-border-primary" },
  { token: "--warning-ink", className: "bg-warning-ink" },
  { token: "--warning-soft", className: "bg-warning-soft" },
  { token: "--danger-ink", className: "bg-danger-ink" },
  { token: "--danger-soft", className: "bg-danger-soft" },
] as const;

const TYPE_STEPS = [
  { token: "text-display", className: "text-display lg:text-display-lg" },
  { token: "text-title", className: "text-title lg:text-title-lg" },
  { token: "text-h2", className: "text-h2 lg:text-h2-lg" },
  { token: "text-h3", className: "text-h3" },
  { token: "text-panel", className: "text-panel lg:text-panel-lg" },
  { token: "text-lead", className: "text-lead lg:text-lead-lg" },
  { token: "text-body", className: "text-body" },
  { token: "text-body-sm", className: "text-body-sm" },
  { token: "text-label", className: "text-label" },
  { token: "text-caption", className: "text-caption" },
] as const;

const RADII = [
  { token: "--radius-sm", className: "rounded-sm" },
  { token: "--radius-md", className: "rounded-md" },
  { token: "--radius-lg", className: "rounded-lg" },
  { token: "--radius-xl", className: "rounded-xl" },
  { token: "--radius-pill", className: "rounded-pill" },
] as const;

export default async function DesignTokensPage({
  params,
}: PageProps<"/[locale]/design">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  const t = await getTranslations("DesignTokens");

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-10 px-4 py-12 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-title lg:text-title-lg text-ink">{t("title")}</h1>
        <p className="max-w-prose text-lead text-muted">{t("lead")}</p>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2 lg:text-h2-lg text-ink">{t("colours")}</h2>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {COLOURS.map((colour) => (
            <TokenSwatch key={colour.token} {...colour} />
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2 lg:text-h2-lg text-ink">{t("typography")}</h2>
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface">
          {TYPE_STEPS.map((step) => (
            <li key={step.token} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 p-4">
              <span className="text-caption text-muted" dir="ltr">
                {step.token}
              </span>
              <span className={`${step.className} text-ink`}>{t("sample")}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-h2 lg:text-h2-lg text-ink">{t("radii")}</h2>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {RADII.map((radius) => (
            <TokenRadius key={radius.token} {...radius} />
          ))}
        </ul>
      </section>
    </main>
  );
}
