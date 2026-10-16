import { describe, expect, it } from "vitest";
import { universitySlugFromPath } from "../university-path";

/* ------------------------------------------------------------------ *
 * This is a one-line function and it was wrong in a way only a browser showed: the floating widget
 * opened on a university page and offered to "browse universities", because the path arrived as
 * `/en/universities/delft-university-of-technology` and the matcher expected it without the locale.
 * Both spellings are pinned here so it cannot come back.
 * ------------------------------------------------------------------ */

describe("reading the university out of a path", () => {
  it("accepts the path with and without the locale prefix", () => {
    expect(universitySlugFromPath("/universities/delft-university-of-technology")).toBe(
      "delft-university-of-technology",
    );
    expect(universitySlugFromPath("/en/universities/delft-university-of-technology")).toBe(
      "delft-university-of-technology",
    );
    expect(universitySlugFromPath("/fa/universities/university-of-twente")).toBe(
      "university-of-twente",
    );
  });

  it("tolerates a trailing slash", () => {
    expect(universitySlugFromPath("/en/universities/leiden-university/")).toBe("leiden-university");
  });

  it("is null wherever the assistant has no single university to answer about", () => {
    for (const path of [
      "/",
      "/en",
      "/fa/universities",
      "/en/design",
      "/en/nope",
      // A tab is a query parameter rather than a path, so the university page is the only match —
      // and a nested route under it is a different page, not the profile.
      "/en/universities/delft-university-of-technology/programs",
    ]) {
      expect(universitySlugFromPath(path), path).toBeNull();
    }
  });
});
