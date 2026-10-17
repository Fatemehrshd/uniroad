# Phase 4 — the extras: compare, saved, and a minimal admin panel

**Status: complete — 2026-10-17.** Branch `phase-4-extras` (from `phase-3-chat`). Phase 3 is complete:
the Ask AI assistant answers from the stored official pages, links the page behind every answer, and refuses
when the text does not contain the answer (`docs/specs/phase-3.md`).

Goal in one line: **the two screens the design already draws but the app does not have — Compare and
Saved — become real in the browser, and a person can edit and verify stored data without touching code.**

> The roadmap's instruction for this phase, verbatim: *“Implement phase 4 (compare, saved list, simple admin
> panel). Keep it minimal.”* Its end-of-phase statement: *“بدون دست زدن به کد، میشود داده را ویرایش و تأیید
> کرد.”*

---

## 1. Requirements

### What exists at the end of phase 4

1. **A saved list in the browser.** `Save` on any card and on a university page adds or removes that
   university, and the state survives a reload. No login, no server row (phase-0 decision: saved lives in
   `localStorage`).
2. **The Saved page** at `/[locale]/saved`, matching the design: the title and lead, the shortlist panel
   (its name, `N universities · field · degree`, the note that saving is not applying, and a
   **Compare saved** button), the `All saved · N` / `Recently saved` tabs, the saved universities as the
   same cards the results page uses, and the **Before you apply** note.
3. **A compare selection, capped at three** (the design reads `3 of 3 places filled`). `Compare` on a card
   adds to it, a **selection bar** appears on the results page (`2 universities selected` + the names +
   `Compare`), and the bar is the way to the compare page.
4. **The Compare page** at `/[locale]/compare`, matching the design: one column per university with its
   photo, name, city, a `Remove` action; one row per attribute — **Program, Degree / duration, Language,
   Annual tuition, Deadline, IELTS overall, Application fee** — each value carrying its own
   `Source ↗ · Last verified` line; a `View university` button per column; `Clear all`; and the
   `All values are illustrative sample data.` note.
5. **A minimal admin panel** at `/[locale]/admin`, closed by default and opened with a single token:
   - lists the universities with their verified state and row counts;
   - **Verify** a whole profile in one click — the same cascade `npm run db:verify` performs, refusing a
     profile with no source;
   - **Edit** the university profile's own fields and save them, validated with Zod;
   - a **sign-out**.
6. **All new strings in both catalogues**, RTL mirroring, the 390 px layout, and the loading / empty / error
   states every other screen has.

### The rules this phase exists to enforce

- **Saved and compare are browser state, not server state.** No endpoint, no table, no cookie, and nothing
  about a reader leaves their machine (phase-0 decision; `docs/api-contract.md` §6).
- **The compare table keeps the trust promise.** Every value in it is a fact with a page behind it, so every
  row prints the same `Source ↗ · Last verified` line the rest of the app prints. A value we do not have is
  empty (or `Not published`), never filled.
- **Editing does not weaken the rules.** A field an admin edits is written with the same Zod schema the
  reader's data comes back through, `source_url` stays required, and **verifying still means a person checked
  the page** — the panel does not invent that state, it performs the same act `db:verify` does.
- **The admin is closed unless it is opened.** With no token configured it answers as if it does not exist,
  rather than exposing writes on an unconfigured machine.

### Not in phase 4

- Login, accounts, or per-user lists (saved stays anonymous and local).
- Editing **child** rows (programmes, costs, admission, deadlines) from the panel — the phase edits the
  university profile and records this as a limitation rather than pretending the panel is a full CMS.
- A history of edits, roles, or an audit log.
- SEO and deployment (phase 5).

### Acceptance criteria (each demonstrated with a command or a click path)

1. Saving two universities on `/en/universities` then reloading keeps them saved; `/en/saved` lists both and
   `Recently saved` orders them newest-first.
2. `/fa/saved` renders the same page mirrored, with every string from the Persian catalogue.
3. Adding three universities to compare shows `3 of 3 places filled`; adding a fourth is refused with a
   sentence rather than silently dropping one.
4. `/en/compare` shows the seven rows for each selected university, each with its own source link; `Remove`
   drops one column and `Clear all` empties the selection.
5. Every compare row's value **equals the value the university page shows for the same fact** (one query
   path, not two).
6. `npm test` passes, including the new unit tests for the store and the compare rows.
7. With `ADMIN_TOKEN` unset, `/[locale]/admin` and `/api/admin/*` behave as not-found/forbidden and write
   nothing. With it set, signing in lists the universities, **Verify** flips a profile to
   `Last verified: <today>`, and an edit is saved and visible on the public page.
