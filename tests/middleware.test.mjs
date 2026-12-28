import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const { onRequest } = await import(new URL("../functions/api/_middleware.ts", import.meta.url).href);
const { loadConfig, requirePaymentMode, ConfigError } = await import(new URL("../functions/_lib/env.ts", import.meta.url).href);

let pass = 0, fail = 0;
const t = async (name, fn) => {
  try { await fn(); pass++; console.log("PASS ", name); }
  catch (e) { fail++; console.log("FAIL ", name, "->", e.message); }
};

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role) => `${b64({ alg: "HS256" })}.${b64({ role })}.sig`;
const baseEnv = () => ({
  APP_ENV: "production", PAYMENT_MODE: "live",
  NEXT_PUBLIC_SITE_URL: "https://sadhyerbazar.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: jwt("service_role"),
  IP_HASH_SALT: "0123456789abcdef0123",
});

let limiter = () => ({ allowed: true, retryAfter: 0 });
globalThis.fetch = async (url) => {
  if (String(url).includes("/rpc/rate_limit_hit")) {
    const r = limiter();
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }
  throw new Error("unexpected fetch " + url);
};

const call = (env, req, next = async () => new Response("ok")) =>
  onRequest({ request: req, env, params: {}, data: {}, waitUntil() {}, next });
const post = (path, headers = {}, body = "{}") =>
  new Request("https://sadhyerbazar.com" + path, { method: "POST", body, headers: { "content-length": String(body.length), ...headers } });
const goodHeaders = { Origin: "https://sadhyerbazar.com", "content-type": "application/json" };

