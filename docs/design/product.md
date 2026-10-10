# Uniroad — product steering

**What it is:** a study-abroad platform. A student picks a field, one or more countries and a degree level
(Bachelor / Master / PhD), sees universities as photo cards, and opens a university page with programs, the
official program link, ranking, costs, insurance and admission requirements split into **domestic** and
**international** students. They can save and compare universities (in the browser) and ask an AI assistant
questions about one university (refunds, insurance, fees, visas) that answers only from stored official text
and always shows its sources.

**Who it is for:** prospective students who are doing research on their own — many of them Persian speakers
who need the whole product in Persian, and anyone else who needs it in English.

## Scope of the MVP

- 2 countries: **Netherlands + Germany** (decided 2026-10-10). The Figma file also designs Sweden; that is a
  later expansion, not part of the MVP.
- About **30 universities**, **3–5 fields of study**.
- No login, no payments, no mobile app. No admin panel before phase 4.
- Compare and the saved list are designed already but are built in **phase 4**, not phase 1.

Phase plan and the exact scope of each phase live in [`uniroad-mvp-phases.html`](uniroad-mvp-phases.html).
Work happens **one phase at a time**, on one git branch per phase.

## Bilingual is a first-class requirement, in both directions

The product is **not** a Persian app with an English translation bolted on, and not the reverse. Both
languages ship together, always:

- Every screen, label, button, empty state, toast, error message and email-style notice exists in **Persian
  and English**. No string is hard-coded in a component.
- **English is the default** (`defaultLocale: "en"`, LTR); Persian is RTL and mirrors the whole layout
  (header, nav, filter card, cards, breadcrumbs) exactly as the Figma file shows.
- A task is not finished until it has been checked in **both** languages, on desktop **and** in the 390 px
  mobile layout. Every phase-1 task report must say how to check it in Persian/RTL, in English/LTR and on
  mobile.
- The design file contains both variants of every screen for exactly this reason; the exported frames are
  named `… · Persian RTL · …` and `… · English LTR · …`.

## Non-negotiable product rules

1. **Data trust is the product.** Every data block shows `Source ↗` and `Last verified: …`. While the data is
   sample data it also shows `SAMPLE DATA · Illustrative, not live facts` and `Last verified: Not yet
   verified`. No page may show a fact without its source line.
2. **Never invent data.** If a value is not in the source, it stays empty and the UI says so. Sample values
   must be labelled as sample, everywhere they appear.
3. **Photos come from Wikimedia Commons** with the photographer and licence stored and shown. The Figma file
   uses AI-generated illustrations as placeholders; real photos replace them in phase 2 and the credit line
   always reflects the real source.
4. **Admission rules, deadlines and fees come from official university pages only.** Basis and photos may come
   from Wikidata/Wikipedia/Commons.
5. **Rankings are typed in by hand** (rank, year, source name, source link). Scraping QS is forbidden.
6. **The chatbot answers only from stored official text** for the selected university, always shows the source
   links, and says "I don't have exact information, please check this page" when the text does not contain the
   answer. It never guesses. Every answer has a "Was this helpful?" control.
7. **Never tell the user a fact is verified when it is not.** "Not yet verified" is a valid, expected state.
8. **Ask before scope grows.** New libraries, new pages and new phases need explicit approval.

## Language of the product copy

The exact wording of every screen is in [`copy.md`](docs/design/figma/copy.md) (extracted from the design, in
both languages). Use it as the source for the next-intl message catalogues so the running app matches the
design word for word.

## What "done" means for a task

- The relevant Zod schemas validate the data, and the unit tests for core logic pass.
- The screen matches the Figma frame, in Persian RTL and English LTR, on desktop and 390 px mobile.
- Loading and error paths exist (skeleton + the shared `ErrorState`), not just the happy path.
- `docs/progress.md` is updated and the work is committed on the phase branch.
