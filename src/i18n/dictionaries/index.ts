import type { Locale } from "../config";
import type { DeepStringRecord } from "./types";
import { commonEn } from "./en/common";
import { commonBn } from "./bn/common";
import { storefrontEn } from "./en/storefront";
import { storefrontBn } from "./bn/storefront";
import { pagesEn } from "./en/pages";
import { pagesBn } from "./bn/pages";
import { checkoutEn } from "./en/checkout";
import { checkoutBn } from "./bn/checkout";
import { trackingEn } from "./en/tracking";
import { trackingBn } from "./bn/tracking";
import { aboutEn } from "./en/about";
import { aboutBn } from "./bn/about";
import { contactEn } from "./en/contact";
import { contactBn } from "./bn/contact";
import { legalEn } from "./en/legal";
import { legalBn } from "./bn/legal";

export const dictionaries = {
  en: {
    common: commonEn,
    storefront: storefrontEn,
    pages: pagesEn,
    checkout: checkoutEn,
    tracking: trackingEn,
    about: aboutEn,
    contact: contactEn,
    legal: legalEn,
  },
  bn: {
    common: commonBn,
    storefront: storefrontBn,
    pages: pagesBn,
    checkout: checkoutBn,
    tracking: trackingBn,
    about: aboutBn,
    contact: contactBn,
    legal: legalBn,
  },
} as const;

export type Dictionary = DeepStringRecord<typeof dictionaries.en>;

export function getDictionary(locale: Locale): Dictionary {
  return locale === "bn" ? dictionaries.bn : dictionaries.en;
}
