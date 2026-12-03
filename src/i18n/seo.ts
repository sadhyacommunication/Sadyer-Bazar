import type { Metadata } from "next";
import { LOCALE_LABELS, type Locale } from "./config";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://sadhyerbazar.com"
).replace(/\/$/, "");

export function localizedAbsoluteUrl(locale: Locale, routePath: string = "/"): string {
  const clean = routePath === "/" || !routePath ? "" : routePath.startsWith("/") ? routePath : `/${routePath}`;
  return `${SITE_URL}/${locale}${clean}`;
}

export function buildLanguageAlternates(routePath: string = "/") {
  const enUrl = localizedAbsoluteUrl("en", routePath);
  const bnUrl = localizedAbsoluteUrl("bn", routePath);
  return {
    en: enUrl,
    bn: bnUrl,
    "x-default": enUrl,
  };
}

export interface LocalizedMetaInput {
  locale: Locale;
  routePath?: string;
  title: string;
  description: string;
  keywords?: string[];
  ogImage?: string;
  ogImageAlt?: string;
  noIndex?: boolean;
}

export function buildLocalizedMetadata({
  locale,
  routePath = "/",
  title,
  description,
  keywords,
  ogImage = "/images/banners/hero-jamuna-river-dawn.jpg",
  ogImageAlt,
  noIndex = false,
}: LocalizedMetaInput): Metadata {
  const canonical = localizedAbsoluteUrl(locale, routePath);
  const siteName = locale === "bn" ? "সাধ্যের বাজার" : "Sadhyer Bazar";
  const imageUrl = ogImage.startsWith("http") ? ogImage : `${SITE_URL}${ogImage}`;
  const alt = ogImageAlt || title;

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical,
      languages: buildLanguageAlternates(routePath),
    },
    openGraph: {
      type: "website",
      locale: LOCALE_LABELS[locale].ogLocale,
      alternateLocale: locale === "en" ? ["bn_BD"] : ["en_BD"],
      url: canonical,
      siteName,
      title,
      description,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 675,
          alt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
    ...(noIndex
      ? {
          robots: {
            index: false,
            follow: false,
          },
        }
      : {}),
  };
}

export function buildBreadcrumbJsonLd(
  locale: Locale,
  items: Array<{ name: string; routePath: string }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: localizedAbsoluteUrl(locale, item.routePath),
    })),
  };
}

export function buildSiteSchemas(locale: Locale) {
  const isBn = locale === "bn";
  const homeUrl = localizedAbsoluteUrl(locale, "/");

  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    inLanguage: isBn ? "bn-BD" : "en-BD",
    name: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
    alternateName: isBn ? "Sadhyer Bazar" : "সাধ্যের বাজার",
    url: homeUrl,
    description: isBn
      ? "১০০% ফরমালিনমুক্ত যমুনা নদীর তাজা মাছ, খাঁটি গাওয়া ঘি ও আসল বগুড়ার শাহী দইয়ের অনলাইন বাজার।"
      : "100% formalin-free Jamuna River fish, pure Sirajganj Gawa Ghee, and authentic Bogura Shahi Doi online store in Bangladesh.",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${localizedAbsoluteUrl(locale, "/shop")}?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  const storeSchema = {
    "@context": "https://schema.org",
    "@type": "GroceryStore",
    name: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
    alternateName: isBn ? "Sadhyer Bazar" : "সাধ্যের বাজার",
    description: isBn
      ? "সারাদেশে হোম ডেলিভারিসহ যমুনা নদীর বুনো মাছ, খাঁটি গাওয়া ঘি, বগুড়ার মাটির সরার শাহী দই, গ্রামের দেশি মুরগি, ডিম ও ঐতিহ্যবাহী অর্গানিক চাল।"
      : "Nationwide pre-order and home delivery of wild Jamuna River fish, pure Gawa Ghee, authentic Bogura Shahi Doi, village Deshi chicken, eggs, and heritage organic rice.",
    telephone: "+8801713477780",
    url: homeUrl,
    image: `${SITE_URL}/images/banners/hero-jamuna-river-dawn.jpg`,
    logo: `${SITE_URL}/icon-512.png`,
    priceRange: "৳৳",
    currenciesAccepted: "BDT",
    paymentAccepted: isBn
      ? "ক্যাশ অন ডেলিভারি, বাংলা QR পে, বিকাশ, নগদ"
      : "Cash on Delivery, Bangla QR Pay, bKash, Nagad",
    address: {
      "@type": "PostalAddress",
      streetAddress: isBn
        ? "বাড়ি ৯০, রোড ২, ব্লক এ, নিকেতন, গুলশান"
        : "House 90, Road 2, Block A, Niketan, Gulshan",
      addressLocality: isBn ? "গুলশান, ঢাকা" : "Gulshan, Dhaka",
      postalCode: "1212",
      addressCountry: "BD",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: "23.7749",
      longitude: "90.4079",
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
        opens: "08:00",
        closes: "22:00",
      },
    ],
    contactPoint: {
      "@type": "ContactPoint",
      telephone: "+8801713477780",
      contactType: "customer service",
      availableLanguage: ["en", "bn"],
      areaServed: "BD",
    },
    brand: {
      "@type": "Brand",
      name: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
    },
    sameAs: [
      "https://facebook.com/sadhyerbazar",
      "https://wa.me/8801713477780",
    ],
  };

  return { websiteSchema, storeSchema };
}
