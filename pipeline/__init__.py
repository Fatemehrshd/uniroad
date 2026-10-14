"""The phase-2 data pipeline.

Python, standard library only (see `specs/phase-2.md` §4 Q1): it fetches institutions and
photos from Wikidata/Wikimedia and reads the official university pages we are allowed to
read, then writes **staged JSON** into `data/staged/`. It never writes to Postgres — the
TypeScript importer (`scripts/import-data.ts`) owns the database, so the schema exists in
exactly one place. See [`README.md`](README.md) for the politeness rules and how to run it.
"""
