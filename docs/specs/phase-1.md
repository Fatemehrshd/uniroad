# Phase 1 — skeleton, database and the main pages

**Status: approved 2026-10-10 · built 2026-10-13.** Branch `phase-1-skeleton` (from `phase-0-foundations`).
The checklist in §3 is complete (T1–T15); every task carries what was run to verify it, and
[`progress.md`](docs/progress.md) holds the reproduce commands, the hand-check list and the known limitations.

Goal in one line: **the app runs with sample data and looks like the Figma design, in Persian RTL and
English LTR, on desktop and mobile.**

---

## 1. Requirements

### What exists at the end of phase 1
1. A Next.js + TypeScript app with Tailwind CSS and shadcn/ui, wired to the design tokens from
   [`ui-design-system.md`](docs/design/ui-design-system.md).
2. Bilingual routing with next-intl: `en` (default, LTR) and `fa` (RTL), every string in both catalogues,
   Inter for English and Vazirmatn for Persian.
3. A PostgreSQL database with the `pgvector` extension — locally the Docker service in `docker-compose.yml` —
   with the approved schema from [`db-schema.md`](docs/db-schema.md) as real Drizzle tables, plus a migration
   and a seed script.
4. **5 hand-made sample universities** in **Netherlands + Germany**, 3–5 fields of study, every row marked
   `is_sample` so the UI shows the sample-data note.
5. Three pages, matching the Figma frames:
   - Home — hero, filter card (field, countries, degree), featured photo card, "A few places to begin",
     the trust banner;
   - Results — filter panel (field, countries, degree, annual tuition, language of instruction), active-filter
     chips, sort control, result count, university cards, "Back to top";
   - University — breadcrumb, hero photo with credit line, stat strip, tabs
     (**Overview · Programs · Admission · Costs · Insurance · Ask AI**), "Your next steps" card, footer.
6. The shared UI system: reusable components, `loading.tsx` + skeletons, one `ErrorState` used by `error.tsx`,
   `not-found.tsx` and `global-error.tsx`, and Sonner toasts.
7. Every data block shows `Source ↗` and `Last verified: …`, plus the sample-data note while data is sample.

### Data in phase 1
- **Sample, hand-written, clearly labelled.** Names and official website URLs are real; fees, deadlines,
  rankings and requirements are illustrative and marked `is_sample`.
- Photos: **Wikimedia Commons with author + licence** (your decision), downloaded once into
  `public/images/universities/` for phase 1. The file store and the real pipeline come in phase 2.
- Nothing is presented as verified: `verified = false` everywhere, so the UI shows
  `Last verified: Not yet verified`.

### Not in phase 1
- Real data collection (phase 2), the chatbot (phase 3), Compare and Saved lists (phase 4), admin panel
  (phase 4), SEO/deployment (phase 5).
- The **Ask AI** tab exists in the layout (the design has it) but shows a short bilingual "not available yet"
  panel until phase 3.
- **No login, no payments, no analytics.**

### Acceptance criteria (each one will be demonstrated with a command or a click path)
1. `npm run dev` → home renders in English; switching to `فارسی` switches the whole UI to Persian and the
   document direction to RTL. Verified by eye on both, desktop width and 390 px width.
2. Filtering by field + countries + degree on the home page leads to the results page with the filters in the
   URL; changing filters updates the list; the chips and result count match the selection.
3. Opening a university shows every block with its source line; the Admission tab switches between
   **Domestic** and **International**; the Costs tab shows the application fee row.
4. Empty result set shows a friendly bilingual empty state, not a blank page.
5. An unknown slug shows `not-found.tsx` (through the shared `ErrorState`); a thrown error shows `error.tsx`.
   Loading states show skeletons in the shape of the real content.
6. `npm run typecheck` is clean, `npm test` passes (unit tests for filtering and the schemas),
   `npm run db:seed` is idempotent.
7. The same checks pass in Persian: mirrored layout, no clipped Persian descenders, Latin text
   (university names, `€22,000 / year`) staying LTR inside Persian sentences.
8. Nothing secret is committed: `.env` stays ignored, `.env.example` lists the new variable names.

### Testing in phase 1
Unit tests only, for core logic: the filter/sort functions and the Zod validation of seed data. The 3–5
Playwright end-to-end tests belong to phase 5 per the roadmap; phase 1 verifies pages by hand (the paths in
the acceptance criteria above).

---

## 2. Design

### Routes
```
/[locale]                                  home (filter)
/[locale]/universities                     results  ?field=&country=&degree=&tuition=&language=&sort=&page=
/[locale]/universities/[slug]              university ?tab=overview|programs|admission|costs|insurance|ask-ai
/api/universities                          existing search endpoint (client-side filtering)
/api/universities/[slug]                   existing details endpoint
```
Tabs are a query parameter, not separate routes: the design shows one long page, and a query parameter keeps
links shareable and the back button working.

