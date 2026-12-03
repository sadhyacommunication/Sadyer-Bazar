"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft, Compass, ShoppingBag } from "lucide-react";
import { DEFAULT_LOCALE, parseLocaleFromPath, type Locale } from "@/i18n/config";
import { LocaleProvider, useI18n } from "@/i18n/context";
import { readLocaleCookieClient } from "@/i18n/href";
import LocaleLink from "@/i18n/LocaleLink";
import Navbar from "@/components/layout/Navbar";
import SlideCart from "@/components/storefront/SlideCart";
import Footer from "@/components/layout/Footer";
import ProductDetailClient from "./[locale]/product/[slug]/ProductDetailClient";

function NotFoundBody() {
  const { dict } = useI18n();
  const nf = dict.common.notFound;

  return (
    <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-6">
      <div className="w-16 h-16 rounded-2xl bg-[#ECF8F3] border border-emerald-100 text-[#058E63] flex items-center justify-center mx-auto">
        <Compass className="w-8 h-8" />
      </div>
      <div className="space-y-2">
        <span className="text-xs font-bold uppercase tracking-widest text-[#058E63]">
          {nf.eyebrow}
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-stone-900">
          {nf.title}
        </h1>
        <p className="text-sm text-stone-600 max-w-md mx-auto">
          {nf.description}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <LocaleLink
          href="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs sm:text-sm font-bold transition"
        >
          <ArrowLeft className="w-4 h-4" /> {nf.backHome}
        </LocaleLink>
        <LocaleLink
          href="/shop"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-[#ECF8F3] border border-[#058E63] text-[#058E63] text-xs sm:text-sm font-bold transition"
        >
          <ShoppingBag className="w-4 h-4" /> {nf.browseShop}
        </LocaleLink>
      </div>
    </div>
  );
}

export default function NotFoundPage() {
  const pathname = usePathname();
  const [detectedLocale, setDetectedLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [dynamicProductSlug, setDynamicProductSlug] = useState<string | null>(
    null
  );

  useEffect(() => {
    const currentPath =
      pathname ||
      (typeof window !== "undefined" ? window.location.pathname : "");

    const pathLocale = parseLocaleFromPath(currentPath);
    const resolvedLocale = pathLocale ?? readLocaleCookieClient() ?? DEFAULT_LOCALE;
    setDetectedLocale(resolvedLocale);

    // Match both localized (/en/product/<slug>, /bn/product/<slug>) and legacy (/product/<slug>)
    const productMatch = currentPath.match(/^(?:\/(?:en|bn))?\/product\/([^/?#]+)\/?$/);
    if (productMatch?.[1]) {
      try {
        setDynamicProductSlug(decodeURIComponent(productMatch[1]));
      } catch {
        setDynamicProductSlug(productMatch[1]);
      }
    } else {
      setDynamicProductSlug(null);
    }
  }, [pathname]);

  return (
    <LocaleProvider locale={detectedLocale}>
      <Navbar />
      <SlideCart />
      <main className="flex-1">
        {dynamicProductSlug ? (
          <ProductDetailClient slug={dynamicProductSlug} />
        ) : (
          <NotFoundBody />
        )}
      </main>
      <Footer />
    </LocaleProvider>
  );
}
