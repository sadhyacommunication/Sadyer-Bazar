#!/usr/bin/env node
/**
 * scripts/finalize-static-i18n.mjs
 *
 * Runs immediately after `next build` (static export to `./out`).
 * 1. Rewrites `<html lang="en"` -> `<html lang="bn"` in every exported HTML
 *    document under `./out/bn/**` so crawlers and browsers receive accurate
 *    Bangla document language metadata in raw static HTML.
 * 2. Verifies that both `./out/en` and `./out/bn` static trees exist and are
 *    properly tagged.
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "out");
const EN_DIR = path.join(OUT_DIR, "en");
const BN_DIR = path.join(OUT_DIR, "bn");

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

if (!fs.existsSync(OUT_DIR)) {
  console.log("[finalize-static-i18n] out/ directory not found — skipping.");
  process.exit(0);
}

const enHtmlFiles = walkHtmlFiles(EN_DIR);
const bnHtmlFiles = walkHtmlFiles(BN_DIR);

if (enHtmlFiles.length === 0 || bnHtmlFiles.length === 0) {
  console.error(
    `❌ [finalize-static-i18n] Expected exported HTML in both out/en (${enHtmlFiles.length}) and out/bn (${bnHtmlFiles.length}).`
  );
  process.exit(1);
}

let patchedCount = 0;
for (const file of bnHtmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const updated = html.replace(/<html\b([^>]*?)\blang="en"/i, '<html$1lang="bn"');
  if (updated !== html) {
    fs.writeFileSync(file, updated, "utf8");
    patchedCount++;
  }
  if (!/<html\b[^>]*\blang="bn"/i.test(updated)) {
    console.error(`❌ [finalize-static-i18n] Failed to set lang="bn" on ${path.relative(process.cwd(), file)}`);
    process.exit(1);
  }
}

for (const file of enHtmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  if (!/<html\b[^>]*\blang="en"/i.test(html)) {
    console.error(`❌ [finalize-static-i18n] Missing lang="en" on ${path.relative(process.cwd(), file)}`);
    process.exit(1);
  }
}

console.log(
  `✅ [finalize-static-i18n] Verified ${enHtmlFiles.length} EN pages (lang="en") and finalized ${bnHtmlFiles.length} BN pages (lang="bn", patched ${patchedCount}).`
);
