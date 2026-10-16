"use client";

import { useCallback, useEffect, useState } from "react";
import {
  EMPTY_LISTS,
  LISTS_STORAGE_KEY,
  parseLists,
  serializeLists,
  type Lists,
} from "@/lib/lists";

/**
 * The one piece that touches `localStorage`. Everything else about the lists is pure
 * ([`lists.ts`](./lists.ts)); this hook owns reading, writing and staying in step with another tab.
 *
 * `ready` is false on the server and on the first client render, and true once the stored value has
 * been read. Components render their skeleton-shaped empty state until then, which is what keeps the
 * server's HTML and the browser's first render identical — the stored list is not known to the
 * server, so rendering it before the read would be a hydration mismatch rather than a saved item.
 */
export function useLists() {
  const [lists, setLists] = useState<Lists>(EMPTY_LISTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLists(parseLists(window.localStorage.getItem(LISTS_STORAGE_KEY)));
    setReady(true);

    // Two tabs open on the same list should not disagree: the browser fires this in the tab that did
    // not write. A private-mode browser that refuses `localStorage` is handled by the try below.
    const onStorage = (event: StorageEvent) => {
      if (event.key === LISTS_STORAGE_KEY) setLists(parseLists(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((next: Lists) => {
    setLists(next);
    try {
      window.localStorage.setItem(LISTS_STORAGE_KEY, serializeLists(next));
    } catch {
      // A browser that refuses storage still gets a working session: the state is in React, so the
      // page behaves normally until reload. Nothing here is important enough to surface as an error.
    }
  }, []);

  return { lists, ready, update };
}
