import type { Locale } from "./config";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;

const BN_TO_ASCII_MAP: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

/**
 * Converts Bangla digits (০-৯) to ASCII digits (0-9).
 * Safe to run on phone numbers, order tracking last-4 digits, and numeric inputs.
 */
export function toAsciiDigits(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return "";
  return String(input).replace(/[০-৯]/g, (ch) => BN_TO_ASCII_MAP[ch] ?? ch);
}

/**
 * Converts ASCII digits (0-9) into locale-appropriate numerals (0-9 for en, ০-৯ for bn).
 */
export function toLocaleDigits(input: string | number | null | undefined, locale: Locale): string {
  if (input === null || input === undefined) return "";
  const str = String(input);
  if (locale !== "bn") {
    return toAsciiDigits(str);
  }
  return str.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/**
 * Formats a number with grouping separators and locale-appropriate numerals.
 */
export function formatNumber(
  value: number,
  locale: Locale,
  options?: Intl.NumberFormatOptions
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat(
    locale === "bn" ? "en-IN" : "en-US",
    options
  ).format(safe);
  return toLocaleDigits(formatted, locale);
}

/**
 * Formats a BDT currency amount according to locale:
 *   en -> "৳1,250"
 *   bn -> "৳১,২৫০"
 */
export function formatPrice(
  amount: number,
  locale: Locale,
  opts?: { showDecimalsIfFraction?: boolean; signed?: boolean }
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.001;
  const decimals = opts?.showDecimalsIfFraction && hasFraction ? 2 : 0;
  const formatted = formatNumber(abs, locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = safe < 0 ? "-" : opts?.signed && safe > 0 ? "+" : "";
  return `${sign}৳${formatted}`;
}

/**
 * Formats a percentage value (e.g. 25 -> "25%" in en, "২৫%" in bn).
 */
export function formatPercent(value: number, locale: Locale): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  return `${toLocaleDigits(rounded, locale)}%`;
}

/**
 * Pads a non-negative integer to 2 digits in the active locale ("05" vs "০৫").
 */
export function padTwoDigits(value: number, locale: Locale): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  return toLocaleDigits(String(safe).padStart(2, "0"), locale);
}

/**
 * Formats an ISO timestamp or Date in Asia/Dhaka time using locale conventions.
 */
export function formatDate(
  input: string | Date | number | null | undefined,
  locale: Locale,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!input) return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);

  const defaultOpts: Intl.DateTimeFormatOptions = options ?? {
    day: "numeric",
    month: "short",
    year: "numeric",
  };
  try {
    const out = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
      timeZone: "Asia/Dhaka",
      ...defaultOpts,
    }).format(d);
    return toLocaleDigits(out, locale);
  } catch {
    return toLocaleDigits(d.toISOString().slice(0, 10), locale);
  }
}

/**
 * Formats a date and time string in Asia/Dhaka timezone.
 */
export function formatDateTime(
  input: string | Date | number | null | undefined,
  locale: Locale
): string {
  return formatDate(input, locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Formats a weight in grams nicely ("500g" / "1 kg" vs "৫০০ গ্রাম" / "১ কেজি").
 */
export function formatWeightGrams(grams: number, locale: Locale): string {
  if (!Number.isFinite(grams) || grams <= 0) return "";
  if (grams >= 1000 && grams % 1000 === 0) {
    const kg = grams / 1000;
    return locale === "bn" ? `${toLocaleDigits(kg, "bn")} কেজি` : `${kg} kg`;
  }
  return locale === "bn"
    ? `${toLocaleDigits(grams, "bn")} গ্রাম`
    : `${grams}g`;
}

/**
 * Displays a phone string using locale digits while callers keep tel: hrefs ASCII.
 */
export function formatPhoneDisplay(phone: string, locale: Locale): string {
  return toLocaleDigits(phone, locale);
}
