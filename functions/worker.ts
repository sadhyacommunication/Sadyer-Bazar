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
  try {
    const notFoundUrl = new URL("/404.html", url.origin);
    const res = await assets.fetch(new Request(notFoundUrl.toString(), request));
    if (res.status === 200 || res.status === 404) {
      const headers = new Headers(res.headers);
      if (!headers.get("Content-Type")) {
        headers.set("Content-Type", "text/html; charset=utf-8");
      }
      return applyDocumentSecurityHeaders(
        new Response(request.method === "HEAD" ? null : res.body, {
          status: 404,
          headers,
        })
      );
    }
  } catch {
    // Fallback to plain 404 below
  }
  return applyDocumentSecurityHeaders(
    new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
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
              return withDynamicSeoHtml(res, request, {
                title: isBn
                  ? `${name} | সাধ্যের বাজার ভেরিফায়েড সোর্স`
                  : `${name} | Verified Source — Sadhyer Bazar`,
                description: bio.slice(0, 160),
                canonicalUrl: `${url.origin}/${loc}/sources/${encodeURIComponent(slug)}`,
                imageUrl: /^https:\/\//i.test(img) ? img : undefined,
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
              const title = String(
                (isBn ? r.seo_title_bn || r.title_bn : r.seo_title || r.title) ||
                  r.title ||
                  "Sadhyer Bazar"
              );
              const desc = String(
                (isBn
                  ? r.seo_description_bn || r.short_description_bn
                  : r.seo_description || r.short_description) ||
                  r.short_description ||
                  ""
              );
              const img = String(r.primary_image || "");
              return withDynamicSeoHtml(fallbackRes, request, {
                title: isBn ? `${title} | সাধ্যের বাজার` : `${title} | Sadhyer Bazar`,
                description: desc.slice(0, 160),
                canonicalUrl: `${url.origin}/${loc}/product/${encodeURIComponent(slug)}`,
                imageUrl: /^https:\/\//i.test(img) ? img : undefined,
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
