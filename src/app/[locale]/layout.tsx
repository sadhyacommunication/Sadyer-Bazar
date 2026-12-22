import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LOCALES, isLocale, type Locale } from "@/i18n/config";
import { LocaleProvider } from "@/i18n/context";
import { buildLocalizedMetadata, buildSiteSchemas } from "@/i18n/seo";
import Navbar from "@/components/layout/Navbar";
import SlideCart from "@/components/storefront/SlideCart";
import Footer from "@/components/layout/Footer";
import PwaInstallExperience from "@/components/pwa/PwaInstallExperience";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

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
      routePath: "/",
      title:
        "সাধ্যের বাজার | যমুনা নদীর তাজা মাছ, খাঁটি গাওয়া ঘি ও বগুড়ার শাহী দই",
      description:
        "১০০% ফরমালিন ও কেমিক্যালমুক্ত যমুনা নদীর বুনো মাছ, সিরাজগঞ্জের খাঁটি গাওয়া ঘি, বগুড়ার মাটির সরার শাহী দই, গ্রামের দেশি মুরগি, ডিম এবং দিনাজপুরের কাটারিভোগ ও লাল চাল সরাসরি হোম ডেলিভারিতে অর্ডার করুন।",
      keywords: [
        "সাধ্যের বাজার",
        "যমুনা নদীর মাছ",
        "খাঁটি গাওয়া ঘি",
        "বগুড়ার শাহী দই",
        "দেশি মুরগি",
        "দেশি মুরগির ডিম",
        "কাটারিভোগ চাল",
        "ঢেঁকি ছাঁটা লাল চাল",
        "অর্গানিক খাদ্যপণ্য বাংলাদেশ",
      ],
      ogImage: "/images/banners/hero-jamuna-river-dawn.jpg",
      ogImageAlt: "সাধ্যের বাজার — গ্রামের পণ্য শহরে, আপনার ঘরে",
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/",
    title:
      "Sadhyer Bazar | Fresh Jamuna River Fish, Pure Gawa Ghee & Bogura Doi",
    description:
      "Order 100% formalin and chemical-free wild Jamuna River Fish, Sirajganj Pure Gawa Ghee, Authentic Clay-Pot Bogura Shahi Doi, Free-Range Deshi Chicken, Eggs, Kataribhog, Basmati & Full-Fiber Red Rice with nationwide home delivery across Bangladesh.",
    keywords: [
      "Sadhyer Bazar",
      "Jamuna river fish online Bangladesh",
      "Pure Gawa Ghee price in BD",
      "Bogura Shahi Doi online delivery",
      "Deshi chicken meat Dhaka",
      "Deshi chicken eggs",
      "Kataribhog rice Bangladesh",
      "Unpolished red rice",
      "Organic food delivery Dhaka",
    ],
    ogImage: "/images/banners/hero-jamuna-river-dawn.jpg",
    ogImageAlt: "Sadhyer Bazar — Village Freshness in the City, at Your Home",
  });
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  if (!isLocale(rawLocale)) {
    notFound();
  }
  const locale: Locale = rawLocale;
  const { websiteSchema, storeSchema } = buildSiteSchemas(locale);

  return (
    <LocaleProvider locale={locale}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(storeSchema) }}
      />
      <Navbar />
      <SlideCart />
      <main className="flex-1">{children}</main>
      <Footer />
      <PwaInstallExperience />
    </LocaleProvider>
  );
}
