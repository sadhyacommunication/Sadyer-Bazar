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
      routePath: "/terms-and-conditions",
      title: "শর্তাবলী ও নীতিমালা | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজার প্ল্যাটফর্ম ব্যবহারের নিয়মাবলি, পণ্যের অর্ডার, ডিজিটাল ওজন স্লিপ ও ডেলিভারির আইনি শর্তাবলী।",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/terms-and-conditions",
    title: "Terms & Conditions | Sadhyer Bazar",
    description:
      "Legal terms of service for ordering, pre-order fish catch weight tolerance, digital weight slips, and cold-chain delivery on Sadhyer Bazar.",
  });
}

export default async function TermsLayout({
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
      name: isBn ? "শর্তাবলী ও নীতিমালা" : "Terms & Conditions",
      routePath: "/terms-and-conditions",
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
