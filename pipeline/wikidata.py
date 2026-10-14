"""Collect the institutions this phase covers, from Wikidata — with a QID on every value.

Identity, location and the founding/student figures come from Wikidata, which is the phase's rule
(basis and photos from Wikidata/Wikimedia; admission and fees from the university's own pages).
Every institution keeps its **QID**, which is what lets a re-run match the same institution instead
of creating a second row (the `universities.wikidata_id` column) and what the photo stage uses to
find the right `P18` file.

The subject set is `P31/P279* → Q3918` (instance of, or a subclass of, university) filtered by
country, and an official website (`P856`) is **required**: a university with no official site is one
we can never source programmes or fees from, so it never enters the pipeline.
"""

from __future__ import annotations

import hashlib
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from . import config, report, store

ENDPOINT = "https://query.wikidata.org/sparql"
CACHE_DIR = config.RAW_WIKIDATA / "cache"

#: `P31/P279* → Q3918` walks the "university" class and its subclasses (technical universities,
#: research universities, …). `P17` picks the country and `P856` requires an official website.
#: `?nameEn` is asked for separately from the label service so a university whose only label is
#: German or Dutch is visible as such instead of silently becoming the English name.
INSTITUTION_QUERY = """\
SELECT ?item ?itemLabel ?nameEn ?website ?coords ?inception ?students ?studentsTime ?image
       ?city ?cityLabel ?country WHERE {
  VALUES ?country { %(countries)s }
  ?item wdt:P31/wdt:P279* wd:Q3918 ;
        wdt:P17 ?country ;
        wdt:P856 ?website .
  OPTIONAL { ?item wdt:P625 ?coords }
  OPTIONAL { ?item wdt:P571 ?inception }
  OPTIONAL {
    ?item p:P2196 ?studentsStatement .
    ?studentsStatement ps:P2196 ?students .
    OPTIONAL { ?studentsStatement pq:P585 ?studentsTime }
  }
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?item wdt:P131 ?city }
  OPTIONAL { ?item rdfs:label ?nameEn . FILTER(lang(?nameEn) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,de,nl". }
}
"""


@dataclass
class Institution:
    """One university, as Wikidata describes it. Persian names are deliberately absent — they are
    written by hand (§4 Q5), not read from a label."""

    qid: str
    country_code: str
    name_en: str
    website_url: str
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


#: When the previous Query Service request finished, so consecutive queries stay a second apart.
_last_request_at = 0.0


