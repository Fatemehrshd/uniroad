import { cn } from "@/lib/utils";

/**
 * `SAMPLE DATA · Illustrative, not live facts`.
 *
 * Rendered on every block whose rows are sample data, and gone automatically once real
 * verified data replaces them (the caller passes `trust.isSample`).
 */
export function SampleBadge({ label, className }: { label: string; className?: string }) {
  return (
    <span className={cn("text-caption text-muted", className)} dir="auto">
      {label}
    </span>
  );
}
