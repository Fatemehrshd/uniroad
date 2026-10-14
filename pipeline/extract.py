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
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from . import config, naming, report, store
from .wikidata import Institution, fetch_descriptions, load_institutions, select

# --- currency and amounts ---------------------------------------------------------

CURRENCY_BY_SYMBOL = {
    "€": "EUR",
    "eur": "EUR",
    "£": "GBP",
    "gbp": "GBP",
    "$": "USD",
    "usd": "USD",
    "chf": "CHF",
    "sek": "SEK",
    "nok": "NOK",
    "dkk": "DKK",
}

_SYMBOL_FIRST = re.compile(r"(?P<sym>€|£|\$|EUR|GBP|USD|CHF|SEK|NOK|DKK)\s?(?P<num>\d[\d.,]*)", re.I)
_CODE_LAST = re.compile(r"(?P<num>\d[\d.,]*)\s*(?P<sym>EUR|GBP|USD|CHF|SEK|NOK|DKK)\b", re.I)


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


def amounts_with_positions(text: str) -> list[tuple[float, str, int]]:
    """Every money figure as `(amount, ISO code, index)`, ordered by where it appears."""
    found: list[tuple[float, str, int]] = []
    for pattern in (_SYMBOL_FIRST, _CODE_LAST):
        for match in pattern.finditer(text):
            currency = CURRENCY_BY_SYMBOL.get(match.group("sym").lower())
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
    "master": "master", "masters": "master", "msc": "master", "m.sc": "master", "mba": "master",
    "ma": "master", "meng": "master", "llm": "master", "ms": "master",
    "bachelor": "bachelor", "bachelors": "bachelor", "bsc": "bachelor", "b.sc": "bachelor",
    "ba": "bachelor", "beng": "bachelor", "llb": "bachelor",
}

#: Words that make an anchor text a section label rather than a programme name.
GENERIC_TITLE_WORDS = {
    "programme", "programmes", "program", "programs", "degree", "degrees", "overview", "all",
    "list", "opleiding", "opleidingen", "studie", "studies", "studiengang", "education", "master",
    "masters", "bachelor", "bachelors", "msc", "bsc", "ma", "ms", "ba", "mba", "and", "of", "the",
    "in", "for", "at", "on", "with", "our", "your", "more", "see", "find", "search", "menu",
    "international", "english", "full-time", "part-time", "fulltime", "parttime", "track",
}

#: Mode and language labels that sit in front of a programme name on a card.
CARD_LABELS = {
    "full-time", "fulltime", "part-time", "parttime", "english", "dutch", "german", "nl", "en",
    "taught", "in", "on", "campus", "online", "year", "years", "month", "months",
}

FIELD_KEYWORDS: dict[str, tuple[str, ...]] = {
    "computer-science": (
        "computer science", "computing", "informatics", "software", "computer engineering",
        "information technology", "cybersecurity", "cyber security", "embedded systems",
    ),
    "data-science": (
        "data science", "data engineering", "artificial intelligence", "machine learning",
        "data analytics", "business analytics", "big data", "statistics",
    ),
    "mechanical-engineering": (
        "mechanical engineering", "mechatronics", "aerospace", "automotive", "manufacturing",
        "marine engineering", "robotics", "systems and control", "industrial design",
    ),
    "business-administration": (
        "business administration", "business", "management", "mba", "entrepreneurship",
        "accounting", "finance", "marketing", "economics", "supply chain",
    ),
}

#: Everything outside the four fields this MVP filters by. The programme is still stored (§4 Q13) and
#: the field row exists but stays out of the filter, which is what `study_fields.is_active` is for.
OTHER_FIELD_SLUG = "other"
OTHER_FIELD_NAME = "Other fields of study"

