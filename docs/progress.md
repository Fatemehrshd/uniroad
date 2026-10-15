# Uniroad — progress log

Updated: 2026-10-15 · Current phase: **Phase 3 — the assistant (spec written, awaiting approval)** · Branch: `phase-3-chat`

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

## Phase 3 — task status (branch `phase-3-chat`)

Spec: [`docs/specs/phase-3.md`](docs/specs/phase-3.md) — **approved 2026-10-15, all 7 questions answered.**
T1 done, T2 done (the chunker); the rest waits on the free key Q2 asks for.

What phase 3 starts from: `sources` holds **329 official pages / 3,690,705 characters** collected in phase 2,
`doc_chunks` is empty (the embedding model was left undecided — db-schema §6.1), the chat schemas and the
`/api/chat` + `/api/chat/feedback` contract already exist, and the Ask AI tab is the design's placeholder.
- [x] **T1 — record the decisions.** ✅ 2026-10-15: all seven answered as recommended — Gemini
      `text-embedding-004` (768, the column as built, no migration) and Gemini for the chat on the same
      key, a balanced similarity floor (≈0.35, top 6, tuned in T9), the rate limiter in memory, short
      quotes always linked, links only under an answer, and every one of the 198 stored pages indexed.
- [x] **T2 — the chunker.** ✅ `src/lib/chat/chunk.ts`: ~800 characters with ~100 of overlap, cut on
      paragraph and sentence boundaries, never mid-word. Checked against the real corpus — 198 pages
      become **4,158 pieces**, median 837 characters, none tiny, none mid-word.
- [~] **T3 — `db:embed`.** Written and dry-run verified (198 pages → 4,158 chunks → 42 batched
      requests), but the index is **not filled**: the embedding provider Q1 chose cannot be used from
      this machine. Google retired `text-embedding-004`, and `gemini-embedding-001` refuses inference
      here — *“User location is not supported for the API use”* — while Mistral and Cohere do not answer
      at all. Every other provider was probed and is reachable; the phase is built against **Hugging
      Face** (`intfloat/multilingual-e5-base`, 768 dimensions, multilingual) behind one file,
      `src/lib/chat/embed.ts`. **Waiting on a free `HF_TOKEN` in `.env`** to fill the index; the 701
      vectors the retired Gemini model produced are cleared automatically on the next run, because two
      models' vectors are not comparable.
- [x] **T4 — retrieval.** ✅ `src/lib/chat/retrieve.ts`: pgvector cosine search **filtered to one
      university**, top 6, with the similarity floor as its own pure function (`passesFloor`) so the
      threshold is testable without a database and visible in the code rather than buried in a `WHERE`.
- [ ] **T5–T10** — not started: the streaming route, feedback, the panel, the ten evaluation questions,
      tuning the floor, and the wrap-up. **The chat provider needs the same decision Q1 did** — Google
      is out for the same reason, Groq and OpenRouter are reachable and free, and Hugging Face would keep
      it to one token.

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
- The `doc_chunks.embedding` column is **768** wide (as built, and the migration created the HNSW index on it),
  so the size half of `docs/db-schema.md` §6.1 is settled; what is still open is *which* free embedding model
  produces 768-wide vectors. Needed in phase 3.
- The phase-2 file store is deliberately undecided (Supabase Storage is out). Phase 1 serves photos from
  `public/images/universities/`, so nothing is blocked. See phase 2 Q3.
- **Phase 2 is approved:** [`docs/specs/phase-2.md`](docs/specs/phase-2.md) — all 18 questions answered on
  2026-10-14 and recorded below; ten were the user's own decisions and eight were taken from the spec's
  recommendation. Nothing is built yet. Q1's fact is measured, not guessed: `pip` and `ensurepip` are absent on
  this machine, so a Python venv cannot bootstrap pip without an admin step.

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
