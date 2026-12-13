# Uniroad — project knowledge

**What it is:** A study-abroad platform. Users filter universities by field, country (multi-select) and
degree level (Bachelor / Master / PhD), see photo cards, and open a university page (overview, programs,
official program link, ranking, costs, insurance, admission requirements split into domestic vs
international students). Users can compare and save universities (browser-only for now) and chat with an
AI assistant about one university (refunds, insurance, fees, visas). The UI is bilingual: English (LTR)
and Persian (RTL).

**MVP scope:** 4 countries (NL, DE, CA, IT), Master+PhD research universities (~247 institutions), 3–5 fields, Bachelor/Master/PhD levels, official website sync & RAG chatbot. No login, no payments, no mobile app.

## Stack (do not add more without asking)
Next.js + TypeScript + Tailwind + shadcn/ui · next-intl (fa/en + RTL) · Zod · Drizzle ORM ·
PostgreSQL + pgvector (local Docker in development, see `docker-compose.yml`) · OpenAI-compatible AI client (chatbot & embeddings) ·
Python only for the data pipeline. One modular monolith with clean folders. No microservices, no Redis, no
MinIO. Free tiers only.

## Data trust (core product rule)
- University/program basics + photos: Wikidata / Wikipedia / Wikimedia Commons (store author + license,
  show the credit).
- Admission rules, deadlines, fees: official university pages only. Never invent data — leave it empty if
  not found.
- Every record stores `source_url`, `last_verified` date and a `verified` flag.
- Every data block in the UI shows "Source" + "Last verified" (plus the "sample data" note while data is sample).
- Rankings: manual entry only (rank, year, source name, source link). Never scrape QS.
- Validate everything with Zod before saving.

## UI quality rules
Reusable components. Skeleton loading (`loading.tsx` + shadcn Skeleton). One shared `ErrorState` component
used by `error.tsx`, `not-found.tsx` and `global-error.tsx`. All API errors in one shape: `{ code, message }`.
Toasts via Sonner. User-facing text in Persian and English, never raw technical errors.
Design: follow the Figma file (see `docs/design/`); design tokens and components live in
`docs/design/ui-design-system.md` (see that file instead of copying it here).

## Git commits
Conventional Commits: `type(scope): subject`. Types: feat, fix, refactor, test, docs, style, chore, build,
ci, perf. Scopes: ui, db, api, chat, data, i18n, admin. Imperative, specific, 40–72 characters, no period.
Optional short body explaining WHY. One logical change per commit, commit after each finished task on the
phase branch. Never commit `.env` or real keys. One git branch per phase.

## Testing policy
Minimal and fast. Unit tests only for core logic (university filtering, Zod validation of collected data,
chatbot grounding rules, API error format). Only 3–5 Playwright E2E tests for the main user flow (roles and
text, not CSS classes). No tests for styling or trivial components. Run only related tests after each task;
run the full suite at the end of each phase. Never modify or delete a test just to make it pass — explain
the failure in simple words and ask.

## Session rules
Read this file and `docs/progress.md` first. Small tasks only; never try to finish a whole phase in one
session. Update `docs/progress.md` at the end of every task (what is done, what is next, open questions,
decisions approved). Keep this file under 60 lines and `docs/progress.md` short. Stop after each step and
wait for approval.

## Security
API keys live only in `.env`, never in code or git — keep `.env.example` up to date. Never print or ask for
real keys in this chat.
