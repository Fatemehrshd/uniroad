import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Buttons from the design: flat, 10px radius, weight 600 label at 12–14px.
 * Primary is solid indigo, outline is indigo text on white, the rest are quiet.
 * `buttonVariants` is exported so links can borrow the same look (`<Link className={…}>`).
 */
export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-60",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white hover:bg-primary/90",
        outline:
          "border border-border bg-surface text-primary hover:bg-primary-soft",
        muted:
          "border border-border bg-surface text-ink hover:bg-surface-muted",
        ghost: "text-primary hover:bg-primary-soft",
      },
      size: {
        sm: "h-8 px-3 text-label",
        md: "h-10 px-4 text-label",
        lg: "h-12 px-5 text-body",
        block: "h-12 w-full px-5 text-body",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
