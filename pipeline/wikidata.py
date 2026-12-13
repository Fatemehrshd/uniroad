"""Collect the institutions this phase covers, from Wikidata — with a QID on every value.

Identity, location and the founding/student figures come from Wikidata, which is the phase's rule
(basis and photos from Wikidata/Wikimedia; admission and fees from the university's own pages).
Every institution keeps its **QID**, which is what lets a re-run match the same institution instead
of creating a second row (the `universities.wikidata_id` column) and what the photo stage uses to
find the right `P18` file.

**Two queries, not one.** The subject set — `P31/P279* → Q3918` for the country, with an official
website — and the descriptive properties are asked for separately, because asking together is
disproportionately expensive: the five optional properties multiply per university, and the combined
query for the Netherlands and Germany returned **14,498 rows and 23 MB** and outran the Query
Service's 60-second budget (measured — the run had to be killed). Identity is collected for every
university in the two countries; coordinates, founding year and student numbers are collected only
for the universities a run actually stages, which is one small request for up to fifty of them.
"""

from __future__ import annotations

import hashlib
import json
import urllib.parse
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from . import config, polite, report, store

ENDPOINT = "https://query.wikidata.org/sparql"
ENTITIES_ENDPOINT = "https://www.wikidata.org/w/api.php"
CACHE_DIR = config.RAW_WIKIDATA / "cache"

#: Who counts as a university: `P31/P279* → Q3918` walks the "university" class and its subclasses
#: (technical universities, research universities, …). `P17` picks the country and `P856` is
#: **required** — a university with no official site is one we can never source programmes or fees
#: from, so it never enters the pipeline. `?nameEn` is asked for separately from the label service so
#: a university whose only label is German or Dutch is visible as such instead of silently becoming
#: the English name.
IDENTITY_QUERY = """\
SELECT ?item ?itemLabel ?nameEn ?website ?country WHERE {
  VALUES ?country { %(countries)s }
  ?item wdt:P31/wdt:P279* wd:Q3918 ;
        wdt:P17 ?country ;
        wdt:P856 ?website .
  OPTIONAL { ?item rdfs:label ?nameEn . FILTER(lang(?nameEn) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,de,nl,it,fr". }
}
"""

#: `VALUES ?item { … }` keeps this bounded to the universities being staged, which is what makes the
#: statement-level student path (needed for its date qualifier) affordable at all.
DETAIL_QUERY = """\
SELECT ?item ?coords ?inception ?students ?studentsTime ?image ?city ?cityLabel
       ?cityPlace ?cityPlaceLabel WHERE {
  VALUES ?item { %(items)s }
  OPTIONAL { ?item wdt:P625 ?coords }
  OPTIONAL { ?item wdt:P571 ?inception }
  OPTIONAL {
    ?item p:P2196 ?studentsStatement .
    ?studentsStatement ps:P2196 ?students .
    OPTIONAL { ?studentsStatement pq:P585 ?studentsTime }
  }
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?item wdt:P131 ?city }
  # `P131` is "located in the administrative territorial entity", which for Bonn is both the city and
  # the state of North Rhine-Westphalia, and for TU Berlin both Berlin and its borough — and the
  # borough is a settlement too, so "a settlement" does not separate them. A **city** does, so the
  # city is selected separately and preferred below, with any P131 value as the fallback.
  #
  # Bound as its own variable rather than a `BIND` marker: the Query Service answers a `BIND` inside
  # an `OPTIONAL` with 502 (measured, three times).
  OPTIONAL { ?item wdt:P131 ?cityPlace . ?cityPlace wdt:P31/wdt:P279* wd:Q515 }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,de,nl,it,fr". }
}
"""

#: How many QIDs one `VALUES` clause may list, and how many entities one `wbgetentities` call may
#: name. Fifty is the Action API's own limit.
BATCH = 50


