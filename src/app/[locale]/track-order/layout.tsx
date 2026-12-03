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
      routePath: "/track-order",
      title: "লাইভ অর্ডার আইডি ট্র্যাকিং | সাধ্যের বাজার",
      description:
        "আপনার অর্ডার কোড (যেমন: SB-1024) ও মোবাইল নম্বর দিয়ে পণ্যের সংগ্রহ, ডিজিটাল স্কেলের ওজন পরিমাপ ও কোল্ড-চেইন রাইডার ডেলিভারি স্ট্যাটাস সরাসরি ট্র্যাক করুন।",
      keywords: [
        "সাধ্যের বাজার অর্ডার ট্র্যাকিং",
        "লাইভ ডেলিভারি স্ট্যাটাস",
        "অর্ডার আইডি ট্র্যাক",
      ],
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/track-order",
    title: "Live Order ID Tracking | Sadhyer Bazar",
    description:
      "Track your Sadhyer Bazar order code (e.g. SB-1024) and mobile number for live sourcing updates, digital scale weights, and cold-chain rider delivery status.",
    keywords: [
      "Track order Sadhyer Bazar",
      "Live delivery status BD",
      "Cold-chain order tracking Bangladesh",
    ],
  });
}

export default async function TrackOrderLayout({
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
    { name: isBn ? "অর্ডার ট্র্যাকিং" : "Track Order", routePath: "/track-order" },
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
