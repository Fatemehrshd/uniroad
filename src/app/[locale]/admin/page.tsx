import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminSignIn } from "@/components/admin/AdminSignIn";
import { AdminSignOut } from "@/components/admin/AdminSignOut";
import { AdminSyncButton } from "@/components/admin/AdminSyncButton";
import { AdminVerifyButton } from "@/components/admin/AdminVerifyButton";
import { Badge } from "@/components/ui/badge";
import { adminToken, isAdminRequest } from "@/lib/admin/session";
import { listUniversitiesForAdmin } from "@/lib/db/queries";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/**
 * The admin panel. Two gates in front of it:
 *
 * 1. **No `ADMIN_TOKEN` → the page does not exist** (`notFound()`), so a build that was never given a
 *    way in does not expose writes.
 * 2. **The cookie must be this build's session**, or the page is the sign-in form.
 *
 * The list below is read-only; verifying and editing are the next commits of this phase.
 */
export default async function AdminPage({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);

  if (adminToken() === null) notFound();

  const t = await getTranslations("Admin");

  if (!(await isAdminRequest())) {
    return (
      <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-display text-ink lg:text-display-lg">{t("signIn.title")}</h1>
          <p className="max-w-prose text-body text-muted">{t("lead")}</p>
        </div>
        <AdminSignIn />
      </main>
    );
  }

  const rows = await listUniversitiesForAdmin();

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display text-ink lg:text-display-lg">{t("title")}</h1>
          <p className="max-w-prose text-body text-muted">{t("lead")}</p>
        </div>
        <AdminSignOut />
      </div>

      {rows.length === 0 ? (
        <p className="text-body text-muted">{t("list.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface">
          {rows.map((row) => (
            <li key={row.slug} className="flex flex-wrap items-center gap-3 p-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="text-body text-ink">
                  <bdi>{locale === "fa" ? row.nameFa : row.nameEn}</bdi>
                </p>
                <p className="text-caption text-muted">
                  <bdi dir="ltr">{row.slug}</bdi> · <bdi>{row.countryName}</bdi>
                </p>
              </div>

              <p className="text-caption text-muted">
                {t("list.rows", {
                  programs: row.programs,
                  costs: row.costs,
                  admission: row.admission,
                  deadlines: row.deadlines,
                })}
              </p>

              {row.verified ? (
                <Badge>{t("list.verified")}</Badge>
              ) : (
                <span className="text-caption text-muted">{t("list.notVerified")}</span>
              )}

              {!row.hasSource && (
                <span className="text-caption text-danger-ink">{t("list.noSource")}</span>
              )}

              <Link
                href={`/admin/${row.slug}`}
                className="rounded-xs text-label text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {t("list.edit")}
              </Link>

              <AdminSyncButton slug={row.slug} />

              <AdminVerifyButton slug={row.slug} disabled={!row.hasSource} verified={row.verified} />
            </li>
          ))}
        </ul>
      )}

      <p className="text-caption text-muted">{t("list.count", { count: rows.length })}</p>
    </main>
  );
}
