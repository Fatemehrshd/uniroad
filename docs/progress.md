# Uniroad — progress log

Updated: 2026-10-10 · Current phase: **Phase 0 — foundations & design** · Branch: `phase-0-foundations`

## Done
- **Step 1** — `knowledge.md` + this file. Git initialized, branch `phase-0-foundations`, `.gitignore`
  verified to keep `.env` out.
- **Step 2** — `docs/db-schema.md` (12 tables, 6 enums, trust block per table, example row). Approved.
- **Step 3** — `docs/api-contract.md` + shared Zod schemas in [`index.ts`](src/lib/schemas/index.ts) with
  [`schemas.test.ts`](src/lib/schemas/__tests__/schemas.test.ts). `npx tsc --noEmit` clean,
  `npx vitest run` → 17 passed, `npm audit --omit=dev` → 0 vulnerabilities.
- **Git** — repo-local identity set (name/email from you, global config untouched). Three commits on the
  phase branch: tooling, docs/schema, schemas/contract.
- **Figma access works** — [`scripts/export-figma.mjs`](scripts/export-figma.mjs) uses the personal token in
  `.env` and exported the whole design: **28 frames** (Home, Results, University overview, University
  admission, AI chat, Compare, Saved — each in FA + EN, desktop 1440 px + mobile 390 px).
  The tree and PNG URLs are cached so the free plan's API limit is not wasted; image downloads retry 3×
  because the Figma image CDN is flaky from this network. Screenshots are gitignored and regenerable.
- **Design reviewed** — Home desktop in both languages, see
  [`screens.md`](docs/design/figma/screens.md) for the observations. Persian is a true RTL mirror, so only
  logical CSS properties may be used. Cards show a deadline chip → the `program_deadlines` table stays.

## Next
- [ ] Review the remaining screens (Results, University overview, admission, chat, Compare, Saved + mobile).
- [ ] One deeper tree fetch (`depth` 8) to print exact colours and font sizes per frame for the design tokens.
- [ ] Steering files: `docs/design/product.md`, `docs/design/tech.md`, `docs/design/ui-design-system.md`.
- [ ] `docs/specs/phase-1.md` (Requirements / Design / Tasks checklist) → then phase 1 task by task.
- [ ] Re-run `npx vitest run` after any schema change; the full suite at the end of each phase.

## Open questions
- The design shows **three** countries (Germany, Netherlands, Sweden) and real university names with
  illustrative fees, while the MVP scope says 1–2 countries. Which is right for phase 1 sample data?
- Persian font family: needs extracting from the tree (Inter is used for Latin).
- Design already contains Compare + Saved screens, which the roadmap plans for phase 4. Build them in
  phase 1 or keep them for phase 4?
- `docs/db-schema.md` §6 items still open: embedding size 768 vs 384; structured admission fields;
  `sources` table vs inline `source_url`. (Deadlines is answered: the design shows them.)

## Decisions approved
- 2026-10-10 — git init + one branch per phase; commits use your own git name/email.
- 2026-10-10 — Step 1 approved; database schema approved; API contract written.
- 2026-10-10 — Figma access via the REST API with a personal token in `.env` (not MCP, not manual exports).