await t("legacy webhook is hard-disabled (410) -> closes C1 at the edge", async () => {
  const r = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/payment/webhook", { method: "POST" }));
  assert.equal(r.status, 410);
});
await t("legacy bkash/init, nagad/init, sslcommerz/* -> 410", async () => {
  for (const p of ["/api/payment/bkash/init", "/api/payment/nagad/init", "/api/payment/sslcommerz/success", "/api/payment/verify", "/api/payment/bkash/query", "/api/payment/nagad/verify"]) {
    assert.equal((await call(baseEnv(), new Request("https://sadhyerbazar.com" + p))).status, 410, p);
  }
});
await t("PUT/DELETE rejected (405)", async () => {
  assert.equal((await call(baseEnv(), new Request("https://sadhyerbazar.com/api/x", { method: "DELETE" }))).status, 405);
});
await t("CORS preflight: allowed origin 204 w/ exact ACAO, evil origin 403", async () => {
  const ok = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/orders/create", { method: "OPTIONS", headers: { Origin: "https://sadhyerbazar.com" } }));
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://sadhyerbazar.com");
  const bad = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/orders/create", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }));
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get("access-control-allow-origin"), null);
});
await t("CSRF: POST with evil Origin -> 403", async () => {
  const r = await call(baseEnv(), post("/api/orders/create", { ...goodHeaders, Origin: "https://evil.example" }));
  assert.equal(r.status, 403);
});
await t("CSRF: POST with no Origin and no Sec-Fetch-Site -> 403 (server-to-server forgery)", async () => {
  const r = await call(baseEnv(), post("/api/orders/create", { "content-type": "application/json" }));
  assert.equal(r.status, 403);
});
await t("same-origin browser fetch (Sec-Fetch-Site) without Origin is allowed", async () => {
  const r = await call(baseEnv(), post("/api/orders/create", { "content-type": "application/json", "sec-fetch-site": "same-origin" }));
  assert.equal(r.status, 200);
});
await t("POST must be application/json (415) and have Content-Length (411) and be <=32KB (413)", async () => {
  assert.equal((await call(baseEnv(), post("/api/orders/create", { ...goodHeaders, "content-type": "text/plain" }))).status, 415);
  const noLen = new Request("https://sadhyerbazar.com/api/orders/create", { method: "POST", body: "{}", headers: goodHeaders });
  assert.equal((await call(baseEnv(), noLen)).status, 411);
  assert.equal((await call(baseEnv(), post("/api/orders/create", goodHeaders, "x".repeat(40_000)))).status, 413);
});
await t("rate limit exceeded -> 429 + Retry-After", async () => {
  limiter = () => ({ allowed: false, retryAfter: 42 });
  const r = await call(baseEnv(), post("/api/orders/create", goodHeaders));
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "42");
  limiter = () => ({ allowed: true, retryAfter: 0 });
});
await t("limiter DOWN: abuse-sensitive route fails CLOSED (503), non-critical route (quote) fails OPEN", async () => {
  limiter = () => new Error("db down");
  assert.equal((await call(baseEnv(), post("/api/orders/create", goodHeaders))).status, 503);
  const cb = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/orders/quote"));
  assert.equal(cb.status, 200);
  limiter = () => ({ allowed: true, retryAfter: 0 });
});
await t("handler redirect (immutable headers) + handler's own 'ACAO:*' are normalised", async () => {
  const r = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/ping"),
    async () => { const x = Response.redirect("https://sadhyerbazar.com/track-order", 302); return x; });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const w = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/ping", { headers: { Origin: "https://evil.example" } }),
    async () => new Response("x", { headers: { "Access-Control-Allow-Origin": "*" } }));
  assert.equal(w.headers.get("access-control-allow-origin"), null);
});
await t("unhandled handler error -> generic 500, no stack/message leak", async () => {
  const r = await call(baseEnv(), new Request("https://sadhyerbazar.com/api/ping"), async () => { throw new Error("SECRET internal detail"); });
  const body = await r.text();
  assert.equal(r.status, 500);
  assert.ok(!body.includes("SECRET"));
  assert.ok(r.headers.get("x-request-id"));
});
await t("anon/publishable key in SUPABASE_SERVICE_ROLE_KEY is rejected -> 503, no leak", async () => {
  const env = { ...baseEnv(), SUPABASE_SERVICE_ROLE_KEY: jwt("anon") };
  const r = await call(env, new Request("https://sadhyerbazar.com/api/ping"));
  const body = await r.text();
  assert.equal(r.status, 503);
  assert.ok(!/anon|service_role/.test(body));
  const env2 = { ...baseEnv(), SUPABASE_SERVICE_ROLE_KEY: "sb_publishable_abc" };
  assert.equal((await call(env2, new Request("https://sadhyerbazar.com/api/ping"))).status, 503);
});
await t("production without SITE_URL / weak salt / http site -> ConfigError (fail closed)", async () => {
  for (const patch of [{ NEXT_PUBLIC_SITE_URL: "" }, { IP_HASH_SALT: "short" }, { NEXT_PUBLIC_SITE_URL: "http://sadhyerbazar.com" }]) {
    assert.throws(() => loadConfig({ ...baseEnv(), ...patch }, "https://x.test/api"), ConfigError);
  }
});
await t("unset APP_ENV is treated as PRODUCTION; unknown APP_ENV rejected", async () => {
  const { APP_ENV, ...rest } = baseEnv();
  assert.equal(loadConfig(rest, "https://x.test/").isProduction, true);
  assert.throws(() => loadConfig({ ...baseEnv(), APP_ENV: "staging" }, "https://x.test/"), ConfigError);
});
await t("payment mode invariant: production=>live, non-production=>sandbox, unset=>error", async () => {
  assert.equal(requirePaymentMode(loadConfig(baseEnv(), "https://x.test/")), "live");
  assert.throws(() => requirePaymentMode(loadConfig({ ...baseEnv(), PAYMENT_MODE: "sandbox" }, "https://x.test/")), ConfigError);
  assert.throws(() => requirePaymentMode(loadConfig({ ...baseEnv(), PAYMENT_MODE: undefined }, "https://x.test/")), ConfigError);
  const dev = { ...baseEnv(), APP_ENV: "development", PAYMENT_MODE: "sandbox", NEXT_PUBLIC_SITE_URL: undefined };
  assert.equal(requirePaymentMode(loadConfig(dev, "http://localhost:8788/api")), "sandbox");
  assert.throws(() => requirePaymentMode(loadConfig({ ...dev, PAYMENT_MODE: "live" }, "http://localhost:8788/api")), ConfigError);
});
await t("preview derives callback origin from request; production never does", async () => {
  const prev = loadConfig({ ...baseEnv(), APP_ENV: "preview", PAYMENT_MODE: "sandbox", NEXT_PUBLIC_SITE_URL: undefined }, "https://abc.sadyer-bazar.pages.dev/api/x");
  assert.equal(prev.siteUrl, "https://abc.sadyer-bazar.pages.dev");
  assert.equal(loadConfig(baseEnv(), "https://evil.example/api/x").siteUrl, "https://sadhyerbazar.com");
});

