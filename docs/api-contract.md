# Uniroad — API contract

**Status:** approved Phase 0 · step 3 · Version 1 (2026-10-10)
The schemas described here are implemented in [`index.ts`](src/lib/schemas/index.ts) and covered by
[`schemas.test.ts`](src/lib/schemas/__tests__/schemas.test.ts) (17 passing tests).

---

## 1. Rules that apply to every endpoint

1. **One error format, always.** All failures return JSON:
   `{ "code": "VALIDATION_ERROR", "message": "…" }`.
   `code` is stable and machine-readable; the UI looks up a Persian/English sentence by it, so the user
   never sees a technical message. `message` is a short English fallback for logs only.
   The code list and the code → HTTP status map live in
   [`common.ts`](src/lib/schemas/common.ts) (`errorCodeSchema`, `HTTP_STATUS_BY_ERROR_CODE`).
2. **Input is always validated with Zod** before it touches the database, using the shared schemas in
   `src/lib/schemas/`. A failed parse becomes `400 VALIDATION_ERROR`. The same schemas are used by the
   server-side queries, so a page and an endpoint can never disagree about the shape of the data.
3. **`locale` picks the language.** Where text is returned, the caller passes `locale=en|fa` and the
   server resolves the `_en` / `_fa` database columns into one string. No endpoint returns both languages.
4. **No endpoint for something a page can read itself.** The home page's filter options, the results page
   and the university page read from the database directly in Next.js server components, through the same
   query functions and Zod schemas (`src/lib/db/queries/*`, created in phase 1). The two GET endpoints
   below exist because the client also needs them: live filtering, and the chat panel's university context.
5. **Saved / compare lists have no endpoint** — they live in the browser (localStorage).
6. **Nothing secret is ever sent to the client.** Database and AI keys stay on the server.
7. **GET responses** may be cached briefly (`Cache-Control: public, max-age=300`) because university data
   changes rarely. Chat responses are never cached.
8. **Error → UI sentence** (next-intl keys, both languages):

   | code | HTTP | next-intl key | when |
   |---|---|---|---|
   | `VALIDATION_ERROR` | 400 | `errors.validation` | bad query/body, e.g. `page=-1` |
   | `UNAUTHORIZED` | 401 | `errors.unauthorized` | the admin token was missing or wrong (phase 4) |
   | `NOT_FOUND` | 404 | `errors.notFound` | unknown university slug |
   | `RATE_LIMITED` | 429 | `errors.rateLimited` | more than 10 chat messages per minute |
   | `UPSTREAM_ERROR` | 502 | `errors.upstream` | the AI model or another external service failed |
   | `INTERNAL_ERROR` | 500 | `errors.unexpected` | anything unexpected on our side |

---

## 2. `GET /api/universities` — search & filter

**Purpose:** the filtered list behind the results page.

**Input** (query string, all optional):

| param | type | notes |
|---|---|---|
| `q` | string, 2–80 chars | free text over university name and city |
| `slug` | csv or repeated | exact slugs, e.g. `?slug=a&slug=b` — how the **Saved** page (whose slugs live in the browser) asks for the same cards the results page renders |
| `country` | csv or repeated | ISO codes, e.g. `NL` or `country=NL&country=DE` |
| `field` | csv or repeated | field slugs, e.g. `computer-science` |
| `degree` | csv or repeated | `bachelor`, `master`, `phd` |
| `page` | integer ≥ 1 | default `1` |
| `pageSize` | integer 1–24 | default `12` |
| `locale` | `en` \| `fa` | default `en` |

**Output** — `universitySearchResponseSchema`:

```json
{
  "items": [
    {
      "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
      "slug": "sample-university-amsterdam",
      "name": "Sample University Amsterdam",
      "country": { "code": "NL", "name": "Netherlands" },
      "city": "Amsterdam",
      "summary": "Sample text used to check the card layout.",
      "image": {
        "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        "url": "/images/universities/sample-university-amsterdam-1.jpg",
        "alt": "Main building",
        "width": 1200,
        "height": 800,
        "credit": { "author": "Jane Doe", "license": "CC BY-SA 4.0", "licenseUrl": "https://commons.wikimedia.org/wiki/File:Sample.jpg" },
        "isPrimary": true
      },
      "degrees": ["bachelor", "master"],
      "fields": [{ "slug": "computer-science", "name": "Computer Science" }],
      "bestRanking": { "rank": 61, "year": 2026, "sourceName": "QS World University Rankings", "sourceUrl": "https://www.topuniversities.com/…", "notes": null },
      "trust": { "sourceUrl": "https://www.wikidata.org/wiki/Q000000", "lastVerified": "2026-10-10", "verified": false, "isSample": true }
    }
  ],
  "page": 1,
  "pageSize": 12,
  "total": 1,
  "hasMore": false
}
```

