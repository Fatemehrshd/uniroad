import { ArrowLeft } from "lucide-react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminSignIn } from "@/components/admin/AdminSignIn";
import { AdminSyncButton } from "@/components/admin/AdminSyncButton";
import { AdminUniversityForm } from "@/components/admin/AdminUniversityForm";
import { adminToken, isAdminRequest } from "@/lib/admin/session";
import { getUniversityForAdmin } from "@/lib/db/admin";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/**
 * The profile editor. The same two gates as the list: no token configured means the page does not
 * exist, and no session shows the sign-in form rather than the editor.
 */
export default async function AdminUniversityPage({
  params,
}: PageProps<"/[locale]/admin/[slug]">) {
  const { locale, slug } = await params;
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

  const record = await getUniversityForAdmin(slug);
  if (!record) notFound();

  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-3">
        <Link
          href="/admin"
          className="inline-flex w-fit items-center gap-1.5 rounded-xs text-label text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5 rtl:-scale-x-100" />
          {t("edit.back")}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-title text-ink lg:text-title-lg">
              <bdi>{locale === "fa" ? record.nameFa : record.nameEn}</bdi>
            </h1>
            <p className="text-caption text-muted">
              <bdi dir="ltr">{record.slug}</bdi> · <bdi>{record.countryName}</bdi>
            </p>
          </div>
          <AdminSyncButton slug={record.slug} />
        </div>
      </div>

      <AdminUniversityForm record={record} />
    </main>
  );
}
