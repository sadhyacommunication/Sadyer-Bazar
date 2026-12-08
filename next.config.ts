import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
const devApiPort = process.env.DEV_API_PORT || "8788";

const nextConfig: NextConfig = {
  ...(isProd ? { output: "export" } : {}),
  images: {
    unoptimized: true, // Required for Cloudflare Pages static/edge asset delivery
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
      {
        protocol: "http",
        hostname: "**",
      },
    ],
  },
  ...(!isProd
    ? {
        async redirects() {
          const legacyRoutes = [
            "/shop",
            "/pre-orders",
            "/checkout",
            "/track-order",
            "/about",
            "/contact",
            "/privacy-policy",
            "/refund-policy",
            "/terms-and-conditions",
            "/login",
            "/become-a-source",
            "/source",
            "/sources",
          ];
          return [
            {
              source: "/",
              destination: "/en",
              permanent: false,
            },
            {
              source: "/product/:slug*",
              destination: "/en/product/:slug*",
              permanent: false,
            },
            {
              source: "/sources/:slug*",
              destination: "/en/sources/:slug*",
              permanent: false,
            },
            ...legacyRoutes.map((route) => ({
              source: route,
              destination: `/en${route}`,
              permanent: false,
            })),
          ];
        },
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: `http://127.0.0.1:${devApiPort}/api/:path*`,
            },
            {
              source: "/:locale(en|bn)/sources/:slug",
              destination: "/:locale/sources?slug=:slug",
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
