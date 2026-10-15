# Phase 2 — the data pipeline: real sourced data, licence-clean photos

**Status: approved 2026-10-14 — all 18 questions answered (Q1–Q18).** Branch `phase-2-data` (from
`phase-1-skeleton`), T1 done. Nothing is built yet. Phase 1 is complete and committed ([`phase-1.md`](docs/specs/phase-1.md),
[`progress.md`](docs/progress.md)).

Goal in one line: **the five hand-made sample profiles are replaced by roughly 30 real universities in the
Netherlands and Germany, every fact traceable to an official page, every photo licence-clean and credited,
and nothing invented when a source does not say it.**

> The roadmap's instruction for this phase, verbatim: *“Implement phase 2 (data pipeline). Never invent data.
> Run it on 3 universities first and show me the results before scaling up.”*

---

## 1. Requirements

### What exists at the end of phase 2

1. A **collector** that reads the institution list for the Netherlands and Germany from Wikidata
   (`P31/P279* → Q3918` university, `P17` country, `P856` official site, `P625` coordinates, `P571` inception,
   `P2196` student count, `P18` image) and writes it to `data/raw/`. Every value carries its Wikidata QID.
2. A **photo collector** that turns a Wikidata `P18` file — falling back to a Commons search — into a local
   image **only when the licence is readable and permissive**, recording `credit_author`, `credit_license`,
   `credit_url` (the file page) and the pixel size. A file whose licence cannot be read is **rejected, not
   guessed**.
3. A **page reader** that fetches the official pages we actually parse — the programme list, tuition and fees,
   admission requirements and deadlines, insurance, application fee — respecting `robots.txt`, with one request
   per host per second, a caching layer and a content hash per page.
4. An **extractor** that writes staged records as JSON in `data/staged/`, where every record carries the
   `source_url` of the page the fact came from, and a missing fact is `null` — never a placeholder, never a
   plausible-looking number.
5. A **reject log** (`data/staged/rejects.json`) that says, per record we could not source, *why*
   (page 404, `robots.txt` disallow, no licence, no official programme page, ambiguous value).
6. A **TypeScript importer** (`npm run db:import`) that validates the staged JSON with Zod and **upserts by
   slug**, idempotently, with a content digest that is stable across two runs — the same guarantee the phase-1
   seed already gives.
7. **~30 universities** across NL + DE, each with a real name, official website, city, at least two programmes
   in our four fields, the costs/admission/deadline rows we can actually source, and a licence-clean photo
   **where one exists** — a university with none keeps its data and shows the neutral placeholder instead
   (§4 Q15).
8. **A review queue.** Imported rows land `verified = false`, `is_sample = false`, `last_verified = null`;
   a row becomes `verified = true` with a `last_verified` date **only when a human checks it against its
   source**, through a small command (§4 Q6).
9. **`sources` rows are filled** — the official text we fetched, its `content_hash` and `fetched_at` — so
   phase 3 has its RAG corpus ready. `doc_chunks` stays **empty**: the embedding model is still undecided
   (db-schema §6.1).
10. The **sample-data note disappears by itself** on every block whose rows are no longer samples, because the
    UI already keys off `is_sample` / `verified`. No page code changes for that.

### Data in phase 2 — the rules this phase exists to enforce

- **Only two kinds of source:** Wikidata/Wikimedia for identity, location and photos; the university's own
  official pages for programmes, admission, costs and deadlines.
- **The line the roadmap draws:** academic ranking is **entered by hand, never scraped** — QS in particular.
  A ranking row is a title, a year, a number and a link to the page it was read on.
- **A fact without a source is not a fact.** It is `null`, and the block renders without it. Phase 1 already
  renders `null` correctly, so this costs no UI work.
- **Licence-clean photos only.** Permitted: CC0, public domain, CC BY, CC BY-SA. Refused: CC BY-NC, CC BY-ND,
  anything non-free or multi-licensed beyond what we can read clearly. Attribution travels with the file, and
  the credit we display follows CC's **Title · Author · Source · Licence** form.
