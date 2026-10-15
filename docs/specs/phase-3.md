# Phase 3 — the assistant: answers grounded in the stored official text

**Status: draft, awaiting approval.** Branch `phase-3-chat` (from `phase-2-data`). Phase 2 is complete:
`19` universities with `303` programmes, `329` stored official pages (`3,690,705` characters) in `sources`,
and `doc_chunks` deliberately empty because the embedding model was undecided (db-schema §6.1).

Goal in one line: **the Ask AI tab stops being a placeholder — it answers questions about one university
only from the official pages phase 2 stored, links the page behind every answer, and says it does not know
rather than guessing.**

> The roadmap's instruction for this phase, verbatim: *“Implement phase 3 (chatbot and RAG). Answers must
> come only from retrieved text with source links. Test with 10 sample questions, including ones with no
> answer.”*

---

## 1. Requirements

### What exists at the end of phase 3

1. **A filled index.** `doc_chunks` holds the corpus cut into pieces: each chunk carries its `source_id`,
   its `university_id`, ~800 characters of the university's own text, a token count and its embedding.
2. **`npm run db:embed`** — the ingest: chunk, embed, write, idempotently, and record **which model**
   produced the vectors, so changing the model re-embeds instead of mixing two vector spaces.
3. **Retrieval**: a pgvector cosine search **filtered to the university being asked about**, with a
   similarity floor below which nothing is returned.
4. **`POST /api/chat`** — a streamed answer grounded in the retrieved chunks: the first part of the stream
   is the **sources**, the rest is the answer text; rate-limited to 10 messages per minute per IP; failures
   in the app's one `{ code, message }` shape.
5. **The Ask AI tab, built.** The panel the design already draws: the conversation, the answer streaming
   in, **the source links under each answer**, `Was this helpful?`, the disclaimer, and the honest
   no-information answer.
6. **`POST /api/chat/feedback`** writes one anonymous row into `chat_feedback`.
7. **An evaluation**: ten questions with their expected outcome, run against the imported universities,
   **including questions the corpus cannot answer**.
8. **Every answer links the page it used** — the review's rule, stated 2026-10-15: *"برای هر دیتایی که جمع
   میکنی، لینک اون صفحه سایت دانشگاه رو هم باید ارائه بدی."* An answer whose fact cannot be pointed at a
   stored page is not given.

### The rules this phase exists to enforce

- **Grounding.** The model answers from the retrieved text and nothing else. Not from training knowledge,
  not from the university's name, not from what a university like this usually charges.
- **Sources are shown, per answer, as links.** The stream's first part names them; the panel renders them
  as hyperlinks to the official pages, which is the same promise the `Source ↗` line makes everywhere else.
- **"I don't know" is a real answer**, not a failure: below the similarity floor, or when the retrieved text
  does not contain the answer, the assistant says so in the user's language and links the university's own
  site. The design already draws this answer (the insurance sentence in `copy.md`).
- **No new paid service, no new hosting.** Free tier only, and **at most one key** (Q2).
- **Nothing about the user is stored.** No login, no server-side history; the only row written is the
  anonymous feedback the design asks for.
- **Short extracts only.** The assistant quotes the official page briefly; it never reproduces a page.

### Not in phase 3

- Compare and saved (phase 4), the admin panel (phase 4), SEO and deployment (phase 5).
- **Chat about more than one university** — the contract fixes one `universitySlug` per conversation.
- **Server-side conversation history.** The client sends the last messages with each request (the contract
  already caps it at 12).
- Fine-tuning, agents, tools, or a second model. One question in, one grounded answer out.

### Acceptance criteria (each demonstrated with a command or a click path)

1. `npm run db:embed` fills `doc_chunks`, and running it a second time leaves the counts unchanged.
2. `SELECT count(*) FROM doc_chunks WHERE embedding IS NULL` → `0`, and every chunk's `university_id`
   matches the university its source belongs to.
3. On `/en/universities/delft-university-of-technology?tab=ask-ai`, asking *“How much is the tuition?”*
   streams an answer whose figure **appears in the retrieved text**, with the fees page linked under it;
   the same question on `/fa/…` answers in Persian with the same links.
4. Asking something the corpus does not answer (*“Is there a swimming pool?”*) returns the fixed
   no-information sentence and the official link — no invented fact.