8. Nothing secret is committed; `.env.example` documents `ADMIN_TOKEN` and no value.

### Testing in phase 4

Unit tests for the **pure** parts, run at the end of the phase with the rest:

- the lists store — add/remove/toggle, dedupe, the compare cap, and that unreadable stored bytes parse to an
  empty list instead of throwing;
- the compare rows — which page each row's value comes from, that a missing value stays empty, and that a
  row with no source is not rendered as if it had one.

No test needs a browser or a database.

---

## 2. Design

### Where the pieces live

```
src/lib/lists.ts                        the browser store: pure list functions + the localStorage adapter
src/lib/compare.ts                      university detail → the seven compare rows (pure)
src/components/saved/…                  the Saved page's client pieces (list header, cards, tabs)
src/components/compare/…                the compare columns and the results-page selection bar
src/components/admin/…                  the admin panel (sign-in, list, editor)
src/app/[locale]/saved/page.tsx         the Saved page
src/app/[locale]/compare/page.tsx       the Compare page
src/app/[locale]/admin/page.tsx         sign-in + the university list
src/app/[locale]/admin/[slug]/page.tsx  the profile editor
src/app/api/admin/session/route.ts      POST — sign in / out
src/app/api/admin/universities/[slug]/route.ts        PATCH — save the profile
src/app/api/admin/universities/[slug]/verify/route.ts POST  — verify the profile
src/lib/schemas/admin.ts                the write schemas (shared by the form and the routes)
src/lib/admin/session.ts                the cookie's name, value check and the route guard
```

### The browser store

One versioned key, `uniroad.lists.v1`, holding one JSON object:

```jsonc
{
  "name": "My 2027 shortlist",              // user-editable; defaults to a catalogue string
  "saved":  [{ "slug": "…", "savedAt": "2026-10-17T…" }],   // most recently saved first
  "compare": ["…", "…"]                     // most recently added first, at most three
}
```

The pure functions (`addSaved`, `removeSaved`, `toggleSaved`, `addToCompare`, `removeFromCompare`,
`parseLists`, `serializeLists`) live in `src/lib/lists.ts` and take and return plain values, so they are
tested without a browser. A thin `useLists()` hook in a client module owns reading and writing `localStorage`
and re-rendering; a `storage` event listener keeps two open tabs in step.

### Reading data for Saved and Compare

Both screens start from slugs in `localStorage`, so they are client components and need the data over the API:

- **Saved** needs `UniversityCard`s. `GET /api/universities` gains an optional **`slug` filter** (csv or
  repeated, like every other filter) and the Saved page asks for exactly the saved slugs in one request.
  Same endpoint, same response shape — one more filter, no new route.
- **Compare** needs fields a card does not carry (IELTS, application fee), so it reads
  `GET /api/universities/{slug}` for each selected university — the detail response already carries
  `programs`, `costs`, `admission` and `deadlines`. `src/lib/compare.ts` turns a detail into the seven rows.

### The admin panel

- **Authentication.** `ADMIN_TOKEN` in `.env` is the whole credential. The sign-in form posts it to
  `POST /api/admin/session`, which answers with an httpOnly, `sameSite=lax`, `secure`-in-production cookie
  whose value is an HMAC of the token (so the cookie never carries the token itself). `DELETE` on the same
  route signs out. When `ADMIN_TOKEN` is unset the route and every page answer `404` — the panel does not
  exist on an unconfigured machine, which is the honest default.
- **The list** shows each university's slug, name, country, verified state, last-verified date and the number
  of programmes/costs/admission rows we hold.
- **Verify** runs the same transaction `scripts/verify-record.ts` runs: the university, its children and its
  rankings, `verified = true`, `last_verified = today`, and it refuses a profile whose `source_url` is empty.
- **Edit** saves the university profile's own fields — names (en/fa), city (en/fa), website, institution type,
  founded year, student count, summary (en/fa), description (en/fa), `source_url`, and the verified flag with
  its date. Every write is validated by `src/lib/schemas/admin.ts`, which extends the read schema, so a value
  the panel accepts is a value the reader's page can render.

### Persian

Every new string is added to `src/messages/en.json` and `fa.json` in the same commit, worded from
`docs/design/figma/copy.md` where the design provides it (the Saved and Compare screens, the selection bar).
The admin panel is an internal screen, but it follows the same rule as everything else — its labels exist in
both languages, because "every screen" was written without an exception.

---

## 3. Tasks (checklist — one logical change and one commit each)

