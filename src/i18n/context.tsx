"use client";

import React, { createContext, useContext, useEffect, useMemo } from "react";
import { DEFAULT_LOCALE, LOCALE_LABELS, type Locale } from "./config";
import { getDictionary, type Dictionary } from "./dictionaries";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatPercent,
  formatPhoneDisplay,
  formatPrice,
  formatWeightGrams,
  padTwoDigits,
  toLocaleDigits,
} from "./format";
import { localizeHref, setLocaleCookie } from "./href";
import { pickList, pickOptionLabel, pickText } from "./pick";

export interface I18nContextValue {
  locale: Locale;
  isBn: boolean;
  isEn: boolean;
  dict: Dictionary;
  pick: (en?: string | null, bn?: string | null) => string;
  pickList: (enList?: readonly string[] | null, bnList?: readonly string[] | null) => string[];
  pickOption: (
    canonicalValue: string | undefined | null,
    enList?: readonly string[] | null,
    bnList?: readonly string[] | null
  ) => string;
  formatPrice: (
    amount: number,
    opts?: { showDecimalsIfFraction?: boolean; signed?: boolean }
  ) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (value: number) => string;
  formatDate: (
    input: string | Date | number | null | undefined,
    options?: Intl.DateTimeFormatOptions
  ) => string;
  formatDateTime: (input: string | Date | number | null | undefined) => string;
  formatWeightGrams: (grams: number) => string;
  formatPhone: (phone: string) => string;
  pad2: (value: number) => string;
  toDigits: (input: string | number | null | undefined) => string;
  href: (path: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LocaleProvider({
  locale,
  persistCookie = false,
  children,
}: {
  locale: Locale;
  persistCookie?: boolean;
  children: React.ReactNode;
}) {
  // Keep <html lang="..."> and data-locale in sync immediately during client transitions
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = LOCALE_LABELS[locale].htmlLang;
      document.documentElement.dataset.locale = locale;
    }
    if (persistCookie) {
      setLocaleCookie(locale);
    }
  }, [locale, persistCookie]);

  const value = useMemo<I18nContextValue>(() => {
    const dict = getDictionary(locale);
    return {
      locale,
      isBn: locale === "bn",
      isEn: locale === "en",
      dict,
      pick: (en, bn) => pickText(locale, en, bn),
      pickList: (enList, bnList) => pickList(locale, enList, bnList),
      pickOption: (canonicalValue, enList, bnList) =>
        pickOptionLabel(locale, canonicalValue, enList, bnList),
      formatPrice: (amount, opts) => formatPrice(amount, locale, opts),
      formatNumber: (val, options) => formatNumber(val, locale, options),
      formatPercent: (val) => formatPercent(val, locale),
      formatDate: (input, options) => formatDate(input, locale, options),
      formatDateTime: (input) => formatDateTime(input, locale),
      formatWeightGrams: (grams) => formatWeightGrams(grams, locale),
      formatPhone: (phone) => formatPhoneDisplay(phone, locale),
      pad2: (val) => padTwoDigits(val, locale),
      toDigits: (input) => toLocaleDigits(input, locale),
      href: (path) => localizeHref(locale, path),
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/**
 * Access the current locale, dictionary, formatters, and localized link helper.
 * Falls back safely to DEFAULT_LOCALE ("en") if called outside LocaleProvider.
 */
export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;

  // Fallback for components rendered in isolated tests or admin fallback paths
  const locale: Locale = DEFAULT_LOCALE;
  const dict = getDictionary(locale);
  return {
    locale,
    isBn: false,
    isEn: true,
    dict,
    pick: (en, bn) => pickText(locale, en, bn),
    pickList: (enList, bnList) => pickList(locale, enList, bnList),
    pickOption: (canonicalValue, enList, bnList) =>
      pickOptionLabel(locale, canonicalValue, enList, bnList),
    formatPrice: (amount, opts) => formatPrice(amount, locale, opts),
    formatNumber: (val, options) => formatNumber(val, locale, options),
    formatPercent: (val) => formatPercent(val, locale),
    formatDate: (input, options) => formatDate(input, locale, options),
    formatDateTime: (input) => formatDateTime(input, locale),
    formatWeightGrams: (grams) => formatWeightGrams(grams, locale),
    formatPhone: (phone) => formatPhoneDisplay(phone, locale),
    pad2: (val) => padTwoDigits(val, locale),
    toDigits: (input) => toLocaleDigits(input, locale),
    href: (path) => localizeHref(locale, path),
  };
}
