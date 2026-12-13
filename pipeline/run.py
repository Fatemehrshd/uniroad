"""The pipeline's CLI.

    python3 -m pipeline.run --country NL --limit 3            # the three-university review run
    python3 -m pipeline.run --country NL --country DE         # both countries, no limit
    python3 -m pipeline.run --stage extract                   # re-stage from what is already cached

Stages run in the order `institutions → photos → pages → extract` and exchange JSON files
under `data/` (see `store.py`), so any stage can be re-run on its own without re-fetching.
This entry point never touches Postgres: the importer (`scripts/import-data.ts`) owns the
database, and the pipeline's job ends at committed staged JSON.

Nothing is written until a stage succeeds for the records it covers, and a fact we could not
source is left `null` and reported — never guessed.
"""

from __future__ import annotations

import argparse

from . import config, report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python3 -m pipeline.run",
        description=(
            "Collect institutions and photos from Wikidata/Wikimedia, read the official pages we "
            "are allowed to read, and write staged records for human review."
        ),
        epilog=(
            "Politeness rules (robots.txt, one request per host per second, a descriptive "
            "User-Agent, cached responses) are in pipeline/README.md."
        ),
    )
    parser.add_argument(
        "--country",
        action="append",
        choices=tuple(config.COUNTRIES),
        metavar="NL|DE|CA|IT",
        help=(
            "country to collect. Repeat to pass more than one. "
            f"Default: {' and '.join(config.COUNTRIES)}."
        ),
    )
    parser.add_argument(
        "--limit",
        type=_positive_int,
        metavar="N",
        help=(
            "maximum number of universities per country, applied by every stage (so a "
            "single-stage run selects the same set). Default: no limit."
        ),
    )
    parser.add_argument(
        "--stage",
        choices=("all", *config.STAGES),
        default="all",
        help=(
            "which stage to run. `all` runs them in order; a single stage re-runs just that "
            "one from what is already on disk. Default: all."
        ),
    )
    parser.add_argument(
        "--refresh",
        action="store_true",
        help=(
            "ignore every cached response and re-fetch. Without it a stage serves what it "
            "already has, so a second run makes no requests at all."
        ),
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    config.load_env()

    countries = tuple(args.country) if args.country else tuple(config.COUNTRIES)
    stages = tuple(config.STAGES) if args.stage == "all" else (args.stage,)
    reporter = report.Reporter()

    print(f"uniroad pipeline · countries {', '.join(countries)} · limit {args.limit or 'none'}")
    print(f"stages: {' → '.join(stages)}")

    for stage in stages:
        print(f"\n== {stage} ==")
        _STAGES[stage](countries, args.limit, args.refresh, reporter)

    reporter.print_summary()
    return 0


# --- stages ----------------------------------------------------------------------
# Each stage is a thin call into its module, and every stage takes the same four arguments so the
# order they run in never changes a signature. The imports are deliberate inside the functions:
# `--help` and a single-stage run must not require the modules of the stages around them.


def _collect_institutions(
    countries: tuple[str, ...], limit: int | None, refresh: bool, reporter: report.Reporter
) -> None:
    from . import wikidata

    wikidata.collect(countries=countries, limit=limit, refresh=refresh, reporter=reporter)


def _collect_photos(
    countries: tuple[str, ...], limit: int | None, refresh: bool, reporter: report.Reporter
) -> None:
    from . import commons

    commons.collect(countries=countries, limit=limit, refresh=refresh, reporter=reporter)


def _read_pages(
    countries: tuple[str, ...], limit: int | None, refresh: bool, reporter: report.Reporter
) -> None:
    from . import pages

    pages.collect(countries=countries, limit=limit, refresh=refresh, reporter=reporter)


def _extract(
    countries: tuple[str, ...], limit: int | None, refresh: bool, reporter: report.Reporter
) -> None:
    from . import extract

    extract.build(countries=countries, limit=limit, refresh=refresh, reporter=reporter)


_STAGES = {
    "institutions": _collect_institutions,
    "photos": _collect_photos,
    "pages": _read_pages,
    "extract": _extract,
}


def _positive_int(value: str) -> int:
    """argparse type for `--limit`, so `--limit 0` fails with a sentence instead of a traceback."""
    try:
        number = int(value)
    except ValueError as error:
        raise argparse.ArgumentTypeError(f"{value!r} is not an integer") from error
    if number < 1:
        raise argparse.ArgumentTypeError("must be 1 or more")
    return number


if __name__ == "__main__":
    raise SystemExit(main())
