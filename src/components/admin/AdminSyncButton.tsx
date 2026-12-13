"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

/** Fetches fresh snapshots of this university's official pages into `sources`. */
export function AdminSyncButton({ slug }: { slug: string }) {
  const t = useTranslations("Admin");
  const tErrors = useTranslations("Errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onSync() {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/universities/${slug}/sync`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as
        | {
            checkedPages?: number;
            updatedPages?: number;
            unchangedPages?: number;
            failedPages?: number;
            code?: string;
          }
        | null;

      if (!response.ok) {
        toast.error(tErrors(`code.${body?.code ?? "INTERNAL_ERROR"}`));
        return;
      }

      const checked = body?.checkedPages ?? 0;
      const updated = body?.updatedPages ?? 0;
      const unchanged = body?.unchangedPages ?? 0;

      if (checked > 0 && updated === 0 && unchanged === 0) {
        toast.error(t("sync.failed"));
      } else if (updated === 0) {
        toast.success(t("sync.unchanged"));
      } else {
        toast.success(t("sync.done", { pages: checked, updated }));
      }
      router.refresh();
    } catch {
      toast.error(tErrors("code.INTERNAL_ERROR"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={onSync} disabled={busy}>
      <RefreshCw aria-hidden="true" className={busy ? "size-3.5 animate-spin" : "size-3.5"} />
      {t(busy ? "sync.running" : "sync.action")}
    </Button>
  );
}
