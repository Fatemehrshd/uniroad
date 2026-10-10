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

## Open questions
- `docs/db-schema.md` §6: embedding size 768 vs 384 (§6.1) and `sources` table vs inline `source_url`
  (§6.4 — my recommendation now is inline, because the design shows a source line per row; please confirm).
- `cost_category` should probably gain an explicit `application_fee` value (the design shows that row).
- The palette has **no red**, so error styling currently reuses the amber warning colours. Add a proper error
  colour, or keep it as is?
- The design's photos are AI-generated illustrations labelled "Not an official university photograph"; the
  product rule says Commons photos with author + licence. Phase 1 sample data will use Commons photos — confirm.

## Decisions approved
- 2026-10-10 — git init + one branch per phase; commits use your own git name/email.
- 2026-10-10 — Step 1 approved; DB schema approved; API contract written.
- 2026-10-10 — Figma access via the REST API with a personal token in `.env` (not MCP, not manual exports).
- 2026-10-10 — MVP countries: **Netherlands + Germany** (Sweden is later).
- 2026-10-10 — Persian font comes from the design file → **Vazirmatn** (confirmed by extraction).
- 2026-10-10 — **Compare and Saved stay in phase 4**.
- 2026-10-10 — **Both languages are first-class from the start**: every screen in English LTR *and* Persian
  RTL, and every task report says how to check both, plus mobile.
