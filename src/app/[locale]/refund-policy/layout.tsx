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
      routePath: "/refund-policy",
      title: "রিফান্ড ও রিটার্ন নীতিমালা | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজার ১০০% সন্তুষ্টি গ্যারান্টি, অভিযোগ জানানোর সময়সীমা এবং রিফান্ড ও রিপ্লেসমেন্ট নিষ্পত্তির নিয়মাবলী।",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/refund-policy",
    title: "Refund & Return Policy | Sadhyer Bazar",
    description:
      "Sadhyer Bazar 100% freshness guarantee, inspection reporting windows, instant replacement process, and digital refund settlement timelines.",
  });
}

export default async function RefundPolicyLayout({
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
      name: isBn ? "রিফান্ড ও রিটার্ন নীতিমালা" : "Refund & Return Policy",
      routePath: "/refund-policy",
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
