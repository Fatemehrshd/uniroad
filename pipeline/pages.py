"""Read the official university pages we are allowed to read — politely, once, and cached.

This stage answers one question per university: **which of its own pages carry the facts we need**.
It fetches the homepage, scores its links for the pages that usually hold programmes, fees,
admission, deadlines and insurance, fetches the best candidate for each, and stops. It does not
parse those pages into records — that is `extract.py` — but it does keep their text, because
phase 3's chatbot corpus is collected here (§4 Q10: the pages we parse for data, not a crawl).

Everything it fetches goes through [`polite.request`](polite.py) (one request per host per second,
a descriptive User-Agent, bounded retries), and everything it fetches is written to `data/raw/pages/`
with a **content hash**. A second run therefore makes no requests at all, and a page that changes
later is detectable because its hash moves — which is exactly what the phase's "fetch once and store
what we saw" rule needs, and what a post-MVP refresh job would build on.

`robots.txt` is read first, per host, and a disallowed path is **skipped and recorded**, never
fetched. A page we cannot read is a reject with a reason, never a silent gap.
"""

from __future__ import annotations

import hashlib
import html as html_module
import json
import re
import urllib.parse
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from . import config, polite, report, robots, store
from .wikidata import Institution, load_institutions, select

#: The page roles the extractor looks for. Order matters twice over: the earlier roles are the ones
#: the phase cannot do without, and when two roles match the same link the earlier one keeps it.
#:
#: Master's and bachelor's are separate roles because they are separate pages on most sites, and
#: §4 Q12 wants both levels. A site with one combined list still works: both roles fall back to the
#: generic programme keywords, and whichever role does not win the page simply yields nothing.
ROLES = ("masters", "phd", "bachelors", "fees", "admission", "language", "deadlines", "insurance")

#: Link keywords per role, across English, Dutch, German, Italian, and French.
ROLE_KEYWORDS: dict[str, tuple[str, ...]] = {
    "masters": (
        "master", "masters", "msc", "graduate", "postgraduate", "masteropleiding", "masteropleidingen",
        "masterstudiengang", "masterstudiengaenge", "masterstudiengänge", "programme", "program",
        "programmes", "programs", "opleiding", "opleidingen", "studie", "studies", "studium",
        "studiengang", "studiengaenge", "studiengänge", "studienangebot", "studienfaecher",
        "studienfächer", "degree", "education", "courses",
        "magistrale", "laurea magistrale", "offerta formativa", "corsi di laurea",
        "maitrise", "maîtrise", "cycles supérieurs", "cycles superieurs",
    ),
    "phd": (
        "phd", "ph.d", "doctorate", "doctoral", "doctoral school", "graduate school",
        "dottorato", "doctorat", "promotion", "graduiert", "promovieren",
    ),
    "bachelors": (
        "bachelor", "bachelors", "bsc", "undergraduate", "bacheloropleiding", "bacheloropleidingen",
        "bachelorstudiengang", "bachelorstudiengaenge", "bachelorstudiengänge", "programme",
        "program", "programmes", "programs", "opleiding", "opleidingen", "studie", "studies",
        "studium", "studiengang", "studiengaenge", "studiengänge", "studienangebot", "degree",
        "education", "courses", "laurea", "primo ciclo", "premier cycle", "baccalaureat",
    ),
    "fees": (
        "tuition", "fee", "fees", "cost", "costs", "collegegeld", "studiekosten", "instellingstarief",
        "gebuehr", "gebuehren", "gebühr", "gebühren", "studiengebuehren", "studiengebühren",
        "semesterbeitrag", "sozialbeitrag", "hochschulbeitrag", "studienkosten", "beitrag", "beitraege",
        "beiträge", "financ", "finanz", "scholarship", "stipendien",
        "tasse", "contributi", "rette", "frais de scolarité", "frais de scolarite",
        "droits de scolarité", "droits de scolarite",
    ),
    "admission": (
        "admission", "admissions", "toelating", "toelatingseisen", "aanmelding", "inschrijving",
        "inschrijven", "apply", "application", "requirement", "requirements", "voorwaarden",
        "bewerbung", "bewerben", "zulassung", "zugangsvoraussetzungen", "zulassungsvoraussetzungen",
        "voraussetzungen", "einschreibung", "immatrikulation", "enrol", "eligib",
        "ammissione", "requisiti", "immatricolazione", "iscrizione",
    ),
    "language": (
        "english language", "language requirement", "language requirements", "language proficiency",
        "english proficiency", "ielts", "toefl", "taalvaardigheid", "taaleis", "taalvoorwaarden",
        "sprachkenntnisse", "sprachvoraussetzungen", "sprachnachweis", "englischkenntnisse",
        "dsh", "testdaf", "requisiti linguistici", "lingua", "exigences linguistiques",
    ),
    "deadlines": (
        "deadline", "deadlines", "dates", "intake", "frist", "fristen", "termin", "termine",
        "application-date", "bewerbungsfristen", "aanmelddeadline", "aanmelddeadlines",
        "scadenze", "scadenza", "bando", "date limite", "dates limites",
    ),
    "insurance": (
        "insurance", "versicherung", "krankenversicherung", "verzekering", "health-cover",
        "assicurazione", "copertura sanitaria", "assurance maladie", "health insurance",
    ),
}

