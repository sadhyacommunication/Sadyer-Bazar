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
      routePath: "/pre-orders",
      title: "ভোরের তাজা নদীর মাছ প্রি-অর্ডার ক্যাচ | সাধ্যের বাজার",
      description:
        "যমুনা নদী থেকে ভোরবেলায় ধরা পড়া বুনো আইড়, বোয়াল, রুই, কাতল, চিতল ও গলদা চিংড়ি সরাসরি বুকিং করুন। সীমিত শিকার, বরফে প্যাকিং এবং নিজস্ব কোল্ড-চেইন ডেলিভারি।",
      keywords: [
        "নদীর মাছ প্রি অর্ডার",
        "যমুনার বোয়াল মাছ",
        "তাজা আইড় মাছ",
        "চিতল মাছ বুকিং",
      ],
      ogImage: "/images/products/jamuna-big-fish.jpg",
      ogImageAlt: "ভোরের যমুনা নদীর মাছ প্রি-অর্ডার",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/pre-orders",
    title: "Live Dawn River Fish Pre-Order Catch | Sadhyer Bazar",
    description:
      "Reserve fresh wild Jamuna River Ayre, Boal, Rui, Katla, Chital, and Golda prawns landed at dawn. Limited weekly catch packed in food-grade ice with cold-chain home delivery.",
    keywords: [
      "Live river fish preorder Dhaka",
      "Fresh Jamuna fish catch",
      "Wild Boal fish Bangladesh",
      "Jamuna Ayre fish booking",
    ],
    ogImage: "/images/products/jamuna-big-fish.jpg",
    ogImageAlt: "Live Jamuna River Catch Pre-order",
  });
}

export default async function PreOrdersLayout({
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
    { name: isBn ? "প্রি-অর্ডার ক্যাচ" : "Pre-Orders", routePath: "/pre-orders" },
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
