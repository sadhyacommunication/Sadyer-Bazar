/**
 * Cloudflare Worker + Static Assets Entrypoint (`npx wrangler deploy`)
 *
 * Routes:
 *  - `/api/*` -> Executed through `functions/api/_middleware.ts` (CORS, CSRF,
 *    Content-Type/Length guards, rate-limiting, security headers, error boundary)
 *    and dispatched to the matching edge route handler.
 *  - All other paths -> Served from the static Next.js export (`./out`) via `env.ASSETS`.
 */
import type { Env } from "./_lib/env";
import { HttpError, resolveLocaleFromRequest } from "./_lib/http";
import { applyDocumentSecurityHeaders } from "./_lib/securityHeaders";
import { supabaseServiceHeaders } from "./_lib/supabase";
import type { PagesContext } from "./_lib/types";
import { onRequest as apiMiddleware } from "./api/_middleware";

import { onRequestPost as adminActionPost } from "./api/admin/action";
import { onRequestPost as adminPrivateMediaUrlPost } from "./api/admin/private-media-url";
import { onRequestPost as adminSourceKycUrlPost } from "./api/admin/source-kyc-url";
import { onRequestPost as contactSubmitPost } from "./api/contact/submit";
import { onRequestGet as healthGet } from "./api/health";
import { onRequestPost as ordersComplaintPost } from "./api/orders/complaint";
import { onRequestPost as ordersCreatePost } from "./api/orders/create";
import { onRequestPost as ordersQrProofPost } from "./api/orders/qr-proof";
import { onRequestPost as ordersQuotePost } from "./api/orders/quote";
import { onRequestPost as ordersTrackPost } from "./api/orders/track";
import { onRequestGet as bkashCallbackGet } from "./api/payment/bkash/callback";
import { onRequestPost as bkashCreatePost } from "./api/payment/bkash/create";
import { onRequestGet as nagadCallbackGet } from "./api/payment/nagad/callback";
import { onRequestPost as nagadCreatePost } from "./api/payment/nagad/create";
import { onRequestPost as reviewsSubmitPost } from "./api/reviews/submit";
import { onRequestPost as sourceActionPost } from "./api/source/action";
import { onRequestPost as sourceAuthGuardPost } from "./api/source/auth-guard";
import { onRequestPost as sourceRegisterPost } from "./api/source/register";
import { onRequestPost as sourceUploadUrlPost } from "./api/source/upload-url";

export interface WorkerEnv extends Env {
  ASSETS?: {
    fetch: (request: Request | string) => Promise<Response>;
  };
}

interface WorkerExecutionContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

type RouteHandler = (ctx: PagesContext) => Promise<Response>;

const POST_ROUTES: Record<string, RouteHandler> = {
  "/api/orders/quote": ordersQuotePost,
  "/api/orders/create": ordersCreatePost,
  "/api/orders/track": ordersTrackPost,
  "/api/orders/complaint": ordersComplaintPost,
  "/api/orders/qr-proof": ordersQrProofPost,
  "/api/reviews/submit": reviewsSubmitPost,
  "/api/contact/submit": contactSubmitPost,
  "/api/admin/action": adminActionPost,
  "/api/admin/source-kyc-url": adminSourceKycUrlPost,
  "/api/admin/private-media-url": adminPrivateMediaUrlPost,
  "/api/source/register": sourceRegisterPost,
  "/api/source/auth-guard": sourceAuthGuardPost,
  "/api/source/upload-url": sourceUploadUrlPost,
  "/api/source/action": sourceActionPost,
  "/api/payment/bkash/create": bkashCreatePost,
  "/api/payment/nagad/create": nagadCreatePost,
};

const GET_ROUTES: Record<string, RouteHandler> = {
  "/api/health": healthGet,
  "/api/payment/bkash/callback": bkashCallbackGet,
  "/api/payment/nagad/callback": nagadCallbackGet,
};

function normalizeApiPath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

