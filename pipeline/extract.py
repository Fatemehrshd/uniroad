"""Turn the pages we read into staged records — one fact at a time, each with the page it came from.

This is where the phase's central rule is enforced: **a fact without a source is not a fact**. Every
non-null value in `data/staged/universities.json` carries the `source_url` of the page it was read
on, and everything we could not source stays `null` and is explained in `data/staged/rejects.json`.

The parsing is hand-rolled, which §4 Q1 accepted as the price of a stdlib-only pipeline: it
understands a few **shapes** — a programme list, a fees page, an admissions page — rather than being
a general scraper. A page whose shape we cannot read becomes a rejected fact with a reason, never a
silent skip and never a guess.

What comes from where:

| fact | source |
|---|---|
| name, city, coordinates, founding year, student count, one-line summary | Wikidata (via `institutions`) |
| photos, with author and licence | Wikimedia Commons (via `photos`) |
| programmes, fees, admission, deadlines, insurance | the university's own pages (via `pages`) |
| rankings | a hand-written file, never scraped (§4 Q7) |
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from . import config, naming, report, store
from .pages import page_language
from .wikidata import Institution, fetch_descriptions, load_institutions, select

# --- currency and amounts ---------------------------------------------------------

CURRENCY_BY_SYMBOL = {
    "€": "EUR",
    "eur": "EUR",
    "£": "GBP",
    "gbp": "GBP",
    "cad": "CAD",
    "ca$": "CAD",
    "c$": "CAD",
    "$": "USD",
    "usd": "USD",
    "chf": "CHF",
    "sek": "SEK",
    "nok": "NOK",
    "dkk": "DKK",
}

_SYMBOL_FIRST = re.compile(r"(?P<sym>€|£|ca\$|c\$|\$|EUR|GBP|CAD|USD|CHF|SEK|NOK|DKK)\s?(?P<num>\d[\d.,]*)", re.I)
_CODE_LAST = re.compile(r"(?P<num>\d[\d.,]*)\s*(?P<sym>EUR|GBP|CAD|USD|CHF|SEK|NOK|DKK)\b", re.I)


def parse_amount(raw: str) -> float | None:
    """`"16,000"` → `16000.0`, `"16.000"` → `16000.0`, `"1.234,56"` → `1234.56`, `"6.5"` → `6.5`.

    Dutch and German sites write thousands with a dot and decimals with a comma; English ones do the
    opposite. The rule is the one a human uses: when both separators appear, the **last** one is the
    decimal point; when only one appears, it is a thousands separator exactly when three digits follow
    it. Getting this wrong would turn €16.000 into €16 — a fee off by a factor of a thousand.
    """
    cleaned = raw.strip().replace("\u00a0", "").replace(" ", "")
    if not re.fullmatch(r"\d[\d.,]*", cleaned):
        return None

    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        head, _, tail = cleaned.rpartition(",")
        cleaned = cleaned.replace(",", "") if head and len(tail) == 3 else cleaned.replace(",", ".")
    elif "." in cleaned:
        head, _, tail = cleaned.rpartition(".")
        if head and len(tail) == 3:
            cleaned = cleaned.replace(".", "")

    try:
        return round(float(cleaned), 2)
    except ValueError:
        return None


def amounts_with_positions(text: str, *, default_dollar: str = "USD") -> list[tuple[float, str, int]]:
    """Every money figure as `(amount, ISO code, index)`, ordered by where it appears."""
    found: list[tuple[float, str, int]] = []
    for pattern in (_SYMBOL_FIRST, _CODE_LAST):
        for match in pattern.finditer(text):
            raw_sym = match.group("sym").lower()
            currency = default_dollar if raw_sym == "$" else CURRENCY_BY_SYMBOL.get(raw_sym)
            amount = parse_amount(match.group("num"))
            if currency and amount is not None:
                found.append((amount, currency, match.start()))
    return sorted(found, key=lambda item: item[2])


def find_amounts(text: str) -> list[tuple[float, str]]:
    """Every money figure in a text, as `(amount, ISO code)`, in the order they appear."""
    return [(amount, currency) for amount, currency, _ in amounts_with_positions(text)]


# --- dates ------------------------------------------------------------------------

MONTHS = {
    # English
    "january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3, "april": 4, "apr": 4,
    "may": 5, "june": 6, "jun": 6, "july": 7, "jul": 7, "august": 8, "aug": 8, "september": 9,
    "sep": 9, "sept": 9, "october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
    # Dutch
    "januari": 1, "februari": 2, "maart": 3, "mei": 5, "juni": 6, "juli": 7, "augustus": 8, "oktober": 10,
    # German
    "januar": 1, "februar": 2, "märz": 3, "maerz": 3, "mai": 5, "juni": 6, "juli": 7, "oktober": 10,
    "dezember": 12,
    # Italian
    "gennaio": 1, "febbraio": 2, "marzo": 3, "aprile": 4, "maggio": 5, "giugno": 6, "luglio": 7,
    "agosto": 8, "settembre": 9, "ottobre": 10, "novembre": 11, "dicembre": 12,
    # French
    "janvier": 1, "février": 2, "fevrier": 2, "mars": 3, "avril": 4, "juin": 6, "juillet": 7,
    "août": 8, "aout": 8, "septembre": 9, "octobre": 10, "novembre": 11, "décembre": 12, "decembre": 12,
}

_MONTH_NAMES = "|".join(sorted(MONTHS, key=len, reverse=True))
_DAY_MONTH_YEAR = re.compile(rf"\b(\d{{1,2}})\.?\s+({_MONTH_NAMES})\.?,?\s+(\d{{4}})\b", re.I)
_MONTH_DAY_YEAR = re.compile(rf"\b({_MONTH_NAMES})\.?\s+(\d{{1,2}}),?\s+(\d{{4}})\b", re.I)
_NUMERIC_DATE = re.compile(r"\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b")
_ISO_DATE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")


def _iso(year: int, month: int, day: int) -> str | None:
    if not (1 <= month <= 12 and 1 <= day <= 31 and 1900 <= year <= 2200):
        return None
    return f"{year:04d}-{month:02d}-{day:02d}"


def find_dates(text: str) -> list[str]:
    """Every date in a text as `YYYY-MM-DD`, deduplicated and sorted.

    Numeric dates are read **day first** (`15/01/2027` is 15 January), because every site here is
    Dutch or German and that is the local convention. A date whose first two numbers are both 12 or
    less is genuinely ambiguous — `05/01/2027` could be either — and is still read day-first, which is
    the convention the source uses.
    """
    found: set[str] = set()

    for day, month_name, year in _DAY_MONTH_YEAR.findall(text):
        iso = _iso(int(year), MONTHS[month_name.lower()], int(day))
        if iso:
            found.add(iso)

    for month_name, day, year in _MONTH_DAY_YEAR.findall(text):
        iso = _iso(int(year), MONTHS[month_name.lower()], int(day))
        if iso:
            found.add(iso)

    for first, second, year in _NUMERIC_DATE.findall(text):
        iso = _iso(int(year), int(second), int(first))
        if iso:
            found.add(iso)

    for year, month, day in _ISO_DATE.findall(text):
        iso = _iso(int(year), int(month), int(day))
        if iso:
            found.add(iso)

    return sorted(found)


# --- degrees, fields and language tests -------------------------------------------

#: Degree markers as universities write them. `phd` is deliberately absent: §4 Q12 defers doctoral
#: programmes, so a page about them yields no programme rather than a mislabelled one.
DEGREE_WORDS = {
    "phd": "phd", "ph.d": "phd", "doctorate": "phd", "doctoral": "phd",
    "dottorato": "phd", "doctorat": "phd", "promotion": "phd",
    "master": "master", "masters": "master", "msc": "master", "m.sc": "master", "mba": "master",
    "ma": "master", "meng": "master", "llm": "master", "ms": "master",
    "magistrale": "master", "maîtrise": "master", "maitrise": "master",
    "bachelor": "bachelor", "bachelors": "bachelor", "bsc": "bachelor", "b.sc": "bachelor",
    "ba": "bachelor", "beng": "bachelor", "llb": "bachelor",
}

_NON_PROGRAMME_JOB_WORDS = re.compile(
    r"\b(?:position|positions|vacancy|vacancies|opening|openings|fellowship|postdoc|stelle|stellen)\b",
    re.I,
)

#: Words that make an anchor text a section label or a menu item rather than a programme name.
#:
#: Nav verbs and stop words are in here for a measured reason: UvA's programme list links
#: "Ontdek alle masters" to a listing page, and a filter that only counted meaningful words accepted
#: it as a programme called "Ontdek alle masters" — three of those reached the database before this
#: list grew. All three languages these sites publish in are covered, so a Dutch or German nav item
#: is rejected as firmly as an English one.
GENERIC_TITLE_WORDS = {
    # Sections and list vocabulary
    "programme", "programmes", "program", "programs", "degree", "degrees", "overview", "all",
    "list", "opleiding", "opleidingen", "studie", "studies", "studiengang", "education", "master",
    "masters", "bachelor", "bachelors", "msc", "bsc", "ma", "ms", "ba", "mba", "minor", "minors",
    "specialisation", "specialization", "track", "tracks", "variant", "variants", "course",
    "courses", "opleidingsaanbod", "aanbod",
    # Menu verbs — "discover all masters", "bekijk alle bachelors", "mehr anzeigen"
    "ontdek", "bekijk", "lees", "toon", "vind", "zoek", "overzicht", "meer", "alle", "alles",
    "hier", "direct", "start", "ga", "discover", "explore", "browse", "view", "show", "see",
    "more", "browse", "entdecken", "anzeigen", "uebersicht", "\u00fcbersicht", "suchen",
    # English function words
    "and", "of", "the", "in", "for", "at", "on", "with", "our", "your", "a", "an", "to", "is",
    "are", "be", "by", "it", "from", "or", "as", "that", "this", "these", "you", "we",
    # Dutch function words
    "een", "als", "op", "je", "voor", "van", "het", "de", "en", "met", "bij", "naar", "om", "te",
    "die", "dat", "zijn", "wordt", "wij", "ook", "nog", "al", "per", "tot", "dan", "deze", "dit",
    "onze", "jouw", "er", "of",
    # German function words
    "der", "das", "und", "f\u00fcr", "fur", "mit", "im", "zum", "zur", "von", "den", "dem", "ein",
    "eine", "einen", "sie", "ist", "sind", "werden", "auch", "noch",
    # Modes and languages (a card's label, not a name)
    "international", "english", "dutch", "german", "nederlands", "deutsch", "engels",
    "full-time", "part-time", "fulltime", "parttime", "voltijd", "deeltijd", "duaal",
    # Non-programme page / event / guide / admission labels (Bug 9)
    "step", "steps", "stappen", "open", "dag", "day", "dagen", "days",
    "infosessie", "infotage", "event", "events", "session", "sessions", "q&a",
    "admission", "after", "application", "apply", "bewerbung", "einschreibung",
    "studievoorlichting", "meeloopdag", "meeloodpag", "expenses", "study", "choice",
    "looks", "like", "ja", "nein", "oder", "online", "kick-off", "uhr",
    "internationale", "staatsexamen", "craftspersons", "qualified", "professionals",
    "wintersemester", "sommersemester",
}

#: Mode and language labels that sit in front of a programme name on a card.
CARD_LABELS = {
    "full-time", "fulltime", "part-time", "parttime", "english", "dutch", "german", "nl", "en",
    "taught", "in", "on", "campus", "online", "year", "years", "month", "months",
}

#: Trailing semester/language tags glued onto programme titles (e.g. Stuttgart's catalogue).
_TRAILING_SEMESTER_LANG = re.compile(
    r"(?:\s+(?:Wintersemester|Sommersemester|und|Deutsch|Englisch|English|German))+$",
    re.I,
)

#: Anchor phrases and URL path fragments that never name a study programme.
_NON_PROGRAMME_TEXT = re.compile(
    r"(?:\bopen\s+da(?:y|g|gen|ys)\b|\bmeeloo?p?dag\b|\binfosessie\b|\binfotage\b"
    r"|\bin\s+\d+\s+st(?:eps|appen)\b|\bafter\s+your\s+admission\b|\bstudy\s+expenses\b"
    r"|\blooks\s+like\b|\bja\s+oder\s+nein\b|\bbewerbung\b|\bapplication\s+for\b"
    r"|\bevents?\s*@|\bq&a\b|\bkick-off\b|\bstudievoorlichting\b"
    r"|\b\d{1,2}\s+(?:jan|feb|mrt|apr|mei|jun|jul|aug|sep|okt|nov|dec)\b"
    r"|\b(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b)",
    re.I,
)
_NON_PROGRAMME_URL = (
    "open-day", "open-dag", "open-dagen", "meeloopdag", "infosessie", "infotage",
    "evenement", "event", "nieuws", "news", "kalender", "calendar",
    "bewerbung", "einschreibung", "application", "admission", "toelating",
    "expenses", "studiekosten", "faq", "q-and-a",
)

FIELD_KEYWORDS: dict[str, tuple[str, ...]] = {
    "computer-science": (
        "computer science", "computing", "informatics", "informatik", "software",
        "computer engineering", "information technology", "cybersecurity", "cyber security",
        "embedded systems", "distributed systems", "computational", "computer systems",
        "human-computer", "computer vision", "visual computing", "autonomous systems",
        "autonome systeme", "web engineering", "interaction technology", "cyber",
    ),
    "data-science": (
        "data science", "data engineering", "artificial intelligence", "machine learning",
        "deep learning", "data analytics", "business analytics", "big data", "statistics",
        "statistical", "econometrics", "bioinformatics", "intelligent systems",
        "operations research", "decision science", "data and",
    ),
    "mechanical-engineering": (
        "mechanical engineering", "mechanical", "maschinenbau", "mechatronics", "mechatronik",
        "aerospace", "automotive", "fahrzeugtechnik", "manufacturing", "production engineering",
        "production technology", "marine engineering", "robotics", "systems and control",
        "industrial design", "biomechanical", "energy technology", "fluid", "thermodynamics",
    ),
    "business-administration": (
        "business administration", "business", "betriebswirtschaftslehre", "bwl", "management",
        "mba", "entrepreneurship", "accounting", "finance", "marketing", "economics",
        "supply chain", "logistics", "controlling", "strategy", "commerce",
    ),
}

#: Everything outside the four fields this MVP filters by. The programme is still stored (§4 Q13) and
#: the field row exists but stays out of the filter, which is what `study_fields.is_active` is for.
OTHER_FIELD_SLUG = "other"
OTHER_FIELD_NAME = "Other fields of study"

#: Language tests we can read a score for, with the range that score may plausibly fall in.
#:
#: The range is not decoration. A bare number near a test's name is often not its score — Cambridge
#: publishes "Cambridge English 1.0" as a *version*, and reading it as a requirement put
#: "Cambridge English 1.0 overall" on a university page. Cambridge is therefore not read at all: its
#: scale (160–210, or a grade letter) is one we cannot separate from the versions and levels around
#: it, and a requirement we cannot read is better absent than wrong.
LANGUAGE_TESTS: dict[str, tuple[str, float, float]] = {
    "ielts": ("IELTS", 4.0, 9.0),
    "toefl ibt": ("TOEFL iBT", 40.0, 120.0),
    "toefl": ("TOEFL", 40.0, 120.0),
}
_SCORE_AFTER_TEST = re.compile(
    rf"\b({'|'.join(sorted(LANGUAGE_TESTS, key=len, reverse=True))})\b[^\d]{{0,60}}?(\d{{1,3}}(?:\.\d)?)",
    re.I,
)


def degree_from_title(title: str) -> str | None:
    """`"MSc Computer Science"` → `master`; `"PhD position"` and `"Summer school"` → `None`."""
    if _NON_PROGRAMME_JOB_WORDS.search(title):
        return None
    words = re.split(r"[\s,()\[\]/]+", title.lower())
    for word in words:
        degree = DEGREE_WORDS.get(word.strip(".:;"))
        if degree:
            return degree
    return None


#: The English name stored for each field, spelled the way the filter spells it.
FIELD_NAMES = {
    "computer-science": "Computer Science",
    "data-science": "Data Science",
    "mechanical-engineering": "Mechanical Engineering",
    "business-administration": "Business Administration",
    OTHER_FIELD_SLUG: OTHER_FIELD_NAME,
}


def classify_field(title: str) -> str:
    """A programme title → its field slug.

    The four MVP fields are matched by phrase; everything else lands in a single `other` field, so the
    catalogue stays truthful without inventing a field row per programme. `other` exists but is
    inactive, which is what keeps it out of the filter while keeping the programme on the page.
    """
    lowered = title.lower()
    for slug, keywords in FIELD_KEYWORDS.items():
        if any(keyword in lowered for keyword in keywords):
            return slug
    return OTHER_FIELD_SLUG


def find_language_test(text: str) -> tuple[str, float] | None:
    """The first language-test requirement in a text, as `("IELTS", 6.5)`.

    The score has to sit within sixty characters of the test's name, so an IELTS mention and an
    unrelated number elsewhere in the paragraph are not joined into a requirement nobody published.
    """
    match = _SCORE_AFTER_TEST.search(text)
    if not match:
        return None
    name, low, high = LANGUAGE_TESTS[match.group(1).lower()]
    score = parse_amount(match.group(2))
    if score is None or not low <= score <= high:
        return None
    return name, score

# --- programmes from a programme list ---------------------------------------------


@dataclass
class Programme:
    name_en: str
    degree_level: str
    official_url: str
    #: ISO 639-1 codes the source states, or empty when it states none.
    languages: list[str] = field(default_factory=list)
    duration_months: int | None = None


#: How a site names the language of instruction, and how a site names the level. Both are the
#: source's own vocabulary, so the mappings are the whole translation between them and us.
STRUCTURED_LANGUAGES = {
    "english": "en", "dutch": "nl", "german": "de", "french": "fr", "italian": "it",
    "engels": "en", "nederlands": "nl", "deutsch": "de", "français": "fr", "francais": "fr",
    "italiano": "it",
}
_DURATION = re.compile(r"(\d+)\s*(maanden|maand|months|month|jaar|jaren|years|year|weken|weeks)", re.I)


def parse_duration(value: str) -> int | None:
    """`"12 maanden"` → 12, `"2 jaar"` → 24. `None` when the unit is one we do not know."""
    match = _DURATION.search(value or "")
    if not match:
        return None
    number = int(match.group(1))
    unit = match.group(2).lower()
    if unit.startswith(("jaar", "year")):
        return number * 12
    if unit.startswith(("week",)):
        return None  # a duration in weeks is not a programme length we report in months
    return number


def structured_level(item: dict[str, Any]) -> str | None:
    """The degree level a structured item declares: `masters` → `master`, `minor` → nothing."""
    for value in item.get("programmeType") or []:
        text = str(value).lower()
        if "bachelor" in text:
            return "bachelor"
        if "master" in text:
            return "master"
        if "phd" in text or "doctor" in text:
            return "phd"
    return None


def programmes_from_structured(items: list[dict[str, Any]]) -> list[Programme]:
    """Programme rows from a site's own list endpoint.

    The strongest source this phase has: the university states each programme's title, its official
    page, the language it is taught in and how long it lasts, so nothing here is inferred from markup.
    An item without a title, an http URL or a level we recognise is skipped.
    """
    found: list[Programme] = []
    seen: set[str] = set()

    for item in items:
        title = re.sub(r"\s+", " ", str(item.get("title") or "")).strip()
        url = str(item.get("url") or "").split("?")[0].strip()  # the tracking query is not part of it
        level = structured_level(item)
        if not title or not url.startswith("https://") or level is None or url in seen:
            continue
        seen.add(url)

        languages = [
            STRUCTURED_LANGUAGES[str(code).lower()]
            for code in (item.get("programmeLanguage") or [])
            if str(code).lower() in STRUCTURED_LANGUAGES
        ]
        found.append(
            Programme(
                name_en=title,
                degree_level=level,
                official_url=url,
                languages=sorted(set(languages)),
                duration_months=parse_duration(str(item.get("programmeDuration") or "")),
            )
        )

    return found[:MAX_PROGRAMMES_PER_UNIVERSITY]


def meaningful_words(title: str) -> list[str]:
    """The words of a title that carry its meaning — no degree markers, no section vocabulary."""
    return [
        word
        for word in re.split(r"[\s,()\[\]/&|+]+", title.lower())
        if word and word not in GENERIC_TITLE_WORDS and word not in DEGREE_WORDS
    ]


def clean_programme_title(anchor: str) -> str:
    """The programme name out of an anchor that may wrap a whole card.

    On several lists the anchor is the entire card, so its text reads
    `"English | 2 years | Full-time MSc Aerospace Engineering"`. Splitting on the separators and
    keeping the segment that carries a degree marker *and* at least two meaningful words recovers
    `"MSc Aerospace Engineering"`; an anchor where no segment qualifies yields nothing, so a nav item
    like `"Master's programmes"` never becomes a programme.
    """
    best: tuple[int, str] | None = None
    for part in re.split(r"[|\u2022\n]+", anchor):
        candidate = re.sub(r"\s+", " ", part).strip(" -–—·|,.")
        candidate = _TRAILING_SEMESTER_LANG.sub("", candidate).strip(" -–—·|,.")
        if (
            not (6 <= len(candidate) <= 90)
            or degree_from_title(candidate) is None
            or _NON_PROGRAMME_TEXT.search(candidate)
        ):
            continue
        score = len(meaningful_words(candidate))
        if score >= 2 and (best is None or score > best[0]):
            best = (score, candidate)
    if best is None:
        return ""

    # Drop the card's leading labels — "Full-time MSc Aerospace Engineering" is the programme's name
    # with the mode line in front of it. Only labels, never a degree marker: trimming "Master" off
    # "Master Automotive Technology" would leave a title with no degree in it at all.
    words = best[1].split()
    while words and words[0].lower().strip(".,:") in CARD_LABELS:
        words.pop(0)
    return " ".join(words) or best[1]


def find_programmes(document: Any, origin: str) -> list[Programme]:
    """The programmes a programme-list page links to.

    A programme is read from the **link**, not from the page's prose: on every list we have looked at,
    each programme is an anchor whose text carries the programme's own name and whose target is its
    page. That also gives each programme its `official_url` — the link the student clicks.
    """
    from .pages import absolute, _same_site

    found: list[Programme] = []
    seen: set[str] = set()

    for href, anchor in document.links:
        title = clean_programme_title(anchor)
        degree = degree_from_title(title)
        if not title or degree is None:
            continue

        link = absolute(href, document.url)
        if not link or not _same_site(link, origin):
            continue
        if link.rstrip("/") == document.url.rstrip("/"):
            continue
        lowered_link = link.lower()
        if any(fragment in lowered_link for fragment in _NON_PROGRAMME_URL):
            continue

        key = title.casefold()
        if key in seen:
            continue
        seen.add(key)
        found.append(Programme(name_en=title, degree_level=degree, official_url=link))

    return found[: MAX_PROGRAMMES_PER_UNIVERSITY]


#: A cap on how many programmes one university stages. The official lists we read run to dozens; the
#: MVP's four fields are what the filter offers, and a hundred rows per university would make the
#: staged diff unreadable without making the product better.
MAX_PROGRAMMES_PER_UNIVERSITY = 60

#: How much page text around a keyword counts as "the sentence this fact came from".
CONTEXT = 320


# --- reading facts out of the pages we kept ----------------------------------------


def _clause_bounds(text: str, index: int, limit: int = CONTEXT) -> tuple[int, int]:
    """The start and end of the clause containing `index`.

    A clause ends at a full stop, a line break or the `|` a flattened table leaves behind. This is
    what keeps a fee attached to its own label: a fees page lists the statutory fee, the institutional
    fee and the rent within a few hundred characters of each other, and a character window would
    happily attach the wrong one.
    """
    start = 0
    for boundary in _CLAUSE_END.finditer(text, 0, index):
        start = boundary.end()
    following = _CLAUSE_END.search(text, index)
    end = following.start() if following else len(text)
    if end - start > limit:
        start = max(start, index - limit // 2)
        end = min(end, index + limit)
    return start, end


def _clause_text(text: str, index: int) -> str:
    start, end = _clause_bounds(text, index)
    return re.sub(r"\s+", " ", text[start:end]).strip(" .;-–—|")


#: A clause ends at a full stop or at the `|` a flattened table leaves behind — **not** at a line
#: break, because a table puts a fee's label and its figure in different cells and the text we read
#: separates cells with newlines ("Wettelijk collegegeld 2027-2028\n€ 2.771"). A full stop *between
#: digits* is not an ending either: Dutch and German write €2.771, and treating that dot as a
#: sentence end cut the amount in half and lost the fee entirely.
#:
#: "Between digits" is the whole rule, and getting it written correctly matters: the first version was
#: `(?<!\d)\.(?!\d)`, which demands **both** neighbours be non-digits, so "… in 2026. The deadline …"
#: — a digit before the stop — was not a boundary at all. Two sentences stayed one clause, and a fact
#: from the first was published as a fact from the second (measured: an *opening* date stored as an
#: application deadline). This form is the negation of the case we are protecting.
_CLAUSE_END = re.compile(r"(?<!\d)\.|\.(?!\d)|\|")

#: How far a figure may sit from the word it belongs to. A label and its number are adjacent in
#: practice ("Application fee: €100"); anything further apart is a different fact in the same
#: sentence — a living-costs budget that merely lists insurance among rent and food.
MAX_DISTANCE = 60


def _find_money(text: str, *keywords: str, minimum: float = 100.0) -> tuple[float, str, str]:
    """The first money figure in the same clause as any of `keywords`.

    Returns `(amount, currency, clause)` or `(0.0, "", "")`. Same clause, not same neighbourhood: a
    wider window published UvA's €2,771 statutory fee as "Tuition (international)" and TU/e's living
    costs as its tuition, which is exactly the kind of plausible-looking wrong number this phase
    exists to prevent.
    """
    for keyword in keywords:
        for match in re.finditer(rf"\b{re.escape(keyword)}\b", text, re.I):
            start, end = _clause_bounds(text, match.start())
            after: list[tuple[int, float, str]] = []
            before: list[tuple[int, float, str]] = []
            for amount, currency, position in amounts_with_positions(text[start:end]):
                absolute = start + position
                if amount < minimum:
                    continue
                if absolute >= match.end():
                    distance = absolute - match.end()
                    if distance <= MAX_DISTANCE:
                        after.append((distance, amount, currency))
                else:
                    distance = match.start() - absolute
                    if distance <= MAX_DISTANCE:
                        before.append((distance, amount, currency))

            # A label is written before its figure — "Application fee €100" — so a figure *after* the
            # keyword wins even when an unrelated one sits nearer, before it. That is the difference
            # between reading TU/e's application fee as €100 and reading it as the tuition above it.
            for candidates in (after, before):
                if candidates:
                    _, amount, currency = min(candidates)
                    return amount, currency, _clause_text(text, match.start())
    return 0.0, "", ""


def _find_deadline(text: str) -> tuple[str, str] | None:
    """The closing date next to a deadline word: `(iso date, sentence)`.

    **The latest date in the clause**, not the first. A page states an application *window*
    ("Bewerbungsfrist 01.05.2026 - 15.06.2026"), and `find_dates` returns dates in ascending order, so
    taking the first published the day the window *opened* as the day it closes — a wrong date, on the
    page, presented as the university's own. The end of the window is the deadline; with a single date
    the two are the same thing.

    Sentence splitting is what makes "latest" safe here: a date belonging to the next sentence ("the
    programme starts 1 September") is now in its own clause and cannot be picked up.
    """
    for match in re.finditer(
        r"\b(deadline|deadlines|apply before|application deadline|closes|closing date|"
        r"uiterste|aanmelddeadline|bewerbungsfrist|frist)\b",
        text,
        re.I,
    ):
        start, end = _clause_bounds(text, match.start())
        dates = find_dates(text[start:end])
        if dates:
            return dates[-1], _clause_text(text, match.start())
    return None


#: An apostrophe as these pages write it — `master's` and `master’s` both occur.
APOSTROPHE = "['’]"

#: A published tuition **row**. These pages state fees as a table of cohorts, so a keyword plus the
#: nearest figure is not enough: TU Delft's table has `BSc non-EU €19.906` on one line and
#: `MSc non-EU €25.633` on the next, and reading the first figure after the word "tuition" published
#: a bachelor's fee as the master's one.
#:
#: Two shapes cover every fee page we have read, and both are tight on purpose:
#:
#: 1. a **cohort label** that names the audience and the level together — `MSc non-EU`,
#:    `Institutional fee for master's students`, `instellingstarief` — with its figure close by;
#: 2. a **level word written immediately before its figure** — UvA publishes
#:    `niet EER studenten Bachelor €16.670 … Master €23.455`, one audience phrase introducing a list.
#:
#: A looser rule was tried and reverted: allowing the cohort and the level to sit 130 characters
#: apart made `Master external students … (non-EEA) €10,850` read as the master's fee, which is a
#: different cohort entirely. A row no rule identifies is not published at all — an empty tuition row
#: reads as "not read yet", a wrong one reads as a fact.
_APOSTROPHE = "['\u2019]"
_NON_EU = r"(?:non[-\s]?(?:eu|eea|eer)|niet[-\s]?(?:eer|eu)|nicht[-\s]?(?:eu|ewr))"
_INSTITUTIONAL = r"(?:institutional\s+(?:tuition\s+)?fee|instellingstarief|instellingscollegegeld)"
# The apostrophe is optional — a university writes `Master Geneeskunde`, `Master's students` and
# `master’s students` in the same table, and a pattern that demanded one matched only the last.
#
# The bare abbreviations `ma` and `ba` are deliberately absent. They matched the standalone token
# "Ma" on TU/e's page and turned a sentence about external students into the master's fee; a
# two-letter word is too little signal to hang a price on.
_MASTER = r"(?:msc|m\.sc|master(?:['\u2019]?s)?)"
_BACHELOR = r"(?:bsc|b\.sc|bachelor(?:['\u2019]?s)?)"

#: How close the two halves of a cohort label must sit to be read as one row.
#:
#: Deliberately small. Widening it to 45 made TU/e's "Master external students (extraneï) who don't
#: meet the nationality criteria (non-EEA) €10,850" read as the institutional master's fee — the
#: cohort words in between are the difference between a row and a sentence about somebody else.
COHORT_ADJACENCY = 25
#: How far the list introduced by an audience phrase may run.
AUDIENCE_WINDOW = 700
#: How close a level word must sit to the figure that follows it.
#:
#: A university that publishes one figure per level writes `Master €23.455`; one that prices every
#: programme writes `Master Medical Informatics €25.900`. Nothing but whitespace and punctuation may
#: stand between the level and its figure — a word there means the fee belongs to that programme, not
#: to the level. Without this, UvA's programme-specific €25,900 was published as "the" master's fee:
#: the same plausible-and-wrong number in a new disguise, found on live data twice.
LEVEL_TO_AMOUNT = 12
_ANY_WORD = re.compile(r"\w", re.UNICODE)

#: Words that turn a fee into *somebody else's* fee. Between a programme's name and its figure, any
#: of these means the sentence is describing a cohort rather than listing a price — TU/e publishes
#: "Data Science bachelor's students (JADS) who meet the nationality (EEA), but not the degree
#: criteria €13,300", and reading that as the programme's fee would publish a conditional rate as the
#: price of a degree. Measured on live data, which is why the guard is word-level and not a hunch.
COHORT_CONDITION = re.compile(
    r"\b(who|whom|whose|criteria|criterion|condition|conditional|nationality|nationalities|meet|"
    r"meets|met|already|obtained|degree|exit|entry|transitional|exchange|external|contractor)\b",
    re.IGNORECASE,
)


def _row(*phrases: str) -> re.Pattern[str]:
    return re.compile("|".join(phrases), re.IGNORECASE)


def _cohort(level: str) -> tuple[re.Pattern[str], ...]:
    """Labels that name the audience and the level together, either way round."""
    return (
        _row(rf"{level}[^.]{{0,{COHORT_ADJACENCY}}}?{_NON_EU}"),
        _row(rf"{_NON_EU}[^.]{{0,{COHORT_ADJACENCY}}}?{level}"),
    )


TUITION_ROW_MARKERS: dict[tuple[str, str | None], tuple[re.Pattern[str], ...]] = {
    ("international", "master"): (
        *_cohort(_MASTER),
        _row(rf"{_INSTITUTIONAL}[^.]{{0,45}}?master(?:['\u2019]?s)?\s+students?"),
    ),
    ("international", "bachelor"): (
        *_cohort(_BACHELOR),
        _row(rf"{_INSTITUTIONAL}[^.]{{0,45}}?bachelor(?:['\u2019]?s)?\s+students?"),
    ),
    # The statutory fee is one published figure for everyone the law covers, so it needs no level:
    # it is the same for a bachelor's and a master's student.
    ("domestic", None): (
        _row(r"statutory\s+(?:tuition\s+)?fee"),
        _row(r"wettelijk\s+collegegeld"),
        _row(r"statutair\s+collegegeld"),
        _row(r"\beu\s*/\s*efta\b"),
        _row(r"semesterbeitrag"),
    ),
}

#: A level word, for the list shape: one audience phrase followed by `Bachelor €X … Master €Y`.
_LEVEL_WORDS = {
    "master": re.compile(rf"\b{_MASTER}\b", re.IGNORECASE),
    "bachelor": re.compile(rf"\b{_BACHELOR}\b", re.IGNORECASE),
}
_AUDIENCE_PHRASE = re.compile(_NON_EU, re.IGNORECASE)

#: How far a row's figure may sit from the row's own label.
MAX_ROW_DISTANCE = 90


def find_tuition_row(
    text: str, audience: str, level: str | None, *, minimum: float = 100.0
) -> tuple[float, str, str]:
    """The figure published for one tuition cohort: `(amount, currency, clause)` or `(0.0, "", "")`.

    Returns nothing rather than a neighbouring cohort's figure when no row marker matches — a
    bachelor's fee published as a master's is worse than an empty row, because it looks right.
    """
    for marker in TUITION_ROW_MARKERS[(audience, level)]:
        for match in marker.finditer(text):
            # A cohort label is a phrase, and a phrase has no price inside it. A figure between the
            # two halves means the span crossed from one row into the next — TU/e writes
            # `Bachelor external students … (non-EEA) €9,300 €11,200 Master external students …`, and
            # without this the second row's "Master" was read as the first row's level.
            if amounts_with_positions(match.group(0)):
                continue
            start, end = _clause_bounds(text, match.start())
            for amount, currency, position in amounts_with_positions(text[start:end]):
                absolute = start + position
                if absolute < match.end() or absolute - match.end() > MAX_ROW_DISTANCE:
                    continue
                if amount >= minimum:
                    return amount, currency, _clause_text(text, match.start())

    # The list shape: an audience phrase introduces a run of `Level €figure` pairs. The level word
    # must sit *immediately* before its figure, which is what keeps `Master external students …
    # (non-EEA) €10,850` — where the cohort words come between — from being read as the master's fee.
    if level is not None:
        for audience_match in _AUDIENCE_PHRASE.finditer(text):
            window = min(len(text), audience_match.end() + AUDIENCE_WINDOW)
            for level_match in _LEVEL_WORDS[level].finditer(text, audience_match.end(), window):
                start, end = _clause_bounds(text, level_match.start())
                for amount, currency, position in amounts_with_positions(text[start:end]):
                    absolute = start + position
                    if absolute < level_match.end() or absolute - level_match.end() > LEVEL_TO_AMOUNT:
                        continue
                    # Only whitespace and punctuation may stand between the level and its figure.
                    if _ANY_WORD.search(text[level_match.end() : absolute]):
                        continue
                    if amount >= minimum:
                        return amount, currency, _clause_text(text, level_match.start())
    return 0.0, "", ""


def programme_fee_core(name: str) -> str:
    """The part of a programme title that identifies it: `MSc Computer Science` → `Computer Science`.

    A university's fee table writes the level once for the whole list and then the programme names —
    UvA has `Master (eenjarig) €23.500 … Master Computer Science * €23.430` — while our programme
    titles carry their own `MSc`/`Master` prefix. Comparing the cores is what lets the two meet, and
    it never loosens the match to a substring: the core is matched whole, so `Computer Science` does
    not match `Computational Science`.
    """
    stripped = re.sub(
        r"^(?:msc|bsc|m\.sc|b\.sc|ma|ms|ba|mba|meng|beng|llm|master['\u2019]?s?|bachelor['\u2019]?s?)\s+",
        "",
        name.strip(),
        flags=re.IGNORECASE,
    )
    # A trailing `(Amsterdam Business School)` or a leading `*` is part of how a list is written,
    # not of the name; the boundary characters would also stop the word-boundary match below.
    return re.sub(r"\s+", " ", stripped).strip(" ()*-,.\t")


#: How far back to look for the level word that belongs to a programme's name.
LEVEL_BEFORE = 30

#: The section a fee *table* belongs to. UvA's page carries several: the statutory fee, the
#: institutional fee for a second Dutch degree, and the institutional fee for non-EU students — and
#: the same programme appears in more than one with different figures. A programme's fee is therefore
#: read only from the non-EU section, which is the one that prices the applicant this product serves;
#: a programme the page does not price there gets no fee rather than another cohort's.
_DOMESTIC_SECTION = re.compile(
    r"(?:wettelijk\s+collegegeld|statutory\s+(?:tuition\s+)?fee|tweede\s+of\s+volgende|second\s+degree)",
    re.IGNORECASE,
)

#: What may not stand between a programme's name and its figure, and what may not stand just before
#: the name. UvA lists fees per faculty and per cohort, so the text between a name and the next
#: number can contain the *next* section's heading: `Faculteit der Geneeskunde Instellingscollegegeld
#: tweede of volgende Nederlandse studie Bachelor Master € 31.400` — reading €31,400 as Geneeskunde's
#: fee published the second-Dutch-degree rate, and the name matched a faculty heading rather than a
#: row. Both are guarded here.
_FEE_BARRIER = re.compile(
    r"(?:instellingscollegegeld|wettelijk\s+collegegeld|statutory|tweede\s+of\s+volgende|"
    r"faculteit|faculty|second\s+degree|vooropleiding)",
    re.IGNORECASE,
)
_HEADING_BEFORE = re.compile(
    r"(?:faculteit|faculty|school|institute|department|afdeling)\s+(?:of\s+|der\s+|van\s+)?$",
    re.IGNORECASE,
)

#: A programme's own figure sits right beside it; a longer reach crosses into another section.
PROGRAMME_FEE_DISTANCE = 45


def level_before(text: str, index: int) -> str | None:
    """The degree level written just before `index`, or `None` when none is.

    A university's list writes the level once and then the names — `Master Geneeskunde €37.200` — so
    the level beside a name is part of that name's identity. Without this check, stripping `Master`
    off `Master Geneeskunde` made the search find `Bachelor Geneeskunde €34.500` first, which is the
    same mistake as reading Delft's bachelor's row as the master's, one level down.
    """
    window = text[max(0, index - LEVEL_BEFORE) : index]
    if _LEVEL_WORDS["master"].search(window):
        return "master"
    if _LEVEL_WORDS["bachelor"].search(window):
        return "bachelor"
    return None


def _in_non_eu_section(text: str, index: int) -> bool:
    """Whether `index` sits in the part of a fee page that prices non-EU students.

    Whichever section heading is nearest above decides: `Instellingscollegegeld voor niet EER
    studenten` means yes, `Wettelijk collegegeld` or `tweede of volgende Nederlandse studie` means no.
    """
    before = text[:index]
    non_eu = None
    for match in _AUDIENCE_PHRASE.finditer(before):
        non_eu = match.start()
    if non_eu is None:
        return False
    domestic = None
    for match in _DOMESTIC_SECTION.finditer(before):
        domestic = match.start()
    return domestic is None or domestic < non_eu


def find_programme_tuition(
    text: str, name: str, level: str | None = None, *, minimum: float = 1000.0
) -> tuple[float, str, str] | None:
    """The fee a university publishes for one named programme, or `None`.

    Only when the programme's own name is written beside its figure. This is the strictly stronger
    source the phase wants for a programme's tuition (§4 Q9: "plus per-programme tuition where the
    programme page states it") — and it is why a level-wide figure is never copied onto a programme:
    UvA prices a master's in medicine at €37,200 and one in informatics at €25,900, so "the master's
    fee" is not a fact about either of them.
    """
    core = programme_fee_core(name)
    if len(core) < 5:
        return None

    pattern = re.compile(r"\b" + r"\s+".join(re.escape(word) for word in core.split()) + r"\b", re.IGNORECASE)
    for match in pattern.finditer(text):
        # A name written under another level's heading is not this programme's row.
        if level is not None and level_before(text, match.start()) not in (None, level):
            continue

        # …and a figure under another cohort's heading is not this programme's fee.
        if not _in_non_eu_section(text, match.start()):
            continue
        # …and a name inside a faculty heading is not a programme row.
        if _HEADING_BEFORE.search(text[max(0, match.start() - 30) : match.start()]):
            continue

        start, end = _clause_bounds(text, match.start())
        for amount, currency, position in amounts_with_positions(text[start:end]):
            absolute = start + position
            if absolute < match.end() or absolute - match.end() > PROGRAMME_FEE_DISTANCE:
                continue
            if amount < minimum:
                continue
            between = text[match.end() : absolute]
            # Refuse a figure that a condition sits in front of: the price of a degree is what the
            # university charges for it, not what one cohort pays under an exception.
            if COHORT_CONDITION.search(between):
                continue
            # …or that a section heading sits in front of.
            if _FEE_BARRIER.search(between):
                continue
            return amount, currency, _clause_text(text, match.start())
    return None


def _find_insurance(text: str) -> tuple[float, str, str]:
    """An insurance figure, only from a phrase that prices it.

    Not from any sentence that mentions the word: TU/e's page says a student needs "a budget of at
    least €10,000-€12,000 for rent, food, insurance and other costs", and reading that as an insurance
    premium would have published a living-costs total as a health-insurance charge.
    """
    return _find_money(
        text,
        "insurance costs", "insurance cost", "insurance fee", "insurance premium",
        "health insurance costs", "health insurance premium", "cost of insurance",
        "insurance per year", "versicherung kostet", "verzekering kost",
        minimum=20.0,
    )


# --- one university's staged record ------------------------------------------------


def build_university(
    institution: Institution,
    photos: list[dict[str, Any]],
    pages: list[dict[str, Any]],
    description: str | None,
    rankings: list[dict[str, Any]],
    reporter: report.Reporter,
) -> dict[str, Any]:
    """Assemble one staged record, reporting every fact we could or could not source."""
    record = reporter.record(f"{institution.name_en} ({institution.qid})")
    slug = naming.slugify(institution.name_en)
    wikidata_url = f"https://www.wikidata.org/wiki/{institution.qid}"

    # --- identity, from Wikidata ---------------------------------------------------
    identity: dict[str, Any] = {
        "name_en": institution.name_en,
        "city_en": institution.city_name,
        "founded_year": institution.founded_year,
        "student_count": institution.student_count,
        "website_url": institution.website_url,
    }
    for fact, value in identity.items():
        if value is None:
            record.absent(fact)
        else:
            record.found(fact, wikidata_url)

    summary_en = description
    if summary_en:
        record.found("summary_en", wikidata_url)
    else:
        record.absent("summary_en")

    # --- photos, from Commons ------------------------------------------------------
    if not photos:
        record.absent("photos")
        record.note("no licence-clean photo; the card shows the neutral placeholder")

    # --- the pages, by role --------------------------------------------------------
    # Pages arrive grouped by role, and a role may hold more than one page: universities publish
    # tuition in pieces (statutory, institutional, per programme), and reading only the first fee page
    # is how one figure ends up standing in for all of them.
    by_role: dict[str, list[dict[str, Any]]] = {}
    for page in pages:
        by_role.setdefault(str(page.get("role")), []).append(page)

    # Master's and bachelor's are read from whichever list pages we found — sometimes two, sometimes
    # one combined list, which the same code handles because the level comes from each title.
    programme_pages = [*by_role.get("masters", []), *by_role.get("phd", []), *by_role.get("bachelors", [])]
    fee_pages = by_role.get("fees", [])
    admission_pages = by_role.get("admission", [])
    language_pages = by_role.get("language", [])
    # Ordered by how likely each kind of page is to state the fact: a language-requirements page
    # first, then admissions, then fees, then everything else we fetched.
    fact_pages = [*language_pages, *admission_pages, *fee_pages, *by_role.get("insurance", [])]

    # --- programmes ----------------------------------------------------------------
    programs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    if not programme_pages:
        record.absent("programmes")
        reporter.reject(
            f"{institution.name_en} · programmes", "no_official_programme_page",
            url=institution.website_url, detail="no programme list page was found",
        )

    for page in programme_pages:
        from .pages import parse_html

        # A site that publishes its list as data is read as data. Otherwise the page's markup is
        # read for links, and the page's own language — when it states one — labels them. Empty is a
        # real answer: the name and the official page are facts we read, the language of instruction
        # is a separate fact we may not have, and a programme is staged with no language rather than
        # one we assumed.
        languages: list[str] = []
        items = structured_items(page)
        if items:
            found = programmes_from_structured(items)
        else:
            document = parse_html(str(page.get("html", "")), str(page["url"]))
            languages = page_language(str(page["url"]), str(page.get("text", "")))
            found = find_programmes(document, institution.website_url)

        found = [programme for programme in found if programme.official_url not in seen_urls]
        for programme in found:
            field_slug = classify_field(programme.name_en)
            seen_urls.add(programme.official_url)

            # A fee the university publishes for *this* programme, if it publishes one. Never a
            # level-wide figure copied across: that is a different claim, and UvA's own table shows
            # why it would be wrong (a master's in medicine €37,200, in informatics €25,900).
            tuition_amount: float | None = None
            tuition_currency: str | None = None
            tuition_source = str(page["url"])
            for fee_page in fee_pages:
                priced = find_programme_tuition(
                    str(fee_page.get("text", "")), programme.name_en, programme.degree_level
                )
                if priced:
                    tuition_amount, tuition_currency, clause = priced
                    # The row's source becomes the page that carries its fee, which is the claim a
                    # reader is most likely to check; the list page it was read from is in the report.
                    tuition_source = str(fee_page["url"])
                    record.found(f"tuition {programme.name_en}", tuition_source)
                    record.note(f"{programme.name_en}: {tuition_amount:g} {tuition_currency} — {clause[:80]}")
                    break

            programs.append(
                {
                    "name_en": programme.name_en,
                    "degree_level": programme.degree_level,
                    "field_slug": field_slug,
                    "field_name_en": FIELD_NAMES[field_slug],
                    "duration_months": programme.duration_months,
                    # The programme's own language when the source states it, else the page's.
                    "languages": programme.languages or languages,
                    "tuition_amount": tuition_amount,
                    "tuition_currency": tuition_currency,
                    # What the figure is: the programme's own published fee, or the university's
                    # figure for its level. The scope travels to the page so a reader is told which,
                    # and `tuition_basis` records the reason for whoever reviews the staging.
                    "tuition_scope": "programme" if tuition_amount else None,
                    "tuition_basis": "published for this programme" if tuition_amount else None,
                    "official_url": programme.official_url,
                    # Left empty on purpose: a list endpoint's `lead` is real prose, but a displayed
                    # field has to exist in both languages and translating 118 of them is not this
                    # phase's work. The words are not thrown away — they are in the corpus, which is
                    # where phase 3 looks.
                    "description_en": None,
                    "source_url": tuition_source if tuition_amount else str(page["url"]),
                }
            )
        if found:
            where = f"programmes {page['role']} ({len(found)})"
            record.found(where, str(page["url"]))
            if not languages:
                record.note(f"{page['role']}: the list does not state a language of instruction")
                reporter.reject(
                    f"{institution.name_en} · {where} language", "ambiguous_value",
                    url=str(page["url"]),
                    detail="the list does not say which language it is taught in; the programmes are "
                    "staged with no language rather than a guess",
                )
        else:
            record.absent(f"programmes ({page['role']})")
            reporter.reject(
                f"{institution.name_en} · programmes ({page['role']})", "unparseable_page",
                url=str(page["url"]), detail="the page is not a programme list we recognise",
            )

    if programs:
        levels = sorted({program["degree_level"] for program in programs})
        record.note(f"degrees staged: {', '.join(levels)}")

    # --- costs ---------------------------------------------------------------------
    costs: list[dict[str, Any]] = []

    def add_cost(candidates: list[dict[str, Any]], audience: str, category: str, label: str,
                 *keywords: str, minimum: float = 100.0) -> None:
        """The first of `candidates` that states this figure, with *that* page as its source."""
        if any(cost["category"] == category and cost["audience"] == audience for cost in costs):
            return
        amount = currency = 0.0
        sentence = ""
        page: dict[str, Any] | None = None
        for candidate in candidates:
            amount, currency, sentence = _find_money(
                str(candidate.get("text", "")), *keywords, minimum=minimum
            )
            if amount:
                page = candidate
                break
        if not amount or page is None:
            return
        costs.append(
            {
                "audience": audience,
                "category": category,
                "label_en": label,
                "amount": amount,
                "currency": currency,
                "period": "year" if category in ("tuition", "living") else "one_time",
                # No stored note. The clause a figure came from is often *not English* — UvA's is
                # Dutch — and a `_en` column holding Dutch would then have to be "translated" from a
                # language the phase never agreed to translate. The clause is quoted in the run report
                # for whoever reviews the number, and the row keeps the page it came from.
                "notes_en": None,
                "source_url": str(page["url"]),
            }
        )
        record.note(f"{category} {audience or 'all'}: {amount:g} {currency} — {sentence[:90]}")

    # §4 Q9: the international tuition usually lives on the university's own fees page, so that page
    # is the source for it rather than a per-programme figure we would have to fetch programme by
    # programme and mostly not find.
    #
    # Tuition is read **row by row**, not keyword by keyword. These pages publish a table of cohorts —
    # statutory, non-EU bachelor's, non-EU master's — and the figures differ by thousands. A keyword
    # plus the nearest number published Delft's bachelor's fee (€19,906) as its master's, and TU/e's
    # transitional rate (€14,200) as its institutional one, so only a marker that names the cohort
    # *and* the level may produce a row, and a row we cannot identify is not published at all.
    def add_row_cost(audience: str, level: str | None, label: str, *, minimum: float = 100.0) -> None:
        for candidate in fee_pages:
            amount, currency, clause = find_tuition_row(
                str(candidate.get("text", "")), audience, level, minimum=minimum
            )
            if amount:
                costs.append(
                    {
                        "audience": audience,
                        "category": "tuition",
                        "label_en": label,
                        "amount": amount,
                        "currency": currency,
                        "period": "year",
                        "notes_en": None,
                        "source_url": str(candidate["url"]),
                    }
                )
                record.note(f"{label}: {amount:g} {currency} — {clause[:110]}")
                return
        record.absent(f"tuition ({audience}, {level or 'any level'})")

    add_row_cost("domestic", None, "Tuition (statutory), per year")
    add_row_cost("international", "master", "Tuition (non-EU master's), per year", minimum=1000.0)
    add_row_cost("international", "bachelor", "Tuition (non-EU bachelor's), per year", minimum=1000.0)
    add_cost([*admission_pages, *fee_pages], None, "application_fee", "Application fee",
             "application fee", "handling fee", "inschrijfgeld", minimum=5.0)
    add_cost(by_role.get("insurance", []), None, "insurance", "Health insurance, per year",
             "insurance costs", "insurance premium", "verzekering kost", "versicherung kostet",
             minimum=20.0)
    if not any(cost["category"] == "insurance" for cost in costs):
        for page in pages:
            amount, currency, sentence = _find_insurance(str(page.get("text", "")))
            if amount:
                costs.append(
                    {
                        "audience": None, "category": "insurance", "label_en": "Health insurance, per year",
                        "amount": amount, "currency": currency, "period": "year",
                        "notes_en": None, "source_url": str(page["url"]),
                    }
                )
                break

    # --- a programme's tuition ------------------------------------------------------
    # A university that does not price a programme on its own still publishes what it charges for
    # that level — and a German university charges only a Semesterbeitrag whatever the programme.
    # The review's rule: search for the programme's own figure first, and if there is none, use the
    # university's published one **and say so**, so the claim carries its reason and its page.
    level_rows = {
        cost["label_en"]: cost
        for cost in costs
        if cost["category"] == "tuition"
    }
    for program in programs:
        if program["tuition_amount"] is not None:
            continue

        level_label = (
            "Tuition (non-EU master's), per year"
            if program["degree_level"] == "master"
            else "Tuition (non-EU bachelor's), per year"
        )
        row = level_rows.get(level_label)
        basis = f"university-wide figure for a non-EU {program['degree_level']}'s programme"
        if row is None:
            # No non-EU figure published — a university that charges everyone the same (a German
            # Semesterbeitrag, or the statutory fee) has only this one, and it is the general tuition.
            row = level_rows.get("Tuition (statutory), per year")
            basis = "university-wide figure every student pays"
        if row is None:
            continue

        program["tuition_amount"] = row["amount"]
        program["tuition_currency"] = row["currency"]
        program["source_url"] = row["source_url"]
        program["tuition_scope"] = "university"
        program["tuition_basis"] = f"{basis} — {row['label_en']}"
        record.note(
            f"{program['name_en']}: no published fee of its own; used the "
            f"{basis} ({row['amount']:g} {row['currency']}) from {row['source_url']}"
        )

    if costs:
        record.found(f"costs ({len(costs)})", str(costs[0]["source_url"]))
    else:
        record.absent("costs")
        reporter.reject(
            f"{institution.name_en} · costs", "no_source",
            url=str(fee_pages[0]["url"]) if fee_pages else institution.website_url,
            detail="no fee figure we could read on the pages we fetched",
        )

    # --- admission -----------------------------------------------------------------
    admission: list[dict[str, Any]] = []
    for page in fact_pages:
        if page is None:
            continue
        found = find_language_test(str(page.get("text", "")))
        if found:
            test, score = found
            admission.append(
                {
                    "audience": "international",
                    "degree_level": None,
                    "title_en": "English language requirement",
                    "description_en": f"{test} {score} overall",
                    "is_required": True,
                    "min_gpa": None,
                    "language_test": test,
                    "min_language_score": score,
                    "source_url": str(page["url"]),
                }
            )
            record.found("admission (language)", str(page["url"]))
            break

    if not admission:
        record.absent("admission")
        reporter.reject(
            f"{institution.name_en} · admission", "no_source",
            url=str(admission_pages[0]["url"]) if admission_pages else institution.website_url,
            detail="no language requirement we could read on the pages we fetched",
        )

    # --- deadlines -----------------------------------------------------------------
    # §4 Q14: collected only where an official page states them, for the upcoming intake.
    deadlines: list[dict[str, Any]] = []
    for page in fact_pages:
        if page is None:
            continue
        found_deadline = _find_deadline(str(page.get("text", "")))
        if found_deadline:
            closes_on, sentence = found_deadline
            deadlines.append(
                {
                    "audience": "international",
                    "term_label": f"{closes_on[:4]} intake",
                    "opens_on": None,
                    "closes_on": closes_on,
                    "notes_en": sentence or None,
                    "source_url": str(page["url"]),
                }
            )
            record.found(f"deadline ({closes_on})", str(page["url"]))
            break

    if not deadlines:
        record.absent("deadlines")
        reporter.reject(
            f"{institution.name_en} · deadlines", "no_source",
            url=str(admission_pages[0]["url"]) if admission_pages else institution.website_url,
            detail="no application deadline stated on the pages we fetched",
        )

    if not rankings:
        record.absent("rankings")
        record.note("rankings are entered by hand, never scraped")

    return {
        "slug": slug,
        "wikidata_id": institution.qid,
        "country_code": institution.country_code,
        "name_en": institution.name_en,
        "city_en": institution.city_name,
        "summary_en": summary_en,
        "description_en": None,
        "website_url": institution.website_url,
        "institution_type": None,
        "founded_year": institution.founded_year,
        "student_count": institution.student_count,
        "latitude": institution.latitude,
        "longitude": institution.longitude,
        "source_url": wikidata_url,
        "photos": photos,
        "programs": programs,
        "costs": costs,
        "admission": admission,
        "deadlines": deadlines,
        "rankings": rankings,
    }


# --- the stage --------------------------------------------------------------------


def staged_page(page: dict[str, Any]) -> dict[str, Any]:
    """The corpus row plus the HTML behind it, which the parsers need."""
    from .pages import _cache_paths

    html_path, _ = _cache_paths(str(page["url"]))
    body = html_path.read_text(encoding="utf-8", errors="replace") if html_path.is_file() else ""
    return {**page, "html": body}


def structured_items(page: dict[str, Any]) -> list[dict[str, Any]]:
    """The items behind a page, when the site published its list as data (§4 Q16).

    UvA's master's overview renders to a JavaScript shell but declares `data-urlJSON`; the endpoint
    behind it answers with 279 programmes, each carrying its own title, page, language and duration.
    Reading that instead of the markup is both more accurate and the site's own intended route.
    """
    name = page.get("structured_file")
    if not name:
        return []
    path = config.RAW_PAGES / str(name)
    if not path.is_file():
        return []
    return list(store.read_json(path).get("items") or [])


def load_pages_for(qid: str) -> list[dict[str, Any]]:
    """The corpus rows for one university, with their HTML attached."""
    from .pages import load_pages

    return [staged_page(page) for page in load_pages() if page.get("qid") == qid]


def load_rankings() -> dict[str, list[dict[str, Any]]]:
    """Hand-entered rankings from `data/staged/rankings.json`, keyed by slug.

    Rankings are the one dataset in this phase whose source is a table rather than a university page,
    and §4 Q7 is explicit that they are typed in by hand and never scraped. The file is optional:
    without it every university simply has no ranking, which the card and the stat strip already
    handle.
    """
    if not config.STAGED_RANKINGS.is_file():
        return {}
    payload = store.read_json(config.STAGED_RANKINGS)
    by_slug: dict[str, list[dict[str, Any]]] = {}
    for entry in payload.get("rankings", []):
        by_slug.setdefault(str(entry["slug"]), []).append(
            {
                "rank": int(entry["rank"]),
                "year": int(entry["year"]),
                "source_name": str(entry["source_name"]),
                "source_url": str(entry["source_url"]),
                "notes": entry.get("notes"),
            }
        )
    return by_slug


def build(
    countries: tuple[str, ...],
    limit: int | None,
    refresh: bool,
    reporter: report.Reporter,
) -> dict[str, Any]:
    """Write `data/staged/universities.json` and `data/staged/rejects.json`."""
    institutions = select(load_institutions(), countries, limit)
    photos_by_qid: dict[str, list[dict[str, Any]]] = {}
    if config.RAW_PHOTOS.is_file():
        for photo in store.read_json(config.RAW_PHOTOS).get("photos", []):
            photos_by_qid.setdefault(str(photo["qid"]), []).append(
                {
                    "file": photo["file"],
                    "url": photo["url"],
                    "author": photo["author"],
                    "license": photo["license"],
                    "license_url": photo["license_url"],
                    "file_page": photo["file_page"],
                    "width": photo["width"],
                    "height": photo["height"],
                }
            )
    else:
        reporter.warn("no photos artifact — run `--stage photos` first; photos will be empty")

    descriptions = fetch_descriptions([institution.qid for institution in institutions], refresh=refresh)
    rankings_by_slug = load_rankings()

    universities: list[dict[str, Any]] = []
    for institution in institutions:
        slug = naming.slugify(institution.name_en)
        universities.append(
            build_university(
                institution=institution,
                photos=photos_by_qid.get(institution.qid, []),
                pages=load_pages_for(institution.qid),
                description=descriptions.get(institution.qid),
                rankings=rankings_by_slug.get(slug, []),
                reporter=reporter,
            )
        )

    used_fields = {program["field_slug"] for university in universities for program in university["programs"]}
    new_fields = [
        {"slug": slug, "name_en": FIELD_NAMES[slug], "is_active": slug in FIELD_KEYWORDS}
        for slug in sorted(used_fields)
        if slug not in FIELD_KEYWORDS
    ]

    store.write_json(
        config.STAGED_UNIVERSITIES,
        {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "count": len(universities),
            "study_fields": new_fields,
            "universities": universities,
        },
    )
    reporter.write_rejects(config.STAGED_REJECTS)
    print(f"  extract: staged {len(universities)} universities to {config.STAGED_UNIVERSITIES.name}")
    print(f"  extract: wrote {len(reporter.rejects)} rejects to {config.STAGED_REJECTS.name}")

    return {"universities": universities, "fields": new_fields}
