import React from "react";
import type { Metadata } from "next";
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from "@/services/seedData";
import { isLocale, type Locale } from "@/i18n/config";
import { formatPrice } from "@/i18n/format";
import { pickText } from "@/i18n/pick";
import {
  SITE_URL,
  buildLanguageAlternates,
  localizedAbsoluteUrl,
} from "@/i18n/seo";
import ProductDetailClient from "./ProductDetailClient";

const BANGLA_CHAR_REGEX = /[\u0980-\u09FF]/;

function resolveCategoryName(locale: Locale, product: (typeof INITIAL_PRODUCTS)[number]) {
  const fallbackBn =
    product.categoryNameBn ||
    INITIAL_CATEGORIES.find((c) => c.slug === product.categorySlug)?.nameBn;
  return pickText(locale, product.categoryName, fallbackBn);
}

export function generateStaticParams() {
  return [
    ...INITIAL_PRODUCTS.map((product) => ({
      slug: product.slug,
    })),
    // Dynamic shell fallback served by Cloudflare Worker when opening newly published Source products
    { slug: "view" },
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";
  const product = INITIAL_PRODUCTS.find((p) => p.slug === slug);

  if (!product) {
    const fallbackRoute = `/product/${slug}`;
    return {
      title: isBn
        ? "পণ্যের বিবরণ | সাধ্যের বাজার"
        : "Product Details | Sadhyer Bazar",
      description: isBn
        ? "সাধ্যের বাজারে ভেরিফায়েড গ্রামীণ সোর্স ও খাঁটি পণ্যের বিস্তারিত দেখুন।"
        : "Explore authentic rural products from verified Sadhyer Bazar village sources.",
      alternates: {
        canonical: localizedAbsoluteUrl(locale, fallbackRoute),
        languages: buildLanguageAlternates(fallbackRoute),
      },
    };
  }

  const startPrice = product.variants[0]?.price || 0;
  const priceLabel = startPrice > 0 ? formatPrice(startPrice, locale) : "";
  const routePath = `/product/${product.slug}`;
  const canonical = localizedAbsoluteUrl(locale, routePath);
  const localizedTitle = pickText(locale, product.title, product.titleBn);
  const localizedOrigin = pickText(
    locale,
    product.originSource,
    product.originSourceBn
  );
  const localizedCategory = resolveCategoryName(locale, product);

  const customSeoTitle = isBn ? product.seoTitleBn : product.seoTitle;
  const customSeoDesc = isBn
    ? product.seoDescriptionBn
    : product.seoDescription;

  const title =
    customSeoTitle?.trim() ||
    (isBn
      ? `${localizedTitle} - দাম ও তাজা হোম ডেলিভারি | সাধ্যের বাজার`
      : `${localizedTitle} - Fresh Price & Home Delivery | Sadhyer Bazar`);

  const description =
    customSeoDesc?.trim() ||
    (isBn
      ? `${localizedTitle} কিনুন সরাসরি সাধ্যের বাজার থেকে (${localizedOrigin})। ১০০% ফরমালিন ও কেমিক্যালমুক্ত। দাম ${priceLabel} থেকে শুরু। কোল্ড-চেইন হোম ডেলিভারি।`
      : `Order ${localizedTitle} directly from Sadhyer Bazar. Sourced from ${localizedOrigin}, 100% formalin and chemical free. Starting from ${priceLabel} with cold-chain home delivery.`);

  const filteredSearchKeywords = (product.searchKeywords || []).filter((kw) =>
    isBn ? BANGLA_CHAR_REGEX.test(kw) : !BANGLA_CHAR_REGEX.test(kw)
  );

  const ogImages = [
    {
      url: product.primaryImage.startsWith("http")
        ? product.primaryImage
        : `${SITE_URL}${product.primaryImage}`,
      width: 1000,
      height: 1000,
      alt: localizedTitle,
    },
  ];

  return {
    title,
    description,
    keywords: isBn
      ? [
          localizedTitle,
          localizedCategory,
          ...filteredSearchKeywords,
          "সাধ্যের বাজার",
          "তাজা অর্গানিক খাবার",
          "হোম ডেলিভারি ঢাকা",
        ]
      : [
          localizedTitle,
          localizedCategory,
          ...filteredSearchKeywords,
          "Sadhyer Bazar",
          "Bangladesh organic food",
          "Home delivery Dhaka",
        ],
    alternates: {
      canonical,
      languages: buildLanguageAlternates(routePath),
    },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
      locale: isBn ? "bn_BD" : "en_BD",
      alternateLocale: isBn ? ["en_BD"] : ["bn_BD"],
      type: "website",
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ogImages.map((img) => img.url),
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: rawLocale, slug } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";
  const product = INITIAL_PRODUCTS.find((p) => p.slug === slug);
  const productUrl = localizedAbsoluteUrl(locale, `/product/${slug}`);

  const jsonLd = product
    ? (() => {
        const localizedTitle = pickText(locale, product.title, product.titleBn);
        const localizedCategory = resolveCategoryName(locale, product);
        const localizedDesc = pickText(
          locale,
          product.description || product.shortDescription,
          product.descriptionBn || product.shortDescriptionBn
        );

        return {
          "@context": "https://schema.org",
          "@type": "Product",
          inLanguage: isBn ? "bn-BD" : "en-BD",
          name: localizedTitle,
          image: product.galleryImages.map((img) =>
            img.startsWith("http") ? img : `${SITE_URL}${img}`
          ),
          description: localizedDesc,
          sku: product.id,
          category: localizedCategory,
          brand: {
            "@type": "Brand",
            name: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
          },
          offers: {
            "@type": "Offer",
            url: productUrl,
            priceCurrency: "BDT",
            price: product.variants[0]?.price || 0,
            priceValidUntil: "2026-12-31",
            availability:
              product.isActive &&
              (product.isPreorder ||
                product.variants.some((v) => v.stockQty > 0))
                ? product.isPreorder
                  ? "https://schema.org/PreOrder"
                  : "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
            seller: {
              "@type": "Organization",
              name: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
            },
          },
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: "4.9",
            reviewCount: String(product.reviewCount || 24),
            bestRating: "5",
            worstRating: "1",
          },
          breadcrumb: {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: isBn ? "হোম" : "Home",
                item: localizedAbsoluteUrl(locale, "/"),
              },
              {
                "@type": "ListItem",
                position: 2,
                name: localizedCategory,
                item: `${localizedAbsoluteUrl(locale, "/shop")}?category=${product.categorySlug}`,
              },
              {
                "@type": "ListItem",
                position: 3,
                name: localizedTitle,
                item: productUrl,
              },
            ],
          },
        };
      })()
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <ProductDetailClient slug={slug} />
    </>
  );
}
