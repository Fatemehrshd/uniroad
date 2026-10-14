/**
 * The one place a stored photo path becomes a URL the browser can fetch.
 *
 * Phase 1 and phase 2 keep the files in the repository under `public/images/universities/` and
 * store a site-relative path (`/images/universities/delft-university-of-technology-1.jpg`), which
 * already *is* a URL — so today this function looks like it does nothing. It exists because the
 * storage decision (phase 2 Q3) deliberately left the door open: moving the bytes to a bucket
 * later must be this one function plus a config value, not a hunt through every query and
 * component. Nothing outside this file may build an image URL from a stored path.
 */

/** Where the photos live in the repository. A future store replaces this with its public base. */
const IMAGE_BASE = "/images/universities";

/**
 * A stored `storage_path` → a URL for `<Image src>`.
 *
 * Absolute URLs pass through untouched, so a row written by a future upload will not be
 * double-prefixed, and an already-qualified `/images/…` path is returned as it is rather than
 * becoming `/images/universities//images/…`.
 */
export function imageUrl(storagePath: string): string {
  if (/^https?:\/\//i.test(storagePath) || storagePath.startsWith("/")) {
    return storagePath;
  }
  return `${IMAGE_BASE}/${storagePath}`;
}
