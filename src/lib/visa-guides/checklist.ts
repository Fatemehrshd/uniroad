/**
 * The ticks on a visa guide's document checklist, kept in the reader's browser like the saved lists.
 *
 * Each item is keyed by a short hash of its English text, not by its position: adding a document to
 * the guide does not move anyone's ticks, and rewording one clears only that tick, which is right,
 * because the requirement it described has changed.
 */

export const CHECKLIST_STORAGE_PREFIX = "uniroad:visa-checklist:";

export function checklistStorageKey(countryCode: string): string {
  return `${CHECKLIST_STORAGE_PREFIX}${countryCode.toUpperCase()}`;
}

/** djb2, base 36: short, stable and good enough to tell a few dozen sentences apart. */
export function checklistItemKey(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/** Stored value → ticked keys. Anything unreadable is an empty checklist, never an error. */
export function parseChecklist(raw: string | null): ReadonlySet<string> {
  if (!raw) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return new Set();
    return new Set(value.filter((item): item is string => typeof item === "string" && item.length <= 32));
  } catch {
    return new Set();
  }
}

export function serializeChecklist(keys: ReadonlySet<string>): string {
  return JSON.stringify([...keys].sort());
}