- **Persian has two sources and neither is a guess.** Names and cities are written by hand; free-text prose is
  **translated by the agent during development — no external service, no API key — and committed as static
  content**, labelled as machine-translated wherever it is shown (§4 Q5 and Q11, answered 2026-10-14). Numbers,
  dates, currencies and enum labels are **copied, never translated**.

### Not in phase 2

- The chatbot and embeddings (phase 3), compare / saved / admin panel (phase 4), SEO and deployment (phase 5).
- **Automatic refreshing** of collected data. Phase 2 fetches once and stores what it saw; a scheduler and
  change-detection are post-MVP — though the `content_hash` we store is deliberately what such a job would need.
- **No new UI feature.** The three pages, the two API routes and the trust components already exist and are
  expected to render real data unchanged. If a real row breaks a page, that is a phase-1 bug to fix here.
- **No new paid service, no new hosting.** The photo store question (§4 Q3) and the translator question (§4
  Q11) are the only two that could have added one, and both answers were *no*.
- **No translation service at all.** The Persian prose is static content written once, by the agent (§4 Q11):
  the app never calls a translator, holds no translation key, and has one less thing to fail at request time.

### Acceptance criteria (each demonstrated with a command or a click path)

1. `python3 -m pipeline.run --country NL --limit 3` collects and stages **three** universities, and the run
   prints a per-record report: what was sourced, what was left `null`, what was rejected and why.
   *(These three are looked at and approved before the run scales up.)*
2. `npm run db:import` imports the staged records; running it **twice** prints the same digest and leaves every
   row count unchanged.
3. No invented values: `SELECT count(*) FROM universities WHERE source_url IS NULL` → `0`, likewise for
   `programs`, `university_costs`, `admission_requirements` and `university_images`. Every imported row is
   `is_sample = false`, `verified = false`, `last_verified IS NULL`.
4. Roughly 30 universities answer `200` on `/en/universities/<slug>` **and** `/fa/universities/<slug>`, and the
   results page count matches `SELECT count(*) FROM universities`.
5. Every imported image has a non-empty `credit_author` and `credit_license`, and the hero shows a credit line;
   a university with no licence-clean photo shows the neutral placeholder instead (§4 Q15). A licence we could
   not read appears **nowhere** in the database, and shows up in `rejects.json` with a reason.
6. Filtering by field + country + degree returns the new set, and the field/country/degree that were previously
   only sample data now reflect real programmes.
7. `npm run typecheck` exit 0, `npm run lint` exit 0, `npm test` passes with the new pipeline unit tests
   (extraction normalisation, the licence filter, staged-record Zod validation, slug/URL normalisation).
8. Persian is complete for imported data: no page shows an empty Persian block where English has content, and
   Latin programme titles stay LTR inside Persian sentences (`<bdi>`).
9. Nothing secret is committed: the run leaves `.env` untouched and `.env.example` documents any new variable
   name.
10. A machine-translated block is **visibly marked as machine-translated in both languages**, and its
    `Source ↗` link still points at the official page the English text was read from.

### Testing in phase 2

Unit tests only, on **saved fixtures** — never on the live network, so the suite stays fast and offline:

- licence classification (accept CC0/PD/CC BY/CC BY-SA, refuse NC/ND/unknown/multi),
- HTML → staged-record extraction against one saved page per pattern (fees page, programme page, admission page),
- normalisation: currency codes, ISO dates, city names, slugs, `null` preservation,
- the Zod schema for staged records (a record with an empty `source_url` must fail),
- the importer's upsert digest.

Playwright still belongs to phase 5.

---

## 2. Design

### Where the pieces live

