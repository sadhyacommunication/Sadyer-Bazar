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

const BN_WEEKDAYS = [
  "রবিবার",
  "সোমবার",
  "মঙ্গলবার",
  "বুধবার",
  "বৃহস্পতিবার",
  "শুক্রবার",
  "শনিবার",
] as const;

const EN_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const BN_GREGORIAN_MONTHS = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
] as const;

const EN_GREGORIAN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const BN_BENGALI_MONTHS = [
  "বৈশাখ",
  "জ্যৈষ্ঠ",
  "আষাঢ়",
  "শ্রাবণ",
  "ভাদ্র",
  "আশ্বিন",
  "কার্তিক",
  "অগ্রহায়ণ",
  "পৌষ",
  "মাঘ",
  "ফাল্গুন",
  "চৈত্র",
] as const;

const EN_BENGALI_MONTHS = [
  "Boishakh",
  "Joishtho",
  "Asharh",
  "Srabon",
  "Bhadro",
  "Ashwin",
  "Kartik",
  "Agrahayan",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
] as const;

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Computes the official revised Bangladesh Bangla Academy calendar day/month
 * (Boishakh 1 = April 14; first 6 months = 31 days; Falgun = 29/30; others = 30)
 * in Asia/Dhaka time and formats the top-left hero date pill cleanly in EN or BN.
 *
 * Examples:
 *   bn -> "আজ বৃহস্পতিবার, ৩ ডিসেম্বর • ১৮ অগ্রহায়ণ"
 *   en -> "Today, Thursday, 3 December • 18 Agrahayan"
 */
export function formatBanglaCalendarPill(date: Date, locale: Locale): string {
  // Extract Gregorian calendar components in Asia/Dhaka timezone
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === "year")?.value || date.getFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value || date.getMonth() + 1); // 1-12
  const day = Number(parts.find((p) => p.type === "day")?.value || date.getDate());
  const weekdayShort = parts.find((p) => p.type === "weekday")?.value || "Thu";
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekdayIdx = weekdayMap[weekdayShort] ?? date.getDay();

  // Compute day offset since most recent April 14 (1 Boishakh)
  const currentUtc = Date.UTC(year, month - 1, day);
  const startYear = month > 4 || (month === 4 && day >= 14) ? year : year - 1;
  const boishakhStartUtc = Date.UTC(startYear, 3, 14);
  let diffDays = Math.floor((currentUtc - boishakhStartUtc) / 86400000);

  const falgunDays = isGregorianLeapYear(startYear + 1) ? 30 : 29;
  const monthLengths = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, falgunDays, 30];

  let bnMonthIdx = 0;
  while (bnMonthIdx < 11 && diffDays >= monthLengths[bnMonthIdx]) {
    diffDays -= monthLengths[bnMonthIdx];
    bnMonthIdx++;
  }
  const bnDay = Math.max(1, diffDays + 1);

  if (locale === "bn") {
    return `আজ ${BN_WEEKDAYS[weekdayIdx]}, ${toLocaleDigits(day, "bn")} ${BN_GREGORIAN_MONTHS[month - 1]} • ${toLocaleDigits(bnDay, "bn")} ${BN_BENGALI_MONTHS[bnMonthIdx]}`;
  }

  return `Today, ${EN_WEEKDAYS[weekdayIdx]}, ${day} ${EN_GREGORIAN_MONTHS[month - 1]} • ${bnDay} ${EN_BENGALI_MONTHS[bnMonthIdx]}`;
}
