"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { Product } from "@/types";
import type { DepartmentSectionKey } from "@/lib/sections/schema";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import ProductCard from "./ProductCard";
import DepartmentSlider from "./DepartmentSlider";

export interface DepartmentShowcaseProps {
  id: string;
  sectionKey?: DepartmentSectionKey;
  departmentNumber: string;
  badgeTextEn: string;
  badgeTextBn: string;
  titleEn: string;
  headlineBn: string;
  convincingSubtextBn: string;
  descriptionEn: string;
  originLocation: string;
  bannerImageUrl: string;
  bannerAlt: string;
  highlights: string[];
  pairingTipText: string;
  pairingTargetHref: string;
  pairingTargetLabel: string;
  categorySlug: string;
  accentTheme: "emerald" | "amber" | "terracotta" | "royal";
  reverseBannerLayout?: boolean;
  products: Product[];
}

const THEME_STYLES = {
  emerald: {
    sectionPill: "bg-[#0F3D2E]/10 text-[#0F3D2E] border-[#0F3D2E]/20",
  },
  amber: {
    sectionPill: "bg-amber-900/10 text-amber-900 border-amber-800/20",
  },
  terracotta: {
    sectionPill: "bg-emerald-950/10 text-[#0F3D2E] border-emerald-800/20",
  },
  royal: {
    sectionPill: "bg-[#C83E2B]/10 text-[#C83E2B] border-[#C83E2B]/20",
  },
};

export default function DepartmentShowcase({
  id,
  sectionKey,
  departmentNumber,
  badgeTextEn,
  badgeTextBn,
  titleEn,
  headlineBn,
  categorySlug,
  accentTheme,
  reverseBannerLayout = false,
  products,
}: DepartmentShowcaseProps) {
  const { dict, pick, toDigits } = useI18n();
  const d = dict.storefront.department;
  const theme = THEME_STYLES[accentTheme];
  const resolvedSectionKey = (sectionKey || id.replace(/-/g, "_")) as DepartmentSectionKey;

  const activeBadge = pick(badgeTextEn, badgeTextBn);
  const activeTitle = pick(titleEn, headlineBn);

  return (
    <section
      id={id}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 scroll-mt-28"
    >
      {/* Department Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-extrabold border ${theme.sectionPill}`}
            >
              {d.deptPrefix} {toDigits(departmentNumber)} • {activeBadge}
            </span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-stone-900 tracking-tight">
            {activeTitle}
          </h2>
        </div>

        <LocaleLink
          href={`/shop?category=${encodeURIComponent(categorySlug)}`}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0F3D2E] hover:text-[#C83E2B] transition self-start md:self-auto"
        >
          <span>
            {d.exploreFullPrefix} {activeBadge} {d.exploreFullSuffix}
          </span>
          <ArrowRight className="w-4 h-4" />
        </LocaleLink>
      </div>

      {/* Thematic Department Banner Carousel / Slider */}
      <DepartmentSlider
        sectionId={resolvedSectionKey}
        accentTheme={accentTheme}
        categorySlug={categorySlug}
        defaultLayout={reverseBannerLayout ? "reversed" : "default"}
      />

      {/* 4-Column Curated Department Product Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-6">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}
