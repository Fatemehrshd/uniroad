# The data pipeline

Python, **standard library only** — no `pip`, no venv (the decision and its measured basis are in
[`docs/specs/phase-2.md`](../docs/specs/phase-2.md) §4 Q1). It collects institutions and photos from
Wikidata/Wikimedia, reads the official university pages we are allowed to read, and writes **staged
JSON** for a human to review.

It never writes to Postgres. The database is written only by TypeScript that uses the Drizzle schema
(`scripts/import-data.ts`), so the schema lives in exactly one place.

## Run it

```bash
python3 -m pipeline.run --help                              # the flags
python3 -m pipeline.run --country NL --limit 3              # the three-university review run
python3 -m pipeline.run --country NL --country DE           # both countries, no limit
python3 -m pipeline.run --stage extract                     # re-stage from what is already cached
python3 -m pipeline.run --stage institutions --refresh       # ignore the cache and re-fetch
```

`--limit` is **per country** and is applied by **every** stage, so `--stage photos --limit 3` selects
the same three universities a full `--limit 3` run would. `--stage` picks one stage
(`institutions`, `photos`, `pages`, `extract`) or `all`, which runs them in that order. Without
`--refresh`, a stage serves whatever it already fetched, so a second run makes no requests at all.

**Which** universities a run covers comes from [`data/staged/candidates.json`](../data/staged/candidates.json)
— the frozen list from the phase-2 spec §4 Q2. It is committed so the selection can be reviewed
before an import, and the stages follow its order, which is what makes a staged diff reproducible.
Without that file, a stage falls back to the artifact's order (country, then name).

The `institutions` stage always writes **everything** Wikidata returned for the requested countries;
`--limit` narrows what the later stages work on, not what is collected.

## The stages

| stage | reads | writes |
|---|---|---|
| `institutions` | Wikidata SPARQL (`P31/P279* → Q3918`) | `data/raw/wikidata/institutions.json` |
| `photos` | Wikidata `P18`, then a Commons search | `public/images/universities/*`, `data/raw/photos.json`, `src/lib/db/commons-photos.ts` |
| `pages` | the universities' own official pages | `data/raw/pages/**`, `data/raw/sources.json` |
| `extract` | everything above | `data/staged/universities.json`, `data/staged/rejects.json` |

The subject query is deliberately the **whole** `university` class, so the German result (~530) still
contains Fachhochschulen, conservatories and seminaries. Narrowing to the ~30 profiles this phase
covers happens later, by the data criterion (an official website **and** English-taught programmes in
our fields) recorded in a frozen candidate list — never by quietly loosening this query, and never by
copying a ranking table.

Identity and detail are **two queries on purpose**. Asking for the five descriptive properties in the
same query as the subject set multiplies the rows per university: the combined Netherlands+Germany
query returned **14,498 rows and 23 MB** and outran the Query Service's 60-second processing budget
(measured — the run had to be killed). So `institutions` collects every university's QID, name,
website and country in one light query, then fetches coordinates, founding year, student count and
`P18` with a second query bounded by `VALUES` to the universities being staged. Wikidata descriptions
are a third, cheap call on the Action API — fifty QIDs per request — made by `extract`, for the same
reason.

## What "staged" means, and why the split is here

`data/raw/` is **gitignored**: it is large, network- and time-dependent, and reproducible by
re-running. `data/staged/` is **committed**: it is the diffable artifact a human reviews and the only
input the importer reads.

Splitting fetching from importing means a bad parse is fixed and re-staged without touching the
database, and an import can run with the network off. It also keeps the ordering honest: a fact is
only in the database because it was staged, and it is only staged with the `source_url` it came from.

## The rules this pipeline exists to enforce

- **A fact without a source is not a fact.** If the source does not say it, the field is `null` and
  `rejects.json` says why. No placeholder, no plausible-looking number, nothing inferred.
- **Only two kinds of source.** Wikidata/Wikimedia for identity, location and photos; the
  university's own pages for programmes, admission, costs and deadlines.
- **Rankings are entered by hand.** This pipeline never scrapes QS or any ranking table.
- **Licence-clean photos only.** Permitted: CC0, public domain, CC BY, CC BY-SA. Refused: CC BY-NC,
  CC BY-ND, anything non-free, and multi-licensed files whose terms we cannot read clearly. A file
  whose licence cannot be read is **rejected, not guessed**.
- **A page we cannot parse becomes a reject with a reason**, never a silent skip.

## Politeness and legality (non-negotiable)

Every rule below is enforced in code, not left to intent.

- **A descriptive `User-Agent` with a contact method on every request** — Wikidata, Commons and
  university sites alike. Set `UNIROAD_CONTACT` in `.env` (see [`.env.example`](../.env.example));
  without it the project name is still sent, pointing at this file. Wikimedia's policy permits
  blocking generic agents, so ours identifies the project.
- **Wikidata Query Service**: at most **one query per second**, `POST` for anything non-trivial,
  `Retry-After` honoured, responses cached. Its published limit is 60 s of processing per 60 s,
  counted per User-Agent + IP.
- **Commons**: `iiprop=url|size|extmetadata`, `iiurlwidth≈1280`. `extmetadata` is an expensive
  property, so it is requested for the files we intend to keep, not for whole search-result pages.
- **University sites**: read `robots.txt` first and skip what it disallows; **one request per host
  per second**; cache every response; stop on repeated errors instead of retrying hard; never fetch
  anything behind a login.
- **Photos are downloaded and re-hosted** under `public/images/universities/`, not hotlinked: a
  hotlinked file can move or be deleted under us, and we owe attribution either way.
- **Attribution strings are stored raw and rendered as text**, never as HTML — `extmetadata` can
  contain markup, which is another reason the licence gate is *reject on doubt*.

## Layout

```
pipeline/
  run.py        the CLI and the stage order
  report.py     the per-record report and rejects.json
  wikidata.py   SPARQL client and the institution list
  commons.py    Commons imageinfo + the licence gate + thumbnail download
  pages.py      page discovery and polite fetch, cached with a content hash
  extract.py    official page → staged record, with a source per fact
  polite.py     the one network layer: User-Agent, throttle, retries, Retry-After   ← support
  robots.py     robots.txt, evaluated by most-specific match                        ← support
  naming.py     slugs and photo file names                                          ← support
  config.py     paths, the two countries, the User-Agent, the rate limits           ← support
  store.py      reading and writing the JSON artifacts                              ← support
  tests/        the offline unit tests (`npm run test:pipeline`)
```

The support modules are the ones the phase spec's layout diagram does not name individually; they
hold what every stage would otherwise repeat.

`robots.py` exists rather than `urllib.robotparser` for a measured reason: the stdlib returns the
**first** matching rule, so TU Delft's `Allow: /` — written above `Disallow: /typo3/` — makes every
path look allowed. RFC 9309 says the **most specific** rule wins. Since politeness is the one
non-negotiable rule of this phase, the matching lives here where it can be read and tested.

## Configuration

| variable | purpose |
|---|---|
| `UNIROAD_CONTACT` | the contact method in the `User-Agent`. Documented in `.env.example`. |

Nothing else is configurable, and no credential is needed: Wikidata, Commons and the universities'
own pages are read anonymously.
