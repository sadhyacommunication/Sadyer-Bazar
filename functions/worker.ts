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
import type { PagesContext } from "./_lib/types";
import { onRequest as apiMiddleware } from "./api/_middleware";

import { onRequestPost as adminActionPost } from "./api/admin/action";
import { onRequestPost as adminPrivateMediaUrlPost } from "./api/admin/private-media-url";
import { onRequestPost as adminSourceKycUrlPost } from "./api/admin/source-kyc-url";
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
          // Dynamic Verified Source Profile shell: /(en|bn)/sources/<slug> -> serve /(en|bn)/sources HTML shell
          const sourceProfileMatch = /^\/(en|bn)\/sources\/([^/]+)$/.exec(path);
          if (sourceProfileMatch && !/\.[a-z0-9]+$/i.test(sourceProfileMatch[2])) {
            const shellUrl = new URL(`/${sourceProfileMatch[1]}/sources${url.search}`, url.origin);
            const res = await env.ASSETS.fetch(new Request(shellUrl.toString(), request));
            return applyDocumentSecurityHeaders(res);
          }

          // Dynamic Product Detail fallback: /(en|bn)/product/<new-source-slug> -> try static pre-rendered first,
          // fall back to /(en|bn)/product/view shell on 404 so brand-new source products work on direct URLs!
          const productSlugMatch = /^\/(en|bn)\/product\/([^/]+)$/.exec(path);
          if (productSlugMatch && !/\.[a-z0-9]+$/i.test(productSlugMatch[2])) {
            const directRes = await env.ASSETS.fetch(request);
            if (directRes.status !== 404) {
              return applyDocumentSecurityHeaders(directRes);
            }
            const shellUrl = new URL(`/${productSlugMatch[1]}/product/view${url.search}`, url.origin);
            const fallbackRes = await env.ASSETS.fetch(new Request(shellUrl.toString(), request));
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