```
pipeline/                 Python collector (stdlib only — see §4 Q1)
  run.py                  CLI: --country NL|DE --limit N --stage all|institutions|photos|pages|extract
  wikidata.py             SPARQL client: descriptive User-Agent, POST, ≤1 query/s, honours Retry-After
  commons.py              Commons imageinfo + extmetadata, licence gate, thumbnail download
  pages.py                polite fetch (robots.txt, 1 req/host/s, cache, content hash)
  extract.py              official HTML → staged records, per-fact source_url, explicit nulls
  report.py               the per-record report shown after a run
data/raw/                 fetched HTML, Wikidata JSON         ← gitignored (already in .gitignore)
data/staged/              the review queue: universities.json + rejects.json  ← committed, reviewable
scripts/import-data.ts    Zod validation + idempotent upsert into Drizzle
scripts/verify-record.ts  the review command that sets verified + last_verified
public/images/universities/   the photos, credited in src/lib/db/commons-photos.ts (as in phase 1)
```

`data/staged/` is **committed on purpose**: it is the diffable artifact a human reviews, and the only input the
importer reads. `data/raw/` is gitignored — it is reproducible noise.

### Why the split at `data/staged/`

Fetching and parsing HTML is unhurried, restartable and network-bound; importing is transactional and must be
idempotent. Splitting them means a bad parse is fixed and re-staged without touching the database, and an import
can be re-run with the network off. It also keeps the existing rule intact: **Postgres is written only by
TypeScript that uses the Drizzle schema**, so the pipeline never re-implements the schema in Python.

### Routes and pages

No new routes. The three pages and the two endpoints must render real data:

```
/[locale]                                  unchanged
/[locale]/universities                     unchanged  ?field=&country=&degree=&tuition=&language=&sort=&page=
/[locale]/universities/[slug]              unchanged  ?tab=…&audience=…
/api/universities                          unchanged
/api/universities/[slug]                   unchanged
```

The only expected change is data volume: `pageSize` defaults to 12, so ~30 rows already produce a second page —
worth checking by hand rather than assuming.

### Database

One small migration, and one behaviour change:

| Change | Why |
|---|---|
| `universities.wikidata_id text unique` (nullable) | provenance and re-run dedupe: the same institution matched twice must be one row; also the join key back to `P18`/coordinates |
| `text_translated boolean` + `translated_from_hash text` on the four tables that carry free-text `_fa` (`universities`, `programs`, `university_costs`, `admission_requirements`) | the UI can label machine-translated prose, and a changed source page invalidates the translation instead of leaving stale Persian behind (§4 Q5) — no provider column, because there is no provider (§4 Q11) |
| `sources` rows written for each fetched page | phase 3's corpus, collected while we are already on the page |
| `doc_chunks` left empty | embedding model undecided (db-schema §6.1) — unchanged |

No other schema change is planned. If the real pages force one (for example a cost category we do not have),
it is recorded in the spec and takes its own commit, exactly as `application_fee` did.

### Politeness and legality (non-negotiable, and part of the review)

- A descriptive `User-Agent` with a contact method, on **every** request — Wikidata, Commons and university
  sites alike. Wikimedia's policy allows blocking generic agents; ours must identify the project.
- Wikidata Query Service: ≤1 query per second, POST for anything non-trivial, honour `Retry-After`, cache the
  JSON — its limit is 60 s of processing per 60 s, counted per User-Agent + IP.
- Commons: `iiprop=url|size|extmetadata`, `iiurlwidth` around 1280; `extmetadata` is an expensive property, so
  request it for the files we intend to keep, not for search result pages wholesale.
- University sites: read `robots.txt` first and skip what it disallows; one request per host per second; cache
  every response; stop on repeated errors instead of retrying hard; never fetch anything behind a login.
- Photos are **downloaded and re-hosted**, not hotlinked: hotlinking is permitted but the file can move or be
  deleted under us, and we still owe attribution.
- Attribution strings are stored raw from the API and rendered as text, not HTML — `extmetadata` can contain
  markup and multi-licensed files are explicitly unreliable, which is why the gate is *reject on doubt*.

### Persian in phase 2 (§4 Q5 — answered: machine-translated, and labelled)

