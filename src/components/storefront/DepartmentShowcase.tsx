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
  const resolvedSectionKey = (sectionKey || id.replace(/-/g, "_")) as DepartmentSectionKey;

  const activeBadge = pick(badgeTextEn, badgeTextBn);
  const activeTitle = pick(titleEn, headlineBn);

  return (
    <section
      id={id}
      className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-24"
    >
      {/* Clean Minimal Department Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="space-y-1">
          <span className="text-xs font-bold text-[#058E63] tracking-wide block">
            {d.deptPrefix} {toDigits(departmentNumber)} · {activeBadge}
          </span>
          <h2 className="text-xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
            {activeTitle}
          </h2>
        </div>

        <LocaleLink
          href={`/shop?category=${encodeURIComponent(categorySlug)}`}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#058E63] hover:text-[#047852] transition self-start md:self-auto shrink-0"
        >
          <span>
            {d.exploreFullPrefix} {activeBadge} {d.exploreFullSuffix}
          </span>
          <ArrowRight className="w-4 h-4" />
        </LocaleLink>
      </div>

      {/* Clean Editorial Department Banner Carousel */}
      <DepartmentSlider
        sectionId={resolvedSectionKey}
        accentTheme={accentTheme}
        categorySlug={categorySlug}
        defaultLayout={reverseBannerLayout ? "reversed" : "default"}
      />

      {/* 4-Column Curated Department Product Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}
