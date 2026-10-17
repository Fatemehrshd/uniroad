# Uniroad — database schema (proposal)

**Status:** proposed — waiting for your approval. Nothing is implemented yet.
**Target:** PostgreSQL 18 + the `pgvector` extension for the chatbot. Locally that is the Docker service
in `docker-compose.yml` (`pgvector/pgvector:pg18`, host port 5433).

---

## 1. The idea in one minute

There are three kinds of tables:

1. **University data** — what the user sees on the cards and on the university page.
   `countries`, `study_fields`, `universities`, `university_images`, `programs`,
   `program_deadlines`, `admission_requirements`, `university_costs`, `rankings`.
2. **Trust columns** — every data table above ends with `source_url`, `last_verified`,
   `verified` (and `is_sample` for the hand-made sample data). This is what powers the
   "Source / Last verified" line under each block in the UI.
3. **Chatbot memory (RAG)** — `sources` (one row per official page we stored) and
   `doc_chunks` (that page cut into small pieces, each with an embedding vector).
   Plus `chat_feedback` for the "Was this helpful?" button.

**Saved / compare lists are NOT in the database** — they live in the browser
(localStorage) as you decided. No login, so no user table.

---

## 2. Enums (fixed lists)

| Enum | Values |
|---|---|
| `degree_level` | `bachelor`, `master`, `phd` |
| `audience` | `domestic`, `international` |
| `cost_category` | `tuition`, `living`, `insurance`, `application_fee`, `other` |
| `cost_period` | `year`, `semester`, `month`, `one_time` |
| `doc_type` | `official_page`, `wikipedia`, `wikidata`, `commons`, `other` |
| `feedback_rating` | `helpful`, `not_helpful` |

---

## 3. Tables

### `countries` — tiny lookup table (1–2 rows for the MVP)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| code | char(2), unique | ISO code, e.g. `NL` |
| slug | text, unique | for the URL / filter, e.g. `netherlands` |
| name_en, name_fa | text | bilingual filter labels |
| is_active | boolean | only active countries appear in the filter |

### `study_fields` — the "field" filter (3–5 rows for the MVP)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| slug | text, unique | e.g. `computer-science` |
| name_en, name_fa | text | bilingual filter labels |
| sort_order | integer | order of the filter chips |
| is_active | boolean | |

### `universities` — one row per university
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| slug | text, unique | SEO URL: `/en/universities/university-of-amsterdam` |
| name_en, name_fa | text | |
| country_id | uuid → countries | used by the country filter |
| city_en, city_fa | text | |
| website_url | text | official site |
| institution_type | text, null | public / private (nullable, only if the source says so) |
| founded_year | integer, null | |
| student_count | integer, null | |
| summary_en, summary_fa | text, null | 1–2 lines for the photo card |
| description_en, description_fa | text, null | the "overview" block |
| logo_url | text, null | public URL once a file store exists (phase 2) |
| + trust columns | | `source_url`, `last_verified` (date), `verified` (bool), `is_sample` (bool) |
| created_at, updated_at | timestamptz | |

**Derived, not stored:** the degree badges and field chips on the card are computed from
this university's `programs`. The ranking badge comes from `rankings`.

### `university_images` — photos from Wikimedia Commons (a university has many)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities (delete cascade) | |
| storage_path | text | file path inside whichever store phase 2 chooses |
| alt_en, alt_fa | text | accessibility text |
| credit_author | text | photographer name — **required by the license** |
| credit_license | text | e.g. `CC BY-SA 4.0` |
| credit_url | text | Commons file page |
| width, height | integer | |
| is_primary | boolean | the card / hero image |
| sort_order | integer | gallery order |
| + trust columns | | |

### `programs` — one row per field × degree × university
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities (cascade) | |
| field_id | uuid → study_fields | |
| degree_level | `degree_level` | bachelor / master / phd |
| name_en, name_fa | text | program title |
| duration_months | integer, null | |
| languages | text[] | e.g. `{en}` or `{en,nl}` |
| tuition_amount | numeric(10,2), null | empty if the official page doesn't say |
| tuition_currency | char(3), null | e.g. `EUR` |
| tuition_period | `cost_period`, null | usually `year` |
| official_url | text | the **official program page** (the link the user clicks) |
| description_en, description_fa | text, null | |
| + trust columns | | |
| created_at, updated_at | timestamptz | |

Index: `(university_id)`, `(field_id, degree_level)` for the filter query.

### `program_deadlines` — intake dates (optional, see open questions)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities | always set (for university-wide deadlines) |
| program_id | uuid → programs, null | set when the deadline is program-specific |
| audience | `audience` | domestic vs international deadlines often differ |
| term_label | text | e.g. `Fall 2027` |
| opens_on, closes_on | date, null | |
| notes_en, notes_fa | text, null | |
| + trust columns | | |

