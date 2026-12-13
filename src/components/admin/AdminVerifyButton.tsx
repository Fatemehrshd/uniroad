"use client";

import { BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

/**
 * Verifies one profile — the same act `npm run db:verify` performs, from the panel.
 *
 * The refusal (a profile with no source) is said in words rather than shown as an error, because it is
 * the correct outcome for a row nobody can check. A disabled button also guards it, but the server is
 * the one that decides.
 */
export function AdminVerifyButton({
  slug,
  disabled,
  verified = false,
}: {
  slug: string;
  disabled: boolean;
  verified?: boolean;
}) {
  const t = useTranslations("Admin");
  const tErrors = useTranslations("Errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onToggle() {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/universities/${slug}/verify`, {
        method: verified ? "DELETE" : "POST",
      });
      const body = (await response.json().catch(() => null)) as
        | { verified?: boolean; refused?: string | null; code?: string }
        | null;

      if (!response.ok) {
        toast.error(tErrors(`code.${body?.code ?? "INTERNAL_ERROR"}`));
        return;
      }

      if (body?.refused === "no_source") {
        toast.error(t("list.noSource"));
        return;
      }

      toast.success(t(verified ? "verify.undone" : "verify.done"));
      // The list shows the new state; ask the server to render it rather than guessing at it here.
      router.refresh();
    } catch {
      toast.error(tErrors("code.INTERNAL_ERROR"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onToggle}
      disabled={busy || (!verified && disabled)}
      title={!verified && disabled ? t("list.noSource") : undefined}
    >
      <BadgeCheck aria-hidden="true" className="size-3.5" />
      {t(verified ? "verify.unverify" : "verify.action")}
    </Button>
  );
}
