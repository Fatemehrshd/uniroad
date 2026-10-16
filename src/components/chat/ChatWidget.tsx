"use client";

import { Loader2, MessageCircle, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AskAiPanel } from "@/components/chat/AskAiPanel";
import { Link } from "@/i18n/navigation";
import { universitySlugFromPath } from "@/lib/chat/university-path";

/**
 * The assistant as a floating chat button, the way a support chat works: a circle in the corner on
 * every page, and a panel that opens over the page instead of living inside a tab.
 *
 * Two things make it honest rather than merely conventional.
 *
 * **It knows what it is about.** The assistant answers about one university, and the university is in
 * the URL, so the widget reads the slug from the path. Where the path has no university it says so and
 * points at the list, rather than opening a chat that cannot answer anything.
 *
 * **It does not fetch a university's whole profile to say its name.** The panel's subtitle names the
 * university, which the page knows and this component does not, so the name comes from the public API
 * on first open — the one request, cached by the browser for five minutes and by this module for the
 * session. Everything the answer itself needs is the slug, which is already in the URL.
 */

/** Names already looked up in this session, so reopening the widget is instant and silent. */
const nameCache = new Map<string, { name: string; websiteUrl: string }>();

export function ChatWidget() {
  const t = useTranslations("chat.widget");
  const tAskAi = useTranslations("University.askAi");
  const locale = useLocale();
  const pathname = usePathname();
  const slug = universitySlugFromPath(pathname);

  const [open, setOpen] = useState(false);
  const [lookedUp, setLookedUp] = useState<{ slug: string; name: string; websiteUrl: string } | null>(
    null,
  );

  // The session cache is read while rendering rather than copied into state by an effect: an effect
  // that sets state synchronously is a re-render for nothing, and the value is a pure function of the
  // slug. It cannot desynchronise a server render either — this dialog is only ever rendered after the
  // reader has clicked, which is client-only.
  const university =
    (slug ? nameCache.get(slug) : undefined) ??
    (lookedUp && lookedUp.slug === slug
      ? { name: lookedUp.name, websiteUrl: lookedUp.websiteUrl }
      : null);

  // The name for the subtitle, looked up once per university and only when the reader opens the chat.
  useEffect(() => {
    if (!open || !slug || nameCache.has(slug)) return;

    const controller = new AbortController();
    fetch(`/api/universities/${slug}?locale=${locale}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((detail: { name?: string; websiteUrl?: string } | null) => {
        if (!detail?.name || !detail.websiteUrl) return;
        nameCache.set(slug, { name: detail.name, websiteUrl: detail.websiteUrl });
        setLookedUp({ slug, name: detail.name, websiteUrl: detail.websiteUrl });
      })
      .catch(() => {
        // The chat does not depend on the subtitle: without a name the header falls back to a generic
        // line, and the answer itself needs only the slug from the URL.
      });

    return () => controller.abort();
  }, [open, slug, locale]);

  // Escape closes the widget, as it does a dialog anywhere else.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-controls="uniroad-chat"
        aria-label={open ? t("close") : t("open")}
        className="fixed bottom-5 end-5 z-50 grid size-14 place-items-center rounded-full bg-primary text-white shadow-lg transition-transform hover:scale-105 hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
      >
        {open ? (
          <X aria-hidden="true" className="size-6" />
        ) : (
          <MessageCircle aria-hidden="true" className="size-6" />
        )}
      </button>

      {open && (
        <div
          id="uniroad-chat"
          role="dialog"
          aria-label={tAskAi("title")}
          className="fixed bottom-24 end-5 z-50 flex h-[min(34rem,calc(100dvh-8rem))] w-[min(24rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        >
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex flex-col">
              <p className="text-panel text-ink">{tAskAi("title")}</p>
              <p className="text-caption text-muted">
                {university ? tAskAi("about", { name: university.name }) : t("subtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("close")}
              className="grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </header>

          {slug ? (
            university ? (
              <AskAiPanel
                variant="widget"
                universityName={university.name}
                universitySlug={slug}
                websiteUrl={university.websiteUrl}
              />
            ) : (
              <p className="flex flex-1 items-center justify-center gap-2 p-6 text-body text-muted">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                {t("loading")}
              </p>
            )
          ) : (
            // No university in the path, and the assistant answers about exactly one at a time — so it
            // says that instead of opening a chat that can only refuse.
            <div className="flex flex-1 flex-col justify-center gap-3 p-5">
              <p className="text-body text-ink">{t("noUniversity")}</p>
              <Link
                href="/universities"
                onClick={() => setOpen(false)}
                className="inline-flex w-fit items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-label text-white hover:bg-primary/90"
              >
                {t("browse")}
              </Link>
            </div>
          )}
        </div>
      )}
    </>
  );
}
