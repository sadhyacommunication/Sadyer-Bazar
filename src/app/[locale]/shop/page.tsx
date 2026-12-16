"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, CheckCircle2, Clock } from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import ProductCard from "@/components/storefront/ProductCard";

function ShopContent() {
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get("category") || "all";
  const initialQuery = searchParams.get("q") || "";

  const { products, categories, comingSoonOrderMode } = useStore();
  const { dict, pick } = useI18n();
  const s = dict.pages.shop;

  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "all" | "preorder" | "instock"
  >("all");
  const [sortBy, setSortBy] = useState<"featured" | "price-asc" | "price-desc">(
    "featured"
  );

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        if (!p.isActive) return false;
        if (selectedCategory !== "all" && p.categorySlug !== selectedCategory) {
          return false;
        }
        const isEffectivePreorder =
          p.isPreorder ||
          (p.ownerType === "source" &&
            p.availabilityType === "coming_soon" &&
            (Boolean(p.sourcePreorderEnabled) || comingSoonOrderMode === "preorder"));
        const isComingSoonBlocked =
          !p.isPreorder &&
          p.availabilityType === "coming_soon" &&
          !isEffectivePreorder;
        const hasStock = p.variants.some((v) => v.stockQty > 0);
        if (availabilityFilter === "preorder" && !isEffectivePreorder) return false;
        if (
          availabilityFilter === "instock" &&
          (isEffectivePreorder || isComingSoonBlocked || !hasStock)
        ) {
          return false;
        }

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTitle = p.title.toLowerCase().includes(q);
          const matchBn = p.titleBn.toLowerCase().includes(q);
          const matchCat =
            p.categoryName.toLowerCase().includes(q) ||
            (p.categoryNameBn || "").toLowerCase().includes(q);
          const matchKeywords = p.searchKeywords.some((k) =>
            k.toLowerCase().includes(q)
          );
          return matchTitle || matchBn || matchCat || matchKeywords;
        }
        return true;
      })
      .sort((a, b) => {
        const priceA = a.variants[0]?.price || 0;
        const priceB = b.variants[0]?.price || 0;
        if (sortBy === "price-asc") return priceA - priceB;
        if (sortBy === "price-desc") return priceB - priceA;
        return Number(b.isFeatured) - Number(a.isFeatured);
      });
  }, [products, comingSoonOrderMode, selectedCategory, availabilityFilter, searchQuery, sortBy]);

  return (
    <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Airy Hero-Matched Header Banner */}
      <div className="bg-gradient-to-r from-[#E9F7F1] via-[#F4FBF8] to-[#FFFDF7] border border-emerald-200/80 text-stone-900 rounded-2xl sm:rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-[#058E63] tracking-wide">
            {s.eyebrow}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
            {s.title}
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 max-w-2xl">
            {s.subtitle}
          </p>
        </div>

        <div className="w-full md:w-96 relative shrink-0">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={s.searchPlaceholder}
            className="w-full pl-10 pr-4 py-3 rounded-full bg-white border border-emerald-200/90 focus:border-[#058E63] focus:ring-2 focus:ring-[#058E63]/15 text-stone-900 text-sm focus:outline-none transition"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200/85 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => setSelectedCategory("all")}
            className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              selectedCategory === "all"
                ? "bg-[#058E63] text-white"
                : "bg-[#F6FBF8] border border-emerald-100 text-stone-700 hover:border-emerald-300 hover:text-[#058E63]"
            }`}
          >
            {s.allCategories}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.slug)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                selectedCategory === cat.slug
                  ? "bg-[#058E63] text-white"
                  : "bg-[#F6FBF8] border border-emerald-100 text-stone-700 hover:border-emerald-300 hover:text-[#058E63]"
              }`}
            >
              {pick(cat.name, cat.nameBn)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-[#F4F8F6] border border-emerald-100 p-1 text-xs font-semibold">
            <button
              onClick={() => setAvailabilityFilter("all")}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                availabilityFilter === "all"
                  ? "bg-white text-stone-900 shadow-2xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              {s.filterAll}
            </button>
            <button
              onClick={() => setAvailabilityFilter("preorder")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                availabilityFilter === "preorder"
                  ? "bg-[#D97706] text-white"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <Clock className="w-3 h-3" /> {s.filterPreorder}
            </button>
            <button
              onClick={() => setAvailabilityFilter("instock")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                availabilityFilter === "instock"
                  ? "bg-[#058E63] text-white"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <CheckCircle2 className="w-3 h-3" /> {s.filterInStock}
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <SlidersHorizontal className="w-3.5 h-3.5 text-stone-500" />
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as "featured" | "price-asc" | "price-desc"
                )
              }
              className="bg-[#F8FBF9] border border-stone-200 rounded-xl px-3 py-2 font-semibold text-stone-800 focus:outline-none focus:border-[#058E63]"
            >
              <option value="featured">{s.sortFeatured}</option>
              <option value="price-asc">{s.sortPriceAsc}</option>
              <option value="price-desc">{s.sortPriceDesc}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200/85 p-12 text-center space-y-3">
          <h3 className="text-lg font-bold text-stone-800">{s.emptyTitle}</h3>
          <p className="text-xs text-stone-500">{s.emptySubtitle}</p>
          <button
            onClick={() => {
              setSelectedCategory("all");
              setAvailabilityFilter("all");
              setSearchQuery("");
            }}
            className="px-5 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold cursor-pointer transition"
          >
            {s.resetFilters}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}

function ShopFallback() {
  const { dict } = useI18n();
  return (
    <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-stone-500">
      {dict.pages.shop.loadingCatalog}
    </div>
  );
}

export default function ShopPage() {
  return (
    <Suspense fallback={<ShopFallback />}>
      <ShopContent />
    </Suspense>
  );
}
