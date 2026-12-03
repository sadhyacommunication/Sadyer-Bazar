import type { Metadata } from "next";
import { INITIAL_PRODUCTS } from "@/services/seedData";
import { isLocale, type Locale } from "@/i18n/config";
import { pickText } from "@/i18n/pick";
import {
  SITE_URL,
  buildBreadcrumbJsonLd,
  buildLocalizedMetadata,
  localizedAbsoluteUrl,
} from "@/i18n/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";

  if (locale === "bn") {
    return buildLocalizedMetadata({
      locale: "bn",
      routePath: "/shop",
      title: "সকল প্রাকৃতিক খাদ্যপণ্য ও নদীর তাজা মাছ | সাধ্যের বাজার",
      description:
        "যমুনা নদীর তাজা দেশি মাছ, খাঁটি গাওয়া ঘি, আসল বগুড়ার শাহী দই, চলনবিলের দেশি হাঁস ও মুরগি, সুগন্ধি কাটারিভোগ ও লাল চালের লাইভ দাম ও হোম ডেলিভারি ক্যাটালগ।",
      keywords: [
        "যমুনা নদীর মাছ",
        "গাওয়া ঘি",
        "বগুড়ার দই",
        "দেশি মুরগি",
        "অর্গানিক খাবার বাংলাদেশ",
      ],
      ogImage: "/images/banners/jamuna-fisherman-banner.jpg",
      ogImageAlt: "সাধ্যের বাজার অর্গানিক খাদ্যপণ্য ক্যাটালগ",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/shop",
    title: "All Natural Foods & Fresh River Fish | Sadhyer Bazar",
    description:
      "Browse live prices and home delivery for wild Jamuna River fish, Sirajganj pure Gawa Ghee, authentic Bogura Shahi Doi, Chalan Beel Deshi poultry, aromatic Kataribhog, and red rice.",
    keywords: [
      "Jamuna river fish price BD",
      "Pure gawa ghee Dhaka",
      "Bogura shahi doi online",
      "Deshi chicken meat Dhaka",
      "Organic food catalog BD",
    ],
    ogImage: "/images/banners/jamuna-fisherman-banner.jpg",
    ogImageAlt: "Sadhyer Bazar Organic Food Catalog",
  });
}

export default async function ShopLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";

  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    inLanguage: isBn ? "bn-BD" : "en-BD",
    name: isBn
      ? "সাধ্যের বাজার অর্গানিক খাদ্যপণ্য ও তাজা মাছের ক্যাটালগ"
      : "Sadhyer Bazar Organic Food & Fresh River Fish Catalog",
    description: isBn
      ? "১০০% কেমিক্যাল ও ফরমালিনমুক্ত যমুনার মাছ, খাঁটি ঘি, বগুড়ার দই ও আদি শস্যের অনলাইন সংগ্রহ।"
      : "100% chemical and formalin-free Jamuna river fish, pure ghee, Bogura doi, and heritage grains online.",
    numberOfItems: INITIAL_PRODUCTS.length,
    itemListElement: INITIAL_PRODUCTS.map((product, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: pickText(locale, product.title, product.titleBn),
      url: localizedAbsoluteUrl(locale, `/product/${product.slug}`),
      image: product.primaryImage.startsWith("http")
        ? product.primaryImage
        : `${SITE_URL}${product.primaryImage}`,
    })),
  };

  const breadcrumbSchema = buildBreadcrumbJsonLd(locale, [
    { name: isBn ? "হোম" : "Home", routePath: "/" },
    { name: isBn ? "সকল পণ্য" : "All Products", routePath: "/shop" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {children}
    </>
  );
}
