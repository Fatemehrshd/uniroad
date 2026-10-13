import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The single error/empty screen used by `error.tsx`, `not-found.tsx` and
 * `global-error.tsx` (docs/design/tech.md: one system, no exceptions).
 *
 * It is deliberately hook-free so it can be rendered from a client error boundary,
 * from a server component and from the root `global-error.tsx`.
 */
export function ErrorState({
  code,
  title,
  description,
  actions,
  className,
}: {
  code?: string;
  title: string;
  description: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full max-w-3xl flex-col items-start gap-4 px-4 py-16 sm:px-6",
        className,
      )}
    >
      <div className="w-full rounded-xl border border-border bg-surface p-6 sm:p-8">
        <span className="inline-flex size-10 items-center justify-center rounded-md bg-danger-soft text-danger-ink">
          <AlertTriangle aria-hidden="true" className="size-5" />
        </span>
        {code && (
          <p className="mt-4 text-caption text-muted" dir="ltr">
            {code}
          </p>
        )}
        <h1 className="mt-1 text-h2 text-ink">{title}</h1>
        <p className="mt-2 max-w-prose text-body text-muted">{description}</p>
        {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
      </div>
    </main>
  );
}
