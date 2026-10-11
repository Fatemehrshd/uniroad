# Uniroad — progress log

Updated: 2026-10-11 · Current phase: **Phase 1 — skeleton, database and the main pages** · Branch: `phase-1-skeleton`

## Done
- **Step 1** — `knowledge.md` + this file; git initialized (`phase-0-foundations`), `.env` verified ignored.
- **Step 2** — `docs/db-schema.md`: 12 tables, 6 enums, trust block per table, example row. Approved.
- **Step 3** — `docs/api-contract.md` + shared Zod schemas ([`index.ts`](src/lib/schemas/index.ts), 17 passing
  tests). `npx tsc --noEmit` clean, `npm audit --omit=dev` → 0 vulnerabilities.
- **Git** — 5 commits, repo-local identity, nothing pushed.
- **Figma** — all 28 frames exported and read; deep layer data fetched
  (`node scripts/export-figma.mjs --deep`) and turned into [`tokens.json`](docs/design/figma/tokens.json) +
  [`copy.md`](docs/design/figma/copy.md) by [`figma-tokens.mjs`](scripts/figma-tokens.mjs).
- **Design understood** — Home (EN/FA, desktop + mobile), Results (EN desktop), University overview and
  Admission (copy), AI chat (copy), Compare and Saved (copy). Fonts are **Inter** for English and
  **Vazirmatn** for Persian; palette, type scale and radii are recorded in the UI doc.
- **Steering docs written** — [`product.md`](docs/design/product.md), [`tech.md`](docs/design/tech.md),
  [`ui-design-system.md`](docs/design/ui-design-system.md) (knowledge.md points here).
- **Phase 0 is complete** once you approve these three documents.

## Phase 1 — task status (branch `phase-1-skeleton`)
Spec: [`docs/specs/phase-1.md`](docs/specs/phase-1.md) — approved by you on 2026-10-10, all 3 decisions confirmed.

- [x] **T1 — scaffold.** Next.js 16.4 + React 19.3 + TypeScript + Tailwind v4 + ESLint, `tsx` added for the
      database scripts. Verified: `/` answers 200 with the placeholder page, `<html lang="en">` present, the
      served CSS (9.7 KB) contains Tailwind's preflight plus our compiled utilities and colours,
      `npm run typecheck` exit 0, `npm test` 18 passed, unknown URL → 404.
- [x] **T2 — i18n + RTL.** next-intl 4.14 (`src/i18n/{routing,request,navigation}.ts`), `src/proxy.ts`,
      `src/messages/{en,fa}.json`, `LocaleSwitcher` header stub, Inter + Vazirmatn. Verified: `/` → `307 /en`;
      `/en` 200 `lang=en dir=ltr` + Inter, `/fa` 200 `lang=fa dir=rtl` + Vazirmatn (fonts self-hosted, served
      as `font/woff2`); the `EN / فارسی` link switches locale client-side; 390 px: no overflow, no clipped
      text; `typecheck` 0, `lint` 0, 18 tests pass, `next build` exit 0 with `/en` and `/fa` prerendered;
      `npm audit --omit=dev` → 0 vulnerabilities.
- [ ] **T3 tokens** ← next · T4 shell · T5 shadcn primitives · T6 errors/loading · T7 database · T8 seed ·
      T9 trust components · T10 home · T11 results · T12–T13 university page · T14 contract additions ·
      T15 wrap-up.

Known gap carried into **T6**: a 404 for a URL that matches no route (e.g. `/en/nope`) is rendered by Next's
built-in default page, so it has no `lang`/`dir` — `not-found.tsx` and `global-not-found.tsx` are T6's job.
Also, the T2 language switcher drops query parameters; the real header (T4) and the results page (T11) must
keep them.

The dev server runs at **http://127.0.0.1:3000** (`npm run dev`), shown in the Preview tab. Stop it when you
are done: `kill 9649` (or Ctrl+C in the terminal that started it).

## Applied from the approved decisions (2026-10-10)
- `application_fee` added to `cost_category` in [`common.ts`](src/lib/schemas/common.ts) + a unit test;
  `docs/db-schema.md` §6 now records which questions are closed.
- `--danger-ink` `#B42318` / `--danger-soft` `#FEF3F2` added to the design tokens with measured contrast
  (6.57:1 on white, 6.05:1 on the soft red) — the Figma palette had no red at all.
- `source_url` stays inline on every record (db-schema §6.4 closed) and `sources` + `doc_chunks` remain for
  the chatbot text only.
- Phase 1 sample photos come from Wikimedia Commons with author + licence, not the design's AI illustrations.

## Open questions
- Only one left from `docs/db-schema.md` §6: the embedding model / vector size (768 vs 384), needed in phase 3
  before `doc_chunks` is created.

## Decisions approved
- 2026-10-10 — git init + one branch per phase; commits use your own git name/email.
- 2026-10-10 — Step 1 approved; DB schema approved; API contract written.
- 2026-10-10 — Figma access via the REST API with a personal token in `.env` (not MCP, not manual exports).
- 2026-10-10 — MVP countries: **Netherlands + Germany** (Sweden is later).
- 2026-10-10 — Persian font comes from the design file → **Vazirmatn** (confirmed by extraction).
- 2026-10-10 — **Compare and Saved stay in phase 4**.
- 2026-10-10 — **Both languages are first-class from the start**: every screen in English LTR *and* Persian
  RTL, and every task report says how to check both, plus mobile.
- 2026-10-10 — Keep `source_url` inline per record (no shared `sources` table for UI data).
- 2026-10-10 — Add `application_fee` to the cost categories.
- 2026-10-10 — Add a dedicated error colour to the palette (the design has none).
- 2026-10-10 — Phase 1 sample photos: Wikimedia Commons with author + licence.
- 2026-10-11 — Locale always in the URL (`localePrefix: "always"`, `localeDetection: false`) so every link and
  check is deterministic; `/` redirects to `/en`. Recorded in `docs/design/tech.md`.
- 2026-10-11 — next-intl files live in `src/i18n/` (the library's own convention), not `src/lib/i18n/`.