### `admission_requirements` — the "Domestic / International" tabs on the detail page
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities | |
| program_id | uuid → programs, null | null = applies to the whole university |
| audience | `audience` | 👈 this makes the two tabs |
| degree_level | `degree_level`, null | null = applies to all levels |
| title_en, title_fa | text | e.g. "English language requirement" |
| description_en, description_fa | text | e.g. "IELTS 6.5 overall, no band below 6.0" |
| is_required | boolean | required vs recommended |
| min_gpa | numeric(4,2), null | optional structured extra |
| language_test | text, null | e.g. `IELTS`, `TOEFL` |
| min_language_score | numeric(4,1), null | e.g. `6.5` |
| sort_order | integer | display order |
| + trust columns | | |

### `university_costs` — the "Costs" and "Insurance" blocks
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities | |
| audience | `audience`, null | null = same for everyone |
| category | `cost_category` | tuition / living / insurance / application_fee / other (the design shows an explicit "Application fee" row) |
| label_en, label_fa | text | e.g. "Health insurance (per year)" |
| amount | numeric(12,2), null | |
| currency | char(3), null | |
| period | `cost_period`, null | |
| notes_en, notes_fa | text, null | |
| + trust columns | | |

### `rankings` — manual entry only (never scraped from QS)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities | |
| rank | integer | e.g. `61` |
| year | integer | e.g. `2026` |
| source_name | text | e.g. `QS World University Rankings` |
| source_url | text | link to the ranking page |
| notes | text, null | e.g. "subject ranking, not overall" |
| verified | boolean | false until you confirm it |
| created_at | timestamptz | |

Unique: `(university_id, source_name, year)` so the same rank can't be entered twice.

### `sources` — official text we stored for the chatbot (one row per page)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| url | text, unique | the official page we read |
| title | text | |
| publisher | text, null | usually the university name |
| doc_type | `doc_type` | |
| language | char(2) | `en` or `fa` |
| text_content | text | the cleaned text we extracted |
| content_hash | text | detects when the page changed |
| fetched_at | timestamptz | |
| is_active | boolean | false = ignore in chat answers |

### `doc_chunks` — the RAG pieces (this is what the chatbot searches)
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| source_id | uuid → sources (cascade) | |
| university_id | uuid → universities | **denormalised on purpose** so we can filter "only this university" fast |
| program_id | uuid → programs, null | |
| chunk_index | integer | position inside the source |
| content | text | ~500–800 characters of text |
| token_count | integer, null | |
| embedding | vector(1024) | the width of the embedding model we picked — see §6.1 |
| created_at | timestamptz | |

Indexes: `(university_id)`, and an HNSW index on `embedding` for cosine similarity search.

### `chat_feedback` — the "Was this helpful?" button
| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| university_id | uuid → universities, null | which chat it belongs to |
| question | text | the user's question |
| answer_excerpt | text, null | first ~300 characters of the answer |
| rating | `feedback_rating` | helpful / not_helpful |
| comment | text, null | optional free text |
| locale | char(2) | `en` or `fa` |
| created_at | timestamptz | |

---

## 4. One example row (universities)

> ⚠️ Every value below is **placeholder sample data** used only to show the shape.
> `is_sample = true` marks it, and the UI will show the "sample data" note. Phase 1
> replaces these rows with hand-made samples; Phase 2 fills real, sourced ones.

| column | value |
|---|---|
| id | `0b1f8c3e-...` |
| slug | `sample-university-amsterdam` |
| name_en | `Sample University Amsterdam` |
| name_fa | `دانشگاه نمونه آمستردام` |
| country_id | → `NL` / Netherlands |
| city_en / city_fa | `Amsterdam` / `آمستردام` |
| website_url | `https://example.org` (placeholder — real URL comes in phase 2) |
| institution_type | `public` |
| founded_year | `1632` |
| summary_en | `Sample text used to check the card layout.` |
| source_url | `https://www.wikidata.org/wiki/Q000000` |
| last_verified | `2026-10-10` |
| verified | `false` |
| is_sample | `true` |

And one matching child row in `programs`:
`field_id → computer-science`, `degree_level = master`, `name_en = "MSc Computer Science"`,
`tuition_amount = 16000`, `tuition_currency = EUR`, `tuition_period = year`,
`official_url = https://example.org/program` (placeholder), `verified = false`, `is_sample = true`.

---

## 5. Which page reads what

