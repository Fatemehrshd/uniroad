"""Reading and writing the pipeline's JSON artifacts.

Every stage swaps plain JSON files under `data/`:

- `data/raw/` — what the network gave us. Gitignored: large, and reproducible by re-running.
- `data/staged/` — the review queue. Committed: it is the diffable artifact a human approves.

Keeping the exchange in files is what makes a stage independently restartable — a bad parse
is fixed and re-staged without touching the database, and an import can run with no network.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def ensure_dir(path: Path) -> Path:
    """Create `path` (and its parents) if needed, and return it."""
    path.mkdir(parents=True, exist_ok=True)
    return path


def write_json(path: Path, data: Any) -> None:
    """Write UTF-8 JSON with a trailing newline and stable indentation.

    `ensure_ascii=False` keeps Persian text readable in the diff instead of `\\u06cc` escapes,
    and the trailing newline keeps git from reporting "no newline at end of file" on every
    change to `data/staged/`.
    """
    ensure_dir(path.parent)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path: Path) -> Any:
    """Read a JSON artifact written by [`write_json`](store.py). Raises if it is missing.

    A missing artifact is a real error — the caller asked for the output of a stage that has
    not run — so it is not silently turned into an empty list.
    """
    return json.loads(path.read_text(encoding="utf-8"))
