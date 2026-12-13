/**
 * `npm run visa:check` — has any official page behind a visa guide changed?
 *
 * Fetches every source of every guide, reads the page's own "Date modified" and compares it with the
 * date stored in the guide. Prints one line per source and exits with code 1 when a page changed or
 * could not be read, so the weekly GitHub workflow (`.github/workflows/visa-sources.yml`) opens an
 * issue. Sources stored without a date (forms, tools) are listed for a manual look, not failed.
 * Read-only: it changes nothing. When a page changed, reread it, update the guide's sentences, the
 * source's `lastModified` and the guide's `lastReviewed` together.
 */
import { VISA_GUIDES } from "../src/lib/visa-guides/index";
import { compareSourceDate, extractModifiedDate, type SourceStatus } from "../src/lib/visa-guides/source-check";

async function check(url: string, stored: string | null): Promise<SourceStatus> {
  if (url.toLowerCase().endsWith(".pdf")) return { kind: "no-date", stored };
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "uniroad-visa-source-check/1.0", Accept: "text/html" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return { kind: "error", message: `HTTP ${response.status}` };
    return compareSourceDate(stored, extractModifiedDate(await response.text()));
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

let problems = 0;
for (const guide of VISA_GUIDES) {
  console.log(`\n${guide.countryName.en} (last reviewed ${guide.lastReviewed})`);
  for (const source of guide.sources) {
    const status = await check(source.url, source.lastModified);
    let line: string;
    switch (status.kind) {
      case "unchanged":
        line = `  ok        ${source.title}`;
        break;
      case "changed":
        problems += 1;
        line = `  CHANGED   ${source.title}: ${status.stored} -> ${status.current}\n            ${source.url}`;
        break;
      case "no-date":
        line = `  by hand   ${source.title} (no date to compare)\n            ${source.url}`;
        break;
      case "error":
        problems += 1;
        line = `  ERROR     ${source.title}: ${status.message}\n            ${source.url}`;
        break;
    }
    console.log(line);
  }
}

console.log(problems === 0 ? "\nNo official page changed." : `\n${problems} source(s) need a look.`);
process.exit(problems === 0 ? 0 : 1);