**Errors:** `400 VALIDATION_ERROR` (e.g. `?pageSize=100`, `?degree=diploma`), `500 INTERNAL_ERROR`.

**Example**
`GET /api/universities?country=NL,DE&degree=master&field=computer-science&page=1&locale=fa`
→ `200`, `items[0].name = "دانشگاه نمونه آمستردام"`, `items[0].country.name = "هلند"`.

---

## 3. `GET /api/universities/{slug}` — one university

**Purpose:** the university detail page (overview, programs, costs, insurance, admission tabs, ranking),
and the chat panel's context.

**Input:** path param `slug` (`^[a-z0-9]+(-[a-z0-9]+)*$`), query param `locale=en|fa` (default `en`).

**Output** — `universityDetailSchema` = the card fields plus:

```json
{
  "websiteUrl": "https://example.org",
  "institutionType": "public",
  "foundedYear": 1632,
  "studentCount": 41000,
  "description": "Overview text…",
  "images": [ /* all gallery photos, same shape as `image` above */ ],
  "programs": [
    {
      "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
      "name": "MSc Computer Science",
      "degreeLevel": "master",
      "fieldSlug": "computer-science",
      "fieldName": "Computer Science",
      "durationMonths": 24,
      "languages": ["en"],
      "tuition": { "amount": 16000, "currency": "EUR", "period": "year" },
      "officialUrl": "https://example.org/programs/msc-computer-science",
      "description": null,
      "trust": { "sourceUrl": "https://example.org/programs/msc-computer-science", "lastVerified": "2026-10-10", "verified": false, "isSample": true }
    }
  ],
  "costs": [
    {
      "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
      "category": "insurance",
      "audience": "international",
      "label": "Health insurance, per year",
      "amount": 650, "currency": "EUR", "period": "year",
      "notes": null,
      "trust": { "…": "…" }
    }
  ],
  "admission": {
    "domestic": [ /* admissionRequirementSchema */ ],
    "international": [
      {
        "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        "audience": "international",
        "degreeLevel": "master",
        "title": "English language requirement",
        "description": "IELTS 6.5 overall, no band below 6.0",
        "isRequired": true,
        "minGpa": null, "languageTest": "IELTS", "minLanguageScore": 6.5,
        "trust": { "…": "…" }
      }
    ]
  },
  "rankings": [ /* rankingSchema, manual entries only */ ],
  "updatedAt": "2026-10-10T12:00:00.000Z"
}
```

**Rules baked into the shape:** a field we could not find is `null` (never invented); every block carries
its own `trust` object so the page can print "Source / Last verified" under it; every program carries the
official `officialUrl`.

**Errors:** `400 VALIDATION_ERROR` (bad slug or locale), `404 NOT_FOUND` (unknown slug),
`500 INTERNAL_ERROR`.

**Example**
`GET /api/universities/sample-university-amsterdam?locale=fa`
→ `200` with `admission.international[]` holding the IELTS row above.

---

## 4. `POST /api/chat` — streaming answer about one university

**Purpose:** the assistant on the university page. It answers **only** from the official text we stored
for that university.

**Input** — `chatRequestSchema`:

| field | type | notes |
|---|---|---|
| `universitySlug` | slug | the only university the answer may use |
| `locale` | `en` \| `fa` | answer language |
| `messages` | array, 1–12 items | `{ role: "user" \| "assistant", content: 1–1000 chars }`, must end with a `user` message |

```json
{ "universitySlug": "sample-university-amsterdam", "locale": "fa",
  "messages": [{ "role": "user", "content": "شهریه و بیمه چقدر است؟" }] }
```

**Output:** a streamed response — one JSON part per line, `data: `-prefixed, the sources first:

```
data: {"type":"sources","sources":[{"sourceUrl":"https://example.org/tuition","title":"Tuition & fees","docType":"official_page"}]}
data: {"type":"delta","text":"The institutional fee for a non-EU bachelor's student is "}
data: {"type":"delta","text":"€ 19,906 per year."}
data: {"type":"done"}
```

| part | when | the panel does |
|---|---|---|
| `sources` | always, before any text | renders the pages as links under the answer |
| `delta` | per token group | appends the text |
| `done` | the answer is complete | shows the sources and the feedback row |
| `error` | the stream broke after it had started | shows the catalogue sentence for `code`, and a retry |

The **sources come first on purpose**: they are the retrieval result, known before the first token, so
they are sent whether or not the answer turns out to be useful — an answer that used no page is
precisely the one a reader wants to check. They are validated against `chatStreamMetaSchema` before
they are written, so the contract's own schema is what travels.