#: Language tests seen on admissions pages, with the scale their score is written on.
LANGUAGE_TESTS = {
    "ielts": "IELTS",
    "toefl ibt": "TOEFL iBT",
    "toefl": "TOEFL",
    "cambridge": "Cambridge English",
    "c1 advanced": "Cambridge C1 Advanced",
}
_SCORE_AFTER_TEST = re.compile(
    rf"\b({'|'.join(sorted(LANGUAGE_TESTS, key=len, reverse=True))})\b[^\d]{{0,60}}?(\d{{1,3}}(?:\.\d)?)",
    re.I,
)

#: Path segments that say which language a page is published in. Used to label the language of
#: instruction on the programmes we stage, and to refuse a list we cannot label at all.
LANGUAGE_SEGMENTS = {
    "en": "en", "english": "en", "eng": "en",
    "nl": "nl", "nederlands": "nl", "dutch": "nl",
    "de": "de", "deutsch": "de", "german": "de",
}
_TAUGHT_IN_ENGLISH = re.compile(r"english[- ]taught|taught in english|in english\b", re.I)
_TAUGHT_IN_DUTCH = re.compile(r"nederlandstalig|in het nederlands", re.I)
_TAUGHT_IN_GERMAN = re.compile(r"deutschsprachig|auf deutsch", re.I)


def degree_from_title(title: str) -> str | None:
    """`"MSc Computer Science"` → `master`; `"PhD position"` and `"Summer school"` → `None`."""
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
    test = LANGUAGE_TESTS[match.group(1).lower()]
    score = parse_amount(match.group(2))
    if score is None or not 0 < score <= 120:
        return None
    return test, score


def page_language(url: str, text: str) -> list[str]:
    """The language a page is published in, from its URL then its own words. Empty when unknown.

    This decides the `languages` of the programmes staged from the page, so it has to be evidence and
    not a default: a programme list we cannot label produces no programmes and a recorded reason,
    rather than programmes labelled English because English is the usual answer.
    """
    segments = [segment for segment in url.split("/") if segment]
    for segment in reversed(segments):
        if segment.lower() in LANGUAGE_SEGMENTS:
            return [LANGUAGE_SEGMENTS[segment.lower()]]

    if _TAUGHT_IN_ENGLISH.search(text):
        return ["en"]
    if _TAUGHT_IN_DUTCH.search(text):
        return ["nl"]
    if _TAUGHT_IN_GERMAN.search(text):
        return ["de"]
    return []


# --- programmes from a programme list ---------------------------------------------


