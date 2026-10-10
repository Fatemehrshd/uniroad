# Uniroad — UI design system

Every value below was extracted from the Figma file by
[`figma-tokens.mjs`](scripts/figma-tokens.mjs) (`docs/design/figma/tokens.json`), not typed from memory.
The exact wording of every screen is in [copy.md](docs/design/figma/copy.md), and the frames themselves are in
`docs/design/screenshots/` (regenerate with `node scripts/export-figma.mjs`).

**Design source:** Figma file `lXrYbrrWiH1YKeE3JrxKBA`, 28 frames — Home, Results, University overview,
University admission, University AI chat, Compare, Saved, each in **Persian RTL** and **English LTR**, in a
1440 px desktop and a 390 px mobile variant.

## 1. Colour tokens

| Token | Value | Used for |
|---|---|---|
| `--ink` | `#202137` | headings and main text |
| `--muted` | `#707183` | secondary text, captions, source lines |
| `--primary` | `#3730A3` | indigo: primary buttons, active nav/tab, links, wordmark |
| `--primary-soft` | `#EEEDF9` | soft indigo surfaces: selected chips, active tab pill, banners, compare bar |
| `--surface` | `#FFFFFF` | cards, panels, header |
| `--surface-muted` | `#F4F4F7` | segmented-control track, quiet fills |
| `--page` | `#FAFAF8` | page background (warm off-white) |
| `--warning-ink` | `#85550B` | deadline chip text (amber) |
| `--warning-soft` | `#FFF7E7` | deadline chip background |
| `--border` | `#E7E7ED` | every card, input and divider (1 px) |
| `--border-primary-soft` | `#D9D6F3` | selected chip / indigo-tinted outline (1 px) |

Usage counts from the file (sanity check when something looks off): `#707183` ×510, `#FFFFFF` ×416,
`#202137` ×378, `#3730A3` ×332, `#EEEDF9` ×104, `#F4F4F7` ×58, `#85550B` ×48, `#FFF7E7` ×40, `#FAFAF8` ×28.

Borders: **1 px `#E7E7ED`** is the default; **1 px `#D9D6F3`** marks a selected indigo chip; **1.5 px `#3730A3`**
is the focus/active outline. The design is **flat** — it separates surfaces with 1 px borders, not shadows.
Reserve shadows for floating layers only (sticky compare bar, menus, toasts).

### Error colours (added 2026-10-10, approved)

The Figma palette contains **no red**, so these two tokens were added for genuine errors (a failed request, a
failed save, a form problem). They are ours rather than the designer's — replace them if the design later
provides its own:

| Token | Value | Used for |
|---|---|---|
| `--danger-ink` | `#B42318` | error text, icons, `ErrorState` |
| `--danger-soft` | `#FEF3F2` | error banner and invalid-field background |

Measured WCAG contrast: `#B42318` on `#FFFFFF` **6.57:1**, on `#FEF3F2` **6.05:1**, on the page background
`#FAFAF8` **6.29:1** — comfortably AA for normal text. For reference, the design's `--muted` measures **4.59:1**
on `--page` and **4.80:1** on white: it clears the 4.5:1 minimum but with little headroom, so never use
`--muted` for anything smaller than the design's 10–11 px captions.

The amber `--warning-*` pair stays what it is: “unverified / sample / deadline” information, never an error.

## 2. Typography

Two families, one per language, weighted almost identically in the design file (606 nodes each):

| Language | Family | Notes |
|---|---|---|
| English (LTR) | **Inter** | fall back to `system-ui`, `sans-serif` |
| Persian (RTL) | **Vazirmatn** | fall back to `Tahoma`, `sans-serif` |

Switch the family by locale (`html[lang="fa"]`), never per component.

**Scale** (size / line-height / weight, as found in the file):

| Role | English | Persian | Weight |
|---|---|---|---|
| Hero display | 40 px | 40 px | **400** |
| Page title (university name) | 34 px | 34 px | **400** |
| Section heading h2 | 24–26 px | 24–26 px | 600 |
| Card heading h3 | 22 px | 22 px | 600 |
| Panel title | 19–20 px | 19–20 px | 600 |
| Body large | 15–18 px | 15–18 px | 400 |
| Body | 13–14 px | 13–14 px | 400 |
| Label / chip / link | 12 px | 12 px | 600 |
| Caption (`SAMPLE DATA`, photo credit) | 10–11 px | 10–11 px | 400 |

Two details worth respecting: the **hero and the university name are weight 400**, not bold — the size carries
the hierarchy. And Persian line-heights are naturally taller than Latin ones in the file (e.g. `12/20` vs
`12/18`), so set line-height per locale rather than one global value; don't force Latin metrics onto Vazirmatn.

## 3. Shape and layout

- Radii: **8 px** small controls, **10 px** inputs/buttons, **12 px** default (chips rows, inner boxes),
  **16 px** cards / hero / panels, **100 px** pills (country chips, degree pill, language toggle).
- Desktop content width **1312 px** inside a 1440 px frame (≈64 px gutters). Mobile frame is 390 px with compact
  gutters; verify exact gaps against the frames while implementing rather than guessing.
- Sections are separated with 1 px borders and generous vertical space; cards sit on `--page`, panels on
  `--surface`.

## 4. Component inventory (from the design)