const { default: worker } = await import(new URL("../functions/worker.ts", import.meta.url).href);
const mockAssets = {
  fetch: async (req) => new Response(`ASSET:${new URL(typeof req === "string" ? req : req.url).pathname}`, { status: 200 }),
};

await t("worker i18n routing: / redirects to /en by default, /bn with sb_locale=bn cookie", async () => {
  const r1 = await worker.fetch(new Request("https://sadhyerbazar.com/"), { ...baseEnv(), ASSETS: mockAssets });
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get("location"), "https://sadhyerbazar.com/en");

  const r2 = await worker.fetch(
    new Request("https://sadhyerbazar.com/", { headers: { Cookie: "foo=1; sb_locale=bn" } }),
    { ...baseEnv(), ASSETS: mockAssets }
  );
  assert.equal(r2.status, 302);
  assert.equal(r2.headers.get("location"), "https://sadhyerbazar.com/bn");
});

await t("worker i18n routing: legacy unprefixed paths redirect preserving query params; /en/*, /bn/*, /admin pass through to ASSETS", async () => {
  const r1 = await worker.fetch(
    new Request("https://sadhyerbazar.com/track-order?code=SB-2610-XYZ&payment=success"),
    { ...baseEnv(), ASSETS: mockAssets }
  );
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get("location"), "https://sadhyerbazar.com/en/track-order?code=SB-2610-XYZ&payment=success");

  const r2 = await worker.fetch(
    new Request("https://sadhyerbazar.com/product/jamuna-fish", { headers: { Cookie: "sb_locale=bn" } }),
    { ...baseEnv(), ASSETS: mockAssets }
  );
  assert.equal(r2.status, 302);
  assert.equal(r2.headers.get("location"), "https://sadhyerbazar.com/bn/product/jamuna-fish");

  const r3 = await worker.fetch(new Request("https://sadhyerbazar.com/en/shop"), { ...baseEnv(), ASSETS: mockAssets });
  assert.equal(r3.status, 200);
  assert.equal(await r3.text(), "ASSET:/en/shop");

  const r4 = await worker.fetch(new Request("https://sadhyerbazar.com/admin"), { ...baseEnv(), ASSETS: mockAssets });
  assert.equal(r4.status, 200);
  assert.equal(await r4.text(), "ASSET:/admin");
});

