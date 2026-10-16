"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * `Source ↗` — the link from a fact to the page it was read from, on its own.
 *
 * The design system names this as a piece of the trust family beside `SampleBadge` and
 * `LastVerified`; [`TrustLine`](TrustLine.tsx) is the three of them in a row under a block. This is
 * the same link for a **single fact** — a deadline, a QS rank, a tuition figure — that lives inside a
 * block with its own source line, and would otherwise be a value nobody could check.
 *
 * A client component since phase 4: the compare table and the saved list are built in the browser
 * from a fetched response, so this line has to render there too.
 */
export function SourceLink({ href, className }: { href: string; className?: string }) {
  const t = useTranslations("Trust");

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "rounded-xs text-caption text-muted underline-offset-2 hover:text-primary hover:underline",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
    >
      {t("source")}
    </a>
  );
}