@dataclass
class Institution:
    """One university, as Wikidata describes it.

    Persian names are deliberately absent — they are written by hand (§4 Q5), not read from a label.
    """

    qid: str
    country_code: str
    name_en: str
    website_url: str
    #: Wikidata's one-line English description, e.g. "public university in Delft, Netherlands".
    #: Used as the card summary, with the Wikidata item as its source — never composed by us.
    #: Fetched separately by [`fetch_descriptions`](wikidata.py); `None` until then.
    description_en: str | None = None
    city_name: str | None = None
    city_qid: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    founded_year: int | None = None
    student_count: int | None = None
    #: The `P18` file name (no `File:` prefix), for the photo stage to try first.
    commons_image: str | None = None
    #: Values we could not resolve cleanly — surfaced as run warnings, never guessed.
    notes: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "qid": self.qid,
            "country_code": self.country_code,
            "name_en": self.name_en,
            "description_en": self.description_en,
            "website_url": self.website_url,
            "city_name": self.city_name,
            "city_qid": self.city_qid,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "founded_year": self.founded_year,
            "student_count": self.student_count,
            "commons_image": self.commons_image,
            "notes": self.notes,
        }


# --- the SPARQL client ------------------------------------------------------------


def _sparql(query: str, *, refresh: bool = False) -> dict[str, Any]:
    """Run one SPARQL query, cached on disk by query text.

    The request itself is [`polite.request`](polite.py): one query per second to this host, a
    descriptive User-Agent, `Retry-After` honoured, bounded retries, `POST` because the query is long
    and belongs in the body. Every response is cached, so a re-run does not re-ask what it already
    knows — which matters here more than anywhere, since the Query Service's budget is 60 seconds of
    processing per 60 seconds, counted per User-Agent + IP.
    """
    digest = hashlib.sha256(query.encode("utf-8")).hexdigest()[:16]
    cache_path = CACHE_DIR / f"{digest}.json"

    if cache_path.is_file() and not refresh:
        print(f"  wikidata: using cached response ({cache_path.name})")
        return store.read_json(cache_path)

    try:
        response = polite.request(
            ENDPOINT,
            method="POST",
            data=urllib.parse.urlencode({"query": query}).encode("utf-8"),
            extra_headers={
                "Accept": "application/sparql-results+json",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            # The Query Service's own budget is 60 s of processing per request; the default socket
            # timeout is far below that and would abort a slow-but-legitimate query.
            timeout=config.SPARQL_TIMEOUT,
            # Responses here are hundreds of kilobytes and the link to the Query Service truncates
            # them now and then (measured: an `IncompleteRead` after 544 KB, repeatedly). One more
            # attempt than a page fetch costs nothing when it works first time.
            attempts=4,
        )
    except polite.RequestFailed as error:
        raise RuntimeError(f"Wikidata Query Service: {error.detail}") from error

    payload = json.loads(response.text())
    store.write_json(cache_path, payload)
    return payload


# --- parsing ---------------------------------------------------------------------


def _qid(uri: str) -> str:
    """`http://www.wikidata.org/entity/Q752663` → `Q752663`."""
    return uri.rsplit("/", 1)[-1]


def _year(value: str) -> int | None:
    """An `xsd:dateTime` inception → its year. Anything unparseable or out of range is `None`."""
    try:
        year = int(value[:4])
    except ValueError:
        return None
    return year if 1000 <= year <= 2100 else None


def _point(value: str) -> tuple[float, float] | None:
    """A `geo:wktLiteral` point → `(latitude, longitude)`.

    Wikidata writes `Point(<longitude> <latitude>)` — longitude first, which is the opposite of how a
    coordinate is spoken and the single easiest way to put a university in the wrong country.
    """
    inner = value.partition("(")[2].partition(")")[0].split()
    if len(inner) != 2:
        return None
    try:
        longitude, latitude = (float(part) for part in inner)
    except ValueError:
        return None
    return latitude, longitude


def _file_name(value: str) -> str:
    """A Commons `Special:FilePath` URL → its file name, which is what the Commons API wants."""
    return urllib.parse.unquote(value.rsplit("/", 1)[-1]).replace("_", " ")


def _bindings(payload: dict[str, Any]) -> list[dict[str, dict[str, str]]]:
    return payload.get("results", {}).get("bindings", [])


def _grouped(payload: dict[str, Any]) -> dict[str, list[dict[str, dict[str, str]]]]:
    """The response rows, keyed by the QID they describe.

    Both queries join optional properties, so one university arrives as several rows. Grouping first
    is what lets each value below be resolved by an explicit, deterministic rule instead of by
    whatever order the rows happened to come back in.
    """
    grouped: dict[str, list[dict[str, dict[str, str]]]] = defaultdict(list)
    for row in _bindings(payload):
        item = row.get("item", {}).get("value")
        if item:
            grouped[_qid(item)].append(row)
    return grouped


def _first(rows: list[dict[str, dict[str, str]]], key: str) -> str | None:
    for row in rows:
        value = row.get(key, {}).get("value")
        if value:
            return value
    return None


def _unique(rows: list[dict[str, dict[str, str]]], key: str) -> list[str]:
    """Every distinct value of `key`, sorted, so the choice below never depends on row order."""
    return sorted({row[key]["value"] for row in rows if row.get(key, {}).get("value")})


def _city_of(rows: list[dict[str, dict[str, str]]]) -> tuple[str | None, str | None]:
    """The institution's city as `(qid, label)`: a human settlement when there is one.

    Bonn is in both Bonn and North Rhine-Westphalia, TU Berlin in both Berlin and its borough. The
    city is the one a reader means; any administrative entity is the honest fallback when Wikidata
    names no city (and `None` when it names no location at all, which is Wageningen's case).
    """
    cities = _unique(rows, "cityPlace")
    if cities:
        chosen = cities[0]
        return _qid(chosen), _label_for(rows, "cityPlace", chosen)

    places = _unique(rows, "city")
    if places:
        chosen = places[0]
        return _qid(chosen), _label_for(rows, "city", chosen)

    return None, None


def _label_for(rows: list[dict[str, dict[str, str]]], uri_key: str, uri: str) -> str | None:
    """The `?<uri_key>Label` that belongs to `uri` (the label service returns them side by side)."""
    for row in rows:
        if row.get(uri_key, {}).get("value", "").endswith(uri):
            label = row.get(f"{uri_key}Label", {}).get("value")
            if label:
                return label
    return None


def _resolve_students(rows: list[dict[str, dict[str, str]]]) -> tuple[int | None, str | None]:
    """The **largest** published student count, with the date of that statement in the note.

    Largest, not newest, and that is a measured decision: Heidelberg's most recent `P2196`
    statement reads 1,107 — a single faculty's figure — where its total the same year was 26,411.
    Publishing "newest" would have put 1,107 on a university of 26,000 on the card. A university's
    student count is its total, and of several published figures the total is the largest.
    """
    published: list[tuple[int, str]] = []
    for row in rows:
        raw = row.get("students", {}).get("value")
        if raw is None:
            continue
        try:
            count = int(float(raw))
        except ValueError:
            continue
        published.append((count, str(row.get("studentsTime", {}).get("value", ""))[:10]))

    if not published:
        return None, None

    count, when = max(published, key=lambda item: item[0])
    if len(published) == 1:
        return count, f"one student count on Wikidata ({when})" if when else "no date on the student count"
    return count, f"{len(published)} student counts on Wikidata; kept the largest ({count}, {when or 'undated'})"


def parse_identity(payload: dict[str, Any], country_by_qid: dict[str, str]) -> list[Institution]:
    """`IDENTITY_QUERY` → institutions with their QID, name, website and country.

    Two resolutions, both documented because both could reasonably be done differently: the name is
    the English label with the label service as a fallback (noted, so a German-only name is visible
    rather than silently presented as English), and a university with several official websites keeps
    the lexicographically first — deterministic, and the multiplicity is noted.
    """
    institutions: list[Institution] = []

    for qid, rows in _grouped(payload).items():
        country_value = _first(rows, "country")
        country_code = country_by_qid.get(_qid(country_value)) if country_value else None
        if country_code is None:
            continue  # a country we did not ask for — cannot happen, but never guess

        websites = _unique(rows, "website")
        if not websites:
            continue  # required by the query, but never invent one

        notes: list[str] = []
        name_en = _first(rows, "nameEn")
        if name_en is None:
            name_en = _first(rows, "itemLabel") or qid
            notes.append("no English label on Wikidata; used the fallback label")
        if len(websites) > 1:
            notes.append(f"{len(websites)} official websites on Wikidata; kept the first")

        institutions.append(
            Institution(
                qid=qid,
                country_code=country_code,
                name_en=name_en,
                website_url=websites[0],
                notes=notes,
            )
        )

    institutions.sort(key=lambda item: (item.country_code, item.name_en.casefold(), item.qid))
    return institutions


def apply_details(institutions: list[Institution], payload: dict[str, Any]) -> int:
    """Fill in the descriptive properties from `DETAIL_QUERY`. Returns how many were filled.

    Same determinism as [`parse_identity`](wikidata.py): the first coordinate pair, the earliest
    founding year, the newest student count, the first `P18` and the first administrative location —
    each sorted before it is chosen, so two runs of the same query cannot disagree.
    """
    by_qid = {institution.qid: institution for institution in institutions}
    filled = 0

    for qid, rows in _grouped(payload).items():
        institution = by_qid.get(qid)
        if institution is None:
            continue

        points = [_point(value) for value in _unique(rows, "coords")]
        point = next((candidate for candidate in points if candidate is not None), None)
        if point:
            institution.latitude, institution.longitude = point

        years = [year for year in (_year(value) for value in _unique(rows, "inception")) if year]
        if years:
            institution.founded_year = min(years)

        student_count, student_note = _resolve_students(rows)
        if student_count is not None:
            institution.student_count = student_count
        if student_note:
            institution.notes.append(student_note)

        images = _unique(rows, "image")
        if images:
            institution.commons_image = _file_name(images[0])

        city_qid, city_name = _city_of(rows)
        if city_qid:
            # Stored as a bare QID (`Q690`), like `qid` — the full entity URI is a SPARQL detail.
            institution.city_qid = city_qid
            institution.city_name = city_name
            if len(_unique(rows, "city")) > 1:
                institution.notes.append(
                    f"{len(_unique(rows, 'city'))} administrative locations on Wikidata; "
                    f"kept {city_name or city_qid}"
                )

        filled += 1

    return filled


def fetch_descriptions(qids: list[str], *, refresh: bool = False) -> dict[str, str]:
    """The English Wikidata description of each QID, in batches of [`BATCH`](wikidata.py).

    The Action API rather than SPARQL: it is the cheap endpoint for exactly this question and one
    request covers fifty universities. Cached like every other response.
    """
    descriptions: dict[str, str] = {}

    for start in range(0, len(qids), BATCH):
        batch = qids[start : start + BATCH]
        query = urllib.parse.urlencode(
            {
                "action": "wbgetentities",
                "format": "json",
                "ids": "|".join(batch),
                "props": "descriptions",
                "languages": "en",
            }
        )
        digest = hashlib.sha256(query.encode("utf-8")).hexdigest()[:16]
        cache_path = CACHE_DIR / f"descriptions-{digest}.json"

        if cache_path.is_file() and not refresh:
            payload = store.read_json(cache_path)
        else:
            try:
                response = polite.request(f"{ENTITIES_ENDPOINT}?{query}")
            except polite.RequestFailed as error:
                raise RuntimeError(f"Wikidata API: {error.detail}") from error
            payload = json.loads(response.text())
            store.write_json(cache_path, payload)

        for qid, entity in (payload.get("entities") or {}).items():
            value = (entity.get("descriptions") or {}).get("en", {}).get("value")
            if value:
                descriptions[qid] = value

    return descriptions


# --- selection --------------------------------------------------------------------


def load_candidates() -> list[str] | None:
    """The frozen QID list from `data/staged/candidates.json`, or `None` when there is not one yet.

    The phase's selection rule (§4 Q2) is a *data* criterion — an official website and English-taught
    programmes in our fields, spread across cities and institution types — and this file is where that
    selection is recorded and reviewed. It is deliberately a hand-kept list rather than a `LIMIT` on
    the query: a row cap would be exactly the arbitrariness the criterion exists to avoid.
    """
    if not config.STAGED_CANDIDATES.is_file():
        return None
    payload = store.read_json(config.STAGED_CANDIDATES)
    qids = payload.get("qids") or []
    return [str(qid) for qid in qids] or None


def select(
    institutions: list[Institution], countries: tuple[str, ...], limit: int | None
) -> list[Institution]:
    """The institutions one stage works on: the requested countries, at most `limit` of each.

    Applied by **every** stage rather than only at collection, so `--stage photos --limit 3` and a
    full `--limit 3` run mean the same universities. With a candidate list the order is the list's,
    which is what makes the staged diff reviewable; without one it is the artifact's order.
    """
    by_qid = {institution.qid: institution for institution in institutions}
    candidates = load_candidates()

    if candidates:
        ordered = [
            by_qid[qid]
            for qid in candidates
            if qid in by_qid and by_qid[qid].country_code in countries
        ]
        missing = [qid for qid in candidates if qid not in by_qid]
        if missing:
            print(
                f"  wikidata: {len(missing)} candidate(s) not in the collection: {', '.join(missing)}"
            )
    else:
        ordered = [item for item in institutions if item.country_code in countries]

    per_country: dict[str, list[Institution]] = defaultdict(list)
    for institution in ordered:
        per_country[institution.country_code].append(institution)

    chosen: list[Institution] = []
    for code in countries:
        found = per_country.get(code, [])
        chosen.extend(found[:limit] if limit else found)
    return chosen


# --- the stage -------------------------------------------------------------------


def collect(
    countries: tuple[str, ...],
    limit: int | None,
    refresh: bool,
    reporter: report.Reporter,
) -> list[Institution]:
    """Collect every university in `countries`, then detail the ones this phase covers.

    The artifact holds **everything** the identity query returned, so a later stage can be re-run
    with different flags without going back to the network. The descriptive properties are fetched
    for the whole candidate list rather than for the `--limit`, so which limit a stage is run with
    cannot change whether a university has coordinates.
    """
    unknown = [code for code in countries if code not in config.COUNTRIES]
    if unknown:
        raise SystemExit(f"unknown country code(s): {', '.join(unknown)}")

    country_by_qid = {qid: code for code, qid in config.COUNTRIES.items()}
    values = " ".join(f"wd:{config.COUNTRIES[code]}" for code in countries)

    identity = _sparql(IDENTITY_QUERY % {"countries": values}, refresh=refresh)
    institutions = [
        institution
        for institution in parse_identity(identity, country_by_qid)
        if institution.country_code in countries
    ]

    per_country: dict[str, list[Institution]] = defaultdict(list)
    for institution in institutions:
        per_country[institution.country_code].append(institution)
        for note in institution.notes:
            reporter.warn(f"{institution.name_en} ({institution.qid}): {note}")

    for code in countries:
        print(f"  wikidata: {code} — {len(per_country.get(code, []))} institutions")

    by_qid = {institution.qid: institution for institution in institutions}
    wanted = load_candidates() or [item.qid for item in select(institutions, countries, limit)]
    detailed = [qid for qid in wanted if qid in by_qid]

    for start in range(0, len(detailed), BATCH):
        batch = detailed[start : start + BATCH]
        if not batch:
            continue
        payload = _sparql(
            DETAIL_QUERY % {"items": " ".join(f"wd:{qid}" for qid in batch)}, refresh=refresh
        )
        filled = apply_details(institutions, payload)
        print(f"  wikidata: detailed {filled} of {len(batch)} universities")

    store.write_json(
        config.RAW_INSTITUTIONS,
        {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "endpoints": {"query": ENDPOINT, "entities": ENTITIES_ENDPOINT},
            "countries": {code: config.COUNTRIES[code] for code in countries},
            "count": len(institutions),
            "institutions": [institution.as_dict() for institution in institutions],
        },
    )
    print(f"  wikidata: wrote {len(institutions)} institutions to {config.RAW_INSTITUTIONS.name}")

    return institutions


def load_institutions() -> list[Institution]:
    """Read the artifact back, for the stages that run after `institutions`."""
    if not config.RAW_INSTITUTIONS.is_file():
        raise SystemExit(
            "No institution list yet — run `python3 -m pipeline.run --stage institutions` first "
            f"(expected {config.RAW_INSTITUTIONS})."
        )
    payload = store.read_json(config.RAW_INSTITUTIONS)
    return [
        Institution(
            qid=row["qid"],
            country_code=row["country_code"],
            name_en=row["name_en"],
            website_url=row["website_url"],
            description_en=row.get("description_en"),
            city_name=row.get("city_name"),
            city_qid=row.get("city_qid"),
            latitude=row.get("latitude"),
            longitude=row.get("longitude"),
            founded_year=row.get("founded_year"),
            student_count=row.get("student_count"),
            commons_image=row.get("commons_image"),
            notes=list(row.get("notes") or []),
        )
        for row in payload.get("institutions", [])
    ]
