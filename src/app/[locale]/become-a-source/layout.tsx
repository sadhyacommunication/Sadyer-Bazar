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
      routePath: "/become-a-source",
      title: "সোর্স হিসেবে যোগ দিন — খামারি ও উৎপাদক নিবন্ধন | সাধ্যের বাজার",
      description:
        "গ্রামের খাঁটি গাওয়া ঘি, খেজুরের গুড় ও দেশি মুরগির ডিম সরাসরি সাধ্যের বাজারে সরবরাহ করুন। নিরাপদ এনআইডি যাচাইকরণ ও ন্যায্য মূল্য।",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/become-a-source",
    title: "Become a Source — Village Farmer & Producer Registration | Sadhyer Bazar",
    description:
      "Supply pure village Gawa Ghee, Date-Palm Jaggery, and Deshi Eggs directly through Sadhyer Bazar with verified onboarding and guaranteed source payouts.",
  });
}

export default function BecomeSourceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