- [x] **T1 — Record the decisions.** ✅ This spec, with Q1–Q9 below answered and their reasons kept.
- [x] **T2 — The browser store.** ✅ `src/lib/lists.ts` (pure, 12 tests) + `src/lib/use-lists.ts`, which
      became a module-level store read through `useSyncExternalStore` after the browser showed that a copy
      per component loses updates (see `progress.md`).
- [x] **T3 — The `slug` filter.** ✅ `GET /api/universities?slug=…` (schema, query, contract, test).
      *Verified:* `?slug=a` → `total 1`, `?slug=a,b` → `total 2`, against the imported nineteen.
- [x] **T4 — Saved.** ✅ The card and hero buttons wired to the store, the `Saved` nav link live, the Saved
      page with the shortlist name, the two orderings, `Compare saved` and `Before you apply`.
- [x] **T5 — Compare.** ✅ The selection bar on the results page, the Compare page, and
      `src/lib/compare.ts` (7 tests) building the design's seven rows from the detail response.
- [x] **T6 — The admin's door.** ✅ `ADMIN_TOKEN`, `POST`/`DELETE /api/admin/session`, the guard, the
      sign-in screen, and the read-only list. *Verified:* unconfigured → not found; wrong token → `401`;
      right token → the list.
- [x] **T7 — The admin's list and Verify.** ✅ `verifyUniversityProfile` shared with `npm run db:verify`,
      the route, the button, and `localIsoDate` after running it showed the date was UTC's day.
- [x] **T8 — The admin's editor.** ✅ The write schema (shared by form and route), `PATCH`, the editor page
      and form. *Verified:* bad body → `400`, no cookie → `401`, a real edit appears on the public page.
- [x] **T9 — Phase wrap-up.** ✅ `progress.md` (four defects found by running it, hand-check list,
      limitations), this checklist, the full suite, and a production build.

Each task ends with: how to run it, how to check it in Persian and English, and how to check it on mobile.

---

## 4. Decisions — answered 2026-10-17

**Q1 — One store or two for saved and compare?** One key, one hook. They are two lists about the same
universities, and a reader who clears one expects the other to still be there; one versioned object makes
"what is in the browser" a single readable thing instead of two that can disagree about their version.

**Q2 — Compare holds three.** The design says `3 of 3 places filled` and the compare table is drawn as three
columns. A fourth is **refused with a sentence**, not silently swapped: dropping a university the reader chose
without telling them is the kind of quiet wrong answer this project keeps refusing elsewhere.

**Q3 — How the Saved page resolves slugs.** An optional `slug` filter on the **existing** search endpoint, so
there is no new route and the cards come back in the one shape the cards already have.

**Q4 — How Compare gets its rows.** One `GET /api/universities/{slug}` per selected university and a pure
`buildCompareRows`. The detail response already carries everything the seven rows need, so the compare table
and the university page read the **same** values through the **same** query — a second query path could drift
from the page and print a different tuition in two places.

**Q5 — `All saved` and `Recently saved` are two orderings of one list**, not two lists: *All* by university
name, *Recently* by when it was saved. The design draws two tabs and one count; two orderings are the honest
reading, where two lists would need a second count the design does not draw.

**Q6 — The shortlist has a name, and the reader can change it.** The design shows `My 2027 shortlist`; a name
a reader cannot change would be a decoration, so it is stored in the same key and edited inline, with the
catalogue's wording as its default.

**Q7 — The admin's credential is one token in `.env`.** No user table (the project has no login by decision),
no password hashing for a single operator, and a cookie that carries an HMAC of the token rather than the
token. Unset means closed: a build with no `ADMIN_TOKEN` must not expose writes, so the routes answer `404`.

**Q8 — The panel edits the university profile, and the phase says so.** Names, city, website, institution
type, founded year, student count, summary, description and the source page are editable. Programme-,
cost- and admission-level editing is deliberately deferred; the limitations section in `progress.md` names
it, because a panel that looks like it edits everything but does not is worse than one that edits a clear
subset.

**Q8b — The editor does not write the verified flag.** Turning a row into "a person checked this" is its own
act with a cascade over the whole profile — the Verify button, which is the same function `npm run db:verify`
calls. A form that could set the flag alone would happily produce a page whose hero says verified while every
block under it says not, so the flag is not a form field.

**Q9 — Verify is one action over the whole profile**, the same one `npm run db:verify` performs, because
"three profiles in full" is how the review works (§4 Q17 of phase 2). The panel does not offer a
per-row verify that the review process never asked for.
