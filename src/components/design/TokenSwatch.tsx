"use client";

import { useEffect, useRef } from "react";

/** Prints a live CSS custom property into the node it belongs to (no state, no re-render). */
function useTokenValue(token: string) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.textContent =
      getComputedStyle(document.documentElement).getPropertyValue(token).trim() ||
      "—";
  }, [token]);

  return ref;
}

/**
 * Shows a token by *reading the CSS variable the app actually uses*, so the token page
 * can never drift from `globals.css` — nothing is typed twice.
 */
export function TokenSwatch({ token, className }: { token: string; className: string }) {
  const ref = useTokenValue(token);

  return (
    <li className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className={className} style={{ height: 56 }} />
      <div className="border-t border-border p-3">
        <p className="text-label text-ink" dir="ltr">
          {token}
        </p>
        <p ref={ref} className="text-caption text-muted" dir="ltr">
          …
        </p>
      </div>
    </li>
  );
}

/** Same idea for radii: the live computed value of the real radius variable. */
export function TokenRadius({ token, className }: { token: string; className: string }) {
  const ref = useTokenValue(token);

  return (
    <li className="flex flex-col gap-2">
      <div className={`h-14 border border-border-primary bg-primary-soft ${className}`} />
      <p className="text-label text-ink" dir="ltr">
        {token}
      </p>
      <p ref={ref} className="text-caption text-muted" dir="ltr">
        …
      </p>
    </li>
  );
}
