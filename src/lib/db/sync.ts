import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { eq, inArray } from "drizzle-orm";
import type { AdminSyncResponse } from "@/lib/schemas";
import { getDb } from "./index";
import {
  admissionRequirements,
  programDeadlines,
  programs,
  sources,
  universities,
  universityCosts,
} from "./schema";

const DEFAULT_MAX_PAGES = 15;
const FETCH_TIMEOUT_MS = 10_000;
const SKIP_TAG_BLOCKS = /<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi;
const ALL_TAGS = /<[^>]+>/g;
const TITLE_TAG = /<title[^>]*>([\s\S]*?)<\/title>/i;

const LANGUAGE_HINTS: Array<[string, RegExp]> = [
  ["de", /\b(?:und|der|die|das|studium|studierende|bewerbung|für)\b/gi],
  ["nl", /\b(?:van|het|een|voor|studenten|opleiding|onderwijs)\b/gi],
  ["fr", /\b(?:les|des|pour|avec|étudiants|dans|formation|université)\b/gi],
  ["it", /\b(?:degli|delle|per|studenti|corso|laurea|università)\b/gi],
  ["en", /\b(?:the|and|for|with|students|university|tuition|admission)\b/gi],
];

/** Rejects loopback, link-local, RFC1918 and non-HTTP(S) URLs before issuing any outbound fetch. */
export function isSafePublicUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host === "::1" || host === "[::1]") {
    return false;
  }
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return false;
  const match172 = /^172\.(\d+)\./.exec(host);
  if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) return false;
  return true;
}

export function extractHtmlTextAndTitle(html: string): { title: string; text: string } {
  const titleMatch = TITLE_TAG.exec(html);
  const title = (titleMatch?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 290);
  const cleaned = html
    .replace(/\0/g, "")
    .replace(SKIP_TAG_BLOCKS, " ")
    .replace(/<(p|div|li|tr|br|h[1-6]|section|article)\b[^>]*>/gi, "\n")
    .replace(ALL_TAGS, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return { title, text: cleaned };
}

function detectPageLanguage(url: string, text: string): string {
  const lowerUrl = url.toLowerCase();
  for (const [code, segment] of [
    ["en", "/en/"],
    ["de", "/de/"],
    ["nl", "/nl/"],
    ["fr", "/fr/"],
    ["it", "/it/"],
  ] as const) {
    if (lowerUrl.includes(segment)) return code;
  }
  let bestCode = "en";
  let bestHits = 0;
  const sample = text.slice(0, 6000);
  for (const [code, regex] of LANGUAGE_HINTS) {
    const hits = sample.match(regex)?.length ?? 0;
    if (hits > bestHits) {
      bestHits = hits;
      bestCode = code;
    }
  }
  return bestCode;
}

function sha256(text: string): string {
  return createHash("sha256").update(text.replace(/\s+/g, " ").trim(), "utf8").digest("hex");
}

function isSameUniversityHost(candidateUrl: string, siteUrl: string): boolean {
  try {
    const a = new URL(candidateUrl).hostname.toLowerCase().replace(/^www\./, "");
    const b = new URL(siteUrl).hostname.toLowerCase().replace(/^www\./, "");
    const rootB = b.split(".").slice(-2).join(".");
    return a === b || a.endsWith(`.${rootB}`) || b.endsWith(`.${a.split(".").slice(-2).join(".")}`);
  } catch {
    return false;
  }
}

async function gatherUrlsForUniversity(
  universityId: string,
  nameEn: string,
  websiteUrl: string,
  maxPages: number,
): Promise<string[]> {
  const db = getDb();
  const [costRows, admRows, dlRows, progRows, existingSourceRows] = await Promise.all([
    db.select({ url: universityCosts.sourceUrl }).from(universityCosts).where(eq(universityCosts.universityId, universityId)),
    db.select({ url: admissionRequirements.sourceUrl }).from(admissionRequirements).where(eq(admissionRequirements.universityId, universityId)),
    db.select({ url: programDeadlines.sourceUrl }).from(programDeadlines).where(eq(programDeadlines.universityId, universityId)),
    db.select({ officialUrl: programs.officialUrl, sourceUrl: programs.sourceUrl }).from(programs).where(eq(programs.universityId, universityId)),
    db.select({ url: sources.url }).from(sources).where(eq(sources.publisher, nameEn)),
  ]);

  const ordered: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string | null | undefined, requireSameHost = false) => {
    if (!candidate) return;
    const trimmed = candidate.trim();
    if (!isSafePublicUrl(trimmed) || seen.has(trimmed)) return;
    if (requireSameHost && !isSameUniversityHost(trimmed, websiteUrl)) return;
    seen.add(trimmed);
    ordered.push(trimmed);
  };

  add(websiteUrl);
  for (const row of existingSourceRows) add(row.url);
  for (const row of costRows) add(row.url, true);
  for (const row of admRows) add(row.url, true);
  for (const row of dlRows) add(row.url, true);
  for (const row of progRows) {
    add(row.officialUrl, true);
    add(row.sourceUrl, true);
  }
  return ordered.slice(0, maxPages);
}

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

