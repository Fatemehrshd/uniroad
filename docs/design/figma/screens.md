# Figma design — export + frame inventory

**Source:** `https://www.figma.com/design/lXrYbrrWiH1YKeE3JrxKBA/Untitled` (file key `lXrYbrrWiH1YKeE3JrxKBA`)
**Exported:** 2026-10-10 with [`scripts/export-figma.mjs`](scripts/export-figma.mjs) through the Figma REST API.
**Status of this file:** raw observations, written while reviewing the exported screens. The proper design
tokens/component rules belong in `docs/design/ui-design-system.md` (still to be written).

## How to regenerate (no Figma login needed, token comes from `.env`)

```bash
node scripts/export-figma.mjs --list        # show the 28 frames, no API call
node scripts/export-figma.mjs               # download whatever is missing
node scripts/export-figma.mjs --only "Home" # only matching frames
```

The script caches the tree (`docs/design/figma/file.json`) and the rendered PNG URLs
(`docs/design/figma/image-urls.json`) so the free plan's low API limit is not wasted; it retries each
image download three times because the Figma image CDN is flaky from this network.
Screenshots land in `docs/design/screenshots/` and are **gitignored** (they are large and regenerable).

## The design contains 28 frames (one page, "Page 1")

| # | frame | screen | phase it belongs to |
|---|---|---|---|
| 1–4 | Saved · FA/EN · Mobile/Desktop | saved list | phase 4 |
| 5–8 | Compare · FA/EN · Mobile/Desktop | compare 2–3 universities | phase 4 |
| 9–12 | University AI chat · FA/EN · Mobile/Desktop | chatbot | phase 3 |
| 13–14 | University admission · FA/EN · Mobile | admission tab | phase 1 |
| 15–18 | Home · EN/FA · Desktop/Mobile | home + filter | phase 1 |
| 19–22 | Results · EN/FA · Desktop/Mobile | filtered results | phase 1 |
| 23–26 | University overview · EN/FA · Desktop/Mobile | university page | phase 1 |
| 27–28 | University admission · EN/FA · Desktop | admission tab | phase 1 |

Every screen exists in both languages **and** in a desktop (1440 px) and mobile (390 px) variant, which is
exactly the "fa / en / mobile" naming the roadmap asks for. The design is ahead of the phase plan: Compare
and Saved are already designed although they are phase 4.

## Reviewed so far — Home (desktop, English and Persian)

Layout, top to bottom:

1. **Header** — rounded indigo square logo mark with a graduation-cap glyph, then the `uniroad` wordmark in
   dark indigo. Nav links `Discover` (active, indigo) · `Compare` · `Saved` (grey). On the far side a
   language pill `EN / فارسی` with the active language highlighted.
2. **Hero** — small uppercase eyebrow `YOUR NEXT CHAPTER`, a large H1 `Find a place to grow.`, and one grey
   line: `Explore universities, compare programs, and build your shortlist.`
3. **Filter card** (white, rounded, thin border) next to a large featured campus photo:
   - `What would you like to study?` + an input with a magnifier icon;
   - `Countries · Select multiple` + country chips (light indigo pills);
   - `Degree` as a segmented control: Bachelor | Master | PhD, the selected one on a white pill;
   - full-width primary button `Find universities` with a magnifier icon, and the helper line
     `Start broad. You can refine your choices next.`
   - the photo card has its own title, a grey caption (`TU Delft · Netherlands · Illustrative campus photo`)
     and a globe icon on the side.
4. **Trust line** under the photo, and under every card: `SAMPLE DATA · Illustrative, not live facts` then
   `Source ↗ · Last verified: Not yet verified`.
5. **"A few places to begin"** section head with the subtitle `Computer Science · Master · Europe` and an
   outline button `See all results` with an arrow.
6. **University card** — photo (wide, ~16:9, rounded), university name, `city, country`, program name,
   a `Master` pill on one side and `2 years · English` on the other, `Tuition: €22,000 / year`, an amber
   deadline chip `Deadline: 15 Jan 2027`, the sample-data/source lines, then `Save` (filled) and
   `Compare` (outline) buttons.
7. **Trust banner** — shield-check icon, `A clearer shortlist, not a final answer.`, the paragraph
   `These sample profiles show how Uniroad works. Always check fees, eligibility, and dates with the
   university before applying.`, and a source line.
8. **Footer** — `Confirm on the official university website.` and `© 2026 Uniroad · Privacy · Help`.

**RTL:** the Persian desktop frame is a true mirror — logo and nav on the right, the language pill on the
left, hero text right-aligned, the filter card on the right with the photo on the left, and card contents
swapped. So the layout must be built with logical properties (`ms-*`/`me-*`, `start`/`end`), never
`left`/`right`.

**Sample content in the design:** three countries (Germany, Netherlands, Sweden), Computer Science master's
programmes, real university names (TU Delft, TUM, KTH) with made-up fees and the note "Illustrative, not
live facts".

## Facts this already settles

- The card shows a **deadline**, so the `program_deadlines` table stays (open question §6.2 in
  `docs/db-schema.md`).
- "Source ↗ · Last verified: Not yet verified" is on the photo card, each university card, and the trust
  banner → the `trust` block belongs on every data shape, as designed.
- The design uses an amber "deadline" chip and a cream page background; the exact hex values still need to
  be extracted from the tree (planned: one deeper fetch, see below).

## Still to review

Results, University overview, University admission, AI chat, Compare and Saved (EN + FA, desktop + mobile),
plus the mobile layouts of Home.

## Planned next step for exact tokens

One deeper tree fetch (`depth` 8 instead of 4) so the script can print exact fill colours, font families and
sizes for every frame, instead of me reading them off the images. That is 1 extra API call and it should be
cached like the others.
