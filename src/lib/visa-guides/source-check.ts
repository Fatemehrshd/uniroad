/**
 * Has an official page changed since the guide was written? The guides store the "Date modified" each
 * source page showed when it was read; this reads the page's date again and compares.
 *
 * Pure parsing lives here so it can be tested; `scripts/check-visa-sources.ts` does the fetching.
 */

const MONTHS: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
};

/**
 * The page's own modification date as `YYYY-MM-DD`, or `null` when it shows none.
 *
 * Tried in order: the Dublin Core meta tag canada.ca pages carry, the "Date modified" `<time>` element
 * in their footer, then a written "Last updated: October 13, 2026" line (travel.gc.ca).
 */
export function extractModifiedDate(html: string): string | null {
  const meta = html.match(/<meta[^>]+name=["']dcterms\.modified["'][^>]*content=["'](\d{4}-\d{2}-\d{2})/i)
    ?? html.match(/<meta[^>]+content=["'](\d{4}-\d{2}-\d{2})["'][^>]*name=["']dcterms\.modified["']/i);
  if (meta?.[1]) return meta[1];

  const time = html.match(/<time[^>]*property=["']dateModified["'][^>]*>\s*(\d{4}-\d{2}-\d{2})/i);
  if (time?.[1]) return time[1];

  const written = html.match(/Last updated:?\s*(?:<[^>]+>\s*)*([A-Z][a-z]+)\s+(\d{1,2}),\s+(\d{4})/);
  if (written?.[1] && written[2] && written[3]) {
    const month = MONTHS[written[1].toLowerCase()];
    if (month) return `${written[3]}-${month}-${written[2].padStart(2, "0")}`;
  }
  return null;
}

export type SourceStatus =
  | { kind: "unchanged" }
  | { kind: "changed"; stored: string; current: string }
  | { kind: "no-date"; stored: string | null }
  | { kind: "error"; message: string };

/**
 * What a fetched page means for the stored date. A source stored without a date is checked by hand;
 * a page that had a date and now shows none is an error, because either the page or this parser
 * changed and someone should look.
 */
export function compareSourceDate(stored: string | null, current: string | null): SourceStatus {
  if (stored === null) return { kind: "no-date", stored };
  if (current === null) return { kind: "error", message: "the page no longer shows a modification date" };
  return current === stored ? { kind: "unchanged" } : { kind: "changed", stored, current };
}