let cachedSystemCa: string[] | null = null;
function getCombinedCaCertificates(): string[] {
  if (cachedSystemCa) return cachedSystemCa;
  const certs = new Set<string>(tls.rootCertificates);
  const getCerts = (tls as unknown as { getCACertificates?: (type: string) => string[] }).getCACertificates;
  if (typeof getCerts === "function") {
    try {
      for (const cert of getCerts("system")) certs.add(cert);
    } catch {
      // ignore if unsupported
    }
  }
  if (existsSync("/etc/ssl/certs/ca-certificates.crt")) {
    try {
      certs.add(readFileSync("/etc/ssl/certs/ca-certificates.crt", "utf8"));
    } catch {
      // ignore unreadable bundle
    }
  }
  cachedSystemCa = [...certs];
  return cachedSystemCa;
}

function fetchViaNodeHttp(url: string, redirectsLeft = 5): Promise<{ ok: boolean; contentType: string; html: string }> {
  return new Promise((resolve, reject) => {
    if (!isSafePublicUrl(url)) {
      reject(new Error("Unsafe redirect URL"));
      return;
    }
    const parsed = new URL(url);
    const mod = parsed.protocol === "https:" ? https : http;
    const req = mod.request(
      parsed,
      {
        method: "GET",
        headers: FETCH_HEADERS,
        timeout: FETCH_TIMEOUT_MS,
        ...(parsed.protocol === "https:" ? { ca: getCombinedCaCertificates() } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, parsed).toString();
            resolve(fetchViaNodeHttp(nextUrl, redirectsLeft - 1));
          } catch (err) {
            reject(err);
          }
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const raw = Buffer.concat(chunks);
          const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
          let decoded = raw;
          try {
            if (enc.includes("gzip")) decoded = gunzipSync(raw);
            else if (enc.includes("br")) decoded = brotliDecompressSync(raw);
            else if (enc.includes("deflate")) decoded = inflateSync(raw);
          } catch {
            decoded = raw;
          }
          resolve({
            ok: status >= 200 && status < 300,
            contentType: String(res.headers["content-type"] ?? "").toLowerCase(),
            html: decoded.toString("utf8"),
          });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Request timed out")));
    req.on("error", reject);
    req.end();
  });
}

async function fetchHtmlPage(targetUrl: string): Promise<{ ok: boolean; contentType: string; html: string } | null> {
  try {
    const response = await fetch(targetUrl, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "follow",
    });
    if (!response.ok) return null;
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (contentType && !contentType.includes("html") && !contentType.includes("xml")) return null;
    return { ok: true, contentType, html: await response.text() };
  } catch {
    try {
      const res = await fetchViaNodeHttp(targetUrl);
      if (!res.ok) return null;
      if (res.contentType && !res.contentType.includes("html") && !res.contentType.includes("xml")) return null;
      return res;
    } catch {
      return null;
    }
  }
}

/**
 * Fetches official pages of one university from its stored URLs and updates `sources`.
 *
 * Updates `contentHash`, `textContent`, `fetchedAt`, and `isActive = true` when a page changes
 * or is added so `npm run db:embed` can re-index only updated chunks. Returns `null` if unknown slug.
 */
export async function syncUniversitySources(
  slug: string,
  options: { maxPages?: number } = {},
): Promise<AdminSyncResponse | null> {
  const db = getDb();
  const [university] = await db
    .select({
      id: universities.id,
      nameEn: universities.nameEn,
      websiteUrl: universities.websiteUrl,
    })
    .from(universities)
    .where(eq(universities.slug, slug))
    .limit(1);

  if (!university) return null;

  const urls = await gatherUrlsForUniversity(
    university.id,
    university.nameEn,
    university.websiteUrl,
    options.maxPages ?? DEFAULT_MAX_PAGES,
  );

  const existing =
    urls.length > 0
      ? await db
          .select({ url: sources.url, contentHash: sources.contentHash })
          .from(sources)
          .where(inArray(sources.url, urls))
      : [];
  const hashByUrl = new Map(existing.map((row) => [row.url, row.contentHash]));

  let updatedPages = 0;
  let unchangedPages = 0;
  let failedPages = 0;
  const now = new Date();

  for (const targetUrl of urls) {
    const page = await fetchHtmlPage(targetUrl);
    if (!page) {
      failedPages += 1;
      continue;
    }

    const { title, text } = extractHtmlTextAndTitle(page.html);
    if (text.length < 80) {
      failedPages += 1;
      continue;
    }

    const hash = sha256(text);
    const previousHash = hashByUrl.get(targetUrl);
    if (previousHash === hash) {
      await db
        .update(sources)
        .set({ fetchedAt: now, isActive: true })
        .where(eq(sources.url, targetUrl));
      unchangedPages += 1;
    } else {
      await db
        .insert(sources)
        .values({
          url: targetUrl,
          title: title || university.nameEn,
          publisher: university.nameEn,
          docType: "official_page",
          language: detectPageLanguage(targetUrl, text),
          textContent: text,
          contentHash: hash,
          fetchedAt: now,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: sources.url,
          set: {
            title: title || university.nameEn,
            publisher: university.nameEn,
            language: detectPageLanguage(targetUrl, text),
            textContent: text,
            contentHash: hash,
            fetchedAt: now,
            isActive: true,
          },
        });
      updatedPages += 1;
    }
  }

  return {
    checkedPages: urls.length,
    updatedPages,
    unchangedPages,
    failedPages,
    syncedAt: now.toISOString(),
  };
}
