"""Turning names into the identifiers the project already uses.

One implementation on purpose: the slug a university gets in the staged record and the prefix of
its photo file names must be the same string, and both come from here. The rule reproduces the
phase-1 slugs exactly — `Technical University of Munich` → `technical-university-of-munich` — which
is what lets the importer update those five rows in place instead of creating five near-duplicates.
"""

from __future__ import annotations

import re
import unicodedata


def slugify(name: str) -> str:
    """`Delft University of Technology` → `delft-university-of-technology`.

    Accents are folded to ASCII first (a German `ä` becomes `a`), then everything that is not a
    letter or digit becomes a separator and runs of separators collapse. The result is always a
    valid `slugSchema` value or an empty string, and the caller is expected to treat empty as a
    reject rather than inventing a slug.
    """
    folded = unicodedata.normalize("NFKD", name)
    ascii_only = folded.encode("ascii", "ignore").decode("ascii")
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", ascii_only.lower())).strip("-")


def image_file_name(slug: str, index: int, extension: str) -> str:
    """The name a downloaded photo gets on disk, e.g. `delft-university-of-technology-3.jpg`.

    `index` continues from whatever the credit registry already holds for this slug, so a photo
    downloaded in a later run never overwrites one an earlier run recorded — which is what keeps
    `db:seed`'s phase-1 files intact while phase 2 fills in real data.
    """
    suffix = extension if extension.startswith(".") else f".{extension}"
    return f"{slug}-{index}{suffix}"