5. `POST /api/chat` answers `400 VALIDATION_ERROR` for a bad body, `404 NOT_FOUND` for an unknown slug, and
   `429 RATE_LIMITED` on the eleventh message in a minute.
6. `Was this helpful?` writes exactly one `chat_feedback` row and the route answers `{ "ok": true }`.
7. `npm test` passes with the phase's unit tests — run **at the end of the phase**.
8. Persian is complete: every new string in both catalogues, the panel mirrors in RTL, and the fixed
   sentences come from the catalogues rather than the prompt.
9. `npm run chat:eval` prints ten questions with pass/fail, at least two of which have no answer in the
   corpus and must therefore be refused.
10. Nothing secret is committed; `.env.example` documents the one variable name the phase adds.

### Testing in phase 3

Unit tests for the **pure** parts, once, at the end of the phase:

- the chunker — boundaries, overlap, no mid-word cuts, a page shorter than one chunk, and that every chunk
  keeps its source;
- the similarity floor — a score above it is returned, below it is refused;
- the context/prompt builder — the retrieved pages are what goes in, and the no-answer key is fixed;
- the rate limiter — the tenth message passes, the eleventh does not, and the window resets;
- the stream's first part against `chatStreamMetaSchema`.

**No test calls a model or the network.** Live behaviour is checked by `npm run chat:eval` and by hand.

---

## 2. Design

### Where the pieces live

```
scripts/embed.ts                     chunk + embed `sources` into `doc_chunks`   (npm run db:embed)
scripts/eval-chat.ts                 the ten questions and their expectations    (npm run chat:eval)
src/lib/chat/chunk.ts                text → chunks (pure)
src/lib/chat/retrieve.ts             pgvector search, filtered by university, with the floor
src/lib/chat/prompt.ts               retrieved chunks + question → the messages sent to the model (pure)
src/lib/chat/rate-limit.ts           the per-IP window (pure)
src/lib/chat/answer.ts               retrieval + model + stream, in one place the route calls
src/app/api/chat/route.ts            POST — the streamed answer
src/app/api/chat/feedback/route.ts   POST — the feedback row
src/components/chat/…                the panel: message list, composer, sources, feedback
src/messages/{en,fa}.json            every fixed sentence, worded from copy.md
```

### Database

`doc_chunks` is already built — `vector(768)`, an HNSW cosine index, `university_id` denormalised so
"only this university" is fast. Phase 3 fills it. Two small additions, one migration:

| Change | Why |
|---|---|
| `doc_chunks.embedding_model text` (nullable) | A vector is only comparable with vectors from the same model. Recording it is what makes "the model changed, re-embed" possible instead of silently searching a mixed index. |
| unique `(source_id, chunk_index)` | Makes `db:embed` idempotent by construction: a re-run replaces a source's chunks instead of adding a second copy of them. |

Nothing else changes: `sources` already carries the text, its `content_hash`, the `doc_type` and the
publisher, and `chat_feedback` is already the design's shape.

### Chunking

About **800 characters** with about **100 of overlap**, split on paragraph boundaries where the page has
them and on sentence ends otherwise, never mid-word. A page shorter than that is one chunk. Chunk metadata:
`source_id`, `university_id`, `chunk_index`, `content`, `token_count`. Overlap exists so a fact that
straddles a boundary is still retrievable from one side.

### Retrieval

Cosine similarity over `doc_chunks` **where `university_id` = the university asked about**, top **6**
chunks above a **floor** (start at 0.35, tuned in T9 against the evaluation). Below the floor nothing is
returned and the answer is the fixed sentence — which is the mechanism that makes "I don't know" a
decision rather than a hope.

### Grounding

One system prompt, in English, that says: answer **only** from the numbered pages below; if the answer is
not there, reply with exactly the no-answer sentence; answer in the user's language; keep numbers, dates
and currency codes exactly as the source writes them; and never state a fee, deadline or requirement that
is not in the pages. Temperature 0. The retrieved chunks are passed as numbered context with their page
titles, so citing one is possible and citing a page we did not retrieve is not.

### The panel