### Folders (from [`tech.md`](docs/design/tech.md))
`src/app/[locale]/…`, `src/app/api/…`, `src/components/{ui,universities,filters,trust,chat,layout}/`,
`src/lib/{schemas,db,format}/`, `src/i18n/…` + `src/proxy.ts`, `src/messages/{en,fa}.json`, `scripts/seed.ts`.

### i18n
- next-intl with `locales: ["en","fa"]`, `defaultLocale: "en"`; `<html lang dir>` set from the locale.
- Persian catalogue written from [`copy.md`](docs/design/figma/copy.md) so the wording matches the design.
- Fonts switched by locale; logical CSS properties only; `<bdi>` around Latin text inside Persian UI.

### Database
- Drizzle tables mirroring [`db-schema.md`](docs/db-schema.md) exactly, one migration file, then `db:seed`.
- Connection through `DATABASE_URL` kept in `.env` (`docker compose up -d` starts the local Postgres with
  pgvector; migrations use `DIRECT_URL`); the same client is used by the pages and the API routes.
- Seed script: 5 universities + their programs, costs (including `application_fee`), admission requirements
  for both audiences, one ranking each, images with author + licence, and `doc_chunks` left empty until
  phase 3.

### Contract additions the design revealed (small, reviewed change)
| Addition | Shape | Note |
|---|---|---|
| annual tuition filter | `tuition` = `any` \| `lt15000` \| `lt25000` \| `gt25000` | Only bands; a band compares EUR-priced programmes and the UI says so — no invented currency conversion |
| language of instruction | `language` = ISO 639-1 (`en`, `de`) | matches `programs.languages` |
| sort | `sort` = `best_match` \| `name_asc` \| `tuition_asc` | default `best_match` (verified first, then ranking, then name) |
| result count + chips | already in the response (`total`) | chips are built from the URL on the client |

These come with schema + contract + unit-test updates before the results page is built.

### States
Every page gets: skeleton while loading, `ErrorState` on failure (bilingual, with a retry button), a friendly
empty state for "no universities match", and a `not-found` for unknown slugs. Toasts (Sonner) for actions that
have no page of their own.

---

## 3. Tasks (checklist — one logical change and one commit each)

- [x] **T1 — Scaffold.** ✅ Done 2026-10-11: Next.js 16.4 + React 19.3 + TypeScript + Tailwind v4 + ESLint in
      `src/`, `tsx` added for database scripts, `.env.example` unchanged so far. *Verified:* dev server answers
      `200` on `/`, the HTML has `<html lang="en">` and the placeholder copy, the served CSS is 9.7 KB with
      Tailwind's preflight and our utilities/rules compiled, `npm run typecheck` (`next typegen && tsc --noEmit`)
      exit 0, `npm test` 18 passed, an unknown URL answers `404`. shadcn/ui itself is initialised in T5.
- [x] **T2 — i18n and RTL.** ✅ Done 2026-10-11: next-intl 4.14 (`src/i18n/routing.ts`, `request.ts`,
      `navigation.ts`), `src/proxy.ts` for locale negotiation, `src/messages/{en,fa}.json` (copy taken from
      [`copy.md`](docs/design/figma/copy.md)), a `LocaleSwitcher` header stub, Inter + Vazirmatn via
      `next/font`, `lang`/`dir` set from the locale. *Verified:* `/` → `307 /en`; `/en` **200** `lang=en
      dir=ltr` with Inter, `/fa` **200** `lang=fa dir=rtl` with Vazirmatn (both self-hosted, 3 woff2 files
      served as `font/woff2`); `EN / فارسی` link switches locale client-side; `/en/nope` → 404; 390 px has no
      horizontal overflow and no clipped text; `npm run typecheck` exit 0, `npm run lint` exit 0, `npm test`
      18 passed, `npm run build` exit 0 (`/en` and `/fa` prerendered).
- [x] **T3 — Design tokens.** ✅ Done 2026-10-13: theme in [`globals.css`](src/app/globals.css) incl.
      `--danger-*`, token page at `/[locale]/design` ([`page.tsx`](src/app/[locale]/design/page.tsx) + `TokenSwatch`).
      *Verified:* `/en/design` and `/fa/design` both 200.
- [x] **T4 — Shell.** ✅ Done: [`AppHeader`](src/components/layout/AppHeader.tsx), [`Footer`](src/components/layout/Footer.tsx),
      [`Logo`](src/components/layout/Logo.tsx), [`NavLinks`](src/components/layout/NavLinks.tsx), two-row mobile
      header. The language switcher now keeps the query string (the T2 gap is closed).
- [x] **T5 — Primitives.** ✅ Done: button, input, select, card, badge, tabs, skeleton, breadcrumb, Sonner
      toaster in `src/components/ui/`.
