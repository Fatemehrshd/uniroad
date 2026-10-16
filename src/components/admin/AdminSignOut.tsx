"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

/** Signs out: clears the cookie and asks the server to render the page again. */
export function AdminSignOut() {
  const t = useTranslations("Admin");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onSignOut() {
    setBusy(true);
    try {
      await fetch("/api/admin/session", { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={onSignOut} disabled={busy}>
      <LogOut aria-hidden="true" className="size-3.5" />
      {t("signOut")}
    </Button>
  );
}
