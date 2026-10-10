#!/usr/bin/env node
/**
 * Exports the Uniroad Figma design into files we can read offline.
 *
 *   docs/design/figma/file.json       the page/frame tree (names, sizes, text, colors)
 *   docs/design/figma/image-urls.json the PNG URLs Figma rendered for each frame
 *   docs/design/screenshots/*.png     the frames themselves
 *
 * Figma's free plan has a very low monthly request limit, so the two REST calls
 * (tree + image render) are cached on disk and never repeated unless you ask:
 *
 *   node scripts/export-figma.mjs                 # export everything that is missing
 *   node scripts/export-figma.mjs --list          # just show the frames (no API call)
 *   node scripts/export-figma.mjs --only "Home"   # only frames whose name matches
 *   node scripts/export-figma.mjs --refresh-tree  # re-fetch the tree AND the URLs
 *   node scripts/export-figma.mjs --urls-only     # fetch/cache the URLs, download nothing
 *   node scripts/export-figma.mjs --scale 1       # smaller PNGs (default 2)
 *
 * Reads FIGMA_ACCESS_TOKEN and FIGMA_FILE_KEY from .env — the token is never printed.
 */
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const FIGMA_DIR = path.join(ROOT, "docs", "design", "figma");
const TREE_FILE = path.join(FIGMA_DIR, "file.json");
const URLS_FILE = path.join(FIGMA_DIR, "image-urls.json");
const SHOT_DIR = path.join(ROOT, "docs", "design", "screenshots");
const DEEP_FILE = path.join(FIGMA_DIR, "nodes-deep.json");
const DEEP_DEPTH = 8;
const API = "https://api.figma.com/v1";

const flags = new Set(process.argv.slice(2).filter((arg) => !arg.startsWith("--only")));
const onlyArg = process.argv.find((arg) => arg.startsWith("--only"));
const only = onlyArg ? new RegExp(onlyArg.split("=")[1] ?? process.argv[process.argv.indexOf(onlyArg) + 1] ?? "", "i") : null;
const scaleArg = process.argv.find((arg) => arg.startsWith("--scale"));
const SCALE = Number(scaleArg?.split("=")[1] ?? 2);
const TREE_DEPTH = 4;

