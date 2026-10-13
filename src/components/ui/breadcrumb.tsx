import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Breadcrumb — `Discover / Netherlands / TU Delft`.
 * The `/` separator is used verbatim in both languages (the Persian frames show the
 * same slash), so it needs no RTL flipping.
 */
export function Breadcrumb({ className, ...props }: { className?: string; children: ReactNode }) {
  return <nav aria-label="Breadcrumb" className={className} {...props} />;
}

export function BreadcrumbList({ className, ...props }: { className?: string; children: ReactNode }) {
  return (
    <ol
      className={cn("flex flex-wrap items-center gap-2 text-label text-muted", className)}
      {...props}
    />
  );
}

export function BreadcrumbItem({ className, ...props }: { className?: string; children: ReactNode }) {
  return (
    <li className={cn("inline-flex items-center gap-2", className)} {...props} />
  );
}

export function BreadcrumbSeparator() {
  return (
    <span aria-hidden="true" className="text-border-primary">
      /
    </span>
  );
}
