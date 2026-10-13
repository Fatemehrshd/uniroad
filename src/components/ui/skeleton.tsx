import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Loading placeholder. Always shaped like the real content (see the `loading.tsx` files). */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-surface-muted", className)}
      {...props}
    />
  );
}
