#!/usr/bin/env node
/**
 * Downloads the phase-1 sample photos from Wikimedia Commons **with their real credits**
 * and writes `src/lib/db/commons-photos.ts` for the seed to consume.
 *
 * Why a script: the licence requires the author and licence name to travel with the file,
 * so guessing them by hand would be a licensing mistake. Everything below comes from the
 * Commons API (`extmetadata`), not from memory.
 *
 *   node scripts/fetch-commons-photos.mjs            # download what is missing
 *   node scripts/fetch-commons-photos.mjs --refresh  # re-fetch everything
 *
 * Files land in `public/images/universities/`, which is exactly where phase 1 serves them
 * from; phase 2 moves the same bytes to whichever file store it adopts.
 */
import { mkdir, writeFile, access, readFile } from "node:fs/promises";
import path from "node:path";

const API = "https://commons.wikimedia.org/w/api.php";
const OUT_DIR = path.join("public", "images", "universities");
const CREDITS_FILE = path.join("src", "lib", "db", "commons-photos.ts");
const THUMB_WIDTH = 1280;

/** Which photos we need: two per university, searched by their real campus names. */
const WANTED = [
  { slug: "delft-university-of-technology", queries: ["TU Delft campus", "Delft University of Technology building"] },
  { slug: "university-of-amsterdam", queries: ["University of Amsterdam building", "Universiteit van Amsterdam"] },
  { slug: "technical-university-of-munich", queries: ["Technische Universität München", "TU Munich campus"] },
  { slug: "rwth-aachen-university", queries: ["RWTH Aachen Hauptgebäude", "RWTH Aachen University"] },
  { slug: "heidelberg-university", queries: ["Heidelberg University building", "Ruprecht-Karls-Universität"] },
];

const OK_LICENSE = /^(cc0|cc by|cc by-sa|public domain|pd)/i;
const NOT_OK_LICENSE = /\b(nc|nd)\b/i;

const refresh = process.argv.includes("--refresh");

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function stripHtml(value = "") {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: "json", origin: "*", ...params })}`;
  const response = await fetch(url, {
    headers: { "User-Agent": "Uniroad/0.1 (phase-1 sample data; contact: project owner)" },
  });
  if (!response.ok) throw new Error(`Commons API ${response.status}`);
  return response.json();
}

async function searchFiles(query, limit = 8) {
  const data = await api({
    action: "query",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: String(limit),
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: String(THUMB_WIDTH),
  });

  return Object.values(data.query?.pages ?? {});
}

function creditFrom(page) {
  const info = page.imageinfo?.[0];
  if (!info) return null;

  const meta = info.extmetadata ?? {};
  const license = stripHtml(meta.LicenseShortName?.value ?? "");
  const author = stripHtml(meta.Artist?.value ?? "") || "Unknown (see the file page)";
  const licenseUrl = meta.LicenseUrl?.value || info.descriptionurl;

  if (!license) return null;
  if (NOT_OK_LICENSE.test(license)) return null;
  if (!OK_LICENSE.test(license)) return null;
  if (!info.thumburl || !info.descriptionurl) return null;
  if ((info.width ?? 0) < 800) return null;

  return {
    title: page.title,
    author,
    license,
    licenseUrl,
    filePage: info.descriptionurl,
    thumbUrl: info.thumburl,
    width: info.thumbwidth ?? info.width,
    height: info.thumbheight ?? info.height,
  };
}

async function download(url, file) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Uniroad/0.1 (phase-1 sample data; contact: project owner)" },
  });
  if (!response.ok) throw new Error(`download ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(file, buffer);
  return buffer.length;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  let existing = [];
  if (await exists(CREDITS_FILE)) {
    const previous = await readFile(CREDITS_FILE, "utf8");
    // Anchored on the assignment: a bare /\[[\s\S]*\]/ starts at the `[]` of the type
    // declaration and swallows the whole file, so the parse always failed and every run
    // re-fetched. The pipeline (pipeline/commons.py) owns the same array, so the anchor matters.
    const match = previous.match(/export const commonsPhotos: CommonsPhoto\[\] = (\[[\s\S]*?\]);\s*$/);
    if (match) {
      try {
        existing = JSON.parse(match[1]);
      } catch {
        existing = [];
      }
    }
  }
  const keep = refresh ? [] : existing;

  const photos = [...keep];

  for (const target of WANTED) {
    const already = photos.filter((photo) => photo.slug === target.slug);
    const needed = Math.max(0, 2 - already.length);
    if (needed === 0) {
      console.log(`✓ ${target.slug}: 2 photos already recorded`);
      continue;
    }

    const found = [];
    for (const query of target.queries) {
      if (found.length >= needed) break;
      let pages = [];
      try {
        pages = await searchFiles(query);
      } catch (error) {
        console.warn(`! search failed for "${query}": ${error.message}`);
        continue;
      }
      for (const page of pages) {
        if (found.length >= needed) break;
        const credit = creditFrom(page);
        if (!credit) continue;
        if (photos.some((photo) => photo.filePage === credit.filePage)) continue;
        if (found.some((candidate) => candidate.filePage === credit.filePage)) continue;
        found.push(credit);
      }
    }

    if (found.length < needed) {
      console.warn(`! ${target.slug}: only found ${found.length} of ${needed} usable photos`);
    }

    for (const credit of found) {
      const index = photos.filter((photo) => photo.slug === target.slug).length + 1;
      const file = `${target.slug}-${index}.jpg`;
      const absolute = path.join(OUT_DIR, file);

      if (!(await exists(absolute))) {
        const bytes = await download(credit.thumbUrl, absolute);
        console.log(`↓ ${file} (${Math.round(bytes / 1024)} KB) — ${credit.license}, ${credit.author}`);
      } else {
        console.log(`• ${file} already on disk`);
      }

      photos.push({
        slug: target.slug,
        file,
        url: `/images/universities/${file}`,
        author: credit.author,
        license: credit.license,
        licenseUrl: credit.licenseUrl,
        filePage: credit.filePage,
        width: credit.width,
        height: credit.height,
        phase: 1,
      });
    }
  }

  photos.sort((a, b) => a.file.localeCompare(b.file));

  // Kept byte-compatible with what the pipeline splices into (pipeline/commons.py) so a
  // regeneration does not drop the `phase` field the type now requires.
  const body = `/**
 * Wikimedia Commons photos used by Uniroad, with the credit the licence requires.
 *
 * GENERATED — do not edit by hand. Author, licence and the file page come from the Commons
 * API, never from memory, because the licence requires them to travel with the image. The
 * \`phase\` field says which collector chose the file: phase 1 was
 * [\`fetch-commons-photos.mjs\`](../../../scripts/fetch-commons-photos.mjs), phase 2 is the
 * pipeline's licence-gated collector (\`python3 -m pipeline.run --stage photos\`). The seed and
 * the importer both refuse to use a photo that is on disk without a credit here.
 */
export type CommonsPhoto = {
  slug: string;
  file: string;
  url: string;
  author: string;
  license: string;
  licenseUrl: string;
  filePage: string;
  width: number;
  height: number;
  /** 1 = the hand-run phase-1 search; 2 = the pipeline's licence-gated collector. */
  phase: 1 | 2;
};

export const commonsPhotos: CommonsPhoto[] = ${JSON.stringify(photos, null, 2)};
`;

  await writeFile(CREDITS_FILE, body);
  console.log(`\nwrote ${CREDITS_FILE} with ${photos.length} photos`);
}

await main();