| Field | How it is produced |
|---|---|
| `name_fa`, `city_fa` | **written by hand** — ~30 names and their cities, one reviewed file |
| cost / admission **labels** | the existing dictionary (category + audience + period), never translated prose |
| programme titles | the official Latin name as today, with the Persian field name already beside it |
| `summary_*`, `description_*`, and cost/admission **notes** | **translated by the agent, once, during development** — no service and no key — and committed as static content in `data/staged/`; labelled in the UI, source hash stored, never fetched at request time |
| numbers, dates, currencies, enum labels | **copied unchanged** — a translated sentence may never restate a fee |

The label is a real flag, not a caption: a row whose Persian came from a translator carries it, and both the
university page and the results card print “machine-translated” next to `Source ↗`. That is the difference
between a translation we own and a fact we appear to have read.

### Ranking (§4 Q7)

Entered through one hand-written JSON file (rank, year, source name, source URL, notes) imported like the rest —
the only data in this phase whose source is a ranking table rather than a university page, and never scraped.

---

## 3. Tasks (checklist — one logical change and one commit each)
- [x] **T1 — Record the decisions.** ✅ Done 2026-10-14: all 18 questions answered — ten yours, eight taken from
      the spec's recommendation — and written into this spec and [`progress.md`](docs/progress.md); branch
      `phase-2-data` created and this spec committed. *Verified:* the status line reads “approved”, every
      question carries an `ANSWERED` marker with a date, and nothing in the spec still says “still open”.
- [x] **T2 — Pipeline skeleton.** `pipeline/` with `run.py`, `report.py`, the `data/raw` + `data/staged`
      directories, a `pipeline/README.md` that states the politeness rules, and `data/staged/` confirmed
      tracked while `data/raw/` stays ignored. *Verified:* `python3 -m pipeline.run --help` prints the flags;
      `git check-ignore data/raw/x` says ignored and `git check-ignore data/staged/x` does not.
      ✅ Done 2026-10-14. `pipeline/` with `run.py`, `report.py` and two support modules (`config.py`, `store.py`); `data/raw/` ignored, `data/staged/` tracked with a `.gitkeep`.
- [x] **T3 — Wikidata collector.** `pipeline/wikidata.py` + a `wikidata_id` column and its migration; collect
      all universities in NL + DE that have an official website. *Verified:* the raw JSON count printed, and for
      the three known institutions (TU Delft, UvA, TUM) the QID, website, city and coordinates match the
      Wikidata item page by eye.
      ✅ Done 2026-10-14. `pipeline/wikidata.py` + `universities.wikidata_id` (migration `0001`). 28 NL + 529 DE collected; TU Delft, UvA and TUM match their item pages; the second run used the cache.
- [x] **T4 — Photo collector with the licence gate.** `pipeline/commons.py`, licence classification with unit
      tests, `P18` first then search fallback, thumbnail download into `public/images/universities/`, and
      `commons-photos.ts` extended for both phases. *Verified:* run on **three** universities and show the
      chosen photo, author, licence and file page; deliberately feed it an NC-only file and see it rejected
      with a reason.
      ✅ Done 2026-10-14. `pipeline/commons.py` + `naming.py` + a shared `polite.py`; `commons-photos.ts` gained a `phase` field. Three universities photographed with credits; four real NC files refused with reasons.
- [x] **T5 — Polite page reader.** `pipeline/pages.py`: `robots.txt`, 1 req/host/s, cache, content hash,
      bounded retries. *Verified:* a second run serves from the cache (no network), and a
      `Disallow`-ed path is skipped rather than fetched.
      ✅ Done 2026-10-14. `pipeline/pages.py` + `robots.py` (most-specific rule matching — see the task note below). 20 requests, then 0 with 20 cache hits; a disallowed path skipped and recorded.
- [x] **T6 — Extractor.** `pipeline/extract.py` per source shape (fees, programme list, admission, deadlines,
      insurance, application fee) with per-fact `source_url`; records written to `data/staged/`. Scope settled by
      Q12–Q14:
      master's and bachelor's programmes, **every** subject, deadlines only where an official page states them.
      *Verified:* a run on the three universities produces staged JSON where every non-null value has a source,
      and `rejects.json` explains each missing one.
      ✅ Done 2026-10-14. `pipeline/extract.py`; programmes, costs, admission and deadlines with a per-fact `source_url`, and a reason for every gap.
