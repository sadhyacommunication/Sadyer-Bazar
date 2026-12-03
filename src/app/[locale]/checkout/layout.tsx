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
      routePath: "/checkout",
      title: "নিরাপদ ১-ক্লিক চেকআউট | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজার নিরাপদ চেকআউট। ক্যাশ অন ডেলিভারি ও বাংলা QR পেমেন্টের মাধ্যমে সহজে অর্ডার সম্পন্ন করুন।",
      noIndex: true,
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/checkout",
    title: "Secure 1-Click Checkout | Sadhyer Bazar",
    description:
      "Complete your Sadhyer Bazar order securely with Cash on Delivery or instant Bangla QR Pay.",
    noIndex: true,
  });
}

export default function CheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
