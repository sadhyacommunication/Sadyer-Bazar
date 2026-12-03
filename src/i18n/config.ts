export const LOCALES = ["en", "bn"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_COOKIE = "sb_locale";

export const LOCALE_LABELS: Record<Locale, { short: string; native: string; htmlLang: string; ogLocale: string }> = {
  en: {
    short: "EN",
    native: "English",
    htmlLang: "en",
    ogLocale: "en_BD",
  },
  bn: {
    short: "বাংলা",
    native: "বাংলা",
    htmlLang: "bn",
    ogLocale: "bn_BD",
  },
};

/** Storefront top-level path segments that live under /[locale]/... */
export const STOREFRONT_SEGMENTS = [
  "shop",
  "pre-orders",
  "product",
  "checkout",
  "track-order",
  "about",
  "contact",
  "privacy-policy",
  "refund-policy",
  "terms-and-conditions",
] as const;

export function isLocale(value: string | null | undefined): value is Locale {
  return value === "en" || value === "bn";
}

export function normalizeLocale(value: string | null | undefined): Locale {
  if (!value) return DEFAULT_LOCALE;
  const lower = value.trim().toLowerCase();
  if (lower === "bn" || lower.startsWith("bn-") || lower.startsWith("bn_")) {
    return "bn";
  }
  return "en";
}

/**
 * Extracts the leading locale segment from a pathname (e.g. "/bn/shop" -> "bn").
 * Returns null if the pathname has no valid locale prefix.
 */
export function parseLocaleFromPath(pathname: string | null | undefined): Locale | null {
  if (!pathname) return null;
  const match = pathname.match(/^\/(en|bn)(?:\/|$)/);
  return match && isLocale(match[1]) ? match[1] : null;
}

/**
 * Removes a leading `/en` or `/bn` prefix from a pathname, returning at least `"/"`.
 */
export function stripLocalePrefix(pathname: string | null | undefined): string {
  if (!pathname) return "/";
  const stripped = pathname.replace(/^\/(en|bn)(?=\/|$)/, "");
  return stripped.length === 0 ? "/" : stripped.startsWith("/") ? stripped : `/${stripped}`;
}
