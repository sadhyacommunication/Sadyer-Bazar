import type { Locale } from "./config";

/**
 * Picks the localized text between English and Bangla values, safely falling
 * back to the other language if one is missing or whitespace-only.
 */
export function pickText(
  locale: Locale,
  en?: string | null,
  bn?: string | null
): string {
  const enTrim = typeof en === "string" ? en.trim() : "";
  const bnTrim = typeof bn === "string" ? bn.trim() : "";
  if (locale === "bn") {
    return bnTrim || enTrim;
  }
  return enTrim || bnTrim;
}

/**
 * Picks a localized string array (e.g., highlights, cutting options), falling
 * back to the populated list if the active locale list is empty.
 */
export function pickList(
  locale: Locale,
  enList?: readonly string[] | null,
  bnList?: readonly string[] | null
): string[] {
  const enClean = Array.isArray(enList) ? enList.filter((x) => typeof x === "string" && x.trim().length > 0) : [];
  const bnClean = Array.isArray(bnList) ? bnList.filter((x) => typeof x === "string" && x.trim().length > 0) : [];
  if (locale === "bn") {
    return bnClean.length > 0 ? bnClean : enClean;
  }
  return enClean.length > 0 ? enClean : bnClean;
}

/**
 * Given a canonical English option value (e.g. a cutting preference stored on a CartItem/OrderItem),
 * resolves its localized display label by matching its index in `enList` against `bnList`.
 */
export function pickOptionLabel(
  locale: Locale,
  canonicalValue: string | undefined | null,
  enList?: readonly string[] | null,
  bnList?: readonly string[] | null
): string {
  const val = (canonicalValue ?? "").trim();
  if (!val) return "";
  if (locale !== "bn") return val;

  const enArr = Array.isArray(enList) ? enList : [];
  const bnArr = Array.isArray(bnList) ? bnList : [];
  const idx = enArr.findIndex((item) => item.trim().toLowerCase() === val.toLowerCase());
  if (idx >= 0 && bnArr[idx]?.trim()) {
    return bnArr[idx].trim();
  }
  return val;
}
