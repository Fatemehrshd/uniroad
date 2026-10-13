# Uniroad — technical steering

## Stack (do not add to this list without asking)

| Area | Choice | Notes |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript | one modular monolith, no microservices |
| Styling | Tailwind CSS + shadcn/ui | tokens and component rules in [`ui-design-system.md`](docs/design/ui-design-system.md) |
| i18n | next-intl | locales `en` (default, LTR) and `fa` (RTL) |
| Validation | Zod | one schema per request/response, shared by routes and pages |
| Database | PostgreSQL 18 + pgvector | local Docker (`docker-compose.yml`, host port 5433); Drizzle for access |
| Files | not decided yet | phase 1 serves photos from `public/images/universities/`; pick a store in phase 2 |
| Chatbot | Vercel AI SDK + a free-tier model | RAG over stored official text |
| Data pipeline | Python | only for collecting/cleaning data (phase 2) |
| Tests | Vitest (unit) + Playwright (3–5 E2E) | minimal and fast, see below |
| Hosting | Vercel free tier | phase 5 |

Explicitly rejected: microservices, Redis, MinIO, any paid tier.

## Repository layout (target; built up in phase 1)

```
src/app/[locale]/…        pages per locale (home, results, universities/[slug])
src/app/api/…             the four routes in docs/api-contract.md
src/components/ui/…       shadcn/ui primitives
src/components/…          our own components (cards, trust line, chat panel, …)
src/lib/schemas/…         shared Zod schemas  ← exists today
src/lib/db/…              Drizzle client, tables, query functions
src/i18n/…                next-intl routing, request config, navigation helpers  ← exists today
src/proxy.ts              locale negotiation (Next 16's renamed middleware)
src/messages/{en,fa}.json translation catalogues (from docs/design/figma/copy.md)  ← exists today
src/styles/…              globals.css with the design tokens
scripts/                  dev tooling (Figma export, later the token generator)
data/                     phase 2 pipeline output (gitignored)
docs/                     specs, progress, design notes
```

## Internationalisation rules

- `next-intl` with `locales: ["en", "fa"]`, `defaultLocale: "en"`, `localePrefix: "always"` and
  `localeDetection: false` (both decided in T2): every URL carries its locale and `/` always sends you to
  `/en`, so links and checks are predictable instead of depending on the `Accept-Language` header.
- The `<html>` element gets `lang` and `dir` from the locale (`ltr` / `rtl`). Never hard-code `dir`.
- **Only logical CSS properties**: `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`. No
  `left`/`right`, no `ml-*`/`mr-*` for layout.
- Directional icons (arrows, breadcrumb separators, the "See all results" / "Back to top" arrows) must flip
  in RTL — use an `rtl:rotate-180`-style rule or an icon that is direction-agnostic.
- Fonts: **Inter** for English, **Vazirmatn** for Persian (both confirmed from the design file). Load both and
  switch by locale, so Persian line heights are correct.
- Numbers, currency codes and dates follow the design: Latin digits in both languages (`€22,000 / year`,
  `15 Jan 2027`), currency code kept explicit next to the amount.
- Every new string goes into both `en` and `fa` catalogues in the same commit. A test or lint check that a key
  exists in both files is welcome later, not now.

## Data and database

- Schema: [`docs/db-schema.md`](docs/db-schema.md) (approved). Drizzle tables mirror it one-to-one.
- Every data table carries `source_url`, `last_verified`, `verified` and (`where relevant`) `is_sample`; the API
  exposes them as one `trust` object (see [`common.ts`](src/lib/schemas/common.ts)).
- The design shows source + last-verified **per row** (the compare table has one per row), so trust is stored
  per record, not per page. This also settles the open question in `docs/db-schema.md` §6.4 in favour of the
  inline `source_url`.
- `pgvector` holds the RAG chunks; the embedding model is picked in phase 3 (free tier). Vector size is still
  an open question (§6.1) — decide before creating that table.
- Photos are optimised once, on upload. Phase 1 serves them from `public/images/universities/`; the file
  store for phase 2 is not chosen yet, so no component may assume one.

## Errors, loading and empty states (one system, no exceptions)

- All API failures use `{ code, message }` from [`common.ts`](src/lib/schemas/common.ts); the UI maps `code` to
  a Persian/English sentence. Users never see a raw technical error.
- `error.tsx`, `not-found.tsx` and `global-error.tsx` all render the same shared `ErrorState` component.
- Every route that loads data has a `loading.tsx` using shadcn `Skeleton` in the shape of the real content.
- Toasts use Sonner, with translated text.

## Testing policy (keep it small and fast)

- Unit tests only for core logic: filtering, Zod validation of collected data, chatbot grounding rules, the API
  error format. Current suite: [`schemas.test.ts`](src/lib/schemas/__tests__/schemas.test.ts).
- 3–5 Playwright tests for the main flow, by role and text, not CSS classes.
- Run only the related tests after each task; the full suite at the end of a phase.
- Commands: `npm run typecheck`, `npm test`.
- Never change or delete a test to make it pass — report the failure and ask.

## Secrets and cost control

- Keys live only in `.env` (gitignored), names documented in `.env.example`. Never print or paste them in chat.
- Free tiers only. Note the hard limits we have already hit in practice: the **Figma REST API** allows very few
  requests per month on the free plan, so
  [`export-figma.mjs`](scripts/export-figma.mjs) caches the tree and the rendered image URLs and only re-fetches
  with an explicit `--refresh-tree` / `--deep` flag. Chat gets a request rate limit (`CHAT_RATE_LIMIT`).

## Roadmap of the current repository state

Done: phase 0 documents, the database schema, the API contract and the shared Zod schemas, plus the Figma
design export tooling. Next: the Next.js skeleton with next-intl and RTL, then the phase-1 pages.

## Known gaps to fix in phase 1 (found while reading the design)

The design has controls that the current `docs/api-contract.md` does not cover yet:

1. Filters: **annual tuition** (e.g. "Any budget") and **language of instruction** (e.g. "English") in addition
   to field / countries / degree.
2. **Sort by** (e.g. "Best match") on the results page, plus active-filter chips ("Computer Science", "Master",
   "3 countries") and a result count.
3. A compare-selection bar ("2 universities selected · TU Delft + TU Munich · Add one more if you like.") with
   a Compare button — phase 4, but the results page must leave room for it.
4. University page tabs: **Overview · Programs · Admission · Costs · Insurance · Ask AI**; topic cards
   ("Program spotlight", "Life in Delft"), a "Your next steps" checklist card, and a "QS rank" stat.
5. ~~Costs include an application fee row~~ — **done**: `application_fee` was added to `cost_category`
   (approved 2026-10-10) in [`common.ts`](src/lib/schemas/common.ts), with a unit test.
6. Error styling has real colours now: `--danger-ink` / `--danger-soft` in
   [`ui-design-system.md`](docs/design/ui-design-system.md), with measured contrast.

Items 1–4 still need the Zod schemas and `docs/api-contract.md` updated (a small, reviewed change) before the
phase-1 pages are built.
