/**
 * Shared Document & Edge Security Headers for Cloudflare Workers Static Assets.
 *
 * NOTE: Cloudflare Workers Static Assets does NOT apply `public/_headers` to
 * responses returned through `run_worker_first` (`env.ASSETS.fetch(...)`) or
 * Worker-generated redirects. Applying these headers inside `functions/worker.ts`
 * guarantees uniform CSP, HSTS, X-Frame-Options, and CORP across ALL routes.
 */

export const DOCUMENT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com https://*.bkash.com https://*.bka.sh https://*.nagad.com.bd https://*.mynagad.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://uqyjtlndgnvfqjcdwbop.supabase.co https://*.supabase.co https://lh3.googleusercontent.com https://challenges.cloudflare.com",
  "connect-src 'self' https://uqyjtlndgnvfqjcdwbop.supabase.co wss://uqyjtlndgnvfqjcdwbop.supabase.co https://challenges.cloudflare.com https://cloudflareinsights.com https://fonts.googleapis.com https://fonts.gstatic.com https://*.bkash.com https://*.bka.sh https://*.nagad.com.bd https://*.mynagad.com",
  "frame-src 'self' https://challenges.cloudflare.com https://*.bkash.com https://*.bka.sh https://*.mynagad.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.bkash.com https://*.bka.sh https://*.nagad.com.bd https://*.mynagad.com",
  "upgrade-insecure-requests",
].join("; ") + ";";

export const HSTS_HEADER = "max-age=63072000; includeSubDomains; preload";

export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(self)";

export function applyDocumentSecurityHeaders(resp: Response): Response {
  const out = new Response(resp.body, resp);
  out.headers.set("Strict-Transport-Security", HSTS_HEADER);
  out.headers.set("X-Frame-Options", "DENY");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  out.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  out.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  out.headers.set("X-Permitted-Cross-Domain-Policies", "none");
  out.headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  out.headers.set("X-DNS-Prefetch-Control", "on");

  const ct = (out.headers.get("Content-Type") ?? "").toLowerCase();
  if (!ct || ct.includes("text/html")) {
    out.headers.set("Content-Security-Policy", DOCUMENT_CSP);
  }
  return out;
}