- [x] **T7 — Staged-record schema + fixtures.** A Zod schema for the staged records (reusing the shared
      schemas), its unit tests, and the saved HTML fixtures they run on. *Verified:* a staged record with an
      empty `source_url` fails the test; the suite passes with no network access.
      ✅ Done 2026-10-14. `src/lib/schemas/staged.ts` + `persian.ts`, one saved page per pattern under `pipeline/tests/fixtures/`; `npm test` runs the Python suite too.
- [x] **T8 — Importer.** `scripts/import-data.ts` + `npm run db:import`: Zod validation, upsert by slug,
      `wikidata_id` dedupe, `is_sample = false`, `verified = false`, `last_verified = null`, stable digest.
      *Verified:* two runs print the same digest; row counts do not move; a hand-edited invalid record is
      refused with the offending field named.
      ✅ Done 2026-10-14. `scripts/import-data.ts` + `npm run db:import`; two runs print the same digest and move no counts.
- [x] **T9 — `sources` rows.** Store the fetched official text with `content_hash`, `fetched_at` and
      `doc_type`. *Verified:* `SELECT count(*) FROM sources` matches the number of cached pages, and
      `doc_chunks` is still empty.
      ✅ Done 2026-10-14. The corpus is upserted into `sources`; 8 rows, every one hashed, `doc_chunks` still empty.
- [x] **T10 — Review command.** `scripts/verify-record.ts` + `npm run db:verify`, setting `verified` and
      `last_verified` for one record and refusing to verify a record with no source. *Verified:* a record flips
      to `verified = true` with today's date, and the UI's “Last verified” line changes from
      “Not yet verified” to the date.
      ✅ Done 2026-10-14. `scripts/verify-record.ts` + `npm run db:verify`; the page's “Last verified” line changes and a record with no source is refused.
- [~] **T11 — Three universities, then scale.** ✅ Both halves ran. The three-university run is verified in
      full. The scale-up reached **30 universities** (15 NL + 15 DE, `data/staged/candidates.json`) and is
      reported honestly rather than as a count: **18 of the 30 yielded a programme list** (303 programmes),
      6 yielded a cost row, 28 a photo, and the twelve that did not are in `rejects.json` with a reason each.
      §1's criterion 7 ("each with at least two programmes in our four fields") therefore does **not** hold for
      those twelve, and §4 Q16's rule for that case — *replace* the ones we cannot source — is the decision
      [`progress.md`](docs/progress.md) hands back, with three options costed.
      ✅ Done 2026-10-15. Verified: every non-null value has a source, the import is idempotent
      (`eef4dbf1…`), nothing is `verified`, and all thirty pages render in both locales with a second results
      page.
- [x] **T12 — The Persian prose, written once and stored statically.** Translate the free-text `_fa` fields
      during development — numbers, dates, currencies and enum labels are copied, never translated — commit the
      result as static content in `data/staged/`, and store the source text's content hash beside it. No
      external service, no key, no runtime call. *Verified:* a translated row renders with its
      machine-translation note and its `Source ↗` link; every numeric and enum field is identical across both
      locales; and `git diff` shows the Persian text as reviewable content rather than something fetched at
      request time.
      ✅ Done 2026-10-14. `data/staged/persian.json`, content-addressed by the SHA-256 of the English; no imported row has an empty Persian field where English has content.
- [x] **T13 — The degree filter tells the truth.** Hide `phd` from the rendered degree options until phd rows
      exist, so the filter never offers a choice that returns nothing, while `?degree=phd` still answers the
      honest empty state. *Verified:* with the imported data the filter renders two options in `/en` and `/fa`,
      and a hand-typed `?degree=phd` shows the empty state rather than an error.
      ✅ Done 2026-10-14. The degree control lists the levels that have programmes; two options in both locales, and `?degree=phd` answers the empty state.
