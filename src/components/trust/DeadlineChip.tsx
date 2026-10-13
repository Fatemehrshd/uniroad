import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";

/** The amber deadline chip from the card and the compare table. */
export function DeadlineChip({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill bg-warning-soft px-3 py-1 text-label text-warning-ink",
        className,
      )}
    >
      <CalendarClock aria-hidden="true" className="size-3.5" />
      {label} {/* value is a date, e.g. `15 Jan 2027` — kept LTR inside Persian */}
      <bdi dir="ltr">{value}</bdi>
    </span>
  );
}
