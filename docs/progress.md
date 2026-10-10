# Uniroad — progress log

Updated: 2026-10-10 · Current phase: **Phase 0 — foundations & design** · Branch: `phase-0-foundations`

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

## Next
- [ ] Your review of the three steering docs, then **Phase 1**. Per your protocol I write
      `docs/specs/phase-1.md` (Requirements / Design / Tasks) and stop for review before any code.
- [ ] Small reviewed change first: the contract/schemas need the extra controls the design revealed
      (annual tuition + language filters, sort, application-fee cost category, compare bar). Listed at the
      end of [`tech.md`](docs/design/tech.md).
- [ ] Build phase 1 in both languages from the start (en LTR default + fa RTL), desktop and 390 px mobile.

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