#: What a page we can parse is served as. Checked because a URL is not a promise: Göttingen's
#: `…/pruefungsordnung…(pdf)…/186456.html` serves a PDF under an `.html` path, and its bytes went into
#: the corpus as text until this check existed.
HTML_CONTENT_TYPES = ("text/html", "application/xhtml+xml")

#: Kinds of file we cannot read. A fees page behind a PDF is a page we must reject, not skip
#: silently — the reason has to reach `rejects.json` so a human can decide what to do about it.
#: Advisory, not a list. A programme role that lands on a consultation page — Bonn's top three
#: candidates were all *studienberatung*, Groningen's a prospective-student guide — reads no
#: programmes from it, so these sections are excluded from the two programme roles. They are not
#: excluded from `fees` or `admission`, where a student-services page is often exactly right.
PROGRAMME_ROLE_EXCLUDES = (
    "beratung", "orientation", "orientierung", "kennenzulernen", "kennenlern", "sekretariat",
    "karriere", "career", "alumni", "news", "presse", "veranstaltung", "evenement", "nieuws",
    "vacature", "studiekeuze", "voorlichting", "proefstuderen", "open-dag", "meeloop", "about-us",
    "over-ons", "personen",
)

UNREADABLE_SUFFIXES = (".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".zip")

MAX_PAGES_PER_UNIVERSITY = 15

#: How many pages one role may claim. Fees is the exception: universities publish tuition in pieces —
#: a statutory page, an institutional page, a per-programme table — and reading only the first one is
#: how a single figure ends up standing in for all of them.
#: How many candidates one role may try before it gives up on that page. Needed because a site can
#: offer dozens of links that its own `robots.txt` disallows — TU/e publishes a `?filters=` variant
#: per programme — and without a cap every one of them became a line in `rejects.json`, burying the
#: rejects that matter under hundreds that do not.
MAX_CANDIDATES_PER_ROLE = 4

#: A programme role takes two pages on purpose: the overview links the full listing, and the listing
#: is where a site's structured endpoint usually lives (UvA's "Ontdek alle masters" points at the page
#: whose element declares `data-urlJSON`).
ROLE_PAGE_LIMIT = {"masters": 2, "phd": 2, "bachelors": 2, "fees": 3, "admission": 2, "language": 2}

#: The roles whose pages may declare a structured list.
PROGRAMME_ROLES = ("masters", "phd", "bachelors")

#: Links worth walking into when a role is still unanswered — the site's own navigation, not guessed
#: URLs. Delft publishes no fee page in its sitemap and links no `/studiekosten` from the pages we
#: reach, but its "practical matters" section is one menu step away, and this is what takes it.
NAV_WORDS = (
    "education", "study", "studeren", "opleiding", "praktische", "practical", "students",
    "studenten", "studierende", "studium", "service", "international", "about", "over",
    "admission", "toelating", "apply", "aanmelden", "bewerbung", "didattica", "futuri-studenti",
    "etudes", "futurs-etudiants", "graduate",
)


@dataclass
class HtmlDocument:
    """What we keep from a page: its text, its title, and the links that lead onward."""

    url: str
    title: str
    text: str
    links: list[tuple[str, str]] = field(default_factory=list)  # (absolute url, anchor text)
    #: The page as served. Kept so attributes the parser does not read — `data-urlJSON`, which is how
    #: a JavaScript list says where its data lives — are still reachable after parsing.
    markup: str = ""


@dataclass
class Page:
    """One fetched official page, cached on disk."""

    qid: str
    role: str
    url: str
    title: str
    text: str
    content_hash: str
    fetched_at: str
    html_file: str
    #: The file holding this page's structured list, when the site publishes one (§4 Q16).
    structured_file: str | None = None

    def source_row(self) -> dict[str, object]:
        """The shape task T9 turns into a `sources` row (and the phase-3 corpus)."""
        return {
            "qid": self.qid,
            "role": self.role,
            "url": self.url,
            "title": self.title,
            "doc_type": "official_page",
            "language": "en",
            "text": self.text,
            "content_hash": self.content_hash,
            "fetched_at": self.fetched_at,
            "structured_file": self.structured_file,
        }


# --- HTML → text and links --------------------------------------------------------


class _TextExtractor(HTMLParser):
    """A deliberately small reader: the page's own words, its title, and its links.

    `html.parser` is stdlib, which is what §4 Q1 chose, and it is enough for the few shapes this
    pipeline claims to understand. It is not a browser: a page that only renders its content with
    JavaScript yields a short text and is rejected by the extractor with a reason, which is the
    behaviour §4 Q16 asks for rather than something to work around here.
    """

    _SKIP = {"script", "style", "noscript", "svg", "template", "iframe"}
    _BLOCK = {
        "p", "div", "section", "article", "header", "footer", "li", "tr", "br", "h1", "h2",
        "h3", "h4", "h5", "h6", "table", "ul", "ol", "dt", "dd",
    }

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.chunks: list[str] = []
        self.links: list[tuple[str, str]] = []
        self._skip_depth = 0
        self._in_title = False
        self._anchor: list[str] | None = None
        self._pending_href: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self._SKIP:
            self._skip_depth += 1
        elif tag == "title":
            self._in_title = True
        elif tag == "a":
            self._anchor = []
            href = dict(attrs).get("href")
            if href:
                self._pending_href = href
        elif tag in self._BLOCK:
            self.chunks.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in self._SKIP and self._skip_depth > 0:
            self._skip_depth -= 1
        elif tag == "title":
            self._in_title = False
        elif tag == "a" and self._anchor is not None:
            text = _squeeze(" ".join(self._anchor))
            if self._pending_href and text:
                self.links.append((self._pending_href, text))
            self._anchor = None
            self._pending_href = None
        elif tag in self._BLOCK:
            self.chunks.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        if self._in_title:
            self.title += data
        self.chunks.append(data)
        if self._anchor is not None:
            self._anchor.append(data)

    def document(self, url: str) -> HtmlDocument:
        text = _squeeze("".join(self.chunks), keep_newlines=True)
        return HtmlDocument(url=url, title=_squeeze(self.title), text=text, links=self.links)


#: The sitemaps each host announced on its `robots.txt`, remembered for the site being read.
_sitemaps: dict[str, list[str]] = {}

#: At most this many sitemap files are read per host, and this many URLs kept from them. A site's
#: own index of its pages is the machine-readable route §4 Q16 asks for — and for a university whose
#: programme list is not linked from its homepage, it is the only route that finds it.
MAX_SITEMAPS = 3
MAX_SITEMAP_URLS = 4000


def _locs(markup: str) -> list[str]:
    return [match.strip() for match in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", markup, re.IGNORECASE)]


def sitemap_urls(origin: str, *, refresh: bool = False) -> list[str]:
    """Every URL the host publishes in its sitemaps, bounded. Empty when it publishes none."""
    announced = _sitemaps.get(origin) or []
    if not announced:
        return []

    found: list[str] = []
    queue = list(announced)
    read = 0
    while queue and read < MAX_SITEMAPS:
        sitemap = queue.pop(0)
        html_path, meta_path = _cache_paths(sitemap)
        read += 1
        try:
            if html_path.is_file() and not refresh:
                _stats["cache"] += 1
                body = html_path.read_text(encoding="utf-8", errors="replace")
            else:
                _stats["network"] += 1
                response = polite.request(sitemap, extra_headers={"Accept": "application/xml,text/xml"})
                body = response.text()
                store.ensure_dir(config.RAW_PAGES)
                html_path.write_text(body, encoding="utf-8")
        except polite.RequestFailed:
            continue

        locs = _locs(body)
        if "<sitemapindex" in body[:2000].lower():
            # An index of sitemaps: read the first few, which is where page lists live.
            queue.extend(locs[: MAX_SITEMAPS - read + 1])
        else:
            found.extend(locs)

        if len(found) >= MAX_SITEMAP_URLS:
            break

    return found[:MAX_SITEMAP_URLS]


def _squeeze(value: str, *, keep_newlines: bool = False) -> str:
    """Collapse whitespace. With `keep_newlines`, paragraph breaks survive as single newlines."""
    if keep_newlines:
        lines = (re.sub(r"[ \t\r\f\v]+", " ", line).strip() for line in value.split("\n"))
        return "\n".join(line for line in lines if line)
    return re.sub(r"\s+", " ", value).strip()


_TOKENS = re.compile(r"\w+", re.UNICODE)


def keyword_hits(text: str, keywords: tuple[str, ...]) -> int:
    """How many of `keywords` the text actually uses as words.

    Words, not substrings — and the distinction is not academic. Matching substrings sent TU Delft's
    fees page to `…/feestelijke-opening-van-de-nieuwe-collection-wall`, because *feestelijke*
    contains *fee*. A keyword of five letters or more may also sit inside a word, which is how the
    German compounds work (`studiengebühren` contains `gebühren`); shorter ones must match whole, so
    a three-letter keyword cannot be found in the middle of an unrelated word.
    """
    words = set(_TOKENS.findall(text.lower()))
    return sum(
        1
        for keyword in keywords
        if any(word == keyword or (len(keyword) >= 5 and keyword in word) for word in words)
    )


def parse_html(body: str, url: str) -> HtmlDocument:
    """Parse a page into text, title and links. Never raises on malformed markup."""
    parser = _TextExtractor()
    try:
        parser.feed(body)
        parser.close()
    except Exception:  # html.parser is lenient; a hostile page must not stop the run
        pass
    document = parser.document(url)
    document.markup = body
    return document


_TAGS = re.compile(r"<[^>]*>")


def strip_html(value: str) -> str:
    """HTML fragments to plain text. The one implementation: `extmetadata` credits and a list
    endpoint's `lead` both arrive with markup, and neither may reach the database as HTML."""
    without_tags = _TAGS.sub(" ", value or "")
    return re.sub(r"\s+", " ", html_module.unescape(without_tags)).strip()


def structured_text(items: list[dict[str, Any]]) -> str:
    """A list endpoint's own words as text, so the corpus holds more than a JavaScript shell.

    UvA's master's page renders to 1,759 characters of navigation; the endpoint behind it carries a
    title and a description for each of 279 programmes. Storing that text is what makes the page
    worth searching in phase 3, and it is the university's own prose either way.
    """
    blocks: list[str] = []
    for item in items:
        title = strip_html(str(item.get("title") or ""))
        lead = strip_html(str(item.get("lead") or ""))
        curriculum = strip_html(str(item.get("curriculum") or ""))
        head = " — ".join(part for part in (title, lead) if part)
        block = f"{head}\n{curriculum}" if curriculum else head
        if block.strip():
            blocks.append(block)
    return "\n\n".join(blocks)


# --- fetching, caching, robots ----------------------------------------------------


#: A page that renders its list with JavaScript usually ships the data for it in an attribute —
#: UvA publishes `data-urlJSON` on the list element. This is §4 Q16's first step: look for the site's
#: own machine-readable route before deciding a page cannot be read.
_URL_JSON = re.compile(r"data-urlJSON=[\"']([^\"']+)[\"']", re.IGNORECASE)


def json_endpoint(markup: str) -> str | None:
    """The JSON endpoint a page declares for its list, or `None`. HTML entities are decoded."""
    match = _URL_JSON.search(markup)
    if not match:
        return None
    return html_module.unescape(match.group(1)).strip() or None


def structured_path(endpoint: str) -> Path:
    digest = hashlib.sha256(endpoint.encode("utf-8")).hexdigest()[:16]
    return config.RAW_PAGES / f"{digest}.list.json"


def fetch_structured(endpoint: str, *, refresh: bool = False) -> list[dict[str, Any]] | None:
    """The items a site's own list endpoint returns, cached. `None` when it cannot be read.

    Plain JSON over HTTPS, so the standard library reads it — no browser and no scraping. One
    request, and every fact in it (title, official page, language of instruction, duration) is the
    university's own statement rather than something inferred from markup.
    """
    path = structured_path(endpoint)
    if path.is_file() and not refresh:
        _stats["cache"] += 1
        payload = store.read_json(path)
        return list(payload.get("items") or [])

    _stats["network"] += 1
    try:
        response = polite.request(endpoint, extra_headers={"Accept": "application/json"})
    except polite.RequestFailed as error:
        print(f"    list endpoint unreachable: {error.detail}")
        return None

    try:
        payload = json.loads(response.text())
    except ValueError:
        print("    list endpoint did not return JSON")
        return None

    items = list(payload.get("items") or []) if isinstance(payload, dict) else []
    store.write_json(path, {"endpoint": endpoint, "count": len(items), "items": items})
    return items


def _cache_paths(url: str) -> tuple[Path, Path]:
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()[:16]
    return config.RAW_PAGES / f"{digest}.html", config.RAW_PAGES / f"{digest}.json"


#: Requests made versus pages served from disk. Printed after a run so "the second run makes no
#: requests" is something a reviewer reads rather than takes on trust.
_stats = {"network": 0, "cache": 0}


def content_hash(text: str) -> str:
    """A stable hash of the page's *text*, so a change to markup alone is not a change."""
    return hashlib.sha256(_squeeze(text).encode("utf-8")).hexdigest()


def fetch(url: str, *, refresh: bool = False) -> tuple[HtmlDocument | None, str | None]:
    """Fetch and cache one page. Returns `(document, None)` or `(None, reason)`.

    The cache key is the URL, and the cache holds both the raw HTML and the parsed text, so a
    re-run costs no requests and no re-parsing. The reason on failure is one of the report's
    reject reasons, so the caller never has to invent one.
    """
    html_path, meta_path = _cache_paths(url)

    # The **meta** file is what decides whether a URL has been asked about, not the HTML: every failure
    # writes only the meta, so requiring both meant a 404 or an unreachable host was re-requested on
    # every single run — the opposite of the "a second run makes no requests at all" the README
    # promises, and a host that was merely down got hit again each time.
    if meta_path.is_file() and not refresh:
        meta = store.read_json(meta_path)
        _stats["cache"] += 1
        if meta.get("status") != 200:
            return None, meta.get("reason") or "page_unreachable"
        if html_path.is_file():
            body = html_path.read_text(encoding="utf-8", errors="replace")
            return parse_html(body, url), None
        # A success whose body is missing is not a cache hit; fall through and ask again.
        _stats["cache"] -= 1

    _stats["network"] += 1
    try:
        response = polite.request(url, extra_headers={"Accept": "text/html,application/xhtml+xml"})
    except polite.RequestFailed as error:
        reason = "page_404" if error.status in (404, 410) else "page_unreachable"
        store.write_json(meta_path, {"url": url, "status": error.status, "reason": reason})
        return None, reason

    if response.status != 200:
        store.write_json(meta_path, {"url": url, "status": response.status, "reason": "page_unreachable"})
        return None, "page_unreachable"

    content_type = str(response.headers.get("Content-Type", "")).lower()
    if content_type and not any(kind in content_type for kind in HTML_CONTENT_TYPES):
        store.write_json(
            meta_path, {"url": url, "status": response.status, "reason": "unparseable_page",
                        "detail": f"served as {content_type.split(';')[0]}"}
        )
        return None, "unparseable_page"

    body = response.text()
    document = parse_html(body, response.url)

    store.ensure_dir(config.RAW_PAGES)
    html_path.write_text(body, encoding="utf-8")
    store.write_json(
        meta_path,
        {
            "url": response.url,
            "status": 200,
            "title": document.title,
            "content_hash": content_hash(document.text),
            "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "text": document.text,
        },
    )
    return document, None


def cached_meta(url: str) -> dict[str, object] | None:
    """The stored metadata for a cached page, without re-fetching or re-parsing it."""
    _, meta_path = _cache_paths(url)
    if not meta_path.is_file():
        return None
    meta = store.read_json(meta_path)
    return meta if meta.get("status") == 200 else None


def _robots(origin: str, *, refresh: bool = False) -> robots.RobotsPolicy | None:
    """The host's `robots.txt` as a [`RobotsPolicy`](robots.py), or `None` when it cannot be read.

    A missing `robots.txt` (404) means "no rules published", so everything is allowed — the standard
    reading, and an empty policy says exactly that. An unreachable one is different: we do not know
    what is disallowed, and the honest answer is to skip that host for this run rather than guess.
    Both outcomes are recorded so a reviewer can tell them apart.
    """
    url = f"{origin}/robots.txt"
    html_path, meta_path = _cache_paths(url)

    # A 404 robots.txt writes only the meta file, so checking the HTML here re-fetched it every run.
    if (not html_path.is_file() and not meta_path.is_file()) or refresh:
        _stats["network"] += 1
        try:
            response = polite.request(url)
        except polite.RequestFailed as error:
            if error.status in (404, 410):
                store.ensure_dir(config.RAW_PAGES)
                store.write_json(meta_path, {"url": url, "status": error.status, "text": ""})
                return robots.RobotsPolicy("", config.user_agent())
            return None
        store.ensure_dir(config.RAW_PAGES)
        text = response.text()
        html_path.write_text(text, encoding="utf-8")
        store.write_json(meta_path, {"url": url, "status": response.status, "text": text})
    else:
        _stats["cache"] += 1

    meta = store.read_json(meta_path)
    _sitemaps[origin] = robots.sitemaps(str(meta.get("text", "")))
    return robots.RobotsPolicy(str(meta.get("text", "")), config.user_agent())


# --- discovery --------------------------------------------------------------------


def _readable(link: str) -> bool:
    path = urllib.parse.urlsplit(link).path.lower()
    return not path.endswith(UNREADABLE_SUFFIXES)


def _same_site(link: str, origin: str) -> bool:
    """Same host, ignoring the `www.` that sites switch on and off between links."""
    host = urllib.parse.urlsplit(link).netloc.lower().removeprefix("www.")
    return host == urllib.parse.urlsplit(origin).netloc.lower().removeprefix("www.")


def absolute(href: str, base: str) -> str | None:
    """Resolve a link against its page, dropping fragments and anything not http(s)."""
    if href.startswith(("mailto:", "tel:", "javascript:", "#")):
        return None
    joined = urllib.parse.urljoin(base, href)
    split = urllib.parse.urlsplit(joined)
    if split.scheme not in ("http", "https"):
        return None
    return urllib.parse.urlunsplit((split.scheme, split.netloc, split.path, split.query, ""))


def rank_links(document: HtmlDocument, origin: str) -> dict[str, list[str]]:
    """Which of a page's links look like each role, best first.

    Scoring is deliberately simple and explainable — a keyword in the path or the anchor text — and
    ties break on the shorter path and then alphabetically, so the same page always produces the
    same choice. A cleverer score would be harder to review, and the human review step is the point.
    """
    scored: dict[str, list[tuple[int, int, str]]] = {role: [] for role in ROLES}

    for href, anchor in document.links:
        link = absolute(href, document.url)
        if not link or not _same_site(link, origin) or not _readable(link):
            continue

        path = urllib.parse.urlsplit(link).path
        haystack = f"{path} {anchor}"
        excluded = keyword_hits(haystack, PROGRAMME_ROLE_EXCLUDES) > 0

        for role, keywords in ROLE_KEYWORDS.items():
            if excluded and role in PROGRAMME_ROLES:
                continue
            hits = keyword_hits(haystack, keywords)
            if hits:
                # English variants win a tie. Sites publish the same page in both languages, and the
                # language of the page we read decides the language of the programme titles we stage.
                scored[role].append((-hits, -english_marker(link), len(path), link))

    return {role: [link for _, _, _, link in sorted(set(candidates))] for role, candidates in scored.items()}


def english_marker(link: str) -> int:
    """1 when the URL is the English variant of a path, else 0. A ranking nudge, not a filter.

    Checked first as its own path segment (`/en/education/…`) because a lone `en` inside another
    word — `/enrolment/` — is not the English marker.
    """
    path = urllib.parse.urlsplit(link).path.lower()
    segments = [segment for segment in path.split("/") if segment]
    if segments and segments[0] in ("en", "english", "eng"):
        return 1
    return 1 if "/en/" in path or path.endswith("/en") else 0


# --- the stage --------------------------------------------------------------------


def _collect_for(
    institution: Institution, refresh: bool, reporter: report.Reporter
) -> list[Page]:
    """Find and fetch the role pages of one university."""
    record = reporter.record(f"{institution.name_en} ({institution.qid})")
    origin = "{0.scheme}://{0.netloc}".format(urllib.parse.urlsplit(institution.website_url))

    robots = _robots(origin, refresh=refresh)
    if robots is None:
        reporter.reject(
            institution.name_en,
            "page_unreachable",
            url=f"{origin}/robots.txt",
            detail="robots.txt could not be read, so nothing on this host was fetched",
        )
        record.absent("all pages")
        return []

    def allowed(url: str) -> bool:
        return robots.allows(url)

    if not allowed(institution.website_url):
        reporter.reject(
            institution.name_en,
            "robots_disallow",
            url=institution.website_url,
            detail="robots.txt disallows the homepage",
        )
        record.absent("all pages")
        return []

    home, reason = fetch(institution.website_url, refresh=refresh)
    if home is None:
        reporter.reject(institution.name_en, reason or "page_unreachable", url=institution.website_url)
        record.absent("all pages")
        return []

    record.found("homepage", home.url)

    # A bounded crawl, not a scrape: the homepage, then links from the pages we fetch, until every
    # role is filled or the budget runs out. Following links from the pages we fetch is what reaches
    # the language-requirements page, which on several sites hangs off the admissions page rather
    # than off the homepage.
    budget = MAX_PAGES_PER_UNIVERSITY - 1  # the homepage is already spent
    fetched: dict[str, HtmlDocument] = {home.url: home}
    candidates = rank_links(home, origin)
    pages: list[Page] = []

    #: Every link any fetched page has offered, with its best score for each role. The pool is
    #: re-ranked from scratch whenever it grows, so a listing page found two levels down can outrank
    #: whatever the homepage happened to link — which is exactly how UvA's programme listing, and the
    #: structured endpoint behind it, is reached.
    scored: dict[str, dict[str, tuple[int, int, int]]] = {role: {} for role in ROLES}

    def score_links() -> bool:
        """Re-rank the pool from the site's own sitemap and from every page fetched so far."""
        grew = False
        for link in sitemap_urls(origin):
            if link in taken or link in fetched or not _same_site(link, origin) or not _readable(link):
                continue
            path = urllib.parse.urlsplit(link).path
            for role in ROLES:
                hits = keyword_hits(path, ROLE_KEYWORDS[role])
                if hits:
                    known = scored[role].get(link)
                    key = (-hits, -english_marker(link), len(path))
                    if known is None or key < known:
                        scored[role][link] = key
                        grew = True
        return grew

    def broaden() -> bool:
        """Re-rank the candidate pool from every page fetched so far. True if anything is new."""
        grew = score_links()
        for document in list(fetched.values()):
            for role, links in rank_links(document, origin).items():
                for link in links:
                    path = urllib.parse.urlsplit(link).path
                    key = (
                        -keyword_hits(f"{path}", ROLE_KEYWORDS[role]),
                        -english_marker(link),
                        len(path),
                    )
                    known = scored[role].get(link)
                    if known is None or key < known:
                        scored[role][link] = key
                        grew = True if known is None else grew
        for role, links in scored.items():
            candidates[role] = [link for link, _ in sorted(links.items(), key=lambda item: (item[1], item[0]))]
        return grew

    # Each role claims a *different* page. Without this, two roles whose keywords both appear on one
    # link — UvA's master overview mentions programmes and admission alike — collapse onto the same
    # URL, and the page that actually carries the second shape is never read.
    taken: set[str] = set()
    found_roles: set[str] = set()
    tried: dict[str, int] = {role: 0 for role in ROLES}

    def attempt(role: str) -> bool:
        """Fetch the best remaining candidate for `role`. False when there is none to fetch."""
        nonlocal budget
        wanted = ROLE_PAGE_LIMIT.get(role, 1)
        if sum(1 for page in pages if page.role == role) >= wanted:
            return False
        for link in candidates.get(role, []):
            if link in taken:
                continue
            if budget <= 0 or tried[role] >= MAX_CANDIDATES_PER_ROLE:
                return False
            taken.add(link)
            tried[role] += 1
            if not allowed(link):
                reporter.reject(
                    f"{institution.name_en} · {role}",
                    "robots_disallow",
                    url=link,
                    detail="robots.txt disallows the page that would carry this",
                )
                continue
            budget -= 1
            page, page_reason = fetch(link, refresh=refresh)
            if page is None:
                reporter.reject(
                    f"{institution.name_en} · {role}", page_reason or "page_unreachable", url=link
                )
                continue

            # A page that renders its list with JavaScript usually declares where the data is. §4 Q16
            # asks us to look for that route first, so we follow it before writing the page off — and
            # its words join the page's text, which is otherwise a shell.
            structured_file: str | None = None
            text = page.text
            if role in PROGRAMME_ROLES:
                endpoint = json_endpoint(page.markup)
                if endpoint:
                    items = fetch_structured(endpoint, refresh=refresh)
                    if items:
                        structured_file = structured_path(endpoint).name
                        extra = structured_text(items)
                        if extra:
                            text = f"{text}\n\n{extra}"

            meta = cached_meta(page.url) or {}
            pages.append(
                Page(
                    qid=institution.qid,
                    role=role,
                    url=page.url,
                    title=page.title or page.url,
                    text=text,
                    content_hash=str(
                        meta.get("content_hash") or content_hash(page.text)
                    ),
                    fetched_at=str(
                        meta.get("fetched_at", datetime.now(timezone.utc).isoformat(timespec="seconds"))
                    ),
                    html_file=_cache_paths(page.url)[0].name,
                    structured_file=structured_file,
                )
            )
            fetched[page.url] = page
            found_roles.add(role)
            return True
        return False
        return False

    def nav_candidates(limit: int) -> list[str]:
        """Shallow, menu-like links of everything fetched so far, best first.

        Bounded and explainable: one or two path segments, preferring names that read like a section
        (`/en/education/…`, `/onderwijs/praktische-zaken/…`), and never a page already fetched. This
        is how the crawl reaches the part of the site that holds the facts without guessing a URL.
        """
        ranked: list[tuple[int, int, str]] = []
        for document in fetched.values():
            for href, anchor in document.links:
                link = absolute(href, document.url)
                if not link or not _same_site(link, origin) or not _readable(link):
                    continue
                if link in taken or link in fetched:
                    continue
                path = urllib.parse.urlsplit(link).path
                segments = [segment for segment in path.split("/") if segment]
                if not 1 <= len(segments) <= 2:
                    continue
                hits = keyword_hits(f"{path} {anchor}", NAV_WORDS)
                if hits:
                    ranked.append((-hits, len(path), link))
        return [link for _, _, link in sorted(set(ranked))][:limit]

    broaden()

    def still_wanted() -> list[str]:
        """Roles that have not yet claimed all the pages they are allowed."""
        return [
            role
            for role in ROLES
            if sum(1 for page in pages if page.role == role) < ROLE_PAGE_LIMIT.get(role, 1)
        ]

    for role in ROLES:
        attempt(role)

    # Keep sweeping the links of everything fetched while a role still wants a page and the budget
    # allows it. This is what reaches a second fee page, or an admissions sub-page.
    while still_wanted() and budget > 0 and broaden():
        progressed = False
        for role in still_wanted():
            if attempt(role):
                progressed = True
        if progressed:
            continue

        # Nothing matched directly. Walk into the site's navigation instead — the section a site keeps
        # its fees and admissions under is often one menu step from a page we already hold.
        walked = False
        for link in nav_candidates(limit=2):
            if budget <= 0:
                break
            # `attempt` above consults the policy; this walk went straight to the fetch, so a
            # disallowed navigation link was read anyway — the one rule the README states without
            # qualification is that a disallowed path is skipped and recorded, never fetched.
            if not allowed(link):
                reporter.reject(
                    f"{institution.name_en} · navigation",
                    "robots_disallow",
                    url=link,
                    detail="robots.txt disallows this navigation link",
                )
                continue
            taken.add(link)
            budget -= 1
            page, page_reason = fetch(link, refresh=refresh)
            if page is None:
                reporter.reject(f"{institution.name_en} · navigation", page_reason or "page_unreachable", url=link)
                continue
            fetched[page.url] = page
            walked = True
        if not walked:
            break

    for role in ROLES:
        claimed = [page for page in pages if page.role == role]
        if not claimed:
            record.absent(role)
            record.note(f"no {role} page found within {MAX_PAGES_PER_UNIVERSITY} pages of {origin}")
        else:
            record.found(f"{role} ({len(claimed)})", claimed[0].url)
            for page in claimed[1:]:
                record.note(f"{role} also at {page.url}")

    if not pages:
        reporter.reject(
            institution.name_en,
            "no_official_programme_page",
            url=institution.website_url,
            detail="none of the role pages could be read",
        )

    return pages


#: Path segments that say which language a page is published in. Used to label the language of
#: instruction on the programmes we stage, and to refuse a list we cannot label at all.
LANGUAGE_SEGMENTS = {
    "en": "en", "english": "en", "eng": "en",
    "nl": "nl", "nederlands": "nl", "dutch": "nl",
    "de": "de", "deutsch": "de", "german": "de",
    "fr": "fr", "francais": "fr", "français": "fr", "french": "fr",
    "it": "it", "italiano": "it", "italian": "it",
}
_TAUGHT_IN_ENGLISH = re.compile(r"english[- ]taught|taught in english|in english\b", re.I)
_TAUGHT_IN_DUTCH = re.compile(r"nederlandstalig|in het nederlands", re.I)
_TAUGHT_IN_GERMAN = re.compile(r"deutschsprachig|auf deutsch", re.I)
_TAUGHT_IN_FRENCH = re.compile(r"enseigné en français|in french\b", re.I)
_TAUGHT_IN_ITALIAN = re.compile(r"in italiano|lingua italiana|taught in italian", re.I)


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
    if _TAUGHT_IN_FRENCH.search(text):
        return ["fr"]
    if _TAUGHT_IN_ITALIAN.search(text):
        return ["it"]
    return []


#: Common words per language, for tagging a stored page. Used only to fill the corpus's `language`
#: column — never to decide anything about a university — and always one of these supported languages.
_STOPWORDS = {
    "en": ("the", "and", "of", "for", "students", "with", "you", "are", "this", "your"),
    "nl": ("van", "het", "een", "voor", "studenten", "met", "niet", "deze", "onze", "wordt"),
    "de": ("der", "die", "und", "für", "studierende", "mit", "nicht", "diese", "unser", "werden"),
    "fr": ("les", "des", "pour", "avec", "étudiants", "dans", "vous", "sont", "cette", "formation"),
    "it": ("degli", "delle", "per", "con", "studenti", "sono", "questa", "corso", "laurea", "dottorato"),
}


def detect_language(text: str) -> str:
    """The likeliest language of a stored page: `en`, `nl` or `de`.

    A word-count heuristic, used only for the corpus's own `language` tag — phase 3 searches that
    text and benefits from knowing what it is, and no user-facing fact depends on it. The input is
    the page's own words, so this is an inference from the source rather than a default; a page with
    nothing recognisable in it comes back as `en`, the language the product's pages are written in.
    """
    words = _TOKENS.findall(text.lower())
    counts = {
        code: sum(1 for word in words if word in stopwords) for code, stopwords in _STOPWORDS.items()
    }
    best = max(counts, key=lambda code: counts[code])
    return best if counts[best] > 0 else "en"


def collect(
    countries: tuple[str, ...],
    limit: int | None,
    refresh: bool,
    reporter: report.Reporter,
) -> list[Page]:
    """Read the role pages for every selected university and store the corpus for phase 3."""
    institutions = select(load_institutions(), countries, limit)
    pages: list[Page] = []

    for institution in institutions:
        pages.extend(_collect_for(institution, refresh, reporter))

    # The corpus keeps the language of each page's own text, so phase 3's search knows what it is
    # looking at. Evidence first (the URL or the page's own words), then a word-count fallback.
    rows = []
    for page in pages:
        row = page.source_row()
        language = page_language(page.url, page.text)
        row["language"] = language[0] if language else detect_language(page.text)
        rows.append(row)

    store.write_json(
        config.RAW_SOURCES,
        {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "count": len(rows),
            "sources": rows,
        },
    )
    print(f"  pages: kept {len(pages)} official pages from {len(institutions)} universities")
    print(
        f"  pages: {_stats['network']} requests, {_stats['cache']} served from cache "
        "(a second run makes no requests)"
    )
    print(f"  pages: wrote the corpus to {config.RAW_SOURCES.name}")
    return pages


def load_pages() -> list[dict[str, object]]:
    """The corpus written by `pages`, as the extractor and task T9 read it."""
    if not config.RAW_SOURCES.is_file():
        raise SystemExit(
            "No pages read yet — run `python3 -m pipeline.run --stage pages` first "
            f"(expected {config.RAW_SOURCES})."
        )
    return list(store.read_json(config.RAW_SOURCES).get("sources", []))
