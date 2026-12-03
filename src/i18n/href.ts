import { LOCALE_COOKIE, type Locale, parseLocaleFromPath, stripLocalePrefix } from "./config";

/**
 * Prefixes an internal storefront path with `/${locale}`.
 * Leaves external URLs, anchors (#...), mailto:, tel:, /api/*, and /admin/* untouched.
 */
export function localizeHref(locale: Locale, href: string): string {
  if (!href) return `/${locale}`;
  const trimmed = href.trim();

  // Anchors, external URLs, protocol links
  if (
    trimmed.startsWith("#") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("tel:") ||
    trimmed.startsWith("//")
  ) {
    return trimmed;
  }

  // Non-localized internal paths (admin, api, static files)
  if (
    trimmed === "/admin" ||
    trimmed.startsWith("/admin/") ||
    trimmed.startsWith("/api/") ||
    trimmed.startsWith("/images/") ||
    trimmed.startsWith("/_next/")
  ) {
    return trimmed;
  }

  // Split path, query, hash cleanly
  const hashIdx = trimmed.indexOf("#");
  const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : "";

  const queryIdx = withoutHash.indexOf("?");
  const rawPath = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const query = queryIdx >= 0 ? withoutHash.slice(queryIdx) : "";

  const normalizedPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;

  // Replace existing locale prefix if present, otherwise prepend
  const stripped = parseLocaleFromPath(normalizedPath)
    ? stripLocalePrefix(normalizedPath)
    : normalizedPath;

  const prefixedPath = stripped === "/" ? `/${locale}` : `/${locale}${stripped}`;
  return `${prefixedPath}${query}${hash}`;
}

/**
 * Builds the equivalent URL in `targetLocale` while preserving current pathname,
 * search query string, and hash fragment.
 */
export function switchLocaleHref(
  currentPathname: string | null | undefined,
  targetLocale: Locale,
  search: string = "",
  hash: string = ""
): string {
  const basePath = stripLocalePrefix(currentPathname || "/");
  const targetPath = basePath === "/" ? `/${targetLocale}` : `/${targetLocale}${basePath}`;
  const normalizedSearch = search && !search.startsWith("?") ? `?${search}` : search;
  const normalizedHash = hash && !hash.startsWith("#") ? `#${hash}` : hash;
  return `${targetPath}${normalizedSearch}${normalizedHash}`;
}

/**
 * Persists the user's explicit language preference in a 1-year cookie
 * readable by both client components and the Cloudflare Edge Worker.
 */
export function setLocaleCookie(locale: Locale): void {
  if (typeof document === "undefined") return;
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/**
 * Reads the persisted locale cookie on the client, returning null if unset/invalid.
 */
export function readLocaleCookieClient(): Locale | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=(en|bn)(?:;|$)`));
  return match ? (match[1] as Locale) : null;
}
