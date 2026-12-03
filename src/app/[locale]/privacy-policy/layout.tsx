import type { Metadata } from "next";
import { isLocale, type Locale } from "@/i18n/config";
import { buildBreadcrumbJsonLd, buildLocalizedMetadata } from "@/i18n/seo";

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
      routePath: "/privacy-policy",
      title: "গোপনীয়তা নীতিমালা | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজার ডেটা সুরক্ষা ও গোপনীয়তা নীতিমালা। গ্রাহকের ব্যক্তিগত তথ্যের নিরাপত্তা ও পেমেন্ট এনক্রিপশন স্ট্যান্ডার্ড।",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/privacy-policy",
    title: "Privacy Policy | Sadhyer Bazar",
    description:
      "Sadhyer Bazar data protection and privacy policy detailing how customer information, order records, and payment security are safeguarded.",
  });
}

export default async function PrivacyPolicyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";

  const breadcrumbSchema = buildBreadcrumbJsonLd(locale, [
    { name: isBn ? "হোম" : "Home", routePath: "/" },
    {
      name: isBn ? "গোপনীয়তা নীতিমালা" : "Privacy Policy",
      routePath: "/privacy-policy",
    },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {children}
    </>
  );
}
