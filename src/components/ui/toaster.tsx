"use client";

import { useLocale } from "next-intl";
import { Toaster as SonnerToaster } from "sonner";

/** Sonner toasts, styled with our tokens and flipped for Persian. */
export function Toaster() {
  const locale = useLocale();

  return (
    <SonnerToaster
      dir={locale === "fa" ? "rtl" : "ltr"}
      position="bottom-center"
      toastOptions={{
        classNames: {
          toast:
            "rounded-xl border border-border bg-surface text-ink shadow-[0_8px_24px_rgba(32,33,55,0.12)]",
          description: "text-muted",
        },
      }}
    />
  );
}