| Page / block | Reads from |
|---|---|
| Home: country + field filter options | `countries`, `study_fields` |
| Results page (filter by field / country / degree) | `universities` + `programs` (join) + primary image + best ranking |
| University page – overview | `universities` |
| University page – programs + official link | `programs` |
| University page – costs & insurance | `university_costs` |
| University page – admission tabs | `admission_requirements` (filtered by `audience`) |
| University page – ranking block | `rankings` |
| University page – photos gallery | `university_images` |
| Chat answers | `doc_chunks` → `sources` (+ `chat_feedback` after the answer) |
| Saved / compare | browser localStorage only |

---

## 6. Questions — resolved and still open

**Resolved** (after reading the exported Figma design and with your decisions on 2026-10-10):

1. ~~Embedding model / vector size~~ — **closed 2026-10-16, phase 3.** `vector(1024)`, for
   **Voyage `voyage-4`**, chosen by measuring retrieval on this project's own corpus. The column was
   built at 768 for Gemini's `text-embedding-004`, which cannot be used from this machine at all (the
   model was retired and its successor refuses inference here), and Voyage publishes no 768-wide model:
   its `output_dimension` accepts `[256, 512, 1024, 2048]` and refuses 768. Migration `0006` retyped the
   column and rebuilt the HNSW index. The model, the measurements and the alternatives are in
   [`docs/specs/phase-3.md`](specs/phase-3.md) §4 Q1.
2. **`program_deadlines` stays.** The design shows a deadline chip (`Deadline: 15 Jan 2027`) on the
   university card and a deadline row in the compare table, so deadlines are real data, not prose.
3. **Structured admission fields stay** (`min_gpa`, `language_test`, `min_language_score`). The compare
   table has an explicit `IELTS overall · 6.5` row, which is exactly `language_test` + `min_language_score`.
4. **`source_url` stays inline on every record.** The design shows `Source ↗ · Last verified: …` under
   every data block *and* on every row of the compare table, so a shared `sources` table would only add
   joins. `sources` + `doc_chunks` remain for the chatbot's stored text only.
5. **`application_fee` added to `cost_category`** (approved 2026-10-10) because the design shows an
   application-fee row. Implemented in [`common.ts`](src/lib/schemas/common.ts).

**Still open:** the embedding model/vector size (§6.1) and the photo credit for AI-generated illustrations
(phase 1 sample data uses Wikimedia Commons photos with author + licence, approved 2026-10-10).

---

## 7. What phase 2 actually added (2026-10-14)

The schema was approved before the pipeline existed, and building it changed five things. Each one is
here with the reason it was forced, because a column nobody can explain is a column nobody dares
touch.

| Change | Migration | Why the real data forced it |
|---|---|---|
| `universities.wikidata_id text unique` (nullable) | `0001` | Provenance and re-run dedupe: the same institution matched twice must stay one row. Planned in the phase-2 design. |
| `text_translated boolean` + `translated_from_hash text` on `universities`, `programs`, `university_costs`, `admission_requirements` | `0002` | The flag lets the page say "machine-translated" beside `Source ↗`, and the hash is the hash of the English the Persian was made from — so a changed source page **invalidates** the translation instead of leaving stale Persian behind. Planned in the phase-2 design. |
| `programs.tuition_scope` — a `tuition_scope` pgEnum of `programme` \| `university` | `0003` | **Not planned.** Every programme needed a tuition, and most universities publish it per level rather than per programme. A figure that is the level's must not be presented as the programme's own price, so the row says which it is and the page prints it. An enum, like every other fixed list here, so the database cannot hold a third answer. |
| `universities.city_en` / `city_fa` become **nullable** (were `NOT NULL`) | `0004` | **Not planned.** Wageningen University & Research has coordinates on Wikidata and no `P131` at all, so its city has no source. The phase's first rule is that a fact without a source is `null` rather than invented, and a `NOT NULL` column would have forced either a guess or dropping a real university. |
| `sources` rows written; `doc_chunks` still empty | — | Phase 3's corpus, collected while the pipeline is already on the page (§4 Q10). The embedding model is still undecided, so `doc_chunks` stays empty exactly as §6.1 says. |

Two things the phase deliberately did **not** change:

- **No column for a programme's translation basis.** `tuition_basis` exists in `data/staged/` so a
  reviewer can read why a figure was used; the page shows the machine-readable `tuition_scope` instead,
  which is what a reader in either language needs.
- **No `sources`/`doc_chunks` shape change** in phase 2. Its `embedding` column was later retyped by
  phase 3's migration `0006` to `vector(1024)` for the model that filled it (§6.1) — the only change to
  this schema since it was approved.

**Phase 4 added no migrations and no columns.** Saved and compare live in the browser, the admin panel
writes only columns that already existed, and verification sets `verified` / `last_verified`, which every
data table has carried since phase 1. The schema as approved is still the schema in the database.
