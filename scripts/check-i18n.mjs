#!/usr/bin/env node
/**
 * scripts/check-i18n.mjs
 *
 * Automated static-export bilingual verification gate for Sadhyer Bazar.
 * Runs after `next build && node scripts/finalize-static-i18n.mjs` and enforces:
 *   1. Exact HTML route parity between `./out/en/**` and `./out/bn/**`.
 *   2. Accurate `<html lang="en">` / `<html lang="bn">` tags on every exported page.
 *   3. Presence of `hreflang="en"`, `hreflang="bn"`, and `hreflang="x-default"` link tags.
 *   4. Zero leaked Bangla script (excluding currency symbol `৳` U+09F3 and the
 *      LanguageSwitcher's `বাংলা` toggle label) in `/en/**` metadata & visible body HTML.
 *   5. Genuine Bangla content present in `/bn/**` titles & visible body HTML.
 *   6. Bilingual `sitemap.xml` and `robots.txt` checkout disallow entries.
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "out");
const EN_DIR = path.join(OUT_DIR, "en");
const BN_DIR = path.join(OUT_DIR, "bn");

// All Unicode Bengali block characters EXCEPT `৳` (U+09F3, Taka currency sign used in both EN & BN)
const BANGLA_SCRIPT_RE = /[\u0980-\u09F2\u09F4-\u09FF]/;
const BANGLA_SCRIPT_GLOBAL_RE = /[\u0980-\u09F2\u09F4-\u09FF]/g;

function walkHtmlFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkHtmlFiles(full));
    } else if (/\.html$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function extractBodyText(html) {
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const rawBody = bodyMatch ? bodyMatch[1] : html;
  return rawBody
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#x27;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function stripAllowedEnBanglaTokens(text) {
  // The LanguageSwitcher intentionally displays "বাংলা" on English pages so
  // users can switch to Bangla.
  return text.replace(/বাংলা/g, " ");
}

function extractTitle(html) {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : "";
}

function extractMetaDescription(html) {
  const m = html.match(
    /<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i
  );
  if (m) return m[1];
  const mRev = html.match(
    /<meta\b[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i
  );
  return mRev ? mRev[1] : "";
}

if (!fs.existsSync(OUT_DIR)) {
  console.error("❌ [check-i18n] ./out directory not found. Run `next build` first.");
  process.exit(1);
}

const errors = [];

const enFiles = walkHtmlFiles(EN_DIR);
const bnFiles = walkHtmlFiles(BN_DIR);

const enRel = new Set(enFiles.map((f) => path.relative(EN_DIR, f).replace(/\\/g, "/")));
const bnRel = new Set(bnFiles.map((f) => path.relative(BN_DIR, f).replace(/\\/g, "/")));

if (enRel.size === 0 || bnRel.size === 0) {
  errors.push(`Missing static locale exports: en=${enRel.size}, bn=${bnRel.size}`);
}

for (const rel of enRel) {
  if (!bnRel.has(rel)) {
    errors.push(`Route parity mismatch: out/en/${rel} exists but out/bn/${rel} is missing`);
  }
}
for (const rel of bnRel) {
  if (!enRel.has(rel)) {
    errors.push(`Route parity mismatch: out/bn/${rel} exists but out/en/${rel} is missing`);
  }
}

for (const file of enFiles) {
  const rel = path.relative(OUT_DIR, file).replace(/\\/g, "/");
  const html = fs.readFileSync(file, "utf8");

  if (!/<html\b[^>]*\blang=["']en["']/i.test(html)) {
    errors.push(`${rel}: missing <html lang="en">`);
  }
  for (const hreflang of ["en", "bn", "x-default"]) {
    const re = new RegExp(`hreflang=["']${hreflang}["']`, "i");
    if (!re.test(html)) {
      errors.push(`${rel}: missing hreflang="${hreflang}" alternate link`);
    }
  }

  const title = extractTitle(html);
  if (!title) {
    errors.push(`${rel}: empty <title>`);
  } else if (BANGLA_SCRIPT_RE.test(title)) {
    errors.push(`${rel}: leaked Bangla script in <title>: "${title}"`);
  }

  const desc = extractMetaDescription(html);
  if (desc && BANGLA_SCRIPT_RE.test(desc)) {
    errors.push(`${rel}: leaked Bangla script in meta description: "${desc.slice(0, 120)}"`);
  }

  const visibleText = stripAllowedEnBanglaTokens(extractBodyText(html));
  const leakMatch = visibleText.match(
    /(.{0,30}[\u0980-\u09F2\u09F4-\u09FF]+.{0,30})/
  );
  if (leakMatch) {
    errors.push(
      `${rel}: leaked Bangla script in visible EN HTML near: "${leakMatch[1].trim()}"`
    );
  }
}

for (const file of bnFiles) {
  const rel = path.relative(OUT_DIR, file).replace(/\\/g, "/");
  const html = fs.readFileSync(file, "utf8");

  if (!/<html\b[^>]*\blang=["']bn["']/i.test(html)) {
    errors.push(`${rel}: missing <html lang="bn">`);
  }
  for (const hreflang of ["en", "bn", "x-default"]) {
    const re = new RegExp(`hreflang=["']${hreflang}["']`, "i");
    if (!re.test(html)) {
      errors.push(`${rel}: missing hreflang="${hreflang}" alternate link`);
    }
  }

  const title = extractTitle(html);
  if (!title || !BANGLA_SCRIPT_RE.test(title)) {
    errors.push(`${rel}: expected Bangla text in <title>, got: "${title}"`);
  }

  const visibleText = extractBodyText(html);
  const bnCharCount = (visibleText.match(BANGLA_SCRIPT_GLOBAL_RE) || []).length;
  if (bnCharCount < 10) {
    errors.push(
      `${rel}: expected Bangla body content, found only ${bnCharCount} Bangla chars`
    );
  }
}

// Verify sitemap.xml and robots.txt
const sitemapPath = path.join(OUT_DIR, "sitemap.xml");
if (!fs.existsSync(sitemapPath)) {
  errors.push("out/sitemap.xml is missing");
} else {
  const sitemap = fs.readFileSync(sitemapPath, "utf8");
  if (!sitemap.includes("/en") || !sitemap.includes("/bn")) {
    errors.push("out/sitemap.xml must include both /en and /bn URLs");
  }
  if (!/hreflang=["']bn["']/i.test(sitemap) || !/hreflang=["']en["']/i.test(sitemap)) {
    errors.push("out/sitemap.xml must include hreflang alternates for en and bn");
  }
}

const robotsPath = path.join(OUT_DIR, "robots.txt");
if (!fs.existsSync(robotsPath)) {
  errors.push("out/robots.txt is missing");
} else {
  const robots = fs.readFileSync(robotsPath, "utf8");
  if (!robots.includes("/en/checkout") || !robots.includes("/bn/checkout")) {
    errors.push("out/robots.txt must disallow /en/checkout and /bn/checkout");
  }
}

if (errors.length > 0) {
  console.error(`❌ [check-i18n] Found ${errors.length} i18n audit failure(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `✅ [check-i18n] Passed all bilingual checks across ${enFiles.length} EN pages, ${bnFiles.length} BN pages, sitemap.xml, and robots.txt (zero Bangla leaks on /en).`
);