- [x] **T14 — Phase wrap-up.** ✅ Done 2026-10-15. [`progress.md`](docs/progress.md) carries the coverage
      table, the reproduce commands, the review sample and the limitations with their causes;
      [`db-schema.md`](docs/db-schema.md) §7 records the five schema changes the phase made and the two it
      deliberately did not; this task list is ticked with what was run.
      *Verified:* `typecheck` 0, `lint` 0, `test` **89 unit + 104 pipeline** passing, `build` 0, and the dev
      server serves `/en` and `/fa` for all thirty universities.

Each task ends with: how to run it, how to check it in Persian and English, and how to check it on mobile.

---

## 4. Decisions — all eighteen answered on 2026-10-14

Ten were your own calls — **Q1, Q2, Q3, Q5, Q11, Q12, Q13, Q14, Q16, Q17** — and eight were taken from the
recommendation in this spec: **Q4, Q6, Q7, Q8, Q9, Q10, Q15, Q18** (you approved that reading on 2026-10-14).
The reasoning is kept beside every answer, including the alternatives that were rejected, so a later phase can
see *why* rather than only *what*.

**Q1 — Python runtime. (ANSWERED 2026-10-14 — stdlib only)** You chose **stdlib-only Python**:
`urllib.request`, `json`, `html.parser` and `re`. No `pip`, no venv, no admin step — which is the only option
that works on this machine as measured (`pip` and `ensurepip` are both absent and `python3 -m venv` cannot
bootstrap pip). The cost is accepted and named: **hand-rolled HTML parsing**, so the extractor supports a few
known page shapes rather than becoming a general scraper, and a page whose shape we cannot parse becomes a
**rejected record with a reason**, never a silent skip.

**Q2 — Which ~30 universities. (ANSWERED 2026-10-14 — 15 NL + 15 DE, by the data criterion)** “Has an
official website in Wikidata **and** at least two English-taught programmes in our four fields (computer
science, data science, mechanical engineering, business administration)”, spread across cities and institution
types rather than taken from a ranking table (which would itself be the scrape we are avoiding). The five
phase-1 names — TU Delft, UvA, TUM, RWTH Aachen, Heidelberg — are real universities and stay in the set,
because all five satisfy the criterion. The frozen list lives in `data/staged/` and you see it before the
import runs.

**Q3 — Where the photos live. (ANSWERED 2026-10-14 — committed in `public/`, behind one helper)** You asked
whether they can go on **MinIO**, so the answer is recorded rather than dropped: *yes, technically* — it is
free, open-source and S3-compatible, and it would make a later swap a config change rather than a rewrite. Three
reasons not to take it now, kept here so the question does not have to be re-argued:

1. [`tech.md`](docs/design/tech.md) **explicitly rejected MinIO in phase 0** (“microservices, Redis, MinIO,
   any paid tier”) — taking it would be an explicit override of a steering decision.
2. **A MinIO on this laptop cannot serve production.** Phase 5 deploys to Vercel, which cannot reach
   `127.0.0.1`, so MinIO today still means a second store later — the same swap we would face from `public/`,
   just earlier and with more moving parts.
3. It adds a **second Docker service in `docker-compose.yml`** plus an image-proxy route, because `next/image`
   cannot optimise a URL it cannot reach and a browser must not be handed a private hostname — for a library
   that is currently 10 files and 4.0 MB.

**Decision:** the photos stay in the repository under `public/images/universities/`, committed at ~1280 px,
reached **only through a small `imageUrl()` helper**. Phase 1 already does this for 10 files; 30 universities at
one or two photos each is on the order of 8–12 MB, no new service, and the licence metadata sits in git next to
the bytes. The helper is precisely what makes MinIO, R2 or anything else a one-function change later.

