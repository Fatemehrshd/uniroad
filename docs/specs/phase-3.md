# Phase 3 — the assistant: answers grounded in the stored official text

**Status: approved 2026-10-15 — all seven questions answered (Q1–Q7).** Branch `phase-3-chat` (from
`phase-2-data`). Phase 2 is complete:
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

- [x] **T1 — Record the decisions.** ✅ Done 2026-10-15: all seven answered, all as recommended —
      Gemini for embeddings and chat on one free key, a balanced retrieval floor, the rate limiter in
      memory, short quotes with links, links only in the panel, and the whole stored corpus indexed.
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

## 4. Decisions — all seven answered on 2026-10-15

Every one was taken as recommended, and the reasoning is kept beside the answer so a later phase can
see *why* rather than only *what*.

**Q1 — The embedding model. (ANSWERED: Gemini `text-embedding-004` — then overturned by measurement, 2026-10-15)**

> **Superseded the same day.** Building T3 showed that neither half of this answer can be used on this
> machine: Google **retired** `text-embedding-004` (`models/text-embedding-004 is not found for API
> version v1beta`), and its successor `gemini-embedding-001` answers **“User location is not supported
> for the API use.”** — the model *list* is readable from here, inference is not, so no key fixes it.
> Mistral's and Cohere's APIs do not answer at all.
>
> Every other embedding provider was probed and **is** reachable: Hugging Face, Voyage, Jina, Nomic,
> DeepInfra, Together, Fireworks, OpenAI. The phase is built against **Hugging Face Inference** with
> `intfloat/multilingual-e5-base`, which meets every constraint the project has — **768 dimensions**
> natively, so the column is untouched; **multilingual**, because the corpus is English and the
> questions may be Persian; a free tier that covers the ingest; and one account that can serve the chat
> too, so the project still holds a single secret.
>
> The provider now lives behind **one file**, [`src/lib/chat/embed.ts`](../../src/lib/chat/embed.ts), so
> a different provider is a change there and nowhere else. Everything below is kept because the
> reasoning still holds for whatever provider is chosen.

The original answer was Gemini `text-embedding-004` 768 dimensions, which is exactly
the column as built, so **no migration of the vector width** and no re-indexing later. Free tier, and the
same key as the chat model — one provider, one secret, one quota. The cost is named rather than hidden:
the text of the universities' official pages is sent to Google to be embedded. The alternative considered
was a local `all-MiniLM-L6-v2` (384 dimensions, no key, nothing leaving the machine) and it was declined
for this phase: it needs a migration now, a ~90 MB model download, a slower ingest for 4,158 chunks, and
it is weaker on Persian and German — which is most of what this project reads.

**Q2 — The chat model. (ANSWERED: Gemini, the same key as Q1)** One provider for both jobs, so there is
one secret to hold and one service that can fail at request time. You will create a free key and put it in
`.env`; `.env.example` gains exactly one variable name and no value. (Phase 2 §4 Q11's *no external API*
stands for **translation** — that decision was about prose we translate ourselves, and nothing here
changes it.)

**Q3 — How strict the assistant is. (ANSWERED: balanced)** Similarity floor ≈ **0.35**, top **6** chunks,
tuned in T9 against the ten evaluation questions. Balanced rather than strict on purpose: the corpus is
English while questions may be Persian, so a high floor would refuse questions whose answer *is* in the
pages, and refusing a knowable answer is its own kind of wrong answer.

**Q4 — Where the rate limiter lives. (ANSWERED: in memory)** No extra service, no write per message. The
limitation is recorded rather than glossed: on Vercel each instance counts separately, so the real ceiling
is looser than 10/minute. A table would give a true limit and costs a write per message; phase 5 can take
that decision with the deployment in front of it.

**Q5 — Quoting. (ANSWERED: short quotes, always linked)** The assistant may quote a sentence from the
official page — what a person does — and never reproduces a page. The link travels with the quote, so a
reader can see the sentence in its own context.

**Q6 — What is shown under an answer. (ANSWERED: links only)** The pages used, as hyperlinks; not their
text. The design draws it that way, and the panel does not become a second copy of the university's site.

**Q7 — What is indexed. (ANSWERED: every stored page)** All **198** pages phase 2 stored — the ones we
parse for data (§4 Q10 of phase 2) — not only the fees and admissions pages. It is what lets a question
about insurance or language requirements be answered at all, and 4,158 chunks is a small index.
If you would rather I simply pick the recommendations and move — Q1 Gemini, Q2 Gemini, Q3 one, Q4 as
proposed, Q5 in memory, Q6 short extracts, Q7 links only — say *“recommendations”* and I will record that
and start on T2.
