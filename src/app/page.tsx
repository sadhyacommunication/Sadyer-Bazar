"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { readLocaleCookieClient } from "@/i18n/href";

/**
 * Static root fallback page.
 * In production, Cloudflare Worker (`functions/worker.ts`) intercepts `/` at the edge
 * and issues a 302 redirect to `/en` (or `/bn` when `sb_locale=bn` is set).
 * This client fallback guarantees static previews or direct file serving still land cleanly.
 */
export default function RootRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    const preferred = readLocaleCookieClient() ?? DEFAULT_LOCALE;
    const search = typeof window !== "undefined" ? window.location.search : "";
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    router.replace(`/${preferred}${search}${hash}`);
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] text-[#0F3D2E] px-4">
      <div className="text-center space-y-2">
        <p className="text-sm font-bold tracking-wide">Sadhyer Bazar</p>
        <p className="text-xs text-stone-500">Redirecting to storefront...</p>
      </div>
    </div>
  );
}