**Grounding rules (product rule, not a suggestion):**
1. Retrieval is filtered to `universitySlug` only (pgvector search over `doc_chunks`), top 6 chunks
   above a similarity floor. Below the floor nothing is retrieved and the model is not called at all.
2. The answer must come from the retrieved text. The retrieved pages are passed to the model as numbered
   context and are the only pages it is told exist, so it cannot cite a page we did not retrieve.
3. If the retrieved text does not contain the answer, the model must not guess: it replies with a fixed
   token that never reaches the client, and the endpoint substitutes the sentence from the shared
   next-intl message `chat.answer.noInformation` (Persian and English wording stay in the translation
   files). The panel shows the university's official page link under that answer.
4. A short quote from an official page is allowed; a whole page is never reproduced.
5. Rate limit: `CHAT_RATE_LIMIT` = 10 messages per minute per IP (free-tier protection), counted in
   memory per instance. Over the limit → `429 RATE_LIMITED` with a `Retry-After` header.

**Errors:** `400 VALIDATION_ERROR` (empty/too-long conversation, bad slug, not ending with a user message),
`404 NOT_FOUND` (unknown university), `429 RATE_LIMITED`, `502 UPSTREAM_ERROR` (model or embedding service
failed), `500 INTERNAL_ERROR`. Errors before the stream starts are plain JSON in the shared error format;
an error during streaming ends the stream and the UI shows the toast for `errors.upstream`.

**Example**
`POST /api/chat` with the body above → `200`, the first line lists the tuition page as a source, then the
Persian answer streams in. Asking about something we never stored ("Is there a swimming pool?") returns
the `chat.answer.noInformation` sentence instead of an invented answer.

The panel never sees the refusal itself: the model's fixed token is intercepted inside the stream
(`src/lib/chat/stream.ts`) and replaced with that sentence, so a refusal cannot reach a reader as a
sentence in the wrong language and the copy stays in the translation files.

---

## 5. `POST /api/chat/feedback` — "Was this helpful?"

**Input** — `chatFeedbackRequestSchema`:

| field | type | notes |
|---|---|---|
| `universitySlug` | slug | which chat this belongs to |
| `locale` | `en` \| `fa` | |
| `rating` | `helpful` \| `not_helpful` | required |
| `question` | string, 1–1000 chars | the user's last question |
| `answerExcerpt` | string ≤ 300 chars | optional, first part of the answer |
| `comment` | string ≤ 500 chars | optional free text |

**Output:** `{ "ok": true }` (`chatFeedbackResponseSchema`). Stored anonymously in `chat_feedback` — the MVP
has no login, so no user id is recorded.

**Errors:** `400 VALIDATION_ERROR`, `500 INTERNAL_ERROR`.

**Example**
```json
// request
{ "universitySlug": "sample-university-amsterdam", "locale": "en", "rating": "not_helpful",
  "question": "How much is the tuition fee?", "comment": "The answer did not mention my program." }
// response
{ "ok": true }
```

---

## 6. What deliberately does **not** exist

| Not an endpoint | Why |
|---|---|
| home page filter options (`countries`, `study_fields`) | read directly by the server component in phase 1 |
| the results list HTML | same page reads the database on the server; `/api/universities` is only for client-side filter updates |
| saved / compare lists | browser localStorage |

---

## 7. The admin panel's endpoints (phase 4)

They exist only when `ADMIN_TOKEN` is set in `.env`; with no token configured every one of them answers
`404 NOT_FOUND`, so a build that was never given a way in cannot be written to. They are not used by the
public pages and are never cached.

| endpoint | input | output |
|---|---|---|
| `POST /api/admin/session` | `{ token }` | `{ ok: true }` plus an httpOnly cookie holding an **HMAC** of the token, never the token |
| `DELETE /api/admin/session` | — | `{ ok: true }`, the cookie cleared |
| `POST /api/admin/universities/{slug}/verify` | — | `{ verified, lastVerified, refused, counts }` |
| `PATCH /api/admin/universities/{slug}` | the update schema in [`admin.ts`](src/lib/schemas/admin.ts) | `{ ok: true }` |

Three rules specific to them:

1. **A missing or wrong cookie is `401 UNAUTHORIZED`**, in the same `{ code, message }` shape as every other
   failure; the UI sentence comes from `errors.code.UNAUTHORIZED` in both catalogues.
2. **Verifying is the same function `npm run db:verify` calls** (`verifyUniversityProfile`), so "verified
   means a person checked" has one implementation. A profile with no `source_url` is **refused in the
   body** (`refused: "no_source"`), because refusing is the correct outcome for a row nobody can check —
   not a failure.
3. **The editor writes only the columns its schema names**, and not `verified` / `last_verified`: turning a
   row into "a person checked this" is the Verify action, with its cascade over the whole profile.
