"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import type { AdminUniversityRecord } from "@/lib/schemas";
import { adminUniversityUpdateSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * The profile editor.
 *
 * It sends exactly the shape [`adminUniversityUpdateSchema`](../../lib/schemas/admin.ts) describes, and
 * both this form and the route parse it — so a field the form never shows cannot be written by a crafted
 * request, and the form cannot send something the server would refuse.
 *
 * The form does **not** write `verified`/`lastVerified`. Turning a row into "a person checked this" is a
 * separate act with a cascade over the whole profile (the Verify button on the list, `npm run db:verify`);
 * a form that could set the flag alone would produce a page whose hero says verified while every block
 * under it says not.
 *
 * English text fields are `dir="ltr"` and Persian ones `dir="rtl"`, rather than inheriting the page's
 * direction: a Persian reader editing an English name should not have it laid out as Persian.
 */

type Values = Record<string, string>;

const INPUT = "h-10 w-full rounded-md border border-border bg-surface px-3 text-body-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const TEXTAREA = "min-h-24 w-full rounded-md border border-border bg-surface p-3 text-body-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function toValues(record: AdminUniversityRecord): Values {
  return {
    nameEn: record.nameEn,
    nameFa: record.nameFa,
    cityEn: record.cityEn ?? "",
    cityFa: record.cityFa ?? "",
    websiteUrl: record.websiteUrl,
    sourceUrl: record.sourceUrl,
    institutionType: record.institutionType ?? "",
    foundedYear: record.foundedYear === null ? "" : String(record.foundedYear),
    studentCount: record.studentCount === null ? "" : String(record.studentCount),
    summaryEn: record.summaryEn ?? "",
    summaryFa: record.summaryFa ?? "",
    descriptionEn: record.descriptionEn ?? "",
    descriptionFa: record.descriptionFa ?? "",
  };
}

const text = (values: Values, key: string): string => (values[key] ?? "").trim();
const nullIfEmpty = (values: Values, key: string): string | null => {
  const value = text(values, key);
  return value === "" ? null : value;
};
const numberOrNull = (values: Values, key: string): number | null => {
  const value = text(values, key);
  if (value === "") return null;
  const parsed = Number(value);
  // A non-number is sent as `NaN` on purpose, so the shared schema refuses it rather than this function
  // quietly turning a typo into "no value" — which would look like a successful save.
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

export function AdminUniversityForm({ record }: { record: AdminUniversityRecord }) {
  const t = useTranslations("Admin");
  const tErrors = useTranslations("Errors");
  const tUniversity = useTranslations("University");
  const router = useRouter();

  const [values, setValues] = useState<Values>(() => toValues(record));
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const set = (key: string) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setInvalid(false);

    const payload = {
      nameEn: text(values, "nameEn"),
      nameFa: text(values, "nameFa"),
      cityEn: nullIfEmpty(values, "cityEn"),
      cityFa: nullIfEmpty(values, "cityFa"),
      websiteUrl: text(values, "websiteUrl"),
      institutionType: text(values, "institutionType") === "" ? null : text(values, "institutionType"),
      foundedYear: numberOrNull(values, "foundedYear"),
      studentCount: numberOrNull(values, "studentCount"),
      summaryEn: nullIfEmpty(values, "summaryEn"),
      summaryFa: nullIfEmpty(values, "summaryFa"),
      descriptionEn: nullIfEmpty(values, "descriptionEn"),
      descriptionFa: nullIfEmpty(values, "descriptionFa"),
      sourceUrl: text(values, "sourceUrl"),
    };

    // The shared schema is the client's check too, so the browser and the server cannot disagree about
    // what a valid profile is. It is still the server that decides.
    if (!adminUniversityUpdateSchema.safeParse(payload).success) {
      setInvalid(true);
      setBusy(false);
      return;
    }

    try {
      const response = await fetch(`/api/admin/universities/${record.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string } | null;
        toast.error(tErrors(`code.${body?.code ?? "INTERNAL_ERROR"}`));
        return;
      }

      toast.success(t("edit.saved"));
      // The public page reads the same row; re-render so the panel shows what was actually stored.
      router.refresh();
    } catch {
      toast.error(tErrors("code.INTERNAL_ERROR"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <p className="text-caption text-muted">
        {record.verified && record.lastVerified
          ? t("edit.verifiedOn", { date: record.lastVerified })
          : t("edit.notVerified")}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("fields.nameEn")}>
          <input dir="ltr" className={INPUT} value={values.nameEn ?? ""} onChange={set("nameEn")} required />
        </Field>
        <Field label={t("fields.nameFa")}>
          <input dir="rtl" className={INPUT} value={values.nameFa ?? ""} onChange={set("nameFa")} required />
        </Field>

        <Field label={t("fields.cityEn")}>
          <input dir="ltr" className={INPUT} value={values.cityEn ?? ""} onChange={set("cityEn")} />
        </Field>
        <Field label={t("fields.cityFa")}>
          <input dir="rtl" className={INPUT} value={values.cityFa ?? ""} onChange={set("cityFa")} />
        </Field>

        <Field label={t("fields.websiteUrl")}>
          <input
            dir="ltr"
            type="url"
            className={INPUT}
            value={values.websiteUrl ?? ""}
            onChange={set("websiteUrl")}
            required
          />
        </Field>
        <Field label={t("fields.sourceUrl")} hint={t("fields.sourceHint")}>
          <input
            dir="ltr"
            type="url"
            className={INPUT}
            value={values.sourceUrl ?? ""}
            onChange={set("sourceUrl")}
            required
          />
        </Field>

        <Field label={t("fields.institutionType")}>
          <select
            className={cn(INPUT, "appearance-none")}
            value={values.institutionType ?? ""}
            onChange={set("institutionType")}
          >
            <option value="">{t("fields.institutionUnknown")}</option>
            <option value="public">{tUniversity("institutionType.public")}</option>
            <option value="private">{tUniversity("institutionType.private")}</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t("fields.foundedYear")}>
            <input
              className={INPUT}
              inputMode="numeric"
              value={values.foundedYear ?? ""}
              onChange={set("foundedYear")}
            />
          </Field>
          <Field label={t("fields.studentCount")}>
            <input
              className={INPUT}
              inputMode="numeric"
              value={values.studentCount ?? ""}
              onChange={set("studentCount")}
            />
          </Field>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("fields.summaryEn")}>
          <textarea dir="ltr" className={TEXTAREA} value={values.summaryEn ?? ""} onChange={set("summaryEn")} />
        </Field>
        <Field label={t("fields.summaryFa")}>
          <textarea dir="rtl" className={TEXTAREA} value={values.summaryFa ?? ""} onChange={set("summaryFa")} />
        </Field>
        <Field label={t("fields.descriptionEn")}>
          <textarea
            dir="ltr"
            className={cn(TEXTAREA, "min-h-40")}
            value={values.descriptionEn ?? ""}
            onChange={set("descriptionEn")}
          />
        </Field>
        <Field label={t("fields.descriptionFa")}>
          <textarea
            dir="rtl"
            className={cn(TEXTAREA, "min-h-40")}
            value={values.descriptionFa ?? ""}
            onChange={set("descriptionFa")}
          />
        </Field>
      </div>

      {invalid && <p className="text-body-sm text-danger-ink">{t("edit.invalid")}</p>}

      <Button type="submit" disabled={busy} className="w-fit">
        <Save aria-hidden="true" className="size-4" />
        {busy ? t("edit.saving") : t("edit.save")}
      </Button>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label text-ink">{label}</span>
      {children}
      {hint && <span className="text-caption text-muted">{hint}</span>}
    </label>
  );
}