**Shell** — `AppHeader` (logo mark + `uniroad` wordmark, nav `Discover · Compare · Saved`, `LanguageToggle`
pill `EN / فارسی`); on mobile the header becomes two rows (logo + language on top, nav below).
`Footer` (`Confirm on the official university website.` + `© 2026 Uniroad · Privacy · Help`).

**Home** — `Hero` (eyebrow `YOUR NEXT CHAPTER`, display title, lead), `FilterCard` containing `FieldInput`,
`CountryChips` (multi-select pills), `DegreeSegmented` (Bachelor | Master | PhD), icon `PrimaryButton`
(`Find universities`), helper text; `FeaturedCard` (large photo + title + globe icon).

**Results** — `ActiveFilterChips` (removable with ×), `FilterPanel` (`Filters` + `Reset`, then `FieldInput`,
`CountryChips`, `DegreeSegmented`, `SelectField` for `Annual tuition` and `Language of instruction`, then the
primary button and the note `Sample results · No live availability`), `ResultsToolbar` (result count, `Sort by`
select, the line `Sample results · Fees and deadlines have not been verified.`), `UniversityCard`,
`ListFooter` (`Showing all 3 sample universities` + `Back to top`), `CompareSelectionBar`
(`2 universities selected …` + Compare button — phase 4).

**University page** — `Breadcrumb` (`Discover / Netherlands / TU Delft`), `SavedButton`, `UniversityHero`
(photo + `Photo credit: …` line, name, `Add to compare`, `city, country · Public research university`),
`StatStrip` (`Founded`, `Students`, `QS rank`, `Website`), `Tabs` (`Overview · Programs · Admission · Costs ·
Insurance · Ask AI`), `InfoCard` (title + paragraph + source line), `ProgramSpotlight`, `TopicCard`
(`Life in Delft`), `ChecklistCard` (`Your next steps`), `ViewAdmissionButton`, `AskAiButton`.

**Admission** — `AudienceTabs` (**Domestic | International**), section headings (`Academic & language
requirements`, `Fees & deadlines`), `RequirementRow`, `FeeRow` (e.g. `Application fee · Sample`), each with its
own source line.

**Chat** — `ChatPanel` (`Ask Uniroad AI`, `About <university> · Sample conversation`, the disclaimer
`AI can be wrong. Answers are not verified university advice. Follow the source links.`), `TryAskingChips`
(`What documents do I need?`, `What is the application deadline?`), `MessageBubble` with the `YOU` / `UNIROAD AI`
labels, inline source link (`Program requirements ↗`), and `Was this helpful?` feedback.

**Compare (phase 4)** — `CompareTable` with one row per attribute (`Program`, `Degree / duration`, `Language`,
`Annual tuition`, `Deadline`, `IELTS overall`, `Application fee`), a `Remove` action per column, `Clear all`,
`View university`, and the note `All values are illustrative sample data.`

**Saved (phase 4)** — `SavedHeader` (`Your possibilities, in one place.`), named lists (`My 2027 shortlist`),
`All saved · 3` / `Recently saved` tabs, `Compare saved`, and the `Before you apply` note.

**States** — `ErrorState` (shared by `error.tsx`, `not-found.tsx`, `global-error.tsx`), `Skeleton` blocks in the
shape of each card/panel, Sonner toasts, empty states for no results / no photos.

## 5. The data-trust UI (mandatory, not optional)

This is the component family that makes the product trustworthy, so it is specified once and reused everywhere:

- `SampleBadge` — `SAMPLE DATA · Illustrative, not live facts` (10 px, uppercase, `--muted`). Shown on every
  block whose rows are `is_sample`, and removed automatically once real data replaces sample data.
- `SourceLink` — `Source ↗` (external-link arrow), pointing at `source_url`.
- `LastVerified` — `Last verified: <date>` or `Last verified: Not yet verified` while the `verified` flag is
  false.
- Together they render as one line: `Source ↗ · Last verified: Not yet verified`.
- Every data block on every screen carries this line: cards, the featured hero, each topic card, the stat
  strip, each compare-table row, and the chatbot answer (which links to the page it used).
- `TrustBanner` — shield-check icon + `A clearer shortlist, not a final answer.` + the sentence
  `These sample profiles show how Uniroad works. Always check fees, eligibility, and dates with the university
  before applying.` + its own source line. It closes the Home page.
- The university hero photo shows a **credit line** (`Photo credit: …`), which in production is the Commons
  author + licence.

## 6. Persian / RTL rules

- Use logical properties only: `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`. The Persian
  frames are true mirrors — logo and nav right, language pill left, filter card right with the photo left, card
  contents swapped, chip order reversed.
- Directional icons flip in RTL (arrows in `See all results`, `Back to top`, chevrons in selects), except the
  external-link ↗ which keeps its meaning.
- Latin text inside Persian UI (university and program names, `€22,000 / year`, `IELTS 6.5`) must be wrapped in
  `<bdi>` or given `dir="ltr"` so punctuation and digits do not jump.
- Numbers stay Latin digits in both languages, exactly as in the design.
- Check every screen in Persian before calling a task done: mirrored layout, no clipped Persian descenders,
  and Vazirmatn's taller line-heights not breaking card heights.

## 7. Numbers seen in the design (sample data, for reference only)

`#49` QS rank, 1842 founded, 27,000 students, tuition `€22,000 / year`, deadlines `15 Jan 2027` / `31 May 2027`,
IELTS `6.5`, application fee `€100`. All of it is illustrative and labelled as such — it must never be
presented as verified data.