`AskAiTab` becomes a client component. It keeps the design's furniture (`Ask Uniroad AI`, `About <name>`,
the disclaimer, the two "try asking" chips, `YOU` / `UNIROAD AI` labels, `Was this helpful?`) and adds:
the message list, a composer, the streaming answer, **the source links under each answer**, and the
no-information state. Errors use the shared `ErrorState` shape and the existing `errors.*` sentences.

### Persian

The corpus is English, and the assistant answers in the language it was asked in. Numbers, dates and
currency codes are **copied**, never converted or translated, for the same reason phase 2 copies them. The
sources are English pages, and the panel says so next to them, so a Persian reader knows what they are
opening.

---

## 3. Tasks (checklist — one logical change and one commit each)

- [ ] **T1 — Record the decisions.** This spec, with every question below answered and dated.
- [ ] **T2 — The chunker.** `src/lib/chat/chunk.ts` + its unit tests, on a saved fixture page.
- [ ] **T3 — `db:embed`.** The migration (model column, unique chunk index) and the ingest script.
      *Verified:* a second run changes no counts.
- [ ] **T4 — Retrieval.** `src/lib/chat/retrieve.ts`, filtered by university, with the floor as a pure
      function so it can be tested without a database.
- [ ] **T5 — The route.** `/api/chat`: validation, rate limit, retrieval, the stream, the sources part
      first, errors in the shared shape.
- [ ] **T6 — Feedback.** `/api/chat/feedback` and the row it writes.
- [ ] **T7 — The panel.** The Ask AI tab, both locales, RTL, 390 px, loading and error states.
- [ ] **T8 — The evaluation.** Ten questions, expected outcomes, including two the corpus cannot answer.
- [ ] **T9 — Tune the floor** against the evaluation, and record the chosen value with the numbers behind it.
- [ ] **T10 — Phase wrap-up.** `progress.md`, this checklist, and the measured limitations.

Each task ends with: how to run it, how to check it in Persian and English, and how to check it on mobile.

---

## 4. Decisions — what I need from you

**Q1 — The embedding model. (the blocking one)** The column is `vector(768)` as built (db-schema §6.1).
Options, all free:

| option | dimension | key? | notes |
|---|---|---|---|
| **Google Gemini `text-embedding-004`** *(recommended)* | **768** | yes, free tier | Matches the column exactly, no migration, one key for embeddings and the chat (Q2). |
| A local model (`Xenova/all-MiniLM-L6-v2` via `@xenova/transformers`) | 384 | **no** | Runs in Node; needs a migration to 384, a ~90 MB model download, and a slower ingest. Nothing leaves the machine. |
| Something else you prefer | ? | ? | A migration follows whatever it is. |

**Q2 — The chat model and its key.** The phase needs one model that can stream an answer in Persian and
English. Free-tier options: **Google Gemini** *(recommended — the same free key as Q1, so the project holds
one secret and one provider)*, Groq, or an OpenRouter free model. You said no external API for
*translation* (phase 2 §4 Q11) — that stands; this is the assistant's own model, which the roadmap asked
for. If you would rather hold **no key at all**, say so and the answer is a local model for both, with the
ingest and the answer running on this machine — slower, and phase 5's Vercel deploy would then need another
decision.

**Q3 — One provider or two?** Recommended: one. Two providers means two keys, two quotas and two things to
fail at request time, for no gain at this size.

**Q4 — The similarity floor and how many chunks.** My proposal: top 6, floor 0.35, both tuned in T9 by the
evaluation. If you would rather bias it towards refusing (fewer wrong answers, more "I don't know"), say
so and I raise the floor.

**Q5 — Where the rate limiter lives.** Recommended: **in memory**, per instance, which is what the free
tier allows without another service. The honest limitation: on Vercel each instance counts separately, so
the real limit is looser than 10/minute. The alternative — a table — gives a true limit and costs a write
per message.

**Q6 — Does the assistant ever quote a page verbatim?** Recommended: short extracts only, always with the
link, never a full page. Official pages are copyrighted even when they are public.

**Q7 — May the answer show the retrieved snippets, or only their links?** Recommended: **links only**, as
the design draws. The reader checks the page; the panel does not become a second copy of it.

If you would rather I simply pick the recommendations and move — Q1 Gemini, Q2 Gemini, Q3 one, Q4 as
proposed, Q5 in memory, Q6 short extracts, Q7 links only — say *“recommendations”* and I will record that
and start on T2.
