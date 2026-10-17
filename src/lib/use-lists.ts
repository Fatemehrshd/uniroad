"use client";

import { useSyncExternalStore } from "react";
import {
  EMPTY_LISTS,
  LISTS_STORAGE_KEY,
  parseLists,
  serializeLists,
  type Lists,
} from "@/lib/lists";

/**
 * The one piece that touches `localStorage`, shared by **every** consumer.
 *
 * It is a module-level store rather than a `useState` per component, and that is not a style choice.
 * With a state copy per card, every card held the list as it was when the card mounted, so saving a
 * second university wrote a list that had never seen the first one and silently dropped it — measured
 * in the browser, where Delft's card still read "Saved" while the store no longer contained Delft at
 * all. One cache, one subscriber list, one write path.
 *
 * `useSyncExternalStore` takes the **server** snapshot during SSR and the first client render, then
 * switches to the stored one. So the server's HTML and the browser's first render still agree — the
 * lists are the reader's own, and the server cannot see them.
 */

let cache: Lists | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function getSnapshot(): Lists {
  if (cache === null) {
    try {
      cache = parseLists(window.localStorage.getItem(LISTS_STORAGE_KEY));
    } catch {
      // A browser that refuses storage still gets a working session; nothing here is worth an error.
      cache = EMPTY_LISTS;
    }
  }
  return cache;
}

function getServerSnapshot(): Lists {
  return EMPTY_LISTS;
}

/** Another tab changed the lists: adopt its value and tell every consumer. */
function onStorage(event: StorageEvent): void {
  if (event.key !== LISTS_STORAGE_KEY) return;
  cache = parseLists(event.newValue);
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** The single write path: update the cache, persist, then re-render everyone from the same value. */
function write(next: Lists): void {
  cache = next;
  try {
    window.localStorage.setItem(LISTS_STORAGE_KEY, serializeLists(next));
  } catch {
    // As above: the session keeps working from the cache until reload.
  }
  notify();
}

/**
 * The lists and the one way to change them.
 *
 * There is deliberately no `ready` flag: `useSyncExternalStore` already answers "has the browser's
 * value been read?" by rendering the server snapshot first, and every component here treats that
 * snapshot (empty) as "not asked yet" rather than as "nothing saved".
 */
export function useLists(): { lists: Lists; update: (next: Lists) => void } {
  const lists = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { lists, update: write };
}
