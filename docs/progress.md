# Uniroad — progress log

Updated: 2026-10-10 · Current phase: **Phase 0 — foundations & design** · Branch: `phase-0-foundations`

## Done
- Read the roadmap (`uniroad-mvp-phases.html`) and the project rules.
- **Step 1** — `knowledge.md` (project summary, stack, data-trust, UI quality, git commit, testing, session
  and security rules) and this file. Initialized git + branch `phase-0-foundations` + `.gitignore`
  (`.env`, `.freebuff/`, build output and `node_modules` stay out of git). Verified: `.env` is ignored.
- Checked my image reading: I **can** see PNG files in the project folder (tested, then deleted the test
  image). I could **not** open the Figma link (HTTP 403, needs login); there is no Figma MCP tool here.
- **Step 2** — `docs/db-schema.md`: 12 tables + 6 enums, a trust block on every data table, an example row.
  Approved.
- **Step 3** — `docs/api-contract.md` (4 endpoints: search/filter, university details, chat streaming,
  chat feedback) and the shared Zod schemas in [`index.ts`](src/lib/schemas/index.ts) with
  [`schemas.test.ts`](src/lib/schemas/__tests__/schemas.test.ts).
  Verified: `npx tsc --noEmit` clean, `npx vitest run` → **17 tests passed**.
- Minimal tooling added for those schemas: `package.json` (zod 4.6.5, typescript 5.9.3, vitest 3.2.7),
  `tsconfig.json` (strict), `.env.example` and a local `.env` (gitignored, token still empty).
  `npm audit --omit=dev`: **0 vulnerabilities**. Three advisories are dev-only (vitest → `tinypool`,
  `@vitest/mocker`); fixing them needs `--force` with breaking changes, so I left them.

## Next
- [ ] Commit phase 0 docs (waiting for the git name/email to put on the commits).
- [ ] Figma: create a free token with the `file_content:read` scope, paste it into `.env`
      (`FIGMA_ACCESS_TOKEN`) — never in chat. Then I export the frames as PNGs into
      `docs/design/screenshots/` and read them.
- [ ] Steering files the roadmap asks for: `docs/design/product.md`, `docs/design/tech.md`,
      `docs/design/ui-design-system.md` (knowledge.md points to the last one).
- [ ] Phase 1 (project skeleton, Supabase, sample data, pages) starts only after you approve it.
- [ ] Unit tests in `src/lib/schemas/__tests__/` must be re-run after any schema change
      (`npx vitest run`) — they are the contract's guard rail.

## Open questions
- **Git author name/email** — nothing is configured, so the two phase-0 commits are waiting.
- **Schema details from `docs/db-schema.md` §6** (not blocking, still open): embedding size 768 vs 384;
  keep `program_deadlines` or fold deadlines into admission text; keep structured admission fields
  (`minGpa`, `languageTest`, `minLanguageScore`); `sources` table vs only inline `source_url`.
- **Design still unseen**, so the field lists are based on your written rules and the roadmap, not the
  Figma file. Expect small adjustments once I can see the screens.

## Decisions approved
- 2026-10-10 — Initialize git in this folder; one branch per phase (`phase-0-foundations`).
- 2026-10-10 — Step 1 approved; proceed to step 2.
- 2026-10-10 — Database schema approved; write the API contract (step 3).
- 2026-10-10 — Figma access: I use the Figma **REST API** with a free personal token in `.env`
  (not MCP, not manual screenshots).
- 2026-10-10 — Git commits will use your own name and email (you will provide them).
