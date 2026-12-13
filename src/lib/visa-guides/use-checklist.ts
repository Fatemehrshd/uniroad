"use client";

import { useCallback, useSyncExternalStore } from "react";
import { checklistStorageKey, parseChecklist, serializeChecklist } from "./checklist";

/**
 * One store per country, shared by every checklist on the page (the general documents and the extra
 * ones for Iranian applicants), so both lists count towards the same progress. Same pattern as
 * `use-lists.ts`: a module-level cache, the server snapshot first, then the browser's value.
 */

const EMPTY: ReadonlySet<string> = new Set();
const caches = new Map<string, ReadonlySet<string>>();
const listeners = new Map<string, Set<() => void>>();

function read(key: string): ReadonlySet<string> {
  let value = caches.get(key);
  if (value === undefined) {
    try {
      value = parseChecklist(window.localStorage.getItem(key));
    } catch {
      value = EMPTY;
    }
    caches.set(key, value);
  }
  return value;
}

function notify(key: string): void {
  for (const listener of listeners.get(key) ?? []) listener();
}

function write(key: string, next: ReadonlySet<string>): void {
  caches.set(key, next);
  try {
    window.localStorage.setItem(key, serializeChecklist(next));
  } catch {
    // Storage refused: the ticks still work until the page is reloaded.
  }
  notify(key);
}

export function useVisaChecklist(countryCode: string) {
  const key = checklistStorageKey(countryCode);

  const subscribe = useCallback(
    (listener: () => void) => {
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      const onStorage = (event: StorageEvent) => {
        if (event.key !== key) return;
        caches.set(key, parseChecklist(event.newValue));
        notify(key);
      };
      window.addEventListener("storage", onStorage);
      return () => {
        set.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );

  const ticked = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => EMPTY,
  );

  const toggle = useCallback(
    (itemKey: string) => {
      const next = new Set(read(key));
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      write(key, next);
    },
    [key],
  );

  const reset = useCallback(() => write(key, EMPTY), [key]);

  return { ticked, toggle, reset };
}
