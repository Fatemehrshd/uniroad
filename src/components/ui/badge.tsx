import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Pills and chips: degree pill, country chips, deadline chip. */
export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-pill font-semibold whitespace-nowrap",
  {
    variants: {
      variant: {
        chip: "bg-primary-soft px-3 py-1 text-label text-primary",
        outline: "border border-border bg-surface px-3 py-1 text-label text-ink",
        warning: "bg-warning-soft px-3 py-1 text-label text-warning-ink",
        danger: "bg-danger-soft px-3 py-1 text-label text-danger-ink",
      },
      size: {
        sm: "px-2 py-0.5 text-caption",
        md: "",
      },
    },
    defaultVariants: { variant: "chip", size: "md" },
  },
);

export type BadgeProps = HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} {...props} />
  );
}
