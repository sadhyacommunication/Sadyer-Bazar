"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Gift, Check, Plus, ShoppingBag, Tag, ArrowRight } from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";

export default function FamilyComboBuilder() {
  const router = useRouter();
  const { products, comingSoonOrderMode, addToCart, showToast } = useStore();
  const { dict, isBn, pick, formatPrice, formatPercent, toDigits, href } =
    useI18n();
  const cb = dict.storefront.combo;

  const getDefaultVariant = (p: (typeof products)[number]) =>
    p.variants.find((v) => v.isDefault) || p.variants[0];

  // Offer strictly orderable items so a Family Box never injects sold-out or closed items
  const activeProducts = products.filter((p) => {
    if (!p.isActive) return false;
    const defVar = getDefaultVariant(p);
    if (!defVar) return false;
    const isSourcePreorder =
      p.ownerType === "source" &&
      !p.isPreorder &&
      p.availabilityType === "coming_soon" &&
      (Boolean(p.sourcePreorderEnabled) || comingSoonOrderMode === "preorder");
    const isComingSoonBlocked =
      !p.isPreorder && p.availabilityType === "coming_soon" && !isSourcePreorder;
    if (isComingSoonBlocked) return false;
    if (
      p.isPreorder &&
      ((p.preorderCutoffAt &&
        !Number.isNaN(Date.parse(p.preorderCutoffAt)) &&
        Date.parse(p.preorderCutoffAt) < Date.now()) ||
        (p.ownerType !== "source" &&
          p.batchTargetQty > 0 &&
          p.batchBookedQty >= p.batchTargetQty))
    ) {
      return false;
    }
    return p.isPreorder || isSourcePreorder || defVar.stockQty > 0;
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([
    "prod-jamuna-small-fish",
    "prod-gawa-ghee",
    "prod-bogura-shahi-doi",
  ]);

  const toggleProductSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedProducts = activeProducts.filter((p) =>
    selectedIds.includes(p.id)
  );

  const rawBundleTotal = selectedProducts.reduce(
    (sum, p) => sum + (getDefaultVariant(p)?.price || 0),
    0
  );

  const discountRate =
    selectedProducts.length >= 4 ? 0.08 : selectedProducts.length >= 3 ? 0.05 : 0;
  const bundleSavings = Math.round(rawBundleTotal * discountRate);
  const finalBundlePrice = rawBundleTotal - bundleSavings;

  const handleAddCustomBundle = (directCheckout: boolean) => {
    if (selectedProducts.length === 0) return;
    selectedProducts.forEach((prod, idx) => {
      const variant = getDefaultVariant(prod);
      if (variant) {
        addToCart(
          prod,
          variant,
          1,
          prod.cuttingOptions[0],
          !directCheckout && idx === selectedProducts.length - 1
        );
      }
    });
    try {
      sessionStorage.setItem("sb_auto_coupon", "FAMILYBOX8");
    } catch {}
    showToast(
      cb.toastAddedCustom.replace("{count}", toDigits(selectedProducts.length))
    );
    if (directCheckout) {
      router.push(href("/checkout"));
    }
  };

  const handleQuickCuratedCombo = (productIds: string[], comboName: string) => {
    const comboProds = activeProducts.filter((p) => productIds.includes(p.id));
    if (comboProds.length === 0) return;
    comboProds.forEach((prod, idx) => {
      const defVar = getDefaultVariant(prod);
      if (defVar) {
        addToCart(
          prod,
          defVar,
          1,
          prod.cuttingOptions[0],
          idx === comboProds.length - 1
        );
      }
    });
    try {
      sessionStorage.setItem("sb_auto_coupon", "FAMILYBOX8");
    } catch {}
    showToast(cb.toastAddedCurated.replace("{name}", comboName));
  };

  return (
    <section className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8">
      <div className="bg-[#EFF8F4] text-stone-900 rounded-2xl sm:rounded-3xl p-5 sm:p-8 lg:p-10 border border-emerald-200/80 space-y-7">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-emerald-200/70 pb-6">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-emerald-200 text-[#058E63] text-xs font-bold">
              <Gift className="w-3.5 h-3.5" /> {cb.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
              {cb.title}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 max-w-2xl">
              {cb.subtitleBeforeCode}{" "}
              <code className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[#046245] font-mono font-bold">
                FAMILYBOX8
              </code>
              .
            </p>
          </div>

          <div className="flex items-center gap-2.5 bg-white border border-emerald-200/80 px-4 py-3 rounded-xl shrink-0">
            <Tag className="w-4 h-4 text-[#058E63] shrink-0" />
            <div className="text-xs">
              <span className="text-stone-500 font-medium block">
                {cb.activePromosLabel}
              </span>
              <span className="font-mono font-bold text-[#046245]">
                SADHYER100 · JAMUNA10 · FAMILYBOX8
              </span>
            </div>
          </div>
        </div>

        {/* 2 Ready-Made 1-Click Curated Boxes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-stone-200/85 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-[#D97706] block">
                {cb.popularBadge}
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-stone-900">
                {cb.feastTitle}
              </h3>
              <p className="text-xs text-stone-500">{cb.feastDesc}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleQuickCuratedCombo(
                  [
                    "prod-jamuna-small-fish",
                    "prod-jamuna-big-fish",
                    "prod-gawa-ghee",
                  ],
                  cb.feastTitle
                )
              }
              className="px-4 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold shrink-0 transition cursor-pointer"
            >
              {cb.feastCta}
            </button>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-stone-200/85 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-[#058E63] block">
                {cb.stapleBadge}
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-stone-900">
                {cb.breakfastTitle}
              </h3>
              <p className="text-xs text-stone-500">{cb.breakfastDesc}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleQuickCuratedCombo(
                  [
                    "prod-bogura-shahi-doi",
                    "prod-red-rice",
                    "prod-deshi-eggs",
                    "prod-sundarban-honey",
                  ],
                  cb.breakfastTitle
                )
              }
              className="px-4 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold shrink-0 transition cursor-pointer"
            >
              {cb.breakfastCta}
            </button>
          </div>
        </div>

        {/* Interactive Custom Box Item Picker */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {activeProducts.slice(0, 8).map((prod) => {
              const isSelected = selectedIds.includes(prod.id);
              const firstVar = getDefaultVariant(prod);
              const pTitle = pick(prod.title, prod.titleBn);
              const pCat = pick(prod.categoryName, prod.categoryNameBn);
              const vLabel = firstVar ? pick(firstVar.label, firstVar.labelBn) : "";

              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => toggleProductSelection(prod.id)}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer relative flex flex-col justify-between bg-white ${
                    isSelected
                      ? "border-2 border-[#058E63] shadow-[0_6px_18px_rgba(5,142,99,0.09)]"
                      : "border-stone-200/85 hover:border-emerald-300"
                  }`}
                >
                  <div>
                    <div className="relative aspect-square rounded-xl overflow-hidden bg-[#F4F8F6] p-2 mb-2.5 border border-stone-100">
                      <img
                        src={prod.primaryImage}
                        alt={pTitle}
                        className="w-full h-full object-contain rounded-lg block"
                      />
                      <span
                        className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition ${
                          isSelected
                            ? "bg-[#058E63] text-white"
                            : "bg-white border border-stone-200 text-stone-600"
                        }`}
                      >
                        {isSelected ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </div>
                    <p className="text-[10px] font-semibold text-[#058E63] truncate">
                      {pCat}
                    </p>
                    <p className="text-xs font-bold text-stone-900 line-clamp-2 leading-snug mt-0.5">
                      {pTitle}
                    </p>
                  </div>

                  <div className="pt-2 mt-2 border-t border-stone-100 flex items-center justify-between text-xs gap-1">
                    <span className="text-stone-400 truncate text-[11px]">
                      {vLabel}
                    </span>
                    <strong className="font-extrabold text-[#058E63] shrink-0">
                      {formatPrice(firstVar?.price || 0)}
                    </strong>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right 4 Cols: Live Custom Box Summary */}
          <div className="lg:col-span-4 bg-white text-stone-900 rounded-2xl border border-emerald-200/85 p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span className="text-[11px] font-bold text-[#058E63]">
                  {cb.summaryEyebrow}
                </span>
                <h3 className="text-lg font-extrabold text-stone-900">
                  {toDigits(selectedProducts.length)} {cb.selectedCountSuffix}
                </h3>
              </div>
              {discountRate > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-[#FFF3E8] border border-[#F7D1AE] text-[#D95D24] text-xs font-bold">
                  {formatPercent(Math.round(discountRate * 100))} {cb.offSuffix}
                </span>
              )}
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
              {selectedProducts.map((item) => {
                const iTitle = pick(item.title, item.titleBn);
                const defVar = getDefaultVariant(item);
                const iVar = defVar
                  ? pick(defVar.label, defVar.labelBn)
                  : "";
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between py-1.5 border-b border-stone-100 last:border-b-0 tabular-nums"
                  >
                    <span className="font-medium text-stone-700 truncate pr-2">
                      {iTitle} ({iVar})
                    </span>
                    <span className="font-bold text-stone-900 shrink-0">
                      {formatPrice(defVar?.price || 0)}
                    </span>
                  </div>
                );
              })}
            </div>

            {selectedProducts.length < 3 && (
              <p className="text-[11px] font-semibold text-[#B45309] bg-amber-50/90 border border-amber-200/80 rounded-xl px-3 py-2">
                {isBn
                  ? `৫%–৮% বান্ডেল ছাড় পেতে আরও ${toDigits(3 - selectedProducts.length)}টি পণ্য বেছে নিন`
                  : `Select ${3 - selectedProducts.length} more item${
                      3 - selectedProducts.length === 1 ? "" : "s"
                    } to unlock 5%–8% bundle savings`}
              </p>
            )}

            <div className="p-3.5 rounded-xl bg-[#F8FBF9] border border-emerald-100 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-stone-500">
                <span>{cb.regularPrice}</span>
                <span>{formatPrice(rawBundleTotal)}</span>
              </div>
              <div className="flex justify-between text-[#058E63] font-semibold">
                <span>{cb.bundleSavings}</span>
                <span>- {formatPrice(bundleSavings)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-stone-900 pt-1.5 border-t border-emerald-100">
                <span>{cb.boxTotal}</span>
                <span className="text-[#058E63]">
                  {formatPrice(finalBundlePrice)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={selectedProducts.length === 0}
                onClick={() => handleAddCustomBundle(true)}
                className="w-full py-3 px-4 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>{cb.orderNowCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={selectedProducts.length === 0}
                onClick={() => handleAddCustomBundle(false)}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#ECF8F3] disabled:opacity-50 disabled:cursor-not-allowed border border-[#058E63] text-[#058E63] font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{cb.addToBasketCta}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