async function loadEnv() {
  const raw = await readFile(path.join(ROOT, ".env"), "utf8");
  const env = {};
  for (const line of raw.split("\n")) {
    const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = await loadEnv();
if (!env.FIGMA_ACCESS_TOKEN || !env.FIGMA_FILE_KEY) {
  console.error("✖ Missing FIGMA_ACCESS_TOKEN or FIGMA_FILE_KEY in .env");
  process.exit(1);
}

async function figma(pathname, params = {}) {
  const url = new URL(`${API}${pathname}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: { "X-Figma-Token": env.FIGMA_ACCESS_TOKEN } });
  if (!response.ok) {
    console.error(`✖ Figma API ${response.status} on ${url.pathname}`);
    console.error(`  ${(await response.text()).slice(0, 500)}`);
    process.exit(1);
  }
  return response.json();
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

/** The Figma image CDN is occasionally unreachable, so one file failing must not
 *  kill the whole export — retry a few times, then move on and report it. */
async function downloadWithRetry(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        console.log(`  ↻ retry ${attempt + 1}/${attempts} (${error.code ?? error.message})`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 5_000));
      }
    }
  }
  throw lastError;
}

function slugify(value) {
  return (
    value
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60) || "frame"
  );
}

/** Collects every top-level frame with its list index, which fixes the file name. */
function collectFrames(tree) {
  const pages = (tree.document?.children ?? []).filter((node) => node.type === "CANVAS");
  return pages.flatMap((page) =>
    (page.children ?? []).map((node) => ({
      page: page.name,
      node,
      name: `${page.name}/${node.name}`,
    })),
  );
}

// ----------------------------------------------------------------- the tree
let tree = flags.has("--refresh-tree") ? null : await readJson(TREE_FILE);
if (!tree) {
  console.log("→ fetching design tree from Figma (1 API call)");
  tree = await figma(`/files/${env.FIGMA_FILE_KEY}`, { depth: String(TREE_DEPTH) });
  await mkdir(FIGMA_DIR, { recursive: true });
  await writeFile(TREE_FILE, JSON.stringify(tree, null, 2));
} else {
  console.log("· using cached docs/design/figma/file.json");
}

const frames = collectFrames(tree);
console.log(`  file: ${tree.name} · ${frames.length} frames\n`);

if (flags.has("--list")) {
  for (const [index, frame] of frames.entries()) {
    const box = frame.node.absoluteBoundingBox ?? {};
    const size = box.width && box.height ? `${Math.round(box.width)}×${Math.round(box.height)}` : "?";
    console.log(`  ${String(index + 1).padStart(2, "0")}  ${frame.name.padEnd(45)} ${size}`);
  }
  process.exit(0);
}

// ------------------------------------------- deep subtrees (exact design data)
if (flags.has("--deep")) {
  console.log(`→ fetching full layer data for ${frames.length} frames @depth ${DEEP_DEPTH} (1 API call)`);
  const started = Date.now();
  const nodes = await figma(`/files/${env.FIGMA_FILE_KEY}/nodes`, {
    ids: frames.map((frame) => frame.node.id).join(","),
    depth: String(DEEP_DEPTH),
  });
  await mkdir(FIGMA_DIR, { recursive: true });
  await writeFile(DEEP_FILE, JSON.stringify(nodes));
  console.log(`  saved docs/design/figma/nodes-deep.json (${(JSON.stringify(nodes).length / 1024 / 1024).toFixed(1)} MB) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log("  now run: node scripts/figma-tokens.mjs");
  process.exit(0);
}

// --------------------------------------------------------------- the PNGs
let urls = flags.has("--refresh-tree") ? null : await readJson(URLS_FILE);
if (!urls) {
  console.log(`→ asking Figma to render ${frames.length} frames @${SCALE}x (1 API call)`);
  const started = Date.now();
  urls = await figma(`/images/${env.FIGMA_FILE_KEY}`, {
    ids: frames.map((frame) => frame.node.id).join(","),
    format: "png",
    scale: String(SCALE),
  });
  await mkdir(FIGMA_DIR, { recursive: true });
  await writeFile(URLS_FILE, JSON.stringify(urls, null, 2));
  console.log(`  rendered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
} else {
  console.log("· using cached docs/design/figma/image-urls.json");
}

if (flags.has("--urls-only")) {
  console.log("✔ URL cache ready, nothing downloaded");
  process.exit(0);
}

await mkdir(SHOT_DIR, { recursive: true });

const selected = frames
  .map((frame, index) => ({ ...frame, index }))
  .filter((frame) => !only || only.test(frame.name));

let downloaded = 0;
let skipped = 0;
const failed = [];

for (const frame of selected) {
  const label = `${String(frame.index + 1).padStart(2, "0")}-${slugify(frame.node.name)}`;
  const file = path.join(SHOT_DIR, `${label}.png`);
  if (await exists(file)) {
    skipped += 1;
    continue;
  }
  const url = urls.images?.[frame.node.id];
  if (!url) {
    failed.push(`${label} (no render)`);
    continue;
  }
  const started = Date.now();
  try {
    const bytes = await downloadWithRetry(url);
    await writeFile(file, bytes);
    downloaded += 1;
    console.log(
      `  ✓ ${label}.png  ${(bytes.length / 1024 / 1024).toFixed(2)} MB  ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
  } catch (error) {
    failed.push(`${label} (${error.code ?? error.message})`);
    console.log(`  ✖ ${label}: ${error.code ?? error.message}`);
  }
}

console.log(`\n✔ downloaded ${downloaded}, already present ${skipped}, failed ${failed.length}`);
for (const item of failed.slice(0, 10)) console.log(`  ! ${item}`);
console.log(`  screenshots → docs/design/screenshots/`);
