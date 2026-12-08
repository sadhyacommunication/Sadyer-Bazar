import type { MetadataRoute } from "next";
import { SITE_URL } from "@/i18n/seo";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/api/",
          "/checkout",
          "/en/checkout",
          "/bn/checkout",
          "/login",
          "/en/login",
          "/bn/login",
          "/source",
          "/en/source",
          "/bn/source",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