async function dispatchApiRoute(ctx: PagesContext): Promise<Response> {
  const url = new URL(ctx.request.url);
  const path = normalizeApiPath(url.pathname);
  const method = ctx.request.method.toUpperCase();

  if (method === "POST") {
    const handler = POST_ROUTES[path];
    if (handler) return handler(ctx);
    if (GET_ROUTES[path]) {
      throw new HttpError(405, "method_not_allowed", "Method not allowed");
    }
    throw new HttpError(404, "not_found", "API endpoint not found");
  }

  if (method === "GET" || method === "HEAD") {
    const handler = GET_ROUTES[path];
    if (handler) {
      const resp = await handler(ctx);
      return method === "HEAD" ? new Response(null, { status: resp.status, headers: resp.headers }) : resp;
    }
    if (POST_ROUTES[path]) {
      throw new HttpError(405, "method_not_allowed", "Method not allowed");
    }
    throw new HttpError(404, "not_found", "API endpoint not found");
  }

  throw new HttpError(405, "method_not_allowed", "Method not allowed");
}

const LEGACY_STOREFRONT_PREFIXES = [
  "/shop",
  "/pre-orders",
  "/product",
  "/checkout",
  "/track-order",
  "/about",
  "/contact",
  "/privacy-policy",
  "/refund-policy",
  "/terms-and-conditions",
  "/login",
  "/become-a-source",
  "/source",
  "/sources",
];

function isLegacyUnprefixedStorefrontPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return LEGACY_STOREFRONT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripParenthesizedBangla(input: string): string {
  let out = input;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(/\([^()]*[\u0980-\u09FF][^()]*\)/g, "");
    if (next === out) break;
    out = next;
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

function formatBrandTitle(rawTitle: string, isBn: boolean): string {
  const cleaned = (isBn ? rawTitle : stripParenthesizedBangla(rawTitle) || rawTitle)
    .replace(/(\s*[|•—-]\s*(?:Sadhyer Bazar|সাধ্যের বাজার)\s*)+$/gi, "")
    .trim();
  const base = cleaned || (isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar");
  return isBn ? `${base} | সাধ্যের বাজার` : `${base} | Sadhyer Bazar`;
}

function resolveAbsoluteImageUrl(rawImg: string, siteOrigin: string): string | undefined {
  const trimmed = rawImg.trim();
  if (!trimmed) return undefined;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return `${siteOrigin}${trimmed}`;
  return undefined;
}

const SITEMAP_STATIC_ROUTES: ReadonlyArray<{
  routePath: string;
  changefreq: string;
  priority: string;
}> = [
  { routePath: "/", changefreq: "daily", priority: "1.0" },
  { routePath: "/shop", changefreq: "daily", priority: "0.9" },
  { routePath: "/pre-orders", changefreq: "hourly", priority: "0.95" },
  { routePath: "/sources", changefreq: "daily", priority: "0.85" },
  { routePath: "/become-a-source", changefreq: "weekly", priority: "0.85" },
  { routePath: "/track-order", changefreq: "weekly", priority: "0.7" },
  { routePath: "/contact", changefreq: "monthly", priority: "0.8" },
  { routePath: "/about", changefreq: "monthly", priority: "0.85" },
  { routePath: "/privacy-policy", changefreq: "monthly", priority: "0.6" },
  { routePath: "/terms-and-conditions", changefreq: "monthly", priority: "0.6" },
  { routePath: "/refund-policy", changefreq: "monthly", priority: "0.6" },
];

async function buildDynamicSitemapResponse(
  env: WorkerEnv,
  request: Request,
  siteOrigin: string
): Promise<Response | null> {
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!supabaseUrl || !serviceKey || /placeholder|your-/i.test(serviceKey)) {
    return null;
  }

  try {
    const headers = supabaseServiceHeaders(serviceKey, { Accept: "application/json" });
    const [prodRes, srcRes] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/products?is_active=eq.true&approval_status=eq.published&select=slug,updated_at,created_at&limit=1000`,
        { method: "GET", headers, signal: AbortSignal.timeout(2_500) }
      ),
      fetch(
        `${supabaseUrl}/rest/v1/public_source_profiles?select=slug&limit=500`,
        { method: "GET", headers, signal: AbortSignal.timeout(2_500) }
      ),
    ]);

    if (!prodRes.ok) return null;
    const products = (await prodRes.json()) as Array<{
      slug?: string;
      updated_at?: string;
      created_at?: string;
    }>;
    const sources = srcRes.ok
      ? ((await srcRes.json()) as Array<{ slug?: string }>)
      : [];

    const nowIso = new Date().toISOString();
    const urlEntries: string[] = [];

    const pushBilingualRoute = (
      routePath: string,
      lastmodIso: string,
      changefreq: string,
      priority: string
    ) => {
      const suffix = routePath === "/" ? "" : routePath;
      const enUrl = escapeHtml(`${siteOrigin}/en${suffix}`);
      const bnUrl = escapeHtml(`${siteOrigin}/bn${suffix}`);
      const safeLastmod = escapeHtml(lastmodIso);
      for (const locUrl of [enUrl, bnUrl]) {
        urlEntries.push(
          `<url><loc>${locUrl}</loc><xhtml:link rel="alternate" hreflang="en" href="${enUrl}"/><xhtml:link rel="alternate" hreflang="bn" href="${bnUrl}"/><xhtml:link rel="alternate" hreflang="x-default" href="${enUrl}"/><lastmod>${safeLastmod}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`
        );
      }
    };

    for (const r of SITEMAP_STATIC_ROUTES) {
      pushBilingualRoute(r.routePath, nowIso, r.changefreq, r.priority);
    }

    const seenProducts = new Set<string>();
    for (const p of Array.isArray(products) ? products : []) {
      const slug = String(p?.slug ?? "").trim();
      if (!slug || seenProducts.has(slug) || /[^a-zA-Z0-9._-]/.test(slug)) continue;
      seenProducts.add(slug);
      const rawDate = p.updated_at || p.created_at;
      const lastmod =
        rawDate && !Number.isNaN(Date.parse(rawDate))
          ? new Date(rawDate).toISOString()
          : nowIso;
      pushBilingualRoute(`/product/${encodeURIComponent(slug)}`, lastmod, "daily", "0.85");
    }

    const seenSources = new Set<string>();
    for (const s of Array.isArray(sources) ? sources : []) {
      const slug = String(s?.slug ?? "").trim();
      if (!slug || seenSources.has(slug) || /[^a-zA-Z0-9._-]/.test(slug)) continue;
      seenSources.add(slug);
      pushBilingualRoute(`/sources/${encodeURIComponent(slug)}`, nowIso, "weekly", "0.8");
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urlEntries.join("\n")}\n</urlset>`;
    return applyDocumentSecurityHeaders(
      new Response(request.method === "HEAD" ? null : xml, {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600, s-maxage=3600",
        },
      })
    );
  } catch {
    return null;
  }
}

interface DynamicSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl?: string;
}

function injectDynamicSeo(html: string, meta: DynamicSeoMeta): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeCanonical = escapeHtml(meta.canonicalUrl);
  const safeImage = meta.imageUrl ? escapeHtml(meta.imageUrl) : "";

  let out = html;
  if (/<title>[^<]*<\/title>/i.test(out)) {
    out = out.replace(/<title>[^<]*<\/title>/i, `<title>${safeTitle}</title>`);
  }
  if (/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}"/>`
    );
  }
  if (/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}"/>`
    );
  }
  if (/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}"/>`
    );
  }
  if (safeImage) {
    if (/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i.test(out)) {
      out = out.replace(
        /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:image" content="${safeImage}"/>`
      );
    } else if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `<meta property="og:image" content="${safeImage}"/></head>`);
    }
  }
  if (/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${safeCanonical}"/>`
    );
  }
  return out;
}