**Q4 — Where German programme data comes from. (ANSWERED 2026-10-14 — official university pages, RIO as a check)**
Accepted as recommended, with the research kept because it is *why* the answer is not “scrape everything”: the
**Netherlands has an official machine-readable source** — DUO's RIO register, published as CSV under **CC BY
4.0** (institutions, programmes, recognitions; a RIO REST API is also registered). **Germany does not**: HRK's
Hochschulkompass exports are a partner arrangement and its downloads page calls them personal use only; DAAD's
International Programmes database has no public API or open licence; ELIAS's CSV export is described as for
institutions' internal use; and DEQAR is genuinely open (ODC PDDL, CSV + REST) but covers quality assurance, not
course catalogues.
**Decision:** programmes come from **official university pages in both countries**, with **DUO RIO used to check**
the Dutch institution and programme lists — not to fill admissions and fees, which RIO does not contain. Asking
HRK and DAAD for a data partnership is worth doing in parallel and must not block the phase. Using RIO as the
Dutch source of truth for the programme list is a real upgrade, deferred to a later phase.

**Q5 — Persian for real data. (ANSWERED 2026-10-14 — machine-translated, with three guard rails)** Your
decision: translate the official prose rather than hand-writing it. Recorded as you chose it, with three rails
so it does not quietly become invented data:

- **Only free text is translated.** Numbers, dates, currency codes and enum labels are copied, so a translated
  sentence can never restate a fee, a score or a deadline.
- **The translation is labelled.** Every block whose Persian came from a translator says so, in both languages,
  beside `Source ↗` — the reader can always tell official text from our rendering of it.
- **Provenance is stored.** The row keeps the hash of the English text it was translated from, so a changed
  source page invalidates the translation rather than leaving stale Persian prose behind.

**And it is static:** translated once, offline, committed — no service and no key (§4 Q11). The remaining work
is task T12.

**Q6 — How a record gets verified. (ANSWERED 2026-10-14 — a small command)** Accepted: `npm run db:verify --
--slug=…` sets `verified` and `last_verified` and **refuses a record with no source**. It is the same action the
phase-4 admin panel will call, so “verified means a human looked” stays enforceable rather than being a
convention in a Markdown file. Hand-written SQL and a review JSON the importer reads were both rejected for
that reason.

**Q7 — Ranking rows. (ANSWERED 2026-10-14 — QS 2026, typed in by hand)** Accepted: one row per university for
**QS World University Rankings 2026**, read from the public ranking page and **typed in by hand**, with `notes`
naming the ranking and stating that it was entered manually. Never scraped — the roadmap forbids QS scraping
explicitly, and this is the one dataset in the phase whose source is a table rather than a university page.

**Q8 — What happens to the phase-1 sample rows. (ANSWERED 2026-10-14 — upsert in place)** Accepted: the
importer **upserts by slug and flips `is_sample` to false**, so the five known universities become real data in
place and their sample programmes are replaced. `db:seed` keeps working as an offline fixture for tests and a
from-scratch demo, and the README states that `db:import` is the real path. Wiping and re-seeding was rejected
because it would throw away anything entered by hand.

**Q9 — Tuition that is not on the programme page. (ANSWERED 2026-10-14 — a central fees page row)** Accepted:
a `tuition` cost row per university with `audience = international`, whose `source_url` is the university's own
fees page, **plus** per-programme tuition where the programme page states it. For most Dutch and German
master's programmes the non-EU price is published centrally, so waiting for a per-programme figure would empty
the very filter (“annual tuition”) that phase 1 built — honest, and useless.

**Q10 — How much of the page text goes into `sources`. (ANSWERED 2026-10-14 — only the pages we parse)**
Accepted: store the text of exactly the pages we parse for data (programme pages, fees, admission, insurance) —
enough corpus for phase 3 to answer “refund, insurance, cost” questions without a second crawl. Broadcasting
the crawl now would collect text whose relevance nobody has judged.

**Q11 — Machine translation, or static Persian? (ANSWERED 2026-10-14 — no external service)** You picked
Gemini, then said it plainly — *“نمیخواد، همون ترجمه استاتیک باشه”* — and confirmed on 2026-10-14: *“ترجمه رو
خودت انجام بده، نمیخوام api خارجی برای ترجمه بگیرم”*. Recorded exactly that way:

