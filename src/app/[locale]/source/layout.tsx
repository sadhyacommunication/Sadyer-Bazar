import type { Metadata } from "next";
import { isLocale, type Locale } from "@/i18n/config";
import { buildLocalizedMetadata } from "@/i18n/seo";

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
      routePath: "/source",
      title: "সোর্স পোর্টাল | সাধ্যের বাজার",
      description:
        "আপনার সোর্স আবেদন যাচাইকরণের অবস্থা, পেআউট অ্যাকাউন্ট এবং ইন-অ্যাপ নোটিফিকেশন দেখুন।",
      noIndex: true,
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/source",
    title: "Source Portal | Sadhyer Bazar",
    description:
      "Check your Sadhyer Bazar Source verification status, payout account, and in-app notifications.",
    noIndex: true,
  });
}

export default function SourcePortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