async function lookupDynamicEntity(
  env: WorkerEnv,
  table: "products" | "public_source_profiles",
  slug: string
): Promise<{ status: "found"; row: Record<string, unknown> } | { status: "not_found" } | { status: "unavailable" }> {
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!supabaseUrl || !serviceKey || /placeholder|your-/i.test(serviceKey)) {
    return { status: "unavailable" };
  }

  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 160 || /[^a-zA-Z0-9._-]/.test(cleanSlug)) {
    return { status: "not_found" };
  }

  const query =
    table === "products"
      ? `${supabaseUrl}/rest/v1/products?slug=eq.${encodeURIComponent(cleanSlug)}&is_active=eq.true&approval_status=eq.published&select=title,title_bn,short_description,short_description_bn,seo_title,seo_title_bn,seo_description,seo_description_bn,primary_image&limit=1`
      : `${supabaseUrl}/rest/v1/public_source_profiles?slug=eq.${encodeURIComponent(cleanSlug)}&select=full_name,full_name_bn,business_name,business_name_bn,district,bio,bio_bn,profile_photo_url&limit=1`;

  try {
    const res = await fetch(query, {
      method: "GET",
      headers: supabaseServiceHeaders(serviceKey, { Accept: "application/json" }),
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return { status: "unavailable" };
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || rows.length === 0) {
      return { status: "not_found" };
    }
    return { status: "found", row: rows[0] };
  } catch {
    return { status: "unavailable" };
  }
}

async function serveNotFoundHtml(
  assets: NonNullable<WorkerEnv["ASSETS"]>,
  request: Request,
  url: URL
): Promise<Response> {
  // Cloudflare Workers Static Assets canonicalizes `out/404.html` to `/404` (307 on `/404.html`),
  // while unit-test mocks may serve `/404.html` directly — probe `/404` first, then `/404.html`.
  for (const candidate of ["/404", "/404.html"]) {
    try {
      const notFoundUrl = new URL(candidate, url.origin);
      const res = await assets.fetch(new Request(notFoundUrl.toString(), { method: "GET" }));
      const ct = (res.headers.get("Content-Type") ?? "").toLowerCase();
      if ((res.status === 200 || res.status === 404) && (!ct || ct.includes("text/html"))) {
        const headers = new Headers(res.headers);
        headers.set("Content-Type", "text/html; charset=utf-8");
        return applyDocumentSecurityHeaders(
          new Response(request.method === "HEAD" ? null : res.body, {
            status: 404,
            headers,
          })
        );
      }
    } catch {
      // Try next candidate
    }
  }
  return applyDocumentSecurityHeaders(
    new Response("<!doctype html><html><head><meta charset=\"utf-8\"/><title>Page Not Found | Sadhyer Bazar</title></head><body><h1>404 — Page Not Found</h1></body></html>", {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    })
  );
}

async function withDynamicSeoHtml(
  res: Response,
  request: Request,
  meta: DynamicSeoMeta
): Promise<Response> {
  if (request.method === "HEAD") {
    return applyDocumentSecurityHeaders(res);
  }
  const ct = (res.headers.get("Content-Type") ?? "").toLowerCase();
  if (!ct.includes("text/html")) {
    return applyDocumentSecurityHeaders(res);
  }
  const html = await res.text();
  const updated = injectDynamicSeo(html, meta);
  const headers = new Headers(res.headers);
  headers.delete("Content-Length");
  return applyDocumentSecurityHeaders(
    new Response(updated, {
      status: res.status,
      headers,
    })
  );
}

