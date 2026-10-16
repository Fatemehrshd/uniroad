"use client";

import { LogIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

/**
 * The sign-in form: one field, the token, posted to `/api/admin/session`.
 *
 * A wrong token is answered by the same `Errors.code.*` sentence every other failure in the app
 * resolves to, so the panel does not grow its own vocabulary of errors.
 */
export function AdminSignIn() {
  const t = useTranslations("Admin.signIn");
  const tErrors = useTranslations("Errors");
  const router = useRouter();

  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string } | null;
        setError(tErrors(`code.${body?.code ?? "INTERNAL_ERROR"}`));
        return;
      }

      setToken("");
      // The cookie is set; the server needs to re-render the page to see it.
      router.refresh();
    } catch {
      setError(tErrors("code.INTERNAL_ERROR"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-md flex-col gap-4">
      <p className="text-body text-muted">{t("lead")}</p>

      <label className="flex flex-col gap-1.5">
        <span className="text-label text-ink">{t("token")}</span>
        <input
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          autoComplete="current-password"
          required
          className="h-10 rounded-md border border-border bg-surface px-3 text-body-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
      </label>

      {error && <p className="text-body-sm text-danger-ink">{error}</p>}

      <Button type="submit" disabled={busy || token.trim() === ""} className="w-fit">
        <LogIn aria-hidden="true" className="size-4" />
        {busy ? t("signingIn") : t("submit")}
      </Button>
    </form>
  );
}
