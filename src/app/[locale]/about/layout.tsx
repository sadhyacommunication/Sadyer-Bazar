import type { Metadata } from "next";
import { isLocale, type Locale } from "@/i18n/config";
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
      routePath: "/about",
      title: "আমাদের গল্প — নদী ও খামার থেকে খাঁটি খাদ্য | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজারের শুরুর কথা, যমুনা নদীর জেলে ও বগুড়ার খামারিদের থেকে সরাসরি সংগ্রহের গল্প। মধ্যস্বত্বভোগীহীন স্বচ্ছতা, ৬টি মানদণ্ড এবং নিজস্ব কোল্ড-চেইন নেটওয়ার্ক।",
      keywords: [
        "সাধ্যের বাজার পরিচিতি",
        "যমুনা নদীর জেলে সোর্সিং",
        "বগুড়ার খাঁটি ঘি কারিগর",
        "সরাসরি খামার থেকে খাবার",
      ],
      ogImage: "/images/banners/jamuna-fisherman-banner.jpg",
      ogImageAlt: "সাধ্যের বাজার — আমাদের গল্প",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/about",
    title: "Our Story — Pure Food Direct from River & Farm | Sadhyer Bazar",
    description:
      "The story of Sadhyer Bazar: sourcing directly from Jamuna River fishermen and Bogura rural artisans with zero middlemen, a 6-step purity standard, and our own cold-chain network.",
    keywords: [
      "About Sadhyer Bazar",
      "Direct source food Bangladesh",
      "Jamuna river fishermen sourcing",
      "Bogura pure ghee artisans",
      "Cold-chain organic delivery Dhaka",
    ],
    ogImage: "/images/banners/jamuna-fisherman-banner.jpg",
    ogImageAlt: "About Sadhyer Bazar Story",
  });
}

export default async function AboutLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";

  const aboutSchema = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    inLanguage: isBn ? "bn-BD" : "en-BD",
    name: isBn
      ? "আমাদের গল্প — নদী ও খামার থেকে খাঁটি খাদ্য | সাধ্যের বাজার"
      : "Our Story — Pure Food Direct from River & Farm | Sadhyer Bazar",
    description: isBn
      ? "সাধ্যের বাজারের শুরুর কথা, যমুনা নদীর জেলে ও বগুড়ার খামারিদের থেকে সরাসরি সংগ্রহের গল্প।"
      : "The story of Sadhyer Bazar: sourcing directly from Jamuna River fishermen and Bogura rural artisans.",
    url: localizedAbsoluteUrl(locale, "/about"),
    mainEntity: {
      "@type": "Organization",
      name: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
      url: localizedAbsoluteUrl(locale, "/"),
      logo: `${SITE_URL}/icon-512.png`,
    },
  };

  const breadcrumbSchema = buildBreadcrumbJsonLd(locale, [
    { name: isBn ? "হোম" : "Home", routePath: "/" },
    { name: isBn ? "আমাদের গল্প" : "About Us", routePath: "/about" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(aboutSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {children}
    </>
  );
}