await t("worker Gate 1B routing: /sources/<slug> shell rewrite & dynamic /product/<slug> fallback", async () => {
  // Unprefixed /sources/<slug> redirects to locale prefix
  const rRedir = await worker.fetch(
    new Request("https://sadhyerbazar.com/sources/rahim-dairy-a1b2c3", { headers: { Cookie: "sb_locale=bn" } }),
    { ...baseEnv(), ASSETS: mockAssets }
  );
  assert.equal(rRedir.status, 302);
  assert.equal(rRedir.headers.get("location"), "https://sadhyerbazar.com/bn/sources/rahim-dairy-a1b2c3");

  // Prefixed /en/sources/<slug> serves static shell /en/sources (HTTP 200)
  const rSourceShell = await worker.fetch(
    new Request("https://sadhyerbazar.com/en/sources/rahim-dairy-a1b2c3"),
    { ...baseEnv(), ASSETS: mockAssets }
  );
  assert.equal(rSourceShell.status, 200);
  assert.equal(await rSourceShell.text(), "ASSET:/en/sources");

  // Dynamic /en/product/<new-slug> falls back to /en/product/view when static pre-rendered page is 404
  const dynamicAssets = {
    fetch: async (req) => {
      const p = new URL(typeof req === "string" ? req : req.url).pathname;
      if (p === "/en/product/seeded-ghee" || p === "/en/product/view") {
        return new Response(`ASSET:${p}`, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    },
  };
  const rSeeded = await worker.fetch(
    new Request("https://sadhyerbazar.com/en/product/seeded-ghee"),
    { ...baseEnv(), ASSETS: dynamicAssets }
  );
  assert.equal(rSeeded.status, 200);
  assert.equal(await rSeeded.text(), "ASSET:/en/product/seeded-ghee");

  const rNewSourceProd = await worker.fetch(
    new Request("https://sadhyerbazar.com/en/product/pabna-village-ghee-x9k2m1"),
    { ...baseEnv(), ASSETS: dynamicAssets }
  );
  assert.equal(rNewSourceProd.status, 200);
  assert.equal(await rNewSourceProd.text(), "ASSET:/en/product/view");
});

await t("hardening: HEAD /api/health returns 200 empty body; *.pages.dev/*.workers.dev rejected in prod; no X-Config-Error leak", async () => {
  const headRes = await worker.fetch(
    new Request("https://sadhyerbazar.com/api/health", { method: "HEAD" }),
    { ...baseEnv(), ASSETS: mockAssets }
  );
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), "");
  assert.ok(headRes.headers.get("strict-transport-security")?.includes("max-age="));
  assert.equal(headRes.headers.get("x-frame-options"), "DENY");

  // Evil pages.dev & workers.dev origins must be REJECTED (403) in production!
  for (const evilOrigin of ["https://attacker.pages.dev", "https://evil.workers.dev", "https://foo.sadyer-bazar.pages.dev"]) {
    const r = await call(
      baseEnv(),
      new Request("https://sadhyerbazar.com/api/orders/create", {
        method: "POST",
        headers: {
          Origin: evilOrigin,
          "Content-Type": "application/json",
          "Content-Length": "2",
        },
        body: "{}",
      })
    );
    assert.equal(r.status, 403, `Production must reject ${evilOrigin}`);
  }

  // Config error 503 must NOT emit X-Config-Error header
  const broken = await call(
    { ...baseEnv(), IP_HASH_SALT: "short" },
    new Request("https://sadhyerbazar.com/api/orders/quote", {
      method: "POST",
      headers: { Origin: "https://sadhyerbazar.com", "Content-Type": "application/json", "Content-Length": "2" },
      body: "{}",
    })
  );
  assert.equal(broken.status, 503);
  assert.equal(broken.headers.get("x-config-error"), null);
});