- [x] **T6 — Error and loading system.** ✅ Done: [`ErrorState`](src/components/states/ErrorState.tsx) +
      `EmptyState`, `NotFoundState`, `RetryButton`, `error.tsx`, `not-found.tsx`, `global-error.tsx`, the
      `[...rest]` catch-all and two `loading.tsx` skeletons. *Verified:* `/en/nope` and `/fa/nope` answer a hard
      `404` with the right `lang`/`dir` in **both** `next dev` and `next start`, `?country=XX` shows the empty
      state, and the 390 px results page has no horizontal overflow. **All three boundaries were triggered by
      hand and seen to render:** a temporary throwing route showed `error.tsx` (“Something went wrong.” /
      “تلاش دوباره” by locale), and a temporary throw inside the root layout showed `global-error.tsx` (bilingual
      copy, digest and a retry button). Both temporary edits were then reverted. One limitation is recorded in
      [`progress.md`](docs/progress.md#known-limitations-at-the-end-of-phase-1-measured-not-assumed): the 404
      screen needs JavaScript because a partially prerendered route resumes on the client.
- [x] **T7 — Database.** ✅ Done 2026-10-13: local Postgres 18 + pgvector in Docker
      ([`docker-compose.yml`](docker-compose.yml)), `DATABASE_URL`/`DIRECT_URL` in `.env`, Drizzle schema +
      migration. *Verified:* `npx drizzle-kit generate` → “No schema changes, nothing to migrate”.
- [x] **T8 — Seed.** ✅ Done: [`scripts/seed.ts`](scripts/seed.ts) with 5 universities and 10 Commons photos with
      credits. *Verified:* two consecutive runs print the same digest `2d7eb510…` and the row counts do not move.
- [x] **T9 — Trust components.** ✅ Done: [`TrustLine`](src/components/trust/TrustLine.tsx) (the spec's
      `SourceLine`), [`SampleBadge`](src/components/trust/SampleBadge.tsx),
      [`TrustBanner`](src/components/trust/TrustBanner.tsx), [`DeadlineChip`](src/components/trust/DeadlineChip.tsx).
      *Verified:* on the university page the text “Source ↗ · Last verified: Not yet verified” and the sample
      note appear under the hero block.
- [x] **T10 — Home page.** ✅ Done: [`HomeContent`](src/components/home/HomeContent.tsx). *Verified:* `/en` and
      `/fa` 200.
- [x] **T11 — Results page.** ✅ Done: [`ResultsContent`](src/components/results/ResultsContent.tsx) + filter
      panel, chips, sort, count, cards, “Back to top”, empty state. *Verified:* a filtered URL
      (`?field=computer-science&country=NL&degree=master`) reloads to the same list, and the Persian mobile view
      shows the chips, the sort control and the count without overflow.
- [x] **T12 — University page shell.** ✅ Done: [`UniversityPage`](src/components/universities/UniversityPage.tsx) —
      breadcrumb, hero + photo credit, stat strip, tabs, “Your next steps”.
- [x] **T13 — University tabs.** ✅ Done: [`tabs.tsx`](src/components/universities/tabs.tsx) — Overview, Programs,
      Admission, Costs, Insurance, Ask AI. *Verified:* all six answer 200 via `?tab=…`; switching
      `?audience=domestic` changes the requirement list; the Costs tab shows the application-fee row; the
      Persian Admission tab prints the term from the `audience`/`termLabel` columns instead of the raw English
      label.
- [x] **T14 — Contract additions + unit tests.** ✅ Done: tuition bands, language and sort in
      [`search.ts`](src/lib/schemas/search.ts)/[`filters.ts`](src/lib/filters.ts), with **77 tests in 5 files**
      (`npm test` exit 0).
- [x] **T15 — Phase wrap-up.** ✅ Done 2026-10-13: [`progress.md`](docs/progress.md) carries the full checklist, the
      reproduce commands, the 11-step hand-check list and the measured limitations. *Verified:* `typecheck`
      exit 0, `lint` exit 0 (no warnings), `test` 77 passed, `build` exit 0.

Each task ends with: how to run it, how to check it in Persian and English, and how to check it on mobile.

---

## 4. Decisions — all three confirmed on 2026-10-10

Two further decisions were taken while building T2 (both recorded in
[`tech.md`](docs/design/tech.md#internationalisation-rules)):

4. **Locale in the URL, always.** `localePrefix: "always"` + `localeDetection: false`: every page lives under
   `/en/…` or `/fa/…`, and `/` redirects to `/en`. Predictable links and checks, and clean per-locale URLs for
   phase 5 SEO — instead of a language guessed from the browser's headers.
5. **`src/i18n/` instead of `src/lib/i18n/`.** next-intl's own convention and the path its plugin resolves by
   default; `src/lib/` keeps the database, schemas and formatting helpers.

1. **Database scripts runner:** use **`tsx`** (one dev dependency) because this Node build cannot execute
   TypeScript files directly (tested: `ERR_NO_TYPESCRIPT`). Added to `package.json` in T1; the seed script is
   `scripts/seed.ts`, run with `tsx` in T8.
2. **Save / Compare buttons:** render them exactly as designed but **inactive** in phase 1, so the card layout
   matches the design and phase 4 only has to wire them up.
3. **Tuition filter:** euro-only **bands** with a visible note, so we never convert foreign currencies at a rate
   we cannot verify. Real amounts and their own currency always stay as published.
