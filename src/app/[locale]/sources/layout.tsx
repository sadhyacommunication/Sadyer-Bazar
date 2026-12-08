import type { Metadata } from "next";
import { isLocale, type Locale } from "@/i18n/config";
import { buildLanguageAlternates, localizedAbsoluteUrl } from "@/i18n/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";
  const routePath = "/sources";
  const canonical = localizedAbsoluteUrl(locale, routePath);

  const title = isBn
    ? "ভেরিফায়েড গ্রামীণ সোর্স ও খামারি | সাধ্যের বাজার"
    : "Verified Village Sources & Farmers | Sadhyer Bazar";
  const description = isBn
    ? "সাধ্যের বাজারের যাচাইকৃত গ্রামীণ খামারি ও উৎপাদনকারীদের তালিকা এবং তাদের খাঁটি পণ্যসমূহ দেখুন।"
    : "Meet Sadhyer Bazar's verified rural farmers and producers across Bangladesh and explore their authentic village products.";

  return {
    title,
    description,
    alternates: {
      canonical,
      languages: buildLanguageAlternates(routePath),
    },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: isBn ? "সাধ্যের বাজার" : "Sadhyer Bazar",
      locale: isBn ? "bn_BD" : "en_BD",
      type: "website",
    },
  };
}

export default function SourcesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