const worker = {
  async fetch(
    request: Request,
    env: WorkerEnv,
    execCtx?: WorkerExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);
    const path = normalizeApiPath(url.pathname);

    if (path === "/api" || path.startsWith("/api/")) {
      const ctx: PagesContext = {
        request,
        env,
        params: {},
        data: {},
        next: () => dispatchApiRoute(ctx),
        waitUntil: (p) => execCtx?.waitUntil?.(p),
      };
      return apiMiddleware(ctx);
    }

    try {
      const isProduction =
        (env.APP_ENV ?? "production").trim().toLowerCase() === "production";
      const canonicalSiteOrigin = (env.NEXT_PUBLIC_SITE_URL ?? "https://sadhyerbazar.com")
        .trim()
        .replace(/\/+$/, "");

      // In production, never serve duplicate indexable pages on *.workers.dev / *.pages.dev
      // or unencrypted http:// — 301-redirect straight to the canonical HTTPS domain!
      const isWorkersOrPagesHost =
        /\.(?:workers|pages)\.dev$/i.test(url.hostname);
      if (isProduction && (isWorkersOrPagesHost || url.protocol === "http:")) {
        const baseOrigin = isWorkersOrPagesHost
          ? canonicalSiteOrigin
          : `https://${url.host}`;
        const locale = resolveLocaleFromRequest(request);
        const normalizedTarget = isLegacyUnprefixedStorefrontPath(path)
          ? path === "/"
            ? `/${locale}`
            : `/${locale}${path}`
          : url.pathname;
        return applyDocumentSecurityHeaders(
          new Response(null, {
            status: 301,
            headers: {
              Location: `${baseOrigin}${normalizedTarget}${url.search}`,
              "Cache-Control": "no-store",
              "X-Robots-Tag": "noindex, nofollow",
            },
          })
        );
      }

      // Live dynamic bilingual sitemap (/sitemap.xml) including all published Admin & Source products
      if ((request.method === "GET" || request.method === "HEAD") && path === "/sitemap.xml") {
        const dynamicSitemap = await buildDynamicSitemapResponse(
          env,
          request,
          isProduction ? canonicalSiteOrigin : url.origin
        );
        if (dynamicSitemap) return dynamicSitemap;
      }

      // Edge i18n routing: redirect root `/` and legacy unprefixed storefront routes
      // to `/en/...` (default) or `/bn/...` (when `sb_locale=bn` cookie is present),
      // strictly preserving query parameters (e.g. `?code=SB-...&payment=success`).
      if (
        (request.method === "GET" || request.method === "HEAD") &&
        isLegacyUnprefixedStorefrontPath(path)
      ) {
        const locale = resolveLocaleFromRequest(request);
        const targetPath = path === "/" ? `/${locale}` : `/${locale}${path}`;
        const destination = new URL(`${targetPath}${url.search}`, url.origin);
        if (isProduction) destination.protocol = "https:";
        return applyDocumentSecurityHeaders(
          new Response(null, {
            status: 302,
            headers: {
              Location: destination.toString(),
              "Cache-Control": "no-store",
              Vary: "Cookie",
            },
          })
        );
      }

      if (env.ASSETS) {
        if (request.method === "GET" || request.method === "HEAD") {
          // Dynamic Verified Source Profile shell: /(en|bn)/sources/<slug>
          // Verifies slug against public_source_profiles -> true HTTP 404 if missing, dynamic SEO/OG if found!
          const sourceProfileMatch = /^\/(en|bn)\/sources\/([^/]+)$/.exec(path);
          if (sourceProfileMatch && !/\.[a-z0-9]+$/i.test(sourceProfileMatch[2])) {
            const loc = sourceProfileMatch[1];
            const slug = decodeURIComponent(sourceProfileMatch[2]);
            const lookup = await lookupDynamicEntity(env, "public_source_profiles", slug);
            if (lookup.status === "not_found") {
              return serveNotFoundHtml(env.ASSETS, request, url);
            }
            const shellUrl = new URL(`/${loc}/sources${url.search}`, url.origin);
            const res = await env.ASSETS.fetch(new Request(shellUrl.toString(), request));
            if (lookup.status === "found") {
              const r = lookup.row;
              const isBn = loc === "bn";
              const name = String(
                (isBn ? r.business_name_bn || r.full_name_bn : r.business_name || r.full_name) ||
                  r.business_name ||
                  r.full_name ||
                  "Verified Village Source"
              );
              const district = String(r.district || "");
              const bio = String(
                (isBn ? r.bio_bn || r.bio : r.bio || r.bio_bn) ||
                  (isBn
                    ? `${name}${district ? `, ${district}` : ""} — সাধ্যের বাজারের ভেরিফায়েড গ্রামীণ উৎপাদক।`
                    : `${name}${district ? `, ${district}` : ""} — Verified rural producer on Sadhyer Bazar.`)
              );
              const img = String(r.profile_photo_url || "");
              const seoOrigin = isProduction ? canonicalSiteOrigin : url.origin;
              return withDynamicSeoHtml(res, request, {
                title: isBn
                  ? `${name} | সাধ্যের বাজার ভেরিফায়েড সোর্স`
                  : `${stripParenthesizedBangla(name) || name} | Verified Source — Sadhyer Bazar`,
                description: (isBn ? bio : stripParenthesizedBangla(bio) || bio).slice(0, 160),
                canonicalUrl: `${seoOrigin}/${loc}/sources/${encodeURIComponent(slug)}`,
                imageUrl: resolveAbsoluteImageUrl(img, seoOrigin),
              });
            }
            return applyDocumentSecurityHeaders(res);
          }

          // Dynamic Product Detail fallback: /(en|bn)/product/<new-source-slug>
          // Tries static pre-rendered page first; on 404 checks live DB -> true HTTP 404 if missing,
          // or serves /(en|bn)/product/view with live product SEO/OG tags!
          const productSlugMatch = /^\/(en|bn)\/product\/([^/]+)$/.exec(path);
          if (productSlugMatch && !/\.[a-z0-9]+$/i.test(productSlugMatch[2])) {
            const loc = productSlugMatch[1];
            const slug = decodeURIComponent(productSlugMatch[2]);
            const directRes = await env.ASSETS.fetch(request);
            if (directRes.status !== 404) {
              return applyDocumentSecurityHeaders(directRes);
            }
            const lookup = await lookupDynamicEntity(env, "products", slug);
            if (lookup.status === "not_found") {
              return serveNotFoundHtml(env.ASSETS, request, url);
            }
            const shellUrl = new URL(`/${loc}/product/view${url.search}`, url.origin);
            const fallbackRes = await env.ASSETS.fetch(new Request(shellUrl.toString(), request));
            if (lookup.status === "found") {
              const r = lookup.row;
              const isBn = loc === "bn";
              const rawTitle = String(
                (isBn ? r.seo_title_bn || r.title_bn : r.seo_title || r.title) ||
                  r.title ||
                  "Sadhyer Bazar"
              );
              const rawDesc = String(
                (isBn
                  ? r.seo_description_bn || r.short_description_bn
                  : r.seo_description || r.short_description) ||
                  r.short_description ||
                  ""
              );
              const cleanDesc = isBn ? rawDesc : stripParenthesizedBangla(rawDesc) || rawDesc;
              const img = String(r.primary_image || "");
              const seoOrigin = isProduction ? canonicalSiteOrigin : url.origin;
              return withDynamicSeoHtml(fallbackRes, request, {
                title: formatBrandTitle(rawTitle, isBn),
                description: cleanDesc.slice(0, 160),
                canonicalUrl: `${seoOrigin}/${loc}/product/${encodeURIComponent(slug)}`,
                imageUrl: resolveAbsoluteImageUrl(img, seoOrigin),
              });
            }
            return applyDocumentSecurityHeaders(fallbackRes);
          }
        }

        const assetRes = await env.ASSETS.fetch(request);
        return applyDocumentSecurityHeaders(assetRes);
      }

      return applyDocumentSecurityHeaders(new Response("Not Found", { status: 404 }));
    } catch (err) {
      console.error("[worker] unhandled non-api error:", err instanceof Error ? err.message : err);
      return applyDocumentSecurityHeaders(
        new Response("Service Temporarily Unavailable", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        })
      );
    }
  },
};

export default worker;
