import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The single error/empty screen used by `error.tsx`, `not-found.tsx` and
 * `global-error.tsx` (docs/design/tech.md: one system, no exceptions).
 *
 * It is deliberately hook-free so it can be rendered from a client error boundary,
 * from a server component and from the root `global-error.tsx`.
 *
 * `inline` is the same block for a **failure inside a panel** rather than for a whole page: the chat
 * answer stream can fail halfway, and that belongs under the conversation rather than as a page. It
 * changes only what a nested rendering may not contain (a second `<main>`, a second `<h1>`) and drops
 * the page-level padding, so the colours, the icon and the wording stay identical to the page's.
 */
export function ErrorState({
  code,
  title,
  description,
  actions,
  className,
  inline = false,
}: {
  code?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  inline?: boolean;
}) {
  const Wrapper = inline ? "div" : "main";
  const Heading = inline ? "p" : "h1";

  return (
    <Wrapper
      className={cn(
        inline ? "w-full" : "mx-auto flex w-full max-w-3xl flex-col items-start gap-4 px-4 py-16 sm:px-6",
        className,
      )}
    >
      <div
        className={cn(
          "w-full rounded-xl border border-border bg-surface",
          inline ? "p-4" : "p-6 sm:p-8",
        )}
      >
        <span className="inline-flex size-10 items-center justify-center rounded-md bg-danger-soft text-danger-ink">
          <AlertTriangle aria-hidden="true" className="size-5" />
        </span>
        {code && (
          <p className="mt-4 text-caption text-muted" dir="ltr">
            {code}
          </p>
        )}
        <Heading className={cn("mt-1 text-ink", inline ? "text-body" : "text-h2")}>{title}</Heading>
        {description && <p className="mt-2 max-w-prose text-body text-muted">{description}</p>}
        {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
      </div>
    </Wrapper>
  );
}
