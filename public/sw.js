/* eslint-disable no-restricted-globals */
/**
 * Sadhyer Bazar (সাধ্যের বাজার) — Production-Hardened PWA Service Worker
 *
 * Security & Caching Contract:
 *  - NEVER intercepts non-GET requests or cross-origin traffic (Supabase Auth/REST,
 *    Cloudflare Turnstile, bKash, Nagad, Google OAuth, Google Fonts).
 *  - NEVER caches sensitive paths: /api/*, /admin*, checkout, login, source portals,
 *    track-order, or /sw.js itself.
 *  - Precaches /offline.html, manifest, and app icons for instant offline recovery.
 *  - Cache-First for content-hashed Next.js chunks (/_next/static/*).
 *  - Bounded Stale-While-Revalidate for public storefront images (/images/*).
 *  - Network-First with cached-page / offline.html fallback for public storefront HTML.
 */

const CACHE_VERSION = "v2";
const STATIC_CACHE = `sb-static-${CACHE_VERSION}`;
const PAGES_CACHE = `sb-pages-${CACHE_VERSION}`;
const IMAGES_CACHE = `sb-images-${CACHE_VERSION}`;
const ALLOWED_CACHES = new Set([STATIC_CACHE, PAGES_CACHE, IMAGES_CACHE]);

const MAX_IMAGE_ENTRIES = 60;
const MAX_PAGE_ENTRIES = 25;

// Use "/offline" (Cloudflare Static Assets clean-URL canonical path; "/offline.html" 307-redirects to "/offline")
const PRECACHE_URLS = [
  "/offline",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-192.png",
  "/icon-maskable-512.png",
  "/icon.svg",
  "/apple-icon.png",
];

// Sensitive or dynamic paths that must NEVER be cached or served from SW cache
const BYPASS_PATH_PATTERNS = [
  /^\/api(\/|$)/,
  /^\/admin(\/|$)/,
  /^\/sw\.js$/,
  /^\/(?:(?:en|bn)\/)?checkout(\/|$)/,
  /^\/(?:(?:en|bn)\/)?login(\/|$)/,
  /^\/(?:(?:en|bn)\/)?source(\/|$)/,
  /^\/(?:(?:en|bn)\/)?become-a-source(\/|$)/,
  /^\/(?:(?:en|bn)\/)?track-order(\/|$)/,
];

function shouldBypassPath(pathname) {
  return BYPASS_PATH_PATTERNS.some((re) => re.test(pathname));
}

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const excess = keys.length - maxEntries;
      await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
    }
  } catch {
    // Non-fatal cache trim error
  }
}

function isCacheableResponse(response) {
  return (
    response &&
    response.ok &&
    response.status === 200 &&
    response.type === "basic"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          const resp = await fetch(new Request(url, { cache: "reload" }));
          if (!resp || !resp.ok) return;
          // Store a clean, non-redirected Response (`redirected === false`) so Chromium/WebKit
          // never reject navigation fallbacks with ERR_FAILED!
          const cleanResp = resp.redirected
            ? new Response(await resp.arrayBuffer(), {
                status: 200,
                statusText: "OK",
                headers: new Headers(resp.headers),
              })
            : resp;
          await cache.put(url, cleanResp);
        })
      )
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("sb-") && !ALLOWED_CACHES.has(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin HTTP(S) traffic
  if (url.origin !== self.location.origin) return;
  if (shouldBypassPath(url.pathname)) return;

  // 1. Navigation requests (HTML pages): Network-First -> Cached Page -> /offline.html
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const networkResp = await fetch(request);
          const ct = (networkResp.headers.get("content-type") || "").toLowerCase();
          if (
            isCacheableResponse(networkResp) &&
            ct.includes("text/html") &&
            !networkResp.redirected
          ) {
            const cache = await caches.open(PAGES_CACHE);
            cache.put(request, networkResp.clone()).catch(() => {});
            trimCache(PAGES_CACHE, MAX_PAGE_ENTRIES);
          }
          return networkResp;
        } catch {
          const pagesCache = await caches.open(PAGES_CACHE);
          const cachedPage =
            (await pagesCache.match(request, { ignoreSearch: true })) ||
            (url.pathname === "/" ? (await pagesCache.match("/en")) || (await pagesCache.match("/bn")) : null);
          if (cachedPage) return cachedPage;

          const staticCache = await caches.open(STATIC_CACHE);
          const offlinePage =
            (await staticCache.match("/offline")) ||
            (await staticCache.match("/offline.html"));
          if (offlinePage) {
            return offlinePage.redirected
              ? new Response(await offlinePage.arrayBuffer(), {
                  status: 200,
                  headers: new Headers(offlinePage.headers),
                })
              : offlinePage;
          }

          return new Response("Offline", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
    return;
  }

  // 2. Content-hashed Next.js build assets: Cache-First
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const resp = await fetch(request);
        if (isCacheableResponse(resp)) {
          cache.put(request, resp.clone()).catch(() => {});
        }
        return resp;
      })()
    );
    return;
  }

  // 3. Static public images & brand icons: Stale-While-Revalidate (bounded)
  if (
    url.pathname.startsWith("/images/") ||
    /^\/(icon|apple-icon|favicon)/.test(url.pathname) ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGES_CACHE);
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((resp) => {
            if (isCacheableResponse(resp)) {
              cache.put(request, resp.clone()).catch(() => {});
              trimCache(IMAGES_CACHE, MAX_IMAGE_ENTRIES);
            }
            return resp;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const fresh = await networkPromise;
        return fresh || new Response(null, { status: 504 });
      })()
    );
  }
});