def _sparql(query: str, *, refresh: bool = False) -> dict[str, Any]:
    """Run one SPARQL query, cached on disk by query text.

    Politeness, all of it required by the Query Service's own terms: a descriptive User-Agent, one
    query per second, a `POST` (the query is long and belongs in the body), `Retry-After` honoured
    on 429/503, and every response cached — a re-run of the pipeline must not re-ask what it
    already knows. Pass `refresh=True` to go to the network anyway.
    """
    digest = hashlib.sha256(query.encode("utf-8")).hexdigest()[:16]
    cache_path = CACHE_DIR / f"{digest}.json"

    if cache_path.is_file() and not refresh:
        print(f"  wikidata: using cached response ({cache_path.name})")
        return store.read_json(cache_path)

    body = urllib.parse.urlencode({"query": query}).encode("utf-8")
    request = urllib.request.Request(
        ENDPOINT,
        data=body,
        headers={
            "User-Agent": config.user_agent(),
            "Accept": "application/sparql-results+json",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )

    global _last_request_at
    payload: dict[str, Any] | None = None

    for attempt in range(1, config.MAX_ATTEMPTS + 1):
        _wait_for_slot()
        try:
            with urllib.request.urlopen(request, timeout=config.REQUEST_TIMEOUT) as response:
                _last_request_at = time.monotonic()
                payload = _read_json(response)
            break
        except urllib.error.HTTPError as error:
            _last_request_at = time.monotonic()
            if error.code in (429, 503) and attempt < config.MAX_ATTEMPTS:
                print(f"  wikidata: {error.code}, waiting {_retry_after(error)}s")
                time.sleep(_retry_after(error))
                continue
            raise RuntimeError(f"Wikidata Query Service answered {error.code}") from error
        except (urllib.error.URLError, TimeoutError) as error:
            _last_request_at = time.monotonic()
            if attempt < config.MAX_ATTEMPTS:
                print(f"  wikidata: {type(error).__name__}, retrying")
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError(f"Wikidata Query Service unreachable: {error}") from error

    if payload is None:
        raise RuntimeError("Wikidata Query Service returned no response")

    store.write_json(cache_path, payload)
    return payload


def _wait_for_slot() -> None:
    """Sleep until at least `WIKIDATA_MIN_INTERVAL` has passed since the last request."""
    elapsed = time.monotonic() - _last_request_at
    remaining = config.WIKIDATA_MIN_INTERVAL - elapsed
    if elapsed >= 0 and remaining > 0:
        time.sleep(remaining)


def _retry_after(error: urllib.error.HTTPError) -> float:
    """The server's `Retry-After`, in seconds, or a sensible default."""
    raw = error.headers.get("Retry-After") if error.headers else None
    try:
        seconds = float(raw) if raw is not None else 5.0
    except ValueError:
        seconds = 5.0
    return max(seconds, 1.0)


def _read_json(response: Any) -> dict[str, Any]:
    return json.loads(response.read().decode("utf-8"))


# --- parsing ---------------------------------------------------------------------


def _qid(uri: str) -> str:
    """`http://www.wikidata.org/entity/Q752` → `Q752`."""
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

    Wikidata writes `Point(<longitude> <latitude>)` — longitude first, which is the opposite of how
    a coordinate is spoken and the single easiest way to put a university in the wrong country.
    """
    inner = value.partition("(")[2].partition(")")[0].split()
    if len(inner) != 2:
        return None
    try:
        longitude, latitude = (float(part) for part in inner)
    except ValueError:
        return None
    return latitude, longitude


def _bindings(payload: dict[str, Any]) -> list[dict[str, dict[str, str]]]:
    return payload.get("results", {}).get("bindings", [])


def parse_institutions(payload: dict[str, Any], country_by_qid: dict[str, str]) -> list[Institution]:
    """Turn one SPARQL response into institutions, one row per QID.

    The query joins five optional properties, so a single university arrives as several rows — one
    per website/city/coordinate/student-count combination. Everything is collected per QID first and
    then resolved with an explicit, deterministic rule, because leaving the choice to row order
    would make two runs of the same query disagree:

    - **name**: the English label, else the label service's best (noted, so a German-only name is visible);
    - **website / city / coordinates**: the lexicographically first, so the same query always picks the same one;
    - **founded**: the earliest year;
    - **students**: the figure with the newest `P585` date, else the largest — and a note when undated;
    - **image**: the lexicographically first `P18`.
    """
    grouped: dict[str, list[dict[str, dict[str, str]]]] = defaultdict(list)
    for row in _bindings(payload):
        item = row.get("item", {}).get("value")
        if item:
            grouped[_qid(item)].append(row)

    institutions: list[Institution] = []
    for qid, rows in grouped.items():
        country_qid = rows[0].get("country", {}).get("value", "")
        country_code = country_by_qid.get(_qid(country_qid)) if country_qid else None
        if country_code is None:
            continue  # a country we did not ask for — cannot happen, but never guess

        notes: list[str] = []
        name_en = _first(rows, "nameEn")
        if name_en is None:
            name_en = _first(rows, "itemLabel") or qid
            notes.append("no English label on Wikidata; used the fallback label")

        websites = _unique(rows, "website")
        if len(websites) > 1:
            notes.append(f"{len(websites)} official websites on Wikidata; kept the first")
        if not websites:
            continue  # required by the query, but never invent one

        city_qids = _unique(rows, "city")
        # Stored as bare QIDs (`Q690`), like `qid` — the full entity URI is a SPARQL detail.
        cities = [(_qid(uri), _label_for(rows, "city", uri)) for uri in city_qids]
        if len(cities) > 1:
            notes.append(f"{len(cities)} administrative locations on Wikidata; kept the first")

        points = [_point(value) for value in _unique(rows, "coords")]
        point = next((candidate for candidate in points if candidate is not None), None)

        years = [year for year in (_year(value) for value in _unique(rows, "inception")) if year]
        student_count, student_note = _resolve_students(rows)
        if student_note:
            notes.append(student_note)

        images = _unique(rows, "image")

        institutions.append(
            Institution(
                qid=qid,
                country_code=country_code,
                name_en=name_en,
                website_url=websites[0],
                city_name=cities[0][1] if cities else None,
                city_qid=cities[0][0] if cities else None,
                latitude=point[0] if point else None,
                longitude=point[1] if point else None,
                founded_year=min(years) if years else None,
                student_count=student_count,
                commons_image=_file_name(images[0]) if images else None,
                notes=notes,
            )
        )

    institutions.sort(key=lambda item: (item.country_code, item.name_en.casefold(), item.qid))
    return institutions


def _first(rows: list[dict[str, dict[str, str]]], key: str) -> str | None:
    for row in rows:
        value = row.get(key, {}).get("value")
        if value:
            return value
    return None


def _unique(rows: list[dict[str, dict[str, str]]], key: str) -> list[str]:
    """Every distinct value of `key`, sorted, so the choice below never depends on row order."""
    return sorted({row[key]["value"] for row in rows if row.get(key, {}).get("value")})


def _label_for(rows: list[dict[str, dict[str, str]]], uri_key: str, uri: str) -> str | None:
    """The `?<uri_key>Label` that belongs to `uri` (the label service returns them side by side)."""
    for row in rows:
        if row.get(uri_key, {}).get("value", "").endswith(uri):
            label = row.get(f"{uri_key}Label", {}).get("value")
            if label:
                return label
    return None


def _resolve_students(rows: list[dict[str, dict[str, str]]]) -> tuple[int | None, str | None]:
    """The newest student count, or the largest undated one — with a note when the choice was made."""
    dated: list[tuple[str, int]] = []
    undated: list[int] = []
    for row in rows:
        raw = row.get("students", {}).get("value")
        if raw is None:
            continue
        try:
            count = int(float(raw))
        except ValueError:
            continue
        when = row.get("studentsTime", {}).get("value")
        if when:
            dated.append((when, count))
        else:
            undated.append(count)

    if dated:
        newest = max(dated, key=lambda item: item[0])
        note = f"{len(dated)} student counts on Wikidata; kept the newest ({newest[0][:10]})"
        return newest[1], note
    if undated:
        note = "no date on the student count" if len(undated) == 1 else (
            f"{len(undated)} undated student counts; kept the largest"
        )
        return max(undated), note
    return None, None


def _file_name(value: str) -> str:
    """A Commons `Special:FilePath` URL → its file name, which is what the Commons API wants."""
    return urllib.parse.unquote(value.rsplit("/", 1)[-1]).replace("_", " ")


# --- the stage -------------------------------------------------------------------


def collect(
    countries: tuple[str, ...],
    limit: int | None,
    refresh: bool,
    reporter: report.Reporter,
) -> list[Institution]:
    """Fetch the institution list for `countries`, apply `limit` per country, and cache it.

    The result is written to `data/raw/wikidata/institutions.json` — the artifact every later stage
    reads — so `--limit 3` filters once, here, and the photo, page and extract stages all see the
    same three universities.
    """
    unknown = [code for code in countries if code not in config.COUNTRIES]
    if unknown:
        raise SystemExit(f"unknown country code(s): {', '.join(unknown)}")

    country_by_qid = {qid: code for code, qid in config.COUNTRIES.items()}
    values = " ".join(f"wd:{config.COUNTRIES[code]}" for code in countries)
    query = INSTITUTION_QUERY % {"countries": values}

    payload = _sparql(query, refresh=refresh)
    institutions = [
        institution
        for institution in parse_institutions(payload, country_by_qid)
        if institution.country_code in countries
    ]

    per_country: dict[str, list[Institution]] = defaultdict(list)
    for institution in institutions:
        per_country[institution.country_code].append(institution)

    kept: list[Institution] = []
    for code in countries:
        found = per_country.get(code, [])
        chosen = found[:limit] if limit else found
        kept.extend(chosen)
        note = f" (limited from {len(found)})" if limit and limit < len(found) else ""
        print(f"  wikidata: {code} — {len(chosen)} institutions{note}")

    for institution in kept:
        for note in institution.notes:
            reporter.warn(f"{institution.name_en} ({institution.qid}): {note}")

    store.write_json(
        config.RAW_INSTITUTIONS,
        {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "endpoint": ENDPOINT,
            "query": query,
            "countries": {code: config.COUNTRIES[code] for code in countries},
            "count": len(kept),
            "institutions": [institution.as_dict() for institution in kept],
        },
    )
    print(f"  wikidata: wrote {len(kept)} institutions to {config.RAW_INSTITUTIONS.name}")

    return kept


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
