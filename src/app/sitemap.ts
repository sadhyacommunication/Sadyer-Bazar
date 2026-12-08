import type { MetadataRoute } from "next";
import { INITIAL_PRODUCTS } from "@/services/seedData";
import { LOCALES } from "@/i18n/config";
import { buildLanguageAlternates, localizedAbsoluteUrl } from "@/i18n/seo";

export const dynamic = "force-static";

const STATIC_ROUTES: Array<{
  routePath: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
  priority: number;
}> = [
  { routePath: "/", changeFrequency: "daily", priority: 1.0 },
  { routePath: "/shop", changeFrequency: "daily", priority: 0.9 },
  { routePath: "/pre-orders", changeFrequency: "hourly", priority: 0.95 },
  { routePath: "/sources", changeFrequency: "daily", priority: 0.85 },
  { routePath: "/become-a-source", changeFrequency: "weekly", priority: 0.85 },
  { routePath: "/track-order", changeFrequency: "weekly", priority: 0.7 },
  { routePath: "/contact", changeFrequency: "monthly", priority: 0.8 },
  { routePath: "/about", changeFrequency: "monthly", priority: 0.85 },
  { routePath: "/privacy-policy", changeFrequency: "monthly", priority: 0.6 },
  {
    routePath: "/terms-and-conditions",
    changeFrequency: "monthly",
    priority: 0.6,
  },
  { routePath: "/refund-policy", changeFrequency: "monthly", priority: 0.6 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.flatMap(
    ({ routePath, changeFrequency, priority }) => {
      const languages = buildLanguageAlternates(routePath);
      return LOCALES.map((locale) => ({
        url: localizedAbsoluteUrl(locale, routePath),
        lastModified: now,
        changeFrequency,
        priority,
        alternates: { languages },
      }));
    }
  );

  const productEntries: MetadataRoute.Sitemap = INITIAL_PRODUCTS.flatMap(
    (product) => {
      const routePath = `/product/${product.slug}`;
      const languages = buildLanguageAlternates(routePath);
      const lastModified = new Date(product.createdAt);
      return LOCALES.map((locale) => ({
        url: localizedAbsoluteUrl(locale, routePath),
        lastModified,
        changeFrequency: "daily" as const,
        priority: 0.85,
        alternates: { languages },
      }));
    }
  );

  return [...staticEntries, ...productEntries];
}
