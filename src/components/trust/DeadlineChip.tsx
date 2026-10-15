import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The amber deadline chip from the card and the compare table.
 *
 * A date is a fact like any other, so when `href` is given the chip **is** the link to the
 * admissions page it was read on — the same promise the `Source ↗` line makes for a block.
 */
export function DeadlineChip({
  label,
  value,
  href,
  title,
  className,
}: {
  label: string;
  value: string;
  href?: string;
  title?: string;
  className?: string;
}) {
  const chip = cn(
    "inline-flex items-center gap-1.5 rounded-pill bg-warning-soft px-3 py-1 text-label text-warning-ink",
    href && "underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    className,
  );
  const content = (
    <>
      <CalendarClock aria-hidden="true" className="size-3.5" />
      {label} {/* value is a date, e.g. `15 Jan 2027` — kept LTR inside Persian */}
      <bdi dir="ltr">{value}</bdi>
    </>
  );

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" title={title} className={chip}>
        {content}
      </a>
    );
  }

  return <span className={chip}>{content}</span>;
}
