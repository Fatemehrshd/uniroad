/* ------------------------------------------------------------------ *
 * The two lists that live in the reader's browser: **saved** and **compare**.
 *
 * There is no login and no table (§6 of the API contract), so this module is the whole
 * "database" for them. The functions here are pure — they take a `Lists` value and return a new
 * one — so the rules (dedupe, the compare cap, the ordering) are unit-tested without a browser.
 * [`use-lists.ts`](./use-lists.ts) is the thin part that owns `localStorage`.
 * ------------------------------------------------------------------ */

/** One versioned key. Bumping the version is how a shape change discards old bytes instead of crashing on them. */
export const LISTS_STORAGE_KEY = "uniroad.lists.v1";

/** The design draws three compare columns and reads "3 of 3 places filled". */
export const COMPARE_LIMIT = 3;

export type SavedEntry = {
  slug: string;
  /** When it was saved, so "Recently saved" has something to order by. ISO 8601. */
  savedAt: string;
};

export type Lists = {
  /** The shortlist's name; `null` means "use the catalogue's default wording". */
  name: string | null;
  /** Most recently saved first. */
  saved: SavedEntry[];
  /** Most recently added first, at most [`COMPARE_LIMIT`]. */
  compare: string[];
};

export const EMPTY_LISTS: Lists = { name: null, saved: [], compare: [] };

/**
 * Reads whatever is in `localStorage` into a `Lists`, forgiving every way it can be wrong.
 *
 * Stored bytes are not ours to trust: another tab, an older version of this file, or a reader who
 * opened devtools can leave anything under the key. The choice made here is that unreadable state
 * reads as **empty** rather than throwing during render — a corrupt list is a list nobody has to
 * recover from, and a page that crashes on reload is not.
 */
export function parseLists(raw: string | null | undefined): Lists {
  if (!raw) return EMPTY_LISTS;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY_LISTS;
  }

  if (typeof value !== "object" || value === null) return EMPTY_LISTS;
  const record = value as Record<string, unknown>;

  const name = typeof record.name === "string" && record.name.trim() !== "" ? record.name : null;

  // Only entries that are an object with a non-empty string slug survive; duplicates are collapsed
  // to the first (most recent) occurrence, so a hand-edited file cannot make the list contradict itself.
  const saved: SavedEntry[] = [];
  const seenSaved = new Set<string>();
  if (Array.isArray(record.saved)) {
    for (const item of record.saved) {
      if (typeof item !== "object" || item === null) continue;
      const entry = item as Record<string, unknown>;
      const slug = typeof entry.slug === "string" ? entry.slug.trim() : "";
      const savedAt = typeof entry.savedAt === "string" ? entry.savedAt : "";
      if (slug === "" || savedAt === "" || seenSaved.has(slug)) continue;
      seenSaved.add(slug);
      saved.push({ slug, savedAt });
    }
  }

  const compare: string[] = [];
  const seenCompare = new Set<string>();
  if (Array.isArray(record.compare)) {
    for (const item of record.compare) {
      const slug = typeof item === "string" ? item.trim() : "";
      if (slug === "" || seenCompare.has(slug) || compare.length >= COMPARE_LIMIT) continue;
      seenCompare.add(slug);
      compare.push(slug);
    }
  }

  return { name, saved, compare };
}

export function serializeLists(lists: Lists): string {
  return JSON.stringify(lists);
}

/* ------------------------------- saved ------------------------------- */

export function isSaved(lists: Lists, slug: string): boolean {
  return lists.saved.some((entry) => entry.slug === slug);
}

/** Saving again only refreshes the date — it never adds a second row for the same university. */
export function addSaved(lists: Lists, slug: string, savedAt: string): Lists {
  return {
    ...lists,
    saved: [{ slug, savedAt }, ...lists.saved.filter((entry) => entry.slug !== slug)],
  };
}

export function removeSaved(lists: Lists, slug: string): Lists {
  return { ...lists, saved: lists.saved.filter((entry) => entry.slug !== slug) };
}

export function toggleSaved(lists: Lists, slug: string, savedAt: string): Lists {
  return isSaved(lists, slug) ? removeSaved(lists, slug) : addSaved(lists, slug, savedAt);
}

/** `All saved` (by university name) vs `Recently saved` (newest first). */
export function sortSaved(
  entries: SavedEntry[],
  order: "name" | "recent",
  nameOf: (slug: string) => string,
): SavedEntry[] {
  if (order === "recent") return entries;
  return [...entries].sort((a, b) => nameOf(a.slug).localeCompare(nameOf(b.slug)));
}

/* ------------------------------ compare ------------------------------ */

export function isComparing(lists: Lists, slug: string): boolean {
  return lists.compare.includes(slug);
}

export function compareIsFull(lists: Lists): boolean {
  return lists.compare.length >= COMPARE_LIMIT;
}

/** Whether one more university can be added — a full list is why the fourth click is refused. */
export function canAddToCompare(lists: Lists, slug: string): boolean {
  return isComparing(lists, slug) || !compareIsFull(lists);
}

/**
 * Adding when already present is a no-op (it does not reorder), and adding when full changes
 * nothing: the caller asks [`canAddToCompare`] first and tells the reader why.
 */
export function addToCompare(lists: Lists, slug: string): Lists {
  if (isComparing(lists, slug) || compareIsFull(lists)) return lists;
  return { ...lists, compare: [slug, ...lists.compare] };
}

export function removeFromCompare(lists: Lists, slug: string): Lists {
  return { ...lists, compare: lists.compare.filter((item) => item !== slug) };
}

export function toggleCompare(lists: Lists, slug: string): Lists {
  return isComparing(lists, slug) ? removeFromCompare(lists, slug) : addToCompare(lists, slug);
}

export function clearCompare(lists: Lists): Lists {
  return { ...lists, compare: [] };
}
