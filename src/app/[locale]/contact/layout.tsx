import type { Metadata } from "next";
import { isLocale, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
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
      routePath: "/contact",
      title: "যোগাযোগ ও কাস্টমার কেয়ার হেল্পডেস্ক | সাধ্যের বাজার",
      description:
        "সাধ্যের বাজার কাস্টমার সাপোর্ট হটলাইন (০১৭১৩-৪৭৭৭৮০), ১-ক্লিক হোয়াটসঅ্যাপ সাপোর্ট, ঢাকা প্রধান কার্যালয় (নিকেতন, গুলশান) ও বগুড়ার ধুনট ওয়্যারহাউজের ঠিকানা।",
      keywords: [
        "সাধ্যের বাজার ফোন নম্বর",
        "সাধ্যের বাজার কাস্টমার কেয়ার",
        "সাধ্যের বাজার যোগাযোগ",
      ],
    });
  }

  return buildLocalizedMetadata({
    locale: "en",
    routePath: "/contact",
    title: "Contact & Customer Care Helpdesk | Sadhyer Bazar",
    description:
      "Reach Sadhyer Bazar customer care hotline (01713-477780), 1-click WhatsApp support, Dhaka head office (Niketan, Gulshan), and Bogura Dhunot rural sourcing hub.",
    keywords: [
      "Sadhyer Bazar contact hotline",
      "Sadhyer Bazar customer support",
      "Sadhyer Bazar WhatsApp order",
      "Dhaka organic grocery support",
    ],
  });
}

export default async function ContactLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const isBn = locale === "bn";
  const dict = getDictionary(locale);

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: isBn ? "bn-BD" : "en-BD",
    mainEntity: dict.contact.faq.items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  const breadcrumbSchema = buildBreadcrumbJsonLd(locale, [
    { name: isBn ? "হোম" : "Home", routePath: "/" },
    { name: isBn ? "যোগাযোগ" : "Contact", routePath: "/contact" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {children}
    </>
  );
}
