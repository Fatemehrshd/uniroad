"""The per-record report a run prints, and the `rejects.json` file it writes.

The roadmap's rule for this phase is *“never invent data”*, and the only way to show that we
followed it is to say, per record, what we sourced and where — and, for everything we could
not source, why. This module is that statement: a run ends by printing it, and the same
rejects are written to `data/staged/rejects.json` so the reviewer diffs exactly what the
console showed.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from . import store

#: Why a record — or a single fact — could not be sourced. A closed list on purpose: a reject
#: without a reason is not reviewable, and free text would let “we could not read the page”
#: and “we did not bother” read the same.
REASONS = (
    "page_404",  # the page is gone
    "page_unreachable",  # DNS, TLS or timeout
    "robots_disallow",  # robots.txt forbids the path
    "javascript_required",  # the page cannot be read without a browser
    "unparseable_page",  # a shape we do not know how to read
    "no_licence",  # the photo's licence could not be read
    "licence_not_permissive",  # NC, ND, multi-licence, or otherwise not free
    "no_candidate",  # nothing matched at all
    "ambiguous_value",  # the source says more than one thing
    "no_official_programme_page",  # the university publishes no page we may use
    "no_source",  # the fact exists nowhere we are allowed to read
)


@dataclass
class Record:
    """What happened to one thing we tried to source: one university, one page, one photo."""

    label: str
    #: fact name → the `source_url` it was read from. A fact is only ever added here with a source.
    sourced: dict[str, str] = field(default_factory=dict)
    #: facts we looked for and did not find, kept as `null` in the staged record.
    missing: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def found(self, fact: str, source_url: str) -> None:
        self.sourced[fact] = source_url

    def absent(self, fact: str) -> None:
        self.missing.append(fact)

    def note(self, text: str) -> None:
        self.notes.append(text)


@dataclass
class Reject:
    """One record (or one candidate) we refused, with the reason a reviewer can check."""

    label: str
    reason: str
    url: str | None = None
    detail: str | None = None

    def as_dict(self) -> dict[str, object]:
        """The shape written to `rejects.json`. `null` fields are omitted so the file stays tight."""
        out: dict[str, object] = {"label": self.label, "reason": self.reason}
        if self.url:
            out["url"] = self.url
        if self.detail:
            out["detail"] = self.detail
        return out


class Reporter:
    """Collects the run's outcome and prints it once, at the end."""

    def __init__(self) -> None:
        self.records: list[Record] = []
        self.rejects: list[Reject] = []
        self.warnings: list[str] = []

    def record(self, label: str) -> Record:
        """Start a new record and return it, so the caller can add found facts and nulls."""
        entry = Record(label=label)
        self.records.append(entry)
        return entry

    def reject(self, label: str, reason: str, *, url: str | None = None, detail: str | None = None) -> None:
        """Record a refusal. The reason must come from [`REASONS`](report.py) — an unknown one is a bug."""
        if reason not in REASONS:
            raise ValueError(f"unknown reject reason {reason!r}; add it to report.REASONS")
        self.rejects.append(Reject(label=label, reason=reason, url=url, detail=detail))

    def warn(self, text: str) -> None:
        """Something worth printing that is neither a sourced fact nor a rejection."""
        self.warnings.append(text)

    def write_rejects(self, path: Path) -> None:
        """Write every reject, sorted by label then reason, so two identical runs produce identical files."""
        ordered = sorted(self.rejects, key=lambda item: (item.label, item.reason, item.url or ""))
        store.write_json(path, [item.as_dict() for item in ordered])

    def print_summary(self) -> None:
        """Print the per-record report: sourced facts with their source, nulls, and every reject."""
        print()
        print("--- report ---")
        print(
            f"records: {len(self.records)}  ·  rejected: {len(self.rejects)}  ·  "
            f"warnings: {len(self.warnings)}"
        )

        for entry in self.records:
            print()
            print(f"• {entry.label}")
            if entry.sourced:
                print(f"    sourced ({len(entry.sourced)}):")
                for fact, url in entry.sourced.items():
                    print(f"      - {fact}: {url}")
            else:
                print("    sourced: nothing")
            if entry.missing:
                print(f"    null ({len(entry.missing)}): {', '.join(entry.missing)}")
            for note in entry.notes:
                print(f"    note: {note}")

        if self.rejects:
            print()
            print("rejected:")
            for item in sorted(self.rejects, key=lambda reject: (reject.label, reject.reason)):
                where = f" ({item.url})" if item.url else ""
                why = f" — {item.detail}" if item.detail else ""
                print(f"    ✗ {item.label}: {item.reason}{where}{why}")

        if self.warnings:
            print()
            print("warnings:")
            for text in self.warnings:
                print(f"    ! {text}")
