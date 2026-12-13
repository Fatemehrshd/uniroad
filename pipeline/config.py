"""Everything the pipeline shares: where artifacts live, who we say we are, and how politely we fetch.

Nothing here touches the network. The modules that do (`wikidata`, `commons`, `pages`) read
these values instead of repeating them, so a limit or a path is changed in one place.
"""

from __future__ import annotations

import os
from pathlib import Path

# --- where things live -----------------------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parent.parent

#: Raw network output. Gitignored on purpose — it is reproducible noise, not review material.
DATA_RAW = PROJECT_ROOT / "data" / "raw"
#: The review queue a human diffs and the importer reads. Committed on purpose.
DATA_STAGED = PROJECT_ROOT / "data" / "staged"

PUBLIC_IMAGES = PROJECT_ROOT / "public" / "images" / "universities"
#: The generated Commons credit file the seed reads (see scripts/fetch-commons-photos.mjs).
CREDITS_FILE = PROJECT_ROOT / "src" / "lib" / "db" / "commons-photos.ts"

RAW_WIKIDATA = DATA_RAW / "wikidata"
RAW_PAGES = DATA_RAW / "pages"
RAW_COMMONS = DATA_RAW / "commons"

RAW_INSTITUTIONS = RAW_WIKIDATA / "institutions.json"
#: The text of the pages we actually parse, for task T9 to turn into `sources` rows.
RAW_SOURCES = DATA_RAW / "sources.json"
#: The photos a run kept, with their credits.
RAW_PHOTOS = DATA_RAW / "photos.json"

#: The frozen list of universities this phase covers, in the order they are staged (§4 Q2).
#: Committed, so the selection is reviewable before the import runs.
STAGED_CANDIDATES = DATA_STAGED / "candidates.json"
#: Hand-entered rankings (§4 Q7) — optional; without it no university has a ranking row.
STAGED_RANKINGS = DATA_STAGED / "rankings.json"
STAGED_UNIVERSITIES = DATA_STAGED / "universities.json"
STAGED_REJECTS = DATA_STAGED / "rejects.json"

# --- the four countries covered ---------------------------------------------------
# Wikidata QIDs, so the SPARQL query never depends on a country's English spelling.
COUNTRIES: dict[str, str] = {"NL": "Q55", "DE": "Q183", "CA": "Q16", "IT": "Q38"}

#: The stages `run.py` can execute, in the order `--stage all` runs them.
STAGES = ("institutions", "photos", "pages", "extract")


# --- network identity and politeness ---------------------------------------------


def user_agent() -> str:
    """A descriptive User-Agent with a contact method, sent on **every** request.

    Wikimedia's policy allows it to block generic agents, and university sites are entitled
    to know who is reading them, so the project name is always there. The operator sets
    `UNIROAD_CONTACT` (documented in `.env.example`); without it we still name the project
    and point at the README instead of pretending to be a browser.
    """
    contact = os.environ.get("UNIROAD_CONTACT", "").strip()
    return (
        "Uniroad/0.2 (study-abroad data pipeline; "
        f"{contact or 'contact: see pipeline/README.md'})"
    )


#: One request per host per second — for the Wikidata Query Service (whose budget is 60 s of
#: processing per 60 s, counted per User-Agent + IP), for Commons, and for every university site.
#: Enforced in `polite.py`, which is the only place that talks to the network.
HOST_MIN_INTERVAL = 1.0
REQUEST_TIMEOUT = 30.0
#: The Wikidata Query Service allows 60 s of processing per request, so its reads are given that
#: long before a socket timeout is treated as a failure.
SPARQL_TIMEOUT = 60.0
#: How many times to try a request before giving up. Small on purpose: for a page we cannot
#: read, a reject with a reason beats hammering somebody's server.
MAX_ATTEMPTS = 3
#: Commons thumbnails are fetched at this width, which is what the cards and hero need.
THUMB_WIDTH = 1280


# --- .env ------------------------------------------------------------------------


def load_env(path: Path | None = None) -> None:
    """Load `KEY=VALUE` lines from `.env` into the process environment.

    Standard library only, because the pipeline runs as `python3 -m pipeline.run` and cannot
    rely on Node's `--env-file`. A variable already present in the environment wins, so
    `UNIROAD_CONTACT=me@example.org python3 -m pipeline.run …` is never overwritten by a
    stale file. This reads only local configuration; no value here is ever logged.
    """
    env_path = path or (PROJECT_ROOT / ".env")
    if not env_path.is_file():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        if not key or key in os.environ:
            continue
        os.environ[key] = value.strip().strip('"').strip("'")