@dataclass
class Programme:
    name_en: str
    degree_level: str
    official_url: str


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
        if not (6 <= len(candidate) <= 90) or degree_from_title(candidate) is None:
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
_CLAUSE_END = re.compile(r"(?<!\d)\.(?!\d)|\|")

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
    """The first date on a page next to a deadline word: `(iso date, sentence)`."""
    for match in re.finditer(
        r"\b(deadline|deadlines|apply before|application deadline|closes|closing date|"
        r"uiterste|aanmelddeadline|bewerbungsfrist|frist)\b",
        text,
        re.I,
    ):
        start, end = _clause_bounds(text, match.start())
        dates = find_dates(text[start:end])
        if dates:
            return dates[0], _clause_text(text, match.start())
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
    by_role = {str(page.get("role")): page for page in pages}
    programmes_page = by_role.get("programmes")
    fees_page = by_role.get("fees")
    admission_page = by_role.get("admission")

    # --- programmes ----------------------------------------------------------------
    programs: list[dict[str, Any]] = []
    if programmes_page is None:
        record.absent("programmes")
        reporter.reject(
            f"{institution.name_en} · programmes", "no_official_programme_page",
            url=institution.website_url, detail="no programme list page was found",
        )
    else:
        from .pages import parse_html

        document = parse_html(str(programmes_page.get("html", "")), str(programmes_page["url"]))
        languages = page_language(str(programmes_page["url"]), str(programmes_page.get("text", "")))
        if not languages:
            record.absent("programmes")
            reporter.reject(
                f"{institution.name_en} · programmes", "ambiguous_value", url=str(programmes_page["url"]),
                detail="the programme list page does not say which language it is published in",
            )
        else:
            for programme in find_programmes(document, institution.website_url):
                field_slug = classify_field(programme.name_en)
                programs.append(
                    {
                        "name_en": programme.name_en,
                        "degree_level": programme.degree_level,
                        "field_slug": field_slug,
                        "field_name_en": FIELD_NAMES[field_slug],
                        "duration_months": None,
                        "languages": languages,
                        "tuition_amount": None,
                        "tuition_currency": None,
                        "official_url": programme.official_url,
                        "description_en": None,
                        "source_url": str(programmes_page["url"]),
                    }
                )
            if programs:
                record.found(f"programmes ({len(programs)})", str(programmes_page["url"]))
            else:
                record.absent("programmes")
                reporter.reject(
                    f"{institution.name_en} · programmes", "unparseable_page",
                    url=str(programmes_page["url"]),
                    detail="the page is not a programme list we recognise",
                )

    # --- costs ---------------------------------------------------------------------
    costs: list[dict[str, Any]] = []

    def add_cost(page: dict[str, Any] | None, audience: str, category: str, label: str, *keywords: str,
                 minimum: float = 100.0) -> None:
        if page is None:
            return
        amount, currency, sentence = _find_money(str(page.get("text", "")), *keywords, minimum=minimum)
        if not amount:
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
    # The keywords are audience-specific on purpose. A generic "tuition fee" would match whichever
    # figure the page lists first — on UvA's page that is the €2,771 statutory fee, which would then
    # have been published as "Tuition (international)". Only a phrase that names the audience may
    # produce an audience-labelled row; a generic tuition figure is recorded as the neutral one.
    add_cost(fees_page, "international", "tuition", "Tuition (international), per year",
             "non-eu tuition", "non-eu students", "non-eu", "international tuition", "instellingstarief",
             "institutional tuition fee", "tuition fee for international", minimum=1000.0)
    add_cost(fees_page, "domestic", "tuition", "Tuition (domestic), per year",
             "statutory tuition fee", "statutory fee", "wettelijk collegegeld", "semesterbeitrag",
             minimum=100.0)
    # No neutral "tuition" row on purpose: a fees page lists the statutory fee and the institutional
    # one a paragraph apart, and a generic "tuition fee" match picked whichever came first — which
    # published UvA's domestic €2,771 as the university's tuition. Without a phrase that names the
    # audience, there is no tuition row at all.
    add_cost(fees_page, None, "application_fee", "Application fee",
             "application fee", "handling fee", "inschrijfgeld", minimum=5.0)
    add_cost(admission_page, None, "application_fee", "Application fee",
             "application fee", "handling fee", "inschrijfgeld", minimum=5.0)
    add_cost(by_role.get("insurance"), None, "insurance", "Health insurance, per year",
             "insurance", "verzekering", "versicherung", minimum=20.0)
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

    if costs:
        record.found(f"costs ({len(costs)})", str(costs[0]["source_url"]))
    else:
        record.absent("costs")
        reporter.reject(
            f"{institution.name_en} · costs", "no_source",
            url=str(fees_page["url"]) if fees_page else institution.website_url,
            detail="no fee figure we could read on the pages we fetched",
        )

    # --- admission -----------------------------------------------------------------
    admission: list[dict[str, Any]] = []
    for page in (by_role.get("language"), admission_page, fees_page):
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
            url=str(admission_page["url"]) if admission_page else institution.website_url,
            detail="no language requirement we could read on the pages we fetched",
        )

    # --- deadlines -----------------------------------------------------------------
    # §4 Q14: collected only where an official page states them, for the upcoming intake.
    deadlines: list[dict[str, Any]] = []
    for page in (admission_page, fees_page):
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
            url=str(admission_page["url"]) if admission_page else institution.website_url,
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
