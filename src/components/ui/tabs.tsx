import { cn } from "@/lib/utils";

export type TabItem = {
  value: string;
  label: string;
  href: string;
  active: boolean;
};

/**
 * The university page tabs are links (`?tab=overview`), not client state: the design
 * shows one long page, and a query parameter keeps links shareable and Back working.
 * So this is a presentational, JS-free tab list — the active pill is chosen by the URL.
 */
export function TabList({
  items,
  label,
  className,
}: {
  items: TabItem[];
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("overflow-x-auto", className)}>
      <ul className="flex min-w-max items-center gap-1">
        {items.map((item) => (
          <li key={item.value}>
            <a
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "inline-flex items-center rounded-md px-3 py-2 text-body font-semibold transition-colors",
                item.active
                  ? "bg-surface text-primary"
                  : "text-muted hover:bg-surface hover:text-ink",
              )}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
