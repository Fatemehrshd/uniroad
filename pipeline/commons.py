"""The photo collector: a Wikidata `P18` file first, then a Commons search — behind a licence gate.

Two rules drive everything here.

**Licence-clean or nothing.** Permitted are CC0, public domain, CC BY and CC BY-SA. Refused are
CC BY-NC, CC BY-ND, anything non-free, and multi-licensed files whose terms we cannot read clearly.
A file whose licence cannot be read is **rejected, not guessed** — the reason lands in
`rejects.json`, and the university keeps its data and shows the neutral placeholder instead.

**Attribution travels with the file.** Author, licence and the file page come from the Commons API's
`extmetadata`, never from memory, and are stored in the credit registry
(`src/lib/db/commons-photos.ts`) next to the bytes, which is what the licence requires.

`extmetadata` is an expensive property, so it is requested only for the handful of files we might
actually keep: the `P18` file and, at most, the top few search results — never a whole result page.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import urllib.parse
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import config, naming, polite, report, store
#: One implementation of HTML-to-text, in the module that owns HTML handling.
from .pages import strip_html
from .wikidata import Institution, load_institutions, select

__all__ = [
    "classify_licence",
    "collect",
    "permitted_label",
    "read_registry",
    "strip_html",
    "write_registry",
]

API = "https://commons.wikimedia.org/w/api.php"
#: How many photos one university may end up with. One is enough for the card and the hero; a
#: second gives the gallery something, and asking for more would only add requests.
MAX_PHOTOS = 2
#: How many search results we are willing to ask `extmetadata` about before giving up on a photo.
SEARCH_CANDIDATES = 3
#: A photo narrower than this is a thumbnail of something else, or unusable on a card.
MIN_WIDTH = 800


# --- the licence gate -------------------------------------------------------------


@dataclass(frozen=True)
class LicenceDecision:
    """The gate's verdict: whether we may use the file, the name to display, and why not.

    `detail` is written for the reviewer reading `rejects.json`: it names the licence *and* the
    signal that caused the refusal, because "refused" with the wrong reason is worse than useless
    when somebody has to check the decision by hand.
    """

    permitted: bool
    label: str | None
    reason: str
    detail: str = ""


#: Checked **first**, because a refused licence often contains a permitted one: `CC BY-NC` contains
#: `CC BY`, so testing the permitted patterns first would happily accept a non-commercial file.
_REFUSED = re.compile(
    r"""
    \bNC\b                 # CC BY-NC
    | \bND\b               # CC BY-ND
    | non-?commercial
    | no-?deriv
    | \bGFDL\b             # free, but not one of the four licences this project permitted
    | \bFAL\b
    | fair\s*use
    | all\s+rights\s+reserved
    | \u00a9                 # a copyright sign is a statement of reservation, not a licence
    """,
    re.IGNORECASE | re.VERBOSE,
)

#: Word separator and version separator. Commons writes the same licence as `CC BY-SA 4.0` in
#: `LicenseShortName` and as the category `CC-BY-SA-4.0`, so the patterns have to accept a space, a
#: hyphen or an underscore — and tolerate none before the version (`CC BY-SA 4.0` vs `CC-BY-SA-4.0`).
_W = r"[\s_-]+"
_V = r"[\s_-]*"

#: The four permitted families, tolerant of both spellings. `findall` is used against free text
#: (hence no anchors) to count how many *different* licences a string names.
_PERMITTED = re.compile(
    rf"""
    cc{_W}by({_V}sa)?({_V}\d+(?:\.\d+)?)?   # CC BY 4.0, CC BY-SA 4.0, CC-BY-SA-4.0
    | cc0({_V}\d+(?:\.\d+)?)?               # CC0, CC0 1.0
    | creative{_W}commons{_W}attribution({_V}share{_V}alike)?({_V}\d+(?:\.\d+)?)?
    | public{_W}domain                      # "Public domain"
    | \bpd({_W}[a-z0-9]+)*\b                # PD, PD-USGov, PD-old-100
    """,
    re.IGNORECASE | re.VERBOSE,
)

#: Categories Commons fills in automatically from the licence templates on a file page. They are
#: the cross-check that catches what `LicenseShortName` hides: a file carrying a free licence *and*
#: a NonCommercial one reports only one short name, but belongs to both categories — and phase 2
#: refuses a licence it cannot read clearly.
_LICENCE_CATEGORY = re.compile(
    rf"^(?:cc{_V}by|cc0|pd(?:{_W}|$)|public{_W}domain|gfdl|fal|copyrighted|fair{_W}use|non{_V}free)",
    re.IGNORECASE,
)


#: The four permitted families, in either spelling Commons uses — the short tag (`CC BY-SA 4.0`,
#: what `LicenseShortName` holds), the wordier usage terms (`Creative Commons
#: Attribution-ShareAlike 4.0`) and the category form (`CC-BY-SA-4.0`). Each captures the
#: ShareAlike part in `sa` and the version in `version`.
_CC_SPELLINGS = (
    re.compile(rf"cc{_W}by(?:{_V}(?P<sa>sa))?{_V}(?P<version>\d+(?:\.\d+)?)?", re.IGNORECASE),
    re.compile(
        rf"creative{_W}commons{_W}attribution(?P<sa>{_V}share{_V}alike)?{_V}(?P<version>\d+(?:\.\d+)?)?",
        re.IGNORECASE,
    ),
)
_CC0 = re.compile(rf"cc0{_V}(?P<version>\d+(?:\.\d+)?)?", re.IGNORECASE)
_PUBLIC_DOMAIN = re.compile(rf"public{_W}domain|pd(?:{_W}[a-z0-9]+)*", re.IGNORECASE)


def permitted_label(token: str) -> str | None:
    """The canonical display name for `token`, or `None` if it is not one of the four permitted
    families.

    Detection and formatting are separate on purpose: this decides whether a string *is* a licence we
    may use (`Copyrighted free use` is not, however licence-shaped it looks), and the name it returns
    is the normalised form, so the same licence reads the same way whatever spelling Commons used. A
    jurisdiction-specific public-domain tag is stored as the meaning (`Public domain`), because the
    tag is about where and why, not about what we may do.
    """
    cleaned = re.sub(r"[\s_]+", " ", token.strip())

    if _PUBLIC_DOMAIN.fullmatch(cleaned):
        return "Public domain"

    cc0 = _CC0.fullmatch(cleaned)
    if cc0:
        version = cc0.group("version")
        return f"CC0 {version}" if version else "CC0"

    for spelling in _CC_SPELLINGS:
        cc = spelling.fullmatch(cleaned)
        if cc:
            share_alike = "-SA" if cc.group("sa") else ""
            version = cc.group("version")
            return f"CC BY{share_alike} {version}" if version else f"CC BY{share_alike}"

    return None


def classify_licence(primary: str, *fallbacks: str, categories: str = "") -> LicenceDecision:
    """Decide whether a file's licence permits the use this project makes of it.

    Two signals are read, because one is not enough:

    - the **name** — `LicenseShortName`, with `UsageTerms` only as a fallback when it is empty;
    - the **categories** Commons derives from the licence templates on the file page.

    The second is not a nicety. A page carrying both a free licence and a NonCommercial one
    reports a single short name — the free one — while belonging to both licence categories, so
    trusting the name alone accepts a file we may not publish. Found on live data: files inside
    `Category:CC-BY-NC-4.0` whose `LicenseShortName` reads `CC BY-SA 3.0`.

    Refusal is the default. A name we do not recognise is `no_licence`, and two *different*
    licences across the two signals is a file whose terms we cannot read clearly, which this phase
    refuses rather than picks from.
    """
    text = strip_html(primary)
    if not text:
        text = next(
            (clean for clean in (strip_html(candidate) for candidate in fallbacks) if clean),
            "",
        )

    licence_categories = [
        name.strip()
        for name in (categories or "").split("|")
        if name.strip() and _LICENCE_CATEGORY.match(name.strip())
    ]

    # Refuse before accepting: `CC BY-NC` contains `CC BY`, so looking for permitted licences
    # first would happily accept a non-commercial file.
    declared = " | ".join([text, *licence_categories])
    if not declared.strip():
        return LicenceDecision(False, None, "no_licence", "no licence name and no licence category")

    refused = _REFUSED.search(declared)
    if refused:
        return LicenceDecision(
            False,
            None,
            "licence_not_permissive",
            f"the terms name {refused.group(0)!r}, in {declared!r}",
        )

    labels = {
        label for label in (permitted_label(match.group(0)) for match in _PERMITTED.finditer(text)) if label
    }

    for name in licence_categories:
        label = permitted_label(name)
        if label is None:
            # A licence-shaped category we do not recognise — `Copyrighted free use` and friends.
            # Rejecting is the point: it is a second set of terms we cannot read clearly, so the
            # file is no longer "CC BY-SA 4.0, plainly".
            return LicenceDecision(
                False,
                None,
                "licence_not_permissive",
                f"licence category {name!r} is not one of the permitted families",
            )
        labels.add(label)

    if not labels:
        return LicenceDecision(
            False, None, "no_licence", f"no permitted licence in {declared!r}"
        )
    if len(labels) > 1:
        return LicenceDecision(
            False,
            None,
            "licence_not_permissive",
            f"more than one licence at once: {', '.join(sorted(labels))}",
        )
    return LicenceDecision(True, labels.pop(), "ok")


# --- the Commons API --------------------------------------------------------------


@dataclass
class Photo:
    """One licence-clean photo, as it will be recorded: file, credit, and where it came from."""

    qid: str
    slug: str
    file: str
    url: str
    author: str
    license: str
    license_url: str
    file_page: str
    width: int
    height: int
    found_via: str
    title: str = ""
    thumb_url: str = ""

    def registry_entry(self) -> dict[str, Any]:
        """The shape `src/lib/db/commons-photos.ts` holds, plus a `phase` marker."""
        return {
            "slug": self.slug,
            "file": self.file,
            "url": self.url,
            "author": self.author,
            "license": self.license,
            "licenseUrl": self.license_url,
            "filePage": self.file_page,
            "width": self.width,
            "height": self.height,
            "phase": 2,
        }

    def staged(self) -> dict[str, Any]:
        return {
            "qid": self.qid,
            "slug": self.slug,
            "file": self.file,
            "url": self.url,
            "author": self.author,
            "license": self.license,
            "license_url": self.license_url,
            "file_page": self.file_page,
            "width": self.width,
            "height": self.height,
            "found_via": self.found_via,
        }


def _api(params: dict[str, str], *, refresh: bool) -> dict[str, Any]:
    """One cached call to the Commons API. The cache key is the parameters, so a re-run is free."""
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2", "origin": "*"})
    digest = hashlib.sha256(query.encode("utf-8")).hexdigest()[:16]
    cache_path = config.RAW_COMMONS / f"{digest}.json"

    if cache_path.is_file() and not refresh:
        return store.read_json(cache_path)

    response = polite.request(f"{API}?{query}", extra_headers={"Accept": "application/json"})
    payload = json.loads(response.text())
    store.write_json(cache_path, payload)
    return payload


def _imageinfo(titles: list[str], *, refresh: bool) -> list[dict[str, Any]]:
    """`imageinfo` for explicit titles, `extmetadata` included — the files we might keep."""
    if not titles:
        return []
    payload = _api(
        {
            "action": "query",
            "titles": "|".join(titles),
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": str(config.THUMB_WIDTH),
        },
        refresh=refresh,
    )
    return [page for page in payload.get("query", {}).get("pages", []) if page.get("title")]


def _search(query: str, *, refresh: bool) -> list[dict[str, Any]]:
    """A cheap Commons search: sizes and URLs only, because `extmetadata` is asked for later.

    Wikimedia treats `extmetadata` as an expensive property, so it is deliberately *not* requested
    here — a search result page returns twelve files of which we will keep at most one.
    """
    payload = _api(
        {
            "action": "query",
            "generator": "search",
            "gsrsearch": f"filetype:bitmap {query}",
            "gsrnamespace": "6",
            "gsrlimit": "12",
            "prop": "imageinfo",
            "iiprop": "url|size|mime",
            "iiurlwidth": str(config.THUMB_WIDTH),
        },
        refresh=refresh,
    )
    return [page for page in payload.get("query", {}).get("pages", []) if page.get("title")]


def _is_usable_photo(page: dict[str, Any]) -> bool:
    """A candidate worth paying `extmetadata` for: a real raster image, big enough to show."""
    info = (page.get("imageinfo") or [None])[0]
    if not info:
        return False
    if info.get("mime") not in ("image/jpeg", "image/png"):
        return False
    return (info.get("width") or 0) >= MIN_WIDTH


def _photo_from_page(
    page: dict[str, Any],
    institution: Institution,
    slug: str,
    found_via: str,
) -> tuple[Photo | None, str, str]:
    """Gate one file and, if it passes, describe it. Returns `(photo, reason, detail)`."""
    info = (page.get("imageinfo") or [None])[0]
    if not info:
        return None, "no_candidate", "the search returned no imageinfo"

    metadata = info.get("extmetadata") or {}

    def meta(key: str) -> str:
        return strip_html(str(metadata.get(key, {}).get("value", "")))

    # `Categories` is passed on purpose: it is the only signal that reveals a file carrying a
    # second, non-free licence template beside a free one (see `classify_licence`).
    decision = classify_licence(
        meta("LicenseShortName"),
        meta("UsageTerms"),
        meta("License"),
        categories=str(metadata.get("Categories", {}).get("value", "")),
    )
    if not decision.permitted:
        return None, decision.reason, decision.detail

    thumb_url = info.get("thumburl")
    file_page = info.get("descriptionurl")
    if not thumb_url or not file_page:
        return None, "no_candidate", "Commons gave no thumbnail or file page"

    # The author is required by the licence. "Unknown" is a real answer on a public-domain file,
    # and it is recorded as the file page rather than left empty.
    author = meta("Artist") or "Unknown (see the file page)"
    licence_url = meta("LicenseUrl") or file_page

    photo = Photo(
        qid=institution.qid,
        slug=slug,
        file="",
        url="",
        author=author,
        license=decision.label or "",
        license_url=licence_url,
        file_page=file_page,
        width=int(info.get("thumbwidth") or info.get("width") or 0),
        height=int(info.get("thumbheight") or info.get("height") or 0),
        found_via=found_via,
        title=page.get("title", ""),
        thumb_url=thumb_url,
    )
    return photo, "ok", ""


def _extension(thumb_url: str) -> str:
    suffix = Path(urllib.parse.urlsplit(thumb_url).path).suffix.lower()
    return suffix if suffix in (".jpg", ".jpeg", ".png", ".webp") else ".jpg"


# --- the credit registry ----------------------------------------------------------

#: The assignment at the end of the file. Anchored so the `[]` in the type declaration above
#: cannot be mistaken for the data — which is what the phase-1 script's greedy `\[[\s\S]*\]` did.
_ARRAY = re.compile(r"(export const commonsPhotos: CommonsPhoto\[\] = )(\[[\s\S]*?\])(;\s*)$")


def _normalise_entry(entry: dict[str, Any]) -> dict[str, Any]:
    """Every entry carries a `phase`; the ten phase-1 entries predate the field, so they get `1`."""
    ordered = ["slug", "file", "url", "author", "license", "licenseUrl", "filePage", "width", "height", "phase"]
    return {**{key: entry[key] for key in ordered if key in entry}, "phase": int(entry.get("phase", 1))}


def read_registry() -> list[dict[str, Any]]:
    """The credits already recorded for files on disk."""
    text = config.CREDITS_FILE.read_text(encoding="utf-8")
    match = _ARRAY.search(text)
    if not match:
        raise RuntimeError(
            f"could not find the commonsPhotos array in {config.CREDITS_FILE} — the file has "
            "been edited by hand, or generated by an older script."
        )
    return [_normalise_entry(entry) for entry in json.loads(match.group(2))]


def write_registry(entries: list[dict[str, Any]]) -> None:
    """Rewrite the array in place, leaving the file's header and type declaration untouched.

    Only the data block is replaced, so the comment explaining where the file comes from stays
    exactly as it was written — there is one copy of that text, not one per language.
    """
    text = config.CREDITS_FILE.read_text(encoding="utf-8")
    ordered = sorted(entries, key=lambda entry: (entry["slug"], entry["file"]))
    body = json.dumps(ordered, ensure_ascii=False, indent=2)
    match = _ARRAY.search(text)
    if not match:
        raise RuntimeError(f"could not find the commonsPhotos array in {config.CREDITS_FILE}")
    config.CREDITS_FILE.write_text(
        f"{text[: match.start()]}{match.group(1)}{body}{match.group(3)}", encoding="utf-8"
    )


def _next_index(slug: str, entries: list[dict[str, Any]]) -> int:
    """The first free `<slug>-<n>` index, so a new photo never overwrites a recorded one."""
    highest = 0
    for entry in entries:
        if entry.get("slug") != slug:
            continue
        match = re.fullmatch(rf"{re.escape(slug)}-(\d+)\.[a-z]+", str(entry.get("file", "")))
        if match:
            highest = max(highest, int(match.group(1)))
    return highest + 1


# --- the stage --------------------------------------------------------------------


def _find_photos(
    institution: Institution, slug: str, refresh: bool, reporter: report.Reporter
) -> list[Photo]:
    """Up to [`MAX_PHOTOS`](commons.py) licence-clean photos: the `P18` file first, then a search."""
    photos: list[Photo] = []
    seen: set[str] = set()

    if institution.commons_image:
        pages = _imageinfo([f"File:{institution.commons_image}"], refresh=refresh)
        if pages:
            photo, reason, detail = _photo_from_page(pages[0], institution, slug, "wikidata-p18")
            if photo:
                photos.append(photo)
                seen.add(photo.title)
            else:
                reporter.reject(
                    f"{institution.name_en} · Wikidata image {institution.commons_image}",
                    reason,
                    url=pages[0].get("title"),
                    detail=detail,
                )

    if len(photos) >= MAX_PHOTOS:
        return photos

    candidates = [
        page for page in _search(f"{institution.name_en} campus", refresh=refresh) if _is_usable_photo(page)
    ]
    titles = [page["title"] for page in candidates if page["title"] not in seen][:SEARCH_CANDIDATES]
    if not titles:
        if not photos:
            reporter.reject(
                f"{institution.name_en} · photo",
                "no_candidate",
                detail="no permissively licensed photo found on Commons",
            )
        return photos

    for page in _imageinfo(titles, refresh=refresh):
        if len(photos) >= MAX_PHOTOS:
            break
        photo, reason, detail = _photo_from_page(page, institution, slug, "commons-search")
        if photo:
            photos.append(photo)
            seen.add(photo.title)
        else:
            reporter.reject(
                f"{institution.name_en} · photo candidate {page.get('title', '')}",
                reason,
                url=page.get("title"),
                detail=detail,
            )

    if not photos:
        reporter.reject(
            f"{institution.name_en} · photo",
            "no_candidate",
            detail="every candidate failed the licence gate",
        )
    return photos


#: Image downloads get a larger retry budget than a page fetch: a 1280 px photo is a megabyte or
#: two, and a truncated transfer mid-body is a flaky link rather than a server saying no.
DOWNLOAD_ATTEMPTS = 5


def _download(photo: Photo, refresh: bool) -> int:
    """Download the thumbnail into `public/images/universities/` — re-hosted, never hotlinked."""
    destination = config.PUBLIC_IMAGES / photo.file
    if destination.is_file() and not refresh:
        return destination.stat().st_size

    response = polite.request(photo.thumb_url, attempts=DOWNLOAD_ATTEMPTS)
    store.ensure_dir(config.PUBLIC_IMAGES)
    destination.write_bytes(response.body)
    return len(response.body)


def collect(
    countries: tuple[str, ...],
    limit: int | None,
    refresh: bool,
    reporter: report.Reporter,
) -> list[dict[str, Any]]:
    """Attach up to two licence-clean photos to every collected institution.

    Idempotent by construction: a university that already has recorded photos on disk keeps them,
    so a second run downloads nothing and asks the Commons API nothing. What could not be sourced
    is reported — including the files we refused and why.
    """
    institutions = select(load_institutions(), countries, limit)
    registry = read_registry()
    records: list[dict[str, Any]] = []
    downloaded = 0
    skipped = 0

    for institution in institutions:
        slug = naming.slugify(institution.name_en)
        if not slug:
            reporter.reject(institution.name_en, "ambiguous_value", detail="the name yields no slug")
            continue

        already = [entry for entry in registry if entry.get("slug") == slug and entry.get("phase") == 2]
        if already and refresh:
            # `--refresh` means "choose again", so this run's photos replace the previous ones
            # instead of piling up beside them.
            for entry in already:
                registry.remove(entry)
                (config.PUBLIC_IMAGES / entry["file"]).unlink(missing_ok=True)
            already = []

        if already and not refresh:
            for entry in already:
                records.append(
                    {
                        "qid": institution.qid,
                        "slug": slug,
                        "file": entry["file"],
                        "url": entry["url"],
                        "author": entry["author"],
                        "license": entry["license"],
                        "license_url": entry["licenseUrl"],
                        "file_page": entry["filePage"],
                        "width": entry["width"],
                        "height": entry["height"],
                        "found_via": "cached",
                    }
                )
            skipped += 1
            continue

        try:
            found = _find_photos(institution, slug, refresh, reporter)
        except (polite.RequestFailed, ValueError) as error:
            # One bad answer from the Commons API — or one malformed JSON body — used to end the whole
            # photos stage. The registry is written once, after every institution, so an exception here
            # also lost the photos already downloaded for the universities before this one: files on
            # disk with no credit line, which the importer then refuses on the next run.
            reporter.reject(
                institution.name_en, "page_unreachable", detail=f"Commons API: {error}"[:300]
            )
            continue

        index = _next_index(slug, registry)

        label = reporter.record(f"{institution.name_en} ({institution.qid})")
        for photo in found:
            photo.file = naming.image_file_name(slug, index, _extension(photo.thumb_url))
            photo.url = f"/images/universities/{photo.file}"
            try:
                size = _download(photo, refresh)
            except polite.RequestFailed as error:
                reporter.reject(
                    f"{institution.name_en} · photo download {photo.title}",
                    "page_unreachable",
                    url=photo.thumb_url,
                    detail=error.detail,
                )
                continue

            registry.append(photo.registry_entry())
            records.append(photo.staged())
            label.found(f"photo {photo.file}", photo.file_page)
            label.note(f"{photo.license} · {photo.author} · via {photo.found_via} · {size // 1024} KB")
            index += 1
            downloaded += 1

        if not found:
            label.absent("photo")
            label.note("no licence-clean photo; the card shows the neutral placeholder")

    write_registry(registry)
    store.write_json(
        config.RAW_PHOTOS,
        {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "count": len(records),
            "photos": records,
        },
    )
    print(f"  commons: {downloaded} downloaded, {skipped} universities already had photos")
    print(f"  commons: wrote {len(records)} photos to {config.RAW_PHOTOS.name}")
    return records
