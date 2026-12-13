# Uniroad — progress log

Updated: 2026-12-13 · Current state: **4-country expansion (NL/DE/CA/IT), PhD support, official-site sync, & 1,039-page RAG corpus imported** · Branch: `phase-4-extras`

## Latest update (2026-12-13 — student visa guides, Canada first)
- New section `/[locale]/visa-guides` (nav: "Visa guides" / «راهنمای ویزا») with one article per country.
  Guides are typed data in `src/content/visa-guides/`, validated by `src/lib/schemas/visa-guide.ts`: a fixed
  section order, every sentence cites source ids, and every source must be on the guide's official domains.
- Only **Canada** is written (user's request: no other country for now). 14 IRCC / Government of Canada pages,
  checked 2026-12-13. Persian is our translation of the official English and says so on the page.
- University pages link to their country's guide in "Your next steps". The chatbot adds the guide as one page
  only when the question is about visas (`isVisaQuestion`), so it needs no embedding.
- Same day, from the approved suggestions: the document lists are tickable checklists saved in the browser;
  the Costs tab has a "money to show" calculator (official living-cost table + one year of tuition);
  `npm run visa:check` compares each source page's "Date modified" with the stored one, and a weekly
  workflow opens a `visa-sources` issue when one changed; below `lg` the header nav is a menu button.
- Next: add NL, DE, IT guides (one data file + one line in `src/lib/visa-guides/index.ts` each).

## Earlier update (2026-12-13 — 4-country Master+PhD coverage, live official sync & RAG corpus)

- **4-country research university dataset (`247` universities):** expanded coverage across Netherlands (`16`), Germany (`88`), Canada (`63`), and Italy (`80`) — filtered strictly to Master+PhD research universities (excluding applied sciences/FH/HBO/colleges) while retaining `bachelor`, `master`, and `phd` programmes (`1,138` total programmes: `215` PhD, `570` Master, `353` Bachelor), `137` costs (including `CAD`), `92` admission rules, `92` upcoming deadlines, `28` QS 2027 rankings, and `191` licensed Wikimedia Commons photos (credits in `src/lib/db/commons-photos.ts`).
- **Official website corpus for RAG & direct Sync:** crawled `1,039` live official university website pages into `data/raw/sources.json` and Postgres `sources` (`db:embed -- --dry-run` verified `1,039` pages -> `17,866` chunks ready for embedding once `.env` AI keys are populated). Added direct website re-sync (`src/lib/db/sync.ts`, `POST /api/admin/universities/[slug]/sync`, Admin UI Sync button, and `npm run db:sync`) with SSRF guard, system-CA TLS fallback, and SHA-256 change detection.
- **Languages & UI:** added `CAD` currency and French (`fr`) / Italian (`it`) programme language support across `src/lib/format.ts`, filters, cards, and `src/messages/{en,fa}.json`; added `CA`/`IT` and `247` Persian university/city names + summary translations to `data/staged/persian.json`.
- **Database import:** `npm run db:import` ran twice consecutively against local Docker Postgres (`127.0.0.1:5433`) with identical digest `6b7d8c6c27fd629cd96da3c67ff2f1fa5a31a3a6ee30763532b3eb67530b7073`.

## Earlier update (2026-12-13 — MVP hardening & 30-university NL+DE baseline)

- **Codebase fixes completed:** fixed past-deadline selection (`pickNextDeadline`), reset `verified` + added MVP `DELETE /api/admin/universities/[slug]/verify` unverify endpoint/UI, enforced `sources.is_active` in retrieval/embedding, batched multi-query embeddings + added conversational context queries, hardened rate-limit IP extraction (`cf-connecting-ip`/`x-vercel-forwarded-for`/`x-real-ip` before `x-forwarded-for`), sanitized chat error responses, removed fabricated `EUR`/`year` compare/query fallbacks, improved `pipeline/extract.py` event/navigation filtering & `FIELD_KEYWORDS`, chunked `/saved` slugs >24, switched pgvector ordering to `asc(distance)` for HNSW index usage, deferred `sources` stream event until non-refusal answer, added signed expiry + login rate limiting to admin sessions, removed unused Vercel AI SDK packages, and restored explicit `notFound()` + `connection()` handling in `/universities/[slug]`.
- **Full 30-university dataset integrated (`15 NL + 15 DE`):** updated `data/staged/universities.json` (409 programmes, 132 costs, 88 admission rules, 72 upcoming 2027/2028 deadlines, 28 QS 2027 rankings, 53 licensed Wikimedia Commons photos), normalized all 30 official `https://` `website_url`s, populated `institution_type` + `description_en`/`description_fa` + `city_fa` across all rows, and updated `data/staged/persian.json` + `scripts/import-data.ts` (`ADMISSION_TITLES_FA`).
- **Database import:** `npm run db:import` ran twice consecutively against local Docker Postgres with identical digest `51e593ee9d1b891687ce95cd40e993aa9811076f68a052a633cf273f9b03118a`.

## Local database (changed 2026-10-13)

The database is **no longer Supabase**. It is now Postgres 18 + pgvector in Docker on this machine:

- [`docker-compose.yml`](docker-compose.yml) — one service, `pgvector/pgvector:pg18`, publishes Postgres on
  **127.0.0.1:5433** (5432 belongs to the system PostgreSQL already installed here, so the container avoids it).
  Data lives in the named volume `uniroad-pgdata`; the mount point is `/var/lib/postgresql`, which is what
  Postgres 18 images require (mounting `/var/lib/postgresql/data` makes the container crash-loop).
- `DATABASE_URL` and `DIRECT_URL` in `.env` both point at it. `.env.example` now ships the same URLs, so a
  fresh clone only needs `docker compose up -d`.
- Verified: `docker compose up -d` → container healthy; `npm run db:migrate` applied
  `drizzle/0000_windy_eddie_brock.sql` (12 tables, the `vector` extension 0.8.7 and the `doc_chunks` HNSW
  index all present in `pg_tables`/`pg_indexes`); `npm run db:seed` wrote 5 universities / 11 programs /
  20 costs / 16 admission rows / 10 images / 10 deadlines / 5 rankings, and a second run printed the identical
  content digest `2d7eb510…` with unchanged row counts. `/en/universities`, `/fa/universities`,
  `/en/universities/technical-university-of-munich` and `/api/universities` all answer 200 from this database;
  `npm run typecheck` exit 0; `npm test` 77 passed.

Commands: `docker compose up -d` (start) · `docker compose logs -f db` (logs) · `docker compose down` (stop,
keeps data) · `docker compose down -v` (stop and wipe).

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
- [x] **T3 — design tokens.** Palette, type scale and radii from `tokens.json` into the Tailwind v4 theme in
      [`globals.css`](src/app/globals.css), plus `--danger-*`. The check page is
      [`/[locale]/design`](src/app/[locale]/design/page.tsx) with [`TokenSwatch`](src/components/design/TokenSwatch.tsx);
      `/en/design` and `/fa/design` both answer 200.
- [x] **T4 — shell.** [`AppHeader`](src/components/layout/AppHeader.tsx) (logo + nav + language pill),
      two-row mobile header, [`Footer`](src/components/layout/Footer.tsx), [`NavLinks`](src/components/layout/NavLinks.tsx),
      [`LocaleSwitcher`](src/components/layout/LocaleSwitcher.tsx) — the T2 stub is gone, and the switcher now
      keeps the query string (the T2 gap is closed).
- [x] **T5 — primitives.** `src/components/ui/`: button, input, select, card, badge, tabs, skeleton,
      breadcrumb, toaster (Sonner).
- [x] **T6 — errors and loading.** [`ErrorState`](src/components/states/ErrorState.tsx) + `EmptyState`,
      `NotFoundState`, `RetryButton`, [`error.tsx`](src/app/[locale]/error.tsx),
      [`not-found.tsx`](src/app/[locale]/not-found.tsx),
      [`global-error.tsx`](src/app/global-error.tsx), the `[...rest]` catch-all, and skeletons in
      [`skeletons.tsx`](src/components/states/skeletons.tsx) behind two `loading.tsx` files. All three
      boundaries were triggered by hand: a temporary throwing route for `error.tsx` (both locales), a temporary
      throw in the root layout for `global-error.tsx` (bilingual copy + digest + retry), `?country=XX` for the
      empty state, and `/en/nope` + `/fa/nope` for the hard 404. The temporary edits were reverted.
- [x] **T7 — database.** Drizzle tables mirroring db-schema, one migration, applied to the Docker Postgres.
      `npx drizzle-kit generate` prints **“No schema changes, nothing to migrate”**.
- [x] **T8 — seed.** [`scripts/seed.ts`](scripts/seed.ts) + [`seed-data.ts`](src/lib/db/seed-data.ts); two runs
      print the same content digest and leave the row counts unchanged.
- [x] **T9 — trust components.** [`TrustLine`](src/components/trust/TrustLine.tsx) (the spec's `SourceLine`),
      [`SampleBadge`](src/components/trust/SampleBadge.tsx), [`TrustBanner`](src/components/trust/TrustBanner.tsx),
      [`DeadlineChip`](src/components/trust/DeadlineChip.tsx). Seen on the university page as
      “SAMPLE DATA · Illustrative, not live facts · Source ↗ · Last verified: Not yet verified” on every block.
- [x] **T10 — home.** [`HomeContent`](src/components/home/HomeContent.tsx): hero, filter card, featured photo
      card, “A few places to begin”, trust banner. `/en` and `/fa` answer 200.
- [x] **T11 — results.** [`ResultsContent`](src/components/results/ResultsContent.tsx), `FilterPanel`,
      `ActiveFilterChips`, `SortSelect`, count, cards, empty state. Filters live in the URL, so a filtered URL
      reloads to the same list, and `?country=XX` renders “No universities match these filters”.
- [x] **T12 — university shell.** [`UniversityPage`](src/components/universities/UniversityPage.tsx):
      breadcrumb, hero with the photo credit line, stat strip, tabs, “Your next steps” card.
- [x] **T13 — university tabs.** [`tabs.tsx`](src/components/universities/tabs.tsx): Overview, Programs,
      Admission (Domestic / International switch), Costs (with the application-fee row), Insurance, and the
      Ask AI placeholder. All six answer 200 with `?tab=…`.
- [x] **T14 — contract additions + unit tests.** Tuition bands, language and sort in
      [`search.ts`](src/lib/schemas/search.ts) + [`filters.ts`](src/lib/filters.ts) + [`format.ts`](src/lib/format.ts),
      with 77 unit tests across 5 files.
- [x] **T15 — wrap-up.** This checklist, the verification commands below, and the hand-check list.

### Reproduce the whole verification

```bash
docker compose up -d                 # start Postgres + pgvector
npm run db:migrate && npm run db:seed
npm run typecheck && npm run lint && npm test
docker compose down                  # when you are done
```

Last full run, 2026-10-13: `db:migrate` applied cleanly, `db:seed` idempotent,
`typecheck` exit 0, `lint` exit 0 (no warnings), `test` **77 passed**, `build` exit 0.

### Hand-check list (2 minutes, both languages)

| # | Do this | Expect |
|---|---|---|
| 1 | open `/` | redirects to `/en`; hero, filter card, featured card, trust banner |
| 2 | click `فارسی` | the whole page turns RTL in Vazirmatn, numbers stay Latin |
| 3 | pick a field + country + degree on the home card, submit | `/en/universities?…` with the filters in the URL, chips and count matching |
| 4 | reload that URL | same list (filters survive a reload) |
| 5 | open `/en/universities?country=XX` | “No universities match these filters”, not a blank page |
| 6 | open any university | source line + “Last verified” under every block, photo credit in the hero |
| 7 | Admission tab → Domestic / International | the requirement list changes |
| 8 | Costs tab | the application-fee row is there |
| 9 | Ask AI tab | a bilingual “not available until phase 3” panel, not an error |
| 10 | type a bad URL, e.g. `/en/nope` | the 404 screen with `lang`/`dir` — **not** a blank page |
| 11 | narrow the window to 390 px on steps 1–6 | no horizontal scroll, no clipped text |

Steps 1–11 above were run on 2026-10-13 against `next dev` on 3000 and against a `next start` build on 3100;
steps 11's overflow check was measured at 300 px, i.e. narrower than the 390 px target, with zero overflowing
elements.

The dev server runs at **http://127.0.0.1:3000** (`npx next dev -p 3000`), shown in the Preview tab. Stop it
when you are done (Ctrl+C in the terminal that started it). A production check is
`npm run build && npx next start -p 3100`.

### Known limitations at the end of phase 1 (measured, not assumed)

1. **An unknown university slug answers `200`, not `404`** (screen and `noindex` are correct). A partially
   prerendered route flushes its shell before the profile is read, so the status can no longer change; turning
   it into a hard 404 belongs to phase 5 (SEO). Unmatched URLs (`/en/nope`) *do* answer a hard 404.
2. **The 404 screen needs JavaScript.** The server sends the shell and the client fetches the RSC payload
   (`__NEXT_CLIENT_RESUME`). With JS disabled you get an empty document.
3. **Dev-only:** the dev overlay reports one `Could not validate \`instant\`` issue on the catch-all route,
   because `notFound()` is thrown while `cacheComponents` validates the shell. The page renders correctly; the
   message is a diagnostic, not a failure.
4. `cacheComponents` + `partialPrefetching` **require `allowedDevOrigins`** when the dev server is reached as
   `127.0.0.1`; without it Next blocks `/_next/hmr` and the RSC resume, which showed up as a blank 404 page in
   dev while production was fine. Both spellings are allowed in [`next.config.ts`](next.config.ts).

## Phase 3 — task status (branch `phase-3-chat`) — **complete**

Spec: [`docs/specs/phase-3.md`](docs/specs/phase-3.md) — approved 2026-10-15 (7 questions); the provider
half of Q1/Q2 settled by measurement on 2026-10-16. **T1–T10 are done.**

What phase 3 inherited: `sources` held **198 official pages / 3.7 M characters** from phase 2, `doc_chunks`
was empty (the embedding model had been left undecided), the chat schemas and the `/api/chat` +
`/api/chat/feedback` contract already existed, and the Ask AI tab was the design's placeholder. The phase
turned that placeholder into a grounded assistant: it answers only from the stored official pages of the
university being asked about, links the pages it used under every answer, and says it does not know
instead of guessing.

**Run it**

```bash
docker compose up -d                 # Postgres 18 + pgvector on 127.0.0.1:5433
npm run db:migrate
npm run db:embed                     # chunk + embed the whole corpus (paced; see the note below)
npm run dev                          # then /en/universities/delft-university-of-technology?tab=ask-ai
npm run chat:eval                    # the ten questions, live
```

- [x] **T1 — record the decisions.** ✅ All seven answered 2026-10-15; the embedding and chat providers
      re-decided on 2026-10-16 from measurement, because Google cannot serve this machine at all
      (retired `text-embedding-004`; its successor answers *“User location is not supported”*) and the
      user supplied their own provider instead. Recorded in the spec §4 with the numbers behind each.
- [x] **T2 — the chunker.** ✅ `src/lib/chat/chunk.ts`: ~800 characters with ~100 of overlap, cut on
      paragraph then sentence boundaries, never mid-word, a short piece merged into its predecessor. On
      the real corpus **198 pages → 4,158 pieces**, median 837 characters. 9 unit tests name the two
      failures they prevent: a piece starting mid-word, and a fact in no piece at all.
- [x] **T3 — `db:embed`.** ✅ `scripts/embed.ts` (`npm run db:embed`, with `--dry-run`, `--limit N`,
      `--refresh`) plus migration `0005` (`embedding_model`, unique `(source_id, chunk_index)`) and
      `0006` (`vector(768)` → `vector(1024)`, HNSW index rebuilt). Three promises are kept in code: each
      chunk records the model that embedded it; each chunk is filed under its university (the join the
      schema cannot hold, and it **fails loudly** rather than writing a chunk nobody can find); and a
      page's chunks are replaced in one transaction, so a re-run is safe **and an interrupted run
      resumes** — a page already embedded by this model is skipped.
- [x] **T4 — retrieval.** ✅ `src/lib/chat/retrieve.ts`: pgvector cosine search **filtered to one
      university**, top 6, with the similarity floor as its own pure function (`passesFloor`) so the
      threshold is testable without a database and visible in the code rather than buried in a `WHERE`.
      `searchChunks` returns the unfiltered ranking, which is what let the floor be *chosen* rather than
      guessed.
- [x] **T5 — the route.** ✅ `POST /api/chat`. `src/lib/chat/prompt.ts` (pure) builds the grounded
      prompt; `chat.ts` streams from any OpenAI-compatible endpoint; `stream.ts` defines the wire parts
      and holds the refusal guard; `answer.ts` runs retrieval + model + stream in one place the route
      calls. Validation → rate limit → slug → retrieval all happen **before** the stream opens, so every
      failure before the first byte is plain JSON in the shared shape and every failure after it travels
      inside the stream.
- [x] **T6 — feedback.** ✅ `POST /api/chat/feedback` writes exactly one anonymous `chat_feedback` row
      and answers `{ "ok": true }`. Verified against the database, not just the status code: the row
      carries the rating, the locale, the question, the 300-character excerpt and the resolved
      university.
- [x] **T7 — the panel.** ✅ `src/components/chat/{AskAiPanel,AnswerSources,FeedbackPrompt}.tsx` — the
      conversation, the streaming answer, **the source links under each answer**, `Was this helpful?`,
      the disclaimer, the "try asking" chips and the honest no-information state with the university's
      own site. Both locales, RTL, 390 px.
- [x] **T8 — the evaluation.** ✅ `npm run chat:eval`: ten questions with their expected outcome, eight
      answerable and **two the corpus cannot answer**, run through the production path (the same
      retrieval, prompt, model call and refusal guard the route uses) rather than a copy of it.
- [x] **T9 — the floor.** ✅ Measured, not guessed. See below.
- [x] **T10 — wrap-up.** ✅ This file, the spec checklist, and the measured limitations below.

### The providers, and what decided them

The phase's original answers named Google for both jobs. Neither half works on this machine: the
embedding model was **retired**, its successor refuses inference from this location, and Mistral and
Cohere do not answer at all. The user supplied their own accounts, so both providers are now
**configuration rather than code** — an OpenAI-compatible endpoint read from `.env`, behind one file each
(`embed.ts`, `chat.ts`).

The embedding model was chosen by **measuring retrieval on this corpus**: one university's whole page set
(120 chunks of Delft), five answerable questions and four the pages cannot answer, scored with every
candidate for separation between those two populations.

| model | lowest answerable | highest unanswerable | separation |
|---|---|---|---|
| **voyage-4** ← chosen | **0.582** | **0.412** | **+0.170** |
| voyage-3.5 + `input_type` | 0.567 | 0.484 | +0.083 |
| voyage-3-large + `input_type` | 0.507 | 0.442 | +0.066 |
| voyage-multilingual-2 + `input_type` | 0.441 | 0.375 | +0.066 |
| voyage-3.5, plain | 0.541 | 0.547 | −0.006 |
| voyage-3.5-lite, plain | 0.514 | 0.571 | −0.057 |

Three things were learned rather than assumed. **`input_type`** (embed a stored page as a *document* and
a question as a *query* — Voyage's equivalent of the `e5` family's `passage: `/`query: ` prefix) is the
difference between a usable floor and none at all: without it the two cheapest models score an
unanswerable question *higher* than a real one. **The width had to move**, because Voyage publishes no
768-wide model and refuses to truncate to one (`Value '768' supplied for argument 'output_dimension' is
not valid`) — so `doc_chunks.embedding` is now `vector(1024)` and migration `0006` rebuilds the index.
And **the chat model obeys the grounding rules**: asked a fee question whose answer was in the numbered
context it replied `€19,906 per year`; asked about a swimming pool, and asked something it certainly knows
from training but the context did not contain, it answered with the refusal token both times.

### What the assistant does, end to end

```
POST /api/chat
→ validate (400) · rate limit (429) · resolve the slug (404)
→ embed the question as a query, pgvector cosine search filtered to that university, top 6
→ keep only chunks above the floor; if none, answer without calling the model at all
→ the first stream part is the SOURCES, then the answer, then done
→ if the model refuses, the refusal token is swallowed and the catalogue's sentence takes its place
```

Verified by hand against the running app (Delft, English):

```
data: {"type":"sources","sources":[{"sourceUrl":"https://www.tudelft.nl/…/tuition-fee-finances", …}]}
data: {"type":"delta","text":"For a non-EU BSc student (including UK), the tuition fee is €19.906 for 2026/2027."}
data: {"type":"done"}
```

— the figure copied exactly as the university publishes it, with the page that states it linked under the
answer. The error paths were checked the same way: `400 VALIDATION_ERROR` for a bad body and for a body
that is not JSON, `404 NOT_FOUND` for an unknown slug, `429 RATE_LIMITED` with a `Retry-After` once the
window is spent, and `{ "ok": true }` from the feedback route.

### The floor (T9)

**0.45**, against the spec's opening guess of 0.35. The measurement is what moved it: on this corpus the
*highest*-scoring unrelated chunk of an unanswerable question sits at **0.380**, while every answerable
question in the evaluation matches its page at **0.564 or above**. A floor of 0.35 therefore retrieves text
for *every* unanswerable question — handing the model irrelevant pages and leaving the refusal resting on
the prompt alone — while anything near 0.55 starts refusing answers the corpus does hold. 0.45 sits in the
gap with 0.07 of room below it and 0.11 above. This is the trade the decision named: refusing a
knowable answer is its own kind of wrong answer, and so is answering an unknowable one.

`npm run chat:eval -- --floor N` re-runs the whole set at a different floor, which is how the value was
chosen and how a future corpus change should re-check it. The ten questions, with the top similarity each
one scored against the filled index:

| question | top similarity | outcome |
|---|---|---|
| Delft — non-EU bachelor's tuition (EN) | 0.613 | answered **€19.906** |
| Delft — the same in Persian | **0.564** ← lowest answerable | answered **€19.906** |
| Delft — institutional fee, master's | 0.588 | answered **€25.633** (the MSc row, not the BSc one) |
| Delft — Dutch health insurance | 0.720 | answered from the insurance page |
| TU Eindhoven — master's fee outside the EU | 0.638 | answered **€21,700** |
| Utrecht — application fee | 0.677 | answered **€100** |
| Stuttgart — tuition outside the EU | 0.597 | answered **EUR 1,500** per semester |
| Twente — scholarship for non-EU master's | 0.591 | answered, with the scholarship page linked |
| Delft — tuition **and** insurance (two-part) | 0.566 / 0.512 (one search per clause) | answered, both pages linked |
| Delft — “Is there a swimming pool on campus?” | **0.380** ← highest unanswerable | **refused** — nothing cleared the floor |
| Delft — the same in Persian | 0.380 | **refused** — nothing cleared the floor |

The two populations do not overlap: the weakest question that *should* be answered sits 0.184 above the
strongest one that should not. The floor is 0.45 — 0.07 above the refusals and 0.11 below the weakest
answer — and the refusals happen **before the model is called at all**, which is what makes "I don't know"
a decision rather than a hope.

The evaluation is a *live* check, so it is the one test the network can affect, and on this machine that
showed: across four full runs the failures were 0–3 per run, and every one was a dropped connection
(`fetch failed`) rather than a wrong answer — the same flakiness that failed one `next build` on a Google
Fonts fetch and then succeeded on retry. That is why both adapters now retry a *connection that never
opened* separately and almost immediately (250 ms) while still waiting out a rate limit slowly: the two
failures want opposite treatment. One case can be re-run on its own with
`npm run chat:eval -- --only <id>`.

### The assistant is a floating chat, not only a tab

The panel first shipped inside the page, as the design's `Ask AI` tab. It is now **also a floating
button** — a circle with a chat icon in the bottom corner, on every page — that opens the conversation
over the page the way a support chat does. `src/components/chat/ChatWidget.tsx` owns the button, the
shell and the open/close state; `AskAiPanel` takes a `variant` and is the same conversation either way,
so the sources, the feedback row, the disclaimer and the honest "I don't know" answer are identical in
both places. **The tab stays**: it is the design's, it is deep-linkable (`?tab=ask-ai`), and removing it
would take a tab out of an approved design.

Three things make it honest rather than merely conventional:

- **It knows what it is about.** The university comes from the URL (`universitySlugFromPath`), because
  the assistant answers about one university at a time. On a page with no university in the path it
  *says so* and links to the list, instead of opening a chat that could only refuse.
- **It does not fetch a profile to print a name.** The subtitle names the university, which the page
  knows and the widget does not, so the name comes from the public API on first open — one request,
  cached for five minutes by the browser and for the session by the widget.
- **RTL mirrors it.** The button is anchored with logical properties (`end-5`), so it sits bottom-left in
  Persian, consistent with how every other control in this app mirrors.

Found while building it, and fixed: the path matcher expected `/universities/<slug>` while `usePathname`
hands over `/en/universities/<slug>`, so the widget offered to "browse universities" **on a university
page** — now both spellings are accepted and `src/lib/chat/__tests__/university-path.test.ts` pins them.
The widget's header and the panel both printed the `About <name>` line, which read as a stutter. And the
build itself caught the third: reading `usePathname` in a client component needs its own `<Suspense>`
boundary under `cacheComponents`, exactly as the header already had.

### The ingest's pace, and what it cost to learn

The embedding account is a free tier: **3 requests and 10,000 tokens per minute**, measured from its own
429 answer. The whole corpus is about 800,000 tokens, so the ingest is not fast, and four things had to be
right before it was not also wasteful:

1. **Chunks are packed across page boundaries.** Embedding a page at a time spends one of only three
   requests a minute on a page that has five chunks, and the token budget it saved is budget it can no
   longer use.
2. **The pacer hands out its remaining budget** instead of approving a batch someone else sized, so the
   batch stops being a number that has to be right in advance.
3. **It paces on the provider's own token count**, not on `chars / 4` — which is close for prose and
   short by a third for a fee table, and a short estimate is a request the provider refuses *after*
   counting it.
4. **It aims at 90% of the minute.** Aiming at the full minute produced a refusal every twenty seconds
   and **29 chunks a minute**; aiming at 90% holds a pace of about **44 a minute** with no refusals at
   all. Waiting for a window costs far more than the 10% it saves.

The run also taught a related lesson about the *serving* side: while the ingest was running, a chat
question's own embedding competed with it for the same three requests a minute, and the batch's patient
retry — up to ten attempts, waiting a minute between them — was the wrong shape for a person looking at a
spinner. Questions now have their own short budget (`embed.ts`: four attempts, fifteen seconds) and fail
quickly and honestly instead of hanging for minutes. **Do not run `db:embed` while serving.**

### Hand-check list (2 minutes, both languages)

| # | Do this | Expect |
|---|---|---|
| 1 | `/en/universities/delft-university-of-technology?tab=ask-ai` | the panel: `Ask Uniroad AI`, `About Delft…`, the disclaimer, two "try asking" chips, the composer |
| 2 | ask *“How much is the tuition fee for a non-EU student in a bachelor's programme?”* | a streamed answer containing **€19.906** and, under it, the TU Delft fees page as a link |
| 3 | ask *“Is there a swimming pool on campus?”* | the fixed no-information sentence **and the university's own website link** — no invented fact, no red error |
| 4 | click `Was this helpful? → Yes` | the row is replaced by the thank-you line, and one `chat_feedback` row appears |
| 5 | reload 1–4 on `/fa/…` | the whole panel in Persian RTL: `پرسش از یونیرود AI`, the answer in Persian, the **same** figures (numbers are copied, never translated) and the same links |
| 6 | narrow to 390 px | no horizontal scroll, the composer and the chips wrap, the streamed text stays inside the card |
| 7 | send an 11th message inside a minute | the toast for `errors.rateLimited`, and the composer still usable a minute later |

### Known limitations at the end of phase 3 (measured, not assumed)

1. **The rate limiter counts in memory, per instance** (Q4). On a platform running several instances the
   real ceiling is looser than the ten messages a minute the contract promises. A table would be exact
   and would cost a write per message; phase 5 can take that decision with the deployment in front of it.
2. **The ingest is paced to a free tier and takes about 1.5 hours** for the whole corpus. It is resumable
   and idempotent, so an interrupted run costs only the batch in flight.
3. **A question's embedding is a live upstream call on the request path.** If the embedding account is
   rate-limited or down, the answer is a `502` with a retry rather than a degraded answer — and if the
   ingest is running at the same time it is likely (see above).
4. **Retrieval is per university, always.** A question that spans two universities cannot be asked; the
   contract fixes one `universitySlug` per conversation, and that is a product decision, not a gap.
5. **The corpus is what phase 2 stored**, so the assistant is exactly as good as those 198 pages: a
   question whose answer is on a page we never read gets the honest "I don't know", which is what the
   evaluation's two unanswerable questions are there to check.
6. **Sources are labelled as being in their original language** rather than "in English": the corpus is
   mostly English but includes Dutch and German pages, and the earlier wording would have been wrong.
7. **The panel's Enter behaviour was fixed after the last interactive browser pass.** The bug is measured
   (the browser fires the keydown and never the form's `submit`), and the fix routes Enter to the same
   `ask()` the Send button calls — but the in-app browser pane stopped foregrounding the page part-way
   through the phase, and a backgrounded tab neither paints nor hydrates, so the fix could not be
   re-clicked. Worth one manual Enter press on first use.
8. **The floor is tuned to this corpus.** A substantially different corpus (another country, other page
   shapes) should re-run `npm run chat:eval -- --floor N` rather than inherit 0.45.

### One pre-existing defect fixed on the way

`npm test` was **red before phase 3 started** (and red at HEAD, verified in a clean copy): the
`universityCardSchema` test's fixture predated the project's own "every fact carries the page it came
from" rule and omitted `sourceUrl` on the featured programme and the deadline chip, so a schema that was
right was failing. The fixture now carries its sources and the test asserts the rule from both sides — a
card with sources parses, one without is refused. Phase 3's own suite is 38 tests across five files; the
whole run is **128 unit + 104 pipeline passing, `lint` clean, `typecheck` clean**.

## Phase 4 — task status (branch `phase-4-extras`) — **complete**

Compare, saved and a minimal admin panel — the three extras the roadmap puts in this phase. Spec:
[`docs/specs/phase-4.md`](specs/phase-4.md) (T1–T9, all ticked), with nine questions answered before any
code was written.

**Saved and compare live in the browser**, as phase 0 decided: one versioned key (`uniroad.lists.v1`), no
endpoint, no cookie, nothing about a reader leaving their machine. The rules are pure functions
(`src/lib/lists.ts`) so they are tested without a browser — saving twice refreshes the date instead of
duplicating, compare holds three and **refuses** a fourth rather than silently swapping one out, and
unreadable stored bytes read as an empty list rather than throwing during render.

**One store, not one per component.** `useLists` is a module-level store read through
`useSyncExternalStore`. The first version gave every card its own copy of the list, and the browser showed
what that costs: saving Delft and then Eindhoven left the store holding **only Eindhoven**, while Delft's
own card still read `Saved`. Two components writing from their own snapshots is a lost update; one cache
and one write path is not.

**The compare table reads the same response the university page reads** (`GET /api/universities/{slug}`),
and `src/lib/compare.ts` turns it into the design's seven rows — so one tuition cannot show two figures in
two places. Every row carries its own `Source ↗` line; a value we do not hold reads `Not in our data yet`
rather than being left blank or filled in, and a deadline row (whose record has no `trust` object) gets its
source link and **not** a "last verified" line we do not have.

Saved needs cards from slugs, so `GET /api/universities` gained one optional **`slug` filter** rather than
a second route that would have to be kept in step with the first.

**The admin panel is closed until it is opened.** `ADMIN_TOKEN` in `.env` is the whole credential; with it
unset the panel and its routes answer as if they do not exist, and the cookie carries an HMAC of the token
rather than the token. `npm run db:verify` and the panel's Verify button now call **one** function
(`verifyUniversityProfile`), which is what the script's own header always said they would. The editor
writes the profile's own fields and **not** the verified flag: verification is its own act with a cascade
over the whole profile, and a form that could set the flag alone would produce a page whose hero says
verified while every block under it says not.

### The four defects running it found

All four were found by **using the built app in a browser**, not by a test, and all four are fixed:

1. **Two cards, two copies of the list** — the lost update above. Measured: `saved` held only the second
   university while both cards read `Saved`.
2. **The shortlist's summary line listed everything** — "2 universities · Other fields of study ·
   Mechanical Engineering · Data Science · Computer Science · Business Administration · Bachelor ·
   Master". It reads each card's **featured** programme now, capped at two fields and two degrees.
3. **Persian counts printed Latin digits** — `همهٔ ذخیره‌شده‌ها · 2`. The phase's new number arguments are
   `{count, number}` now, like every other count in the catalogues.
4. **`last_verified` was UTC's day, not the reviewer's.** Verifying at 01:00 in Tehran on 17 October
   recorded **2026-10-16**, because UTC had not turned over. `localIsoDate` (with a test) fixes it; the
   profile used to check this was put back to `verified = false` afterwards.

### Hand-check list (5 minutes, both languages)

| # | Do this | Expect |
|---|---|---|
| 1 | `/en/universities` → `Save` on two cards, then reload | both cards read `Saved`, and they are still saved |
| 2 | `Save` + `Compare` on three, then `Compare` on a fourth | the bar reads `3 of 3 places filled`, and the fourth is refused with a sentence — nothing is dropped |
| 3 | open `/en/saved` | the shortlist name (editable), `2 universities · …`, `All saved · N` / `Recently saved`, the cards, `Before you apply` |
| 4 | click `Compare saved`, or `Compare` in the results bar | `/en/compare`: one column per university, seven rows each, every value with its own `Source ↗` line |
| 5 | `Remove` a column, then `Clear all` | the column goes, then the page shows the empty state |
| 6 | reload 1–5 on `/fa/…` and narrow to 390 px | RTL, Persian digits (`۲`), the sections stacked and nothing overflowing |
| 7 | `/en/admin` with no `ADMIN_TOKEN` set | "We could not find that page." — the panel does not exist |
| 8 | set `ADMIN_TOKEN`, open `/en/admin`, sign in with it | the university list with each profile's row counts and verified state |
| 9 | click `Verify` on a profile | its badge changes, and the public page reads `Last verified: <today>` |
| 10 | `Edit` a profile, change the English summary, save | the toast confirms, and the public university page shows the new text |

### Known limitations at the end of phase 4 (measured, not assumed)

1. **The panel edits the university profile only.** Programmes, costs, admission rows and deadlines are not
   editable from it; a reviewer who finds a wrong fee still fixes it in `data/staged/` and re-imports. Said
   plainly rather than implied to be a full CMS.
2. **There is no "un-verify".** A profile marked verified stays marked until `db:verify` runs again with
   corrected data or the row is changed directly; the panel's Verify is a one-way action.
3. **A not-found that happens after the shell has streamed answers HTTP `200`.** `/[locale]/admin` with no
   token, and an unknown university slug, both render the not-found page but answer `200` — the route's
   `loading.tsx` lets the shell go out before `notFound()` is thrown. Measured on both (the unknown-slug
   case predates this phase). It matters for phase 5's SEO, and the fix is a phase-5 decision.
4. **Saved and compare are per browser, not per reader.** Another device, a private window or cleared
   storage is an empty list; there is no login to carry it.
5. **A data defect found while checking the compare table, not fixed here:** Erasmus University Rotterdam's
   featured programme is stored as `"Find your bachelor programme in 5 steps"` — a page heading the
   pipeline's navigation filter let through. It is a phase-2 collection defect; the fix is a filter entry
   in `pipeline/extract.py`, not a phase-4 change.
6. **The compare table carries one programme per university** (the featured one), so it compares each
   profile's lead programme. Comparing two programmes of the same university is not possible.

## Audit of the whole project (2026-10-16, after phase 3)

A full pass over the app, the data pipeline and the assistant, with the RAG path looked at hardest. Every
item below was **measured or reproduced before it was changed**, and the ones with a rule to preserve have
a test. Nothing here was found by reading alone.

### The assistant (RAG)

1. **A question that asked two things was refused.** «شهریه و بیمه چقدر است؟» — the example in
   `docs/api-contract.md` §4 — scored **0.312** against Delft, *below* the 0.380 an unanswerable question
   scores, because one embedding of two topics is the average of them and close to neither. Since 0.312
   sits under 0.380, **no floor separates them**; lowering the threshold would only start answering
   questions the corpus cannot answer. `retrieve.ts` now searches each clause of the question and merges
   the results so every clause is represented. A clause must clear the floor on its own, and the whole
   question is always one of the searches, so splitting can only *add* pages, never lose one.
2. **A long answer broke the next question.** An answer over `CHAT_MAX_MESSAGE_CHARS` (1,000) went back
   as history and the *following* request failed `400 VALIDATION_ERROR` — reproduced with a 1,360-character
   answer. The model's cap is ~400 tokens, which is more than 1,000 characters. The panel now slices each
   message before sending it.
3. **The index kept serving text that no longer existed.** `db:embed` decided "already embedded" from the
   model name alone, so a page the importer had replaced was skipped and its old vectors stayed searchable.
   `doc_chunks.source_hash` (migration `0007`) records the text a chunk was made from, and a page is
   pending when that hash is not the stored one. Verified: marking one page's hash changed makes the next
   run report exactly that one page.
4. **A deadline was published as the wrong date.** `_find_deadline` took the *earliest* date in a clause,
   so an application window ("Bewerbungsfrist 01.05.2026 - 15.06.2026") published the day it *opened* as
   the day it closed; and `_CLAUSE_END` was `(?<!\d)\.(?!\d)`, which refuses to end a sentence at
   "…2026. The …", so two sentences stayed one clause. Both fixed, with tests, and the one wrong value
   already stored (Hamburg: 1 May → **15 July 2026**, the window's end) corrected in the reviewed staged
   data and re-imported. The page now reads "15 July 2026".
5. **A malformed source could kill an answer mid-stream.** The sources part was written outside the
   stream's `try`, and an empty title or an unknown `doc_type` would fail the contract's own schema. The
   part is now encoded before the stream opens (so a bad part is a plain error) and both fields have a
   fallback.
6. **The rate limiter was an amplifier.** It swept every remembered client on every request — O(clients)
   work per request, which a flood from many addresses turns into quadratic cost. Only the requesting key
   is pruned now, with a bounded sample when the map is full.
7. **`/api/chat/feedback` had no rate limit** — an unauthenticated write target. It is limited like the
   chat, from its own bucket so giving feedback does not spend a question.
8. **A dropped connection was treated like a rate limit**, so a transient network blip cost a whole
   answer after a fifteen-second wait. A connection that never opened is now retried at 250 ms; a rate
   limit is still waited out slowly.
9. **The 429 response bypassed the shared error helper.** It goes through `apiErrorResponse` now, with the
   `Retry-After` header it was hand-building around.

### The app

10. **Sorting did nothing.** `FilterPanel` rendered a hidden `sort` *and* `SortSelect` submitted one; the
    browser sent both, `readFilters` read the first, and the stale value always won. The hidden field is
    gone — verified: one `sort` in the form, and the three orders return different lists.
11. **A hand-typed URL crashed the results page.** `?q=a`, `?degree=diploma`, `?country=USA`,
    `?language=english`, `?field=Not-A-Slug` and `?page=9999` each reached the search schema, threw inside
    a server component and rendered the full-page error screen. `readFilters` now drops what the contract
    would refuse (three tests), so a bad filter is simply not applied.
12. **The results page said "Showing all 19 universities" while showing 12**, and seven universities were
    unreachable from the UI. There is a page control now, and the sentence is only used when it is true
    (everything on one page); otherwise it reads "Showing 13–19 of 19", in both locales.
13. **The disclaimer vanished after the first question** — the one sentence telling a reader to check the
    sources disappeared exactly when there was something to check.
14. **The panel yanked the reader to the bottom on every streamed token**, so an earlier answer could not
    be read while the next one arrived.
15. **Retry asked the same question twice**: it appended a second copy of the question instead of
    replacing the failed exchange.
16. **`text-body-lg` did not exist** (three elements silently fell back to 14px): the design's 15px/30
    step is now in the type scale.
17. **The language filter offered two of the three languages in the data** — Dutch-taught programmes could
    not be filtered at all.
18. **The Persian filter lists were ordered by their English names.**
19. **The university card labelled every fee "/ year"** whatever period it was, and the duration read
    "1 years".
20. **Save and Add-to-compare looked like buttons but were inert and silent** to assistive technology.

### The pipeline

21. **robots.txt was not enforced on the navigation walk** — a disallowed link was fetched anyway, the one
    rule the README states without qualification.
22. **Negative caching did not work**: only successful fetches wrote the HTML, but the cache required it,
    so every 404 and every unreachable host was re-requested on every run.
23. **One Commons API error ended the whole photo stage** — and because the registry is written after the
    loop, photos already downloaded were never recorded (files on disk with no credit line).
24. **The Persian for a deadline note was silently NULL**: the importer read a translation that
    `translatableStrings` never asked for. Deadline notes are provenance a reviewer checks and nothing
    displays, so they are now explicitly single-language rather than silently half-translated.

### The tooling

25. **`npm run chat:eval` never exited when it passed.** It reached the database through the app's shared
    pool (`getDb()`), which is cached on `globalThis` and has no close — perfect for a Next process, fatal
    for a script, because the open pool keeps Node's event loop alive. A run with any failure exited
    (`process.exit`), so the bug hid behind the failures: a *clean* run printed its summary and then sat
    there. `closeDb()` now exists and the eval calls it; a passing run finishes in about a minute and
    returns.

### Measured, and left alone

- **The panel's own chip "What documents do I need?" scores 0.386 against Delft** and usually refuses.
  Delft's stored pages do not contain a documents checklist — the refusal is correct, and the chip is the
  design's copy, so it stands (with this number recorded).
- **The chat rate limit is 10 messages a minute; the embedding account allows 3 requests a minute.** The
  contract's limit protects us from abuse, the provider's is a ceiling we can hit: a user asking faster
  than that gets a `502` with a retry, which is the honest answer. Recorded rather than papered over.
- **Short Persian questions that ask two things can still be refused.** «شهریه و بیمه چقدر است؟» leaves
  «بیمه چقدر است؟» at 0.394, indistinguishable from an unanswerable question at 0.380 — the embedding
  model does not separate them for a three-word cross-lingual query, so no threshold can. The options are
  a model with a smaller cross-lingual gap or a query rewrite, both of which cost more than this phase
  allows.
- **`data/staged/` is older than the page cache it was produced from** (staged 15 Oct 11:56Z, cache
  15 Oct 15:33Z). Re-running extraction today therefore changes three Leiden programmes and two deadlines
  for reasons unrelated to any code fix — so the corpus was **not** regenerated. The one wrong deadline was
  corrected by hand in the reviewed staged file instead.

## Phase 2 — task status (branch `phase-2-data`)

Spec: [`docs/specs/phase-2.md`](docs/specs/phase-2.md) — **approved 2026-10-14, all 18 questions answered.**
**Built through T13 and stopped at the three-university review checkpoint** (§4 Q17, and the roadmap's
“run it on 3 universities first and show me the results before scaling up”). Nothing has been scaled to
~30 yet; T11's second half, and T14, are still open.

- [x] **T1 — record the decisions.** All 18 questions answered and dated in the spec.
- [x] **T2 — pipeline skeleton.** `pipeline/` with `run.py`, `report.py`, `config.py`, `store.py` and a README
      stating the politeness rules; `data/raw/` ignored and `data/staged/` tracked. *Verified:*
      `python3 -m pipeline.run --help` prints the flags; `git check-ignore data/raw/x` matches and
      `data/staged/x` does not.
- [x] **T3 — Wikidata collector.** `pipeline/wikidata.py`, the `universities.wikidata_id` column and migration
      `0001`. *Verified:* 28 NL + 529 DE institutions collected; TU Delft (Q752663), UvA (Q214341) and TUM
      (Q157808) match their Wikidata item pages on QID, website, city, coordinates and founding year; a second
      run served entirely from cache.
- [x] **T4 — photo collector with the licence gate.** `pipeline/commons.py`, `naming.py`, `polite.py`, the
      licence tests, and `commons-photos.ts` extended with `phase`. *Verified:* three universities each got a
      chosen photo with author, licence and file page; four real `Category:CC-BY-NC-4.0` files were refused
      with a reason.
- [x] **T5 — polite page reader.** `pipeline/pages.py` and `pipeline/robots.py`. *Verified:* 20 requests then
      **0** on the second run (20 cache hits); a `Disallow`-ed path is skipped before the fetch and recorded.
- [x] **T6 — extractor.** `pipeline/extract.py` writes `data/staged/universities.json` and `rejects.json`.
      *Verified:* every non-null value carries a `source_url` and every empty block has a reason — checked by
      walking the staged file, not by eye.
- [x] **T7 — staged-record schema, fixtures and tests.** `src/lib/schemas/staged.ts` with tests over the real
      committed file, plus one saved page per pattern in `pipeline/tests/fixtures/`. *Verified:* a record with
      an empty `source_url` fails and the offending field is named; the suite is offline.
- [x] **T8 — importer.** `scripts/import-data.ts` + `npm run db:import`. *Verified:* two runs print the same
      digest (`94d22eb7…`) and leave the counts unchanged; a hand-edited file is refused with the field named.
- [x] **T9 — `sources` rows.** The corpus is upserted with `content_hash`, `fetched_at` and `doc_type`.
      *Verified:* 8 rows for 8 cached pages, every one with a hash and a publisher, and `doc_chunks` still 0.
- [x] **T10 — review command.** `scripts/verify-record.ts` + `npm run db:verify`. *Verified:* after verifying,
      Delft's page reads “Last verified: 14 Oct 2026” while the untouched sample profile keeps
      “Not yet verified” and its sample note; a record with no source is refused.
- [~] **T11 — three universities, then scale.** The three-university half is done and verified (§ below).
      Scaling to ~30 is **not started** — it waits for the review this checkpoint asks for.
- [x] **T12 — the Persian prose, written once and stored statically.** `data/staged/persian.json`, with names
      and cities by hand and free text translated by the agent. *Verified:* the importer refuses a missing
      translation instead of falling back to stale text, and no imported row has an empty Persian field where
      English has content.
- [x] **T13 — the degree filter tells the truth.** The filter renders the levels that have programmes.
      *Verified:* two options (bachelor, master) in `/en` and `/fa`, and a hand-typed `?degree=phd` answers
      the empty state.
- [ ] **T14 — phase wrap-up.** Waits for the scaled run.

### The nineteen universities this phase covers

Thirty were selected (15 NL + 15 DE, [`candidates.json`](../data/staged/candidates.json)) and the pipeline
was run over all of them. **Nineteen yielded a programme list**; the eleven that did not were deferred at the
review's decision, and the import now covers only the nineteen.

| what | universities | rows |
|---|---|---|
| a programme list | **19 / 19** | 303 programmes |
| a tuition figure (its own, or the university's for that level) | 19 / 19 | 186 programmes priced |
| any cost row | 6 / 19 | 16 rows |
| an admission row | 3 / 19 | 3 rows |
| a deadline | 5 / 19 | 5 rows |
| a licence-clean photo | 17 / 19 | 30 photographs |

Eleven Dutch, eight German. No row anywhere without a `source_url`; nothing `verified`; `doc_chunks` empty;
the import is idempotent at digest `4c8e487f…`; the results page counts 19 and answers 200 in both locales.

**Four of the nineteen stage a single programme** — Twente, TUM, Mannheim and Erlangen–Nuremberg — which is
below §1's "at least two programmes" bar. They are real, sourced rows, so they are kept rather than dropped,
and named in `candidates.json` under `below_the_two_programme_bar` so the gap is a record and not a silence.

### The eleven that are deferred, and why

They are in `candidates.json` under `deferred` with the reason, and in `rejects.json` in detail. All eleven
publish their catalogue as a **JavaScript application** rather than pages: TU Dresden's "SINS" search, and
Utrecht, Groningen, Twente, the VU, Tilburg, RWTH Aachen, KIT, Freiburg, Göttingen, Bonn and Cologne.

§4 Q16's first step was taken for each of them — the site's own machine-readable route. It works where a site
publishes one: UvA's `data-urlJSON` endpoint answers with 279 master's and 64 bachelor's programmes, read as
data, and the `Sitemap:` lines every `robots.txt` announces are now read and ranked too (that is how
Heidelberg and Darmstadt found their lists at all). Where a site publishes neither, the block is rejected with
a reason rather than guessed at.

The way back in is recorded, not lost: adding the URL each university publishes its catalogue at — twelve
hand-known entry pages, no new machinery — is the highest-yield fix, and it fits a file that is already
hand-kept and reviewed.

### Reproduce the run

```bash
docker compose up -d                                   # Postgres 18 + pgvector on 127.0.0.1:5433
npm run db:migrate
python3 -m pipeline.run --country NL --country DE      # institutions → photos → pages → extract
npm run db:import                                      # twice: the digest must not change
npm run db:verify -- --slug=delft-university-of-technology
npm run dev                                            # /en and /fa
```

Last full run, 2026-10-15: `typecheck` exit 0, `lint` exit 0, `test` **89 unit + 104 pipeline passing**,
`build` exit 0, `db:import` idempotent at digest `eef4dbf1…`.

### The review sample (§4 Q17 — deterministic)

The importer prints the same five every run, so the sample can be re-checked rather than trusted: Delft,
Nyenrode, TU Dresden, Groningen and Wageningen. The first three were reviewed in full earlier; TU Dresden
and Groningen are in the twelve with no programmes, which is itself what the sample is for.

### Known limitations at the checkpoint (measured, not assumed)

1. **A programme's tuition is sometimes the university's figure for its level**, which is the honest answer
   when the university prices by level — and the row says so (`tuition_scope`), on the page and in the API. What
   it is *not* is a per-programme verification: UvA publishes 5 of its 120 programmes' own fees, and the other
   115 carry the level figure because that is what UvA publishes for them.
2. **`institution_type` is null** for imported rows: Wikidata's `P31` was not part of the collection, so the
   page shows a university without “Public research university”.
3. **Descriptions are Wikidata's one-liners**, not an official “about” page — the pipeline reads no such page.
4. **The page reader stops at fifteen pages per university** (raised from eight at the review's request), which
   is where the language-requirement and deadline gaps now come from.
5. **A fee note is not stored** when the source sentence is not English (UvA's is Dutch); it is quoted in the
   run report instead, so no `_en` column holds prose in another language.

## Applied from the approved decisions (2026-10-10)
- `application_fee` added to `cost_category` in [`common.ts`](src/lib/schemas/common.ts) + a unit test;
  `docs/db-schema.md` §6 now records which questions are closed.
- `--danger-ink` `#B42318` / `--danger-soft` `#FEF3F2` added to the design tokens with measured contrast
  (6.57:1 on white, 6.05:1 on the soft red) — the Figma palette had no red at all.
- `source_url` stays inline on every record (db-schema §6.4 closed) and `sources` + `doc_chunks` remain for
  the chatbot text only.
- Phase 1 sample photos come from Wikimedia Commons with author + licence, not the design's AI illustrations.

## Open questions
- **§6.1 is closed, with a different number than it expected.** `doc_chunks.embedding` was built at **768** for
  Gemini's `text-embedding-004`, which cannot be used from this machine at all. The provider the phase runs on,
  Voyage, publishes no 768-wide model and refuses to truncate to one, so migration `0006` retyped the column to
  **`vector(1024)`**, rebuilt the HNSW index, and `EMBEDDING_DIMENSIONS` in `src/lib/chat/dimensions.ts` is the
  same number — the ingest refuses to write a vector of any other width rather than filling the index with
  vectors nothing can query. A future provider whose model is not 1024-wide means another migration, and that is
  a decision rather than a flag.
- The phase-2 file store is deliberately undecided (Supabase Storage is out). Phase 1 serves photos from
  `public/images/universities/`, so nothing is blocked. See phase 2 Q3.
- **Phase 5 is next and not yet specced:** release preparation — the 3–5 E2E tests over the main flow, base
  SEO (including the streamed-404 status recorded in phase 4's limitations), the API-key and `.env` review,
  and the Vercel deploy.

## Decisions approved
- 2026-10-17 — **The saved/compare store is one module-level store, not a state copy per component.**
  The first version gave every card its own `useState`, so two cards each wrote a list they had read at
  mount and one clobbered the other — measured in the browser, where the store held only the second
  university while the first card still read `Saved`. `useLists` now reads one cache through
  `useSyncExternalStore`, with the module's `storage` listener as the only cross-tab path.
- 2026-10-17 — **Compare holds three and refuses a fourth** with a sentence, rather than swapping the
  oldest out silently. The design draws three columns and reads "3 of 3 places filled"; dropping a
  university the reader chose, without telling them, is the kind of quiet wrong answer this project keeps
  refusing elsewhere.
- 2026-10-17 — **Compare reads `GET /api/universities/{slug}`, the same response the university page
  reads**, so a figure in the table cannot differ from the figure on the page. Saved (whose slugs are in
  the browser) resolves through one new optional **`slug` filter on the existing search endpoint** — no
  second route to keep in step.
- 2026-10-17 — **`All saved` and `Recently saved` are two orderings of one list**, not two lists: by
  university name and by when it was saved. Two lists would need a second count the design does not draw.
  The shortlist's name is an editable field rather than a heading, because a name nobody can change is a
  decoration.
- 2026-10-17 — **The admin panel is one token in `.env`, and unset means closed.** No user table (the
  project has no login), no password store for a single operator, and a cookie carrying an HMAC of the
  token rather than the token. With no `ADMIN_TOKEN` the page and its routes answer as if they do not
  exist. `UNAUTHORIZED` (401) joins the shared error codes for a wrong token.
- 2026-10-17 — **The panel's editor does not write the verified flag.** Verification is its own act with a
  cascade over the profile (`verifyUniversityProfile`, shared with `npm run db:verify`); a form that could
  set the flag alone would produce a page whose hero says verified while every block under it says not.
- 2026-10-17 — **`last_verified` is the reviewer's day, not UTC's.** `toISOString().slice(0, 10)` recorded
  a profile verified at 01:00 in Tehran on 17 October as `2026-10-16`; `localIsoDate` is the fix, with a
  test.
- 2026-10-16 — **Phase 3's provider is configuration, not code, and the model was chosen by measurement.**
  Google cannot serve this machine (the embedding model was retired; its successor answers *“User location is
  not supported for the API use”*, so no key fixes it), and the user supplied their own accounts. Embeddings:
  **Voyage `voyage-4`** at 1024 dimensions, chosen because it separated answerable from unanswerable questions on
  **this** corpus by 0.17 where the alternatives managed 0.08 or less — and because `input_type`
  (document/query), which the two cheapest models need to be usable at all, is worth more than the model name.
  Chat: the user's own OpenAI-compatible endpoint, checked against the grounding rules before it was trusted.
  Both live behind one file each (`src/lib/chat/{embed,chat}.ts`) and `.env` names; the measurements are in
  `docs/specs/phase-3.md` §4.
- 2026-10-16 — **`doc_chunks.embedding` migrated 768 → 1024** (migration `0006`), because Voyage publishes no
  768-wide model and its `output_dimension` argument accepts `[256, 512, 1024, 2048]` and refuses 768. The column
  follows the model rather than the other way round. The HNSW index is dropped and rebuilt in the same migration.
- 2026-10-16 — **The similarity floor is 0.45, not the 0.35 the spec proposed**, because 0.35 retrieves text for
  *every* unanswerable question on this corpus (their best unrelated chunk scores 0.38–0.48) while every
  answerable question matches at 0.55 or above. Measured, and re-measurable: `npm run chat:eval -- --floor N`.
- 2026-10-16 — **The ingest paces itself to the account's own limits and aims at 90% of them.** Measuring the
  provider's real token counts instead of trusting `chars / 4`, packing chunks across page boundaries, and
  leaving a 10% margin took the run from 29 chunks a minute with a refusal every twenty seconds to 44 a minute
  with none.
- 2026-10-16 — **An interactive embedding call gets a shorter retry budget than a batch one.** While the ingest
  is running, a question's embedding competes for the same three requests a minute; four attempts and fifteen
  seconds is the right shape for someone watching a spinner, and ten attempts with minute-long waits is the
  right shape for an unattended run. Do not run `db:embed` while serving.
- 2026-10-16 — **Enter in the composer now sends explicitly.** Measured in the app's own browser: the
  keydown reaches the input and the form's `submit` event never fires, so a question typed and entered
  went nowhere while the Send button worked. The input handles Enter itself now, with `preventDefault`
  (so a browser that *does* submit implicitly cannot send twice) and a composition guard, because Enter
  is also how a Persian input method commits a word and must not send a half-typed question.
- 2026-10-16 — **A dropped connection and a rate limit are retried differently.** A connection that never
  opened is retried almost immediately (250 ms, up to four times); a rate limit is waited out slowly. One
  full evaluation run lost three of ten questions to a single connection blip, and the fix took the next
  run to **10/10**.
- 2026-10-16 — **A stale test fixture was corrected rather than the schema loosened.** `universityCardSchema`
  requires `sourceUrl` on the featured programme and the deadline chip (phase 1's "every fact carries the page
  it came from"), and the test's fixture predated that rule, so `npm test` had been red at HEAD. The fixture now
  carries its sources and a second test asserts the requirement from the other side.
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
- 2026-10-13 — **Supabase is dropped.** The database is Postgres 18 + pgvector in Docker
  ([`docker-compose.yml`](docker-compose.yml), host port 5433) and `.env` points at it. Anything that named
  Supabase (spec, db-schema, tech steering, api-contract example, `.env.example`) was updated to match; the
  phase-2 file store is deliberately left undecided.
- 2026-10-13 — **`allowedDevOrigins: ["127.0.0.1", "localhost"]`** in [`next.config.ts`](next.config.ts), so the
  dev server behaves the same however it is addressed. Without it the RSC resume fetch is blocked as
  cross-origin and the 404 page renders blank in dev.
- 2026-10-13 — App icon added ([`src/app/icon.svg`](src/app/icon.svg), the header's indigo square + white
  graduation cap), so browsers stop requesting a missing `/favicon.ico`.
- 2026-10-14 — **Phase 2 Q1: the pipeline is stdlib-only Python** (`urllib.request`, `json`, `html.parser`), no
  `pip` and no venv. Measured basis: `pip` and `ensurepip` are absent and `python3 -m venv` cannot bootstrap
  pip without an admin step. Accepted cost: hand-rolled parsing for a few known page shapes, with an unparseable
  page becoming a rejected record rather than a silent skip.
- 2026-10-14 — **Phase 2 Q2: 15 Dutch + 15 German universities**, picked by the data criterion (official website
  in Wikidata + at least two English-taught programmes in our four fields), not from a ranking table. The five
  phase-1 universities stay in the set.
- 2026-10-14 — **Phase 2 Q5: Persian free text is machine-translated** rather than hand-written, with three
  rails: only free text is translated (numbers, dates, currencies and enum labels are copied), the translation
  is labelled as machine-translated in both languages next to `Source ↗`, and the source text's hash is stored
  so a changed page invalidates the translation. Names and cities stay hand-written.
- 2026-10-14 — **Phase 2 Q3: photos stay committed in `public/images/universities/`**, reached only through a
  small `imageUrl()` helper, so moving the bytes to MinIO or R2 later is a one-function change. MinIO was asked
  for and declined for three recorded reasons (the phase-0 steering decision explicitly rejected it; a laptop
  MinIO cannot serve Vercel in phase 5; it needs a second Docker service and an image-proxy route).
- 2026-10-14 — **Phase 2 Q11: no external translation API — the agent translates.** The user's words:
  *“ترجمه رو خودت انجام بده، نمیخوام api خارجی برای ترجمه بگیرم”*. The Persian prose is written during
  development and committed as static content in `data/staged/`, reviewed like any other content. No translation
  key is added to `.env`, nothing is translated at request time, and the `doc_chunks.embedding` question stays
  open for phase 3. The “machine-translated” label stays: the reader's question is whether the university wrote
  it, and the answer is no.
- 2026-10-14 — **Phase 2 Q12: master's and bachelor's programmes; phd deferred.** A phd page is read only where
  we are already on it for another reason. Because the degree filter offers three options and the data has two,
  **`phd` is hidden from the rendered filter until phd rows exist** (a new task, T13) while `?degree=phd` still
  answers the honest empty state.
- 2026-10-14 — **Phase 2 Q13: every programme is stored, whatever its subject.** The four study fields stay the
  only active filter options via `study_fields.is_active`; added field rows get a hand-written Persian name and
  `is_active = false`. The Programs tab stays truthful instead of looking complete while being partial.
- 2026-10-14 — **Phase 2 Q14: deadlines are collected in this phase**, only where an official admissions page
  states them, for the upcoming intake. Nothing inferred, nothing from an aggregator, and programme-level
  deadlines stay null unless the programme page states one.
- 2026-10-14 — **Phase 2 Q16: a page that cannot be read without JavaScript is rejected with a reason, and the
  university is replaced** if enough of them fail to reach ~30. The machine-readable route the site publishes
  itself is tried first. The licence gate and the `verified` flag are never loosened to make a number.
- 2026-10-14 — **Phase 2 Q17: review is three profiles in full, five at random, and every reject.** The rest
  imports as `verified = false`, `last_verified = null`, and the importer prints which five were sampled, so the
  sample is reproducible.
- 2026-10-14 — **Phase 2 Q4, Q6–Q10, Q15 and Q18: approved as recommended** (the user said *“بکن”* to taking the
  spec's recommendations). German programme data comes from official university pages, with DUO's RIO register
  (CC BY 4.0) used to check the Dutch lists; verification is a `db:verify` command that refuses records with no
  source; rankings are QS 2026 typed in by hand and never scraped; the sample rows are upserted in place and
  `is_sample` flips to false while `db:seed` stays as an offline fixture; a university's central fees page
  supplies the international tuition row; `sources` holds only the pages we parse; a card with no licence-clean
  photo shows a neutral placeholder; and programme titles stay the official Latin name. The rejected
  alternatives and the reasoning are in the spec, not only this line.
