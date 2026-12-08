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
      routePath: "/login",
      title: "সোর্স লগইন | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজার ভেরিফায়েড সোর্স পোর্টালে গুগল বা ইমেইল ও পাসওয়ার্ড দিয়ে নিরাপদে লগইন করুন।",
      noIndex: true,
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/login",
    title: "Source Sign In | Sadhyer Bazar",
    description:
      "Sign in securely to your Sadhyer Bazar Source Portal with Google or email and password.",
    noIndex: true,
  });
}

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