- **The translator is the agent, during development** — not a service, not a script that calls one, and not a
  runtime dependency. The Persian prose is committed as static content in `data/staged/` and reviewed like any
  other content; changing it is a diff, not a deploy.
- **`.env.example` gains no translation variable** and the app holds no translation key.
- **The `doc_chunks.embedding` question stays open for phase 3** — the “the same key also gives 768-wide
  embeddings” shortcut went with the key.
- **The three rails from Q5 are unaffected:** only free text is translated, the label stays, the source hash
  stays. “Machine-translated” remains the correct label even when the machine is me — the reader's real
  question is *did the university write this Persian?*, and the answer is no.

### Questions this plan raised that were not in the first ten

These came out of re-reading the plan against the decisions above. They are scope decisions, not details, and
three of them change how much work the phase is.

**Q12 — Which degree levels, and how deep? (ANSWERED 2026-10-14 — master + bachelor, phd deferred)** The
extractor collects every **master's and bachelor's** programme the official list shows; phd only where a phd
page is already being read for another reason. The named consequence is handled rather than ignored: the degree
filter offers three options while the data has two, so **`phd` is hidden from the rendered filter until phd rows
exist** — a change to the filter's option list, not to the `degree` enum or the API contract — while a
hand-typed `?degree=phd` still answers the honest empty state. That is task T13.

**Q13 — Do we keep programmes outside the four study fields? (ANSWERED 2026-10-14 — keep everything)** Every
programme the official list shows is stored, whatever its subject. The four fields stay the **only active filter
options**, using `study_fields.is_active` — the flag the schema was built with for exactly this. Two readings
that follow: a field row the pipeline adds carries the official English field name with a **hand-written Persian
name** (the hand-written half of §4 Q5 is names), and `is_active = false` unless it is one of the four. The
Programs tab is then truthful instead of looking complete while being partial.

**Q14 — Deadlines in phase 2? (ANSWERED 2026-10-14 — yes, official pages only)** University-level deadlines
are collected for the upcoming intake, **only where an official admissions page states them**, with that page as
the `source_url`. Nothing is inferred, nothing comes from an aggregator, and a programme-level deadline stays
`null` unless the programme's own page states one. The deadline chip on the card and the deadline row in the
compare table therefore have real data behind them — which is the reason this was not deferred.

**Q15 — What does a card show when no licence-clean photo exists? (ANSWERED 2026-10-14 — a neutral placeholder)**
Accepted: a designed placeholder in the mark's style, with **no credit line**, and the rejected candidates
listed in `rejects.json` with their reason. Dropping the university was rejected — it throws away verified facts
over a photograph. Not an option either way: a non-free image, or an image whose licence we could not read.

**Q16 — What happens when an official page cannot be read without JavaScript? (ANSWERED 2026-10-14 — reject,
then replace)** Fixed before the first fetch, in this order: (1) look for the site's own machine-readable route
— many Dutch and German universities publish JSON or a plain server-rendered variant of their programme lists;
(2) if there is none, reject **that block** with a reason and keep the rest of the university's data; (3) if
enough universities fail that ~30 cannot be reached, **replace them with other candidates** — never loosen the
licence gate, and never mark a page we could not read as verified. The alternative (a headless browser, or an AI
extraction service) stayed declined, which is exactly why the order is written down instead of improvised
during T11.

**Q17 — How much do you personally review? (ANSWERED 2026-10-14 — three full, five at random, all rejects)**
You review the **first three profiles in full** (T11's whole point), then **five chosen at random from the
remaining 27**, and **the reject list in full**. Everything else imports as `verified = false`,
`last_verified = null` — honest and reversible, and the phase-4 admin panel is where the rest gets verified.
The importer **prints which five were sampled**, so the review is reproducible rather than “trust me”.

**Q18 — Programme titles in Persian. (ANSWERED 2026-10-14 — the official Latin title)** Accepted: keep the
official Latin title with the Persian field name beside it, as phase 1 already does. A translated title is a
claim about a *name*, and a name is the one thing we should not paraphrase — the student searches for the words
the university prints.