await t("hardening: worker injects CSP/HSTS/XFO on static & dynamic pages and returns true 404 + dynamic SEO", async () => {
  const origFetch = globalThis.fetch;
  try {
    const htmlShell = `<!doctype html><html><head><title>Default</title><meta name="description" content="Default desc"/><meta property="og:title" content="Default"/><meta property="og:description" content="Default desc"/><link rel="canonical" href="https://sadhyerbazar.com/en/product/view"/></head><body>ok</body></html>`;
    const seoAssets = {
      fetch: async (req) => {
        const p = new URL(typeof req === "string" ? req : req.url).pathname;
        if (p === "/en/product/view" || p === "/en/sources") {
          return new Response(htmlShell, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
        if (p === "/404.html") {
          return new Response("<html><title>404</title></html>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
        return new Response("Not Found", { status: 404 });
      },
    };

    // Case 1: Live published product -> 200 with rewritten SEO + hardened CSP/HSTS/XFO
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify([{
          title: "Bogura Fresh Ghee",
          short_description: "Pure village cow ghee",
          primary_image: "https://uqyjtlndgnvfqjcdwbop.supabase.co/storage/v1/object/public/site-media/ghee.jpg",
        }]),
        { status: 200 }
      );
    const foundRes = await worker.fetch(
      new Request("https://sadhyerbazar.com/en/product/bogura-fresh-ghee"),
      { ...baseEnv(), ASSETS: seoAssets }
    );
    assert.equal(foundRes.status, 200);
    assert.equal(foundRes.headers.get("x-frame-options"), "DENY");
    assert.ok(foundRes.headers.get("strict-transport-security")?.includes("preload"));
    const csp = foundRes.headers.get("content-security-policy") ?? "";
    assert.ok(csp.includes("frame-ancestors 'none'"));
    assert.ok(!csp.includes("unsafe-eval"), "Production CSP must not contain unsafe-eval");
    const foundHtml = await foundRes.text();
    assert.ok(foundHtml.includes("<title>Bogura Fresh Ghee | Sadhyer Bazar</title>"));
    assert.ok(foundHtml.includes('property="og:image"'));

    // Case 2: Non-existent product slug -> TRUE HTTP 404 (not soft-404 200!)
    globalThis.fetch = async () => new Response(JSON.stringify([]), { status: 200 });
    const missingRes = await worker.fetch(
      new Request("https://sadhyerbazar.com/en/product/does-not-exist-xyz"),
      { ...baseEnv(), ASSETS: seoAssets }
    );
    assert.equal(missingRes.status, 404);
    assert.equal(missingRes.headers.get("x-frame-options"), "DENY");

    // Case 3: Non-existent source profile slug -> TRUE HTTP 404
    const missingSrcRes = await worker.fetch(
      new Request("https://sadhyerbazar.com/en/sources/nonexistent-source"),
      { ...baseEnv(), ASSETS: seoAssets }
    );
    assert.equal(missingSrcRes.status, 404);
  } finally {
    globalThis.fetch = origFetch;
  }
});

await t("pwa: valid manifest, maskable icons, hardened sw.js, CSP worker/manifest directives, and edge pass-through", async () => {
  const publicDir = path.resolve(process.cwd(), "public");
  const manifestPath = path.join(publicDir, "manifest.webmanifest");
  const swPath = path.join(publicDir, "sw.js");
  const offlinePath = path.join(publicDir, "offline.html");
  const headersPath = path.join(publicDir, "_headers");

  assert.ok(fs.existsSync(manifestPath), "public/manifest.webmanifest must exist");
  assert.ok(fs.existsSync(swPath), "public/sw.js must exist");
  assert.ok(fs.existsSync(offlinePath), "public/offline.html must exist");

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.ok(String(manifest.start_url).startsWith("/"), "start_url must be within scope");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);
  const purposes = new Set(manifest.icons.map((i) => i.purpose));
  assert.ok(purposes.has("any") && purposes.has("maskable"), "Manifest must include both any and maskable icons");
  for (const icon of manifest.icons) {
    const iconFile = path.join(publicDir, icon.src.replace(/^\/+/, ""));
    assert.ok(fs.existsSync(iconFile), `Manifest icon missing: ${icon.src}`);
  }
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3);

  const swSource = fs.readFileSync(swPath, "utf8");
  for (const sensitive of ["/api", "/admin", "checkout", "login", "source", "track-order"]) {
    assert.ok(swSource.includes(sensitive), `sw.js must explicitly bypass ${sensitive}`);
  }
  assert.ok(swSource.includes('"/offline"'), "sw.js must precache canonical /offline (avoiding 307 /offline.html redirect)");
  assert.ok(swSource.includes("resp.redirected"), "sw.js must strip redirected flag before caching navigation fallbacks");
  assert.ok(swSource.includes("SKIP_WAITING"), "sw.js must support controlled update activation");

  const headersText = fs.readFileSync(headersPath, "utf8");
  assert.ok(headersText.includes("worker-src 'self'"), "_headers CSP must allow worker-src 'self'");
  assert.ok(headersText.includes("manifest-src 'self'"), "_headers CSP must allow manifest-src 'self'");
  assert.ok(headersText.includes("/sw.js") && headersText.includes("no-cache"), "_headers must disable HTTP caching for /sw.js");

  const { DOCUMENT_CSP } = await import(new URL("../functions/_lib/securityHeaders.ts", import.meta.url).href);
  assert.ok(DOCUMENT_CSP.includes("worker-src 'self'"), "DOCUMENT_CSP must allow worker-src 'self'");
  assert.ok(DOCUMENT_CSP.includes("manifest-src 'self'"), "DOCUMENT_CSP must allow manifest-src 'self'");

  // Edge routing: /?source=pwa preserves query param to /en?source=pwa or /bn?source=pwa
  const pwaAssets = {
    fetch: async (req) => new Response("asset:" + new URL(typeof req === "string" ? req : req.url).pathname, { status: 200 }),
  };
  const rEn = await worker.fetch(new Request("https://sadhyerbazar.com/?source=pwa"), { ...baseEnv(), ASSETS: pwaAssets });
  assert.equal(rEn.status, 302);
  assert.equal(rEn.headers.get("location"), "https://sadhyerbazar.com/en?source=pwa");

  const rBn = await worker.fetch(
    new Request("https://sadhyerbazar.com/?source=pwa", { headers: { Cookie: "sb_locale=bn" } }),
    { ...baseEnv(), ASSETS: pwaAssets }
  );
  assert.equal(rBn.status, 302);
  assert.equal(rBn.headers.get("location"), "https://sadhyerbazar.com/bn?source=pwa");

  // PWA static files pass straight through to ASSETS (never 302 redirected)
  for (const pwaPath of ["/sw.js", "/manifest.webmanifest", "/offline", "/icon-maskable-512.png"]) {
    const r = await worker.fetch(new Request(`https://sadhyerbazar.com${pwaPath}`), { ...baseEnv(), ASSETS: pwaAssets });
    assert.equal(r.status, 200, `${pwaPath} must pass through to ASSETS`);
    assert.equal(await r.text(), `asset:${pwaPath}`);
  }
});

await t("new-year launch: http->https & *.workers.dev 301 redirect, /404 canonical HTML+CSP, EN title sanitize, and live /sitemap.xml", async () => {
  const origFetch = globalThis.fetch;
  try {
    // 1. Plain http://sadhyerbazar.com/ -> 301 https://sadhyerbazar.com/en
    const httpRes = await worker.fetch(new Request("http://sadhyerbazar.com/"), { ...baseEnv() });
    assert.equal(httpRes.status, 301);
    assert.equal(httpRes.headers.get("location"), "https://sadhyerbazar.com/en");

    // 2. Duplicate *.workers.dev host -> 301 https://sadhyerbazar.com/en/shop?q=fish + X-Robots-Tag: noindex
    const wdevRes = await worker.fetch(
      new Request("https://sadyer-bazar.sadhyacommunication.workers.dev/en/shop?q=fish"),
      { ...baseEnv() }
    );
    assert.equal(wdevRes.status, 301);
    assert.equal(wdevRes.headers.get("location"), "https://sadhyerbazar.com/en/shop?q=fish");
    assert.equal(wdevRes.headers.get("x-robots-tag"), "noindex, nofollow");

    // 3. Cloudflare Assets canonical /404 (where /404.html returns 307 -> /404) serves branded 404 HTML + CSP!
    const cfAssets = {
      fetch: async (req) => {
        const p = new URL(typeof req === "string" ? req : req.url).pathname;
        if (p === "/404.html") {
          return new Response(null, { status: 307, headers: { Location: "/404" } });
        }
        if (p === "/404") {
          return new Response("<!doctype html><html><head><title>Styled 404</title></head><body>404</body></html>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }
        if (p === "/en/product/view") {
          return new Response(
            `<!doctype html><html><head><title>Default</title><meta name="description" content="d"/><meta property="og:title" content="o"/><meta property="og:description" content="od"/><link rel="canonical" href="https://sadhyerbazar.com/en/product/view"/></head><body>ok</body></html>`,
            { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
        return new Response("Not Found", { status: 404 });
      },
    };

    globalThis.fetch = async () => new Response(JSON.stringify([]), { status: 200 });
    const nfRes = await worker.fetch(
      new Request("https://sadhyerbazar.com/en/product/missing-item-2027"),
      { ...baseEnv(), ASSETS: cfAssets }
    );
    assert.equal(nfRes.status, 404);
    assert.ok((nfRes.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"));
    assert.ok((await nfRes.text()).includes("Styled 404"));

    // 4. Dynamic /en/product/<slug> strips nested Bangla & deduplicates '| Sadhyer Bazar'
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify([{
          title: "Homemade Mustard Oil (Ghani Broken) ((খাঁটি) সরিষার তেল)",
          seo_title: "Homemade Mustard Oil (Ghani Broken) ((খাঁটি) সরিষার তেল) | Sadhyer Bazar | Sadhyer Bazar",
          short_description: "Pure wood-pressed mustard oil (সরিষার তেল)",
          primary_image: "/images/products/gawa-ghee.jpg",
        }]),
        { status: 200 }
      );
    const prodRes = await worker.fetch(
      new Request("https://sadhyerbazar.com/en/product/homemade-mustard-oil-762"),
      { ...baseEnv(), ASSETS: cfAssets }
    );
    assert.equal(prodRes.status, 200);
    const prodHtml = await prodRes.text();
    assert.ok(
      prodHtml.includes("<title>Homemade Mustard Oil (Ghani Broken) | Sadhyer Bazar</title>"),
      `Unexpected dynamic title in: ${prodHtml}`
    );
    assert.ok(!/[\u0980-\u09FF]/.test(prodHtml), "Dynamic /en head must contain zero leaked Bangla script");
    assert.ok(prodHtml.includes('content="https://sadhyerbazar.com/images/products/gawa-ghee.jpg"'));

    // 5. Dynamic /sitemap.xml includes newly published Admin/Source products & verified source profiles
    globalThis.fetch = async (input) => {
      const u = String(input);
      if (u.includes("/rest/v1/products?")) {
        return new Response(
          JSON.stringify([{ slug: "homemade-mustard-oil-762", updated_at: "2026-12-28T10:00:00Z" }]),
          { status: 200 }
        );
      }
      if (u.includes("/rest/v1/public_source_profiles?")) {
        return new Response(JSON.stringify([{ slug: "bogura-dairy-farm" }]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    };
    const smRes = await worker.fetch(new Request("https://sadhyerbazar.com/sitemap.xml"), {
      ...baseEnv(),
      ASSETS: cfAssets,
    });
    assert.equal(smRes.status, 200);
    assert.ok((smRes.headers.get("content-type") ?? "").includes("application/xml"));
    const smXml = await smRes.text();
    assert.ok(smXml.includes("https://sadhyerbazar.com/en/product/homemade-mustard-oil-762"));
    assert.ok(smXml.includes("https://sadhyerbazar.com/bn/product/homemade-mustard-oil-762"));
    assert.ok(smXml.includes("https://sadhyerbazar.com/en/sources/bogura-dairy-farm"));
  } finally {
    globalThis.fetch = origFetch;
  }
});

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);


