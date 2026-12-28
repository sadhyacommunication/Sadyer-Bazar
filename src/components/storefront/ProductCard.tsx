"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, ShoppingBag, Sprout, Star } from "lucide-react";
import { Product } from "@/types";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";

export default function ProductCard({ product }: { product: Product }) {
  const router = useRouter();
  const { addToCart, sourceProfilesById, comingSoonOrderMode } = useStore();
  const { dict, isBn, pick, formatPrice, formatPercent, toDigits, href } = useI18n();
  const pc = dict.storefront.productCard;

  const verifiedSource =
    product.ownerType === "source" && product.sourceId
      ? sourceProfilesById[product.sourceId] || null
      : null;
  const isComingSoon =
    !product.isPreorder && product.availabilityType === "coming_soon";
  const isSourcePreorder =
    product.ownerType === "source" &&
    isComingSoon &&
    (Boolean(product.sourcePreorderEnabled) || comingSoonOrderMode === "preorder");
  const isComingSoonBlocked = isComingSoon && !isSourcePreorder;

  const defaultVariant =
    product.variants.find((v) => v.isDefault) || product.variants[0];
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    defaultVariant?.id || ""
  );

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) || defaultVariant;
  const isPreorderExpired = Boolean(
    product.isPreorder &&
      product.preorderCutoffAt &&
      !Number.isNaN(Date.parse(product.preorderCutoffAt)) &&
      Date.parse(product.preorderCutoffAt) < Date.now()
  );
  const isBatchFull = Boolean(
    product.isPreorder &&
      product.ownerType !== "source" &&
      product.batchTargetQty > 0 &&
      product.batchBookedQty >= product.batchTargetQty
  );
  const isPreorderClosed = isPreorderExpired || isBatchFull;
  const isOutOfStock =
    !product.isPreorder &&
    !isSourcePreorder &&
    (!activeVariant || activeVariant.stockQty <= 0);

  const remainingSlots = isPreorderClosed
    ? 0
    : Math.max(1, product.batchTargetQty - product.batchBookedQty);

  const discountPercent =
    activeVariant?.compareAtPrice &&
    activeVariant.compareAtPrice > activeVariant.price
      ? Math.round(
          ((activeVariant.compareAtPrice - activeVariant.price) /
            activeVariant.compareAtPrice) *
            100
        )
      : 0;

  const displayTitle = pick(product.title, product.titleBn);
  const displayCategory = pick(product.categoryName, product.categoryNameBn);
  const displayDelivery =
    pick(product.expectedDeliveryDate, product.expectedDeliveryDateBn) ||
    pc.nextCatchFallback;
  const displayUnit =
    dict.common.units[product.unitType] || product.unitType;

  const handleOneClickOrder = () => {
    if (!activeVariant || isOutOfStock || isComingSoonBlocked || isPreorderClosed) return;
    addToCart(product, activeVariant, 1, undefined, false);
    router.push(href("/checkout"));
  };

  return (
    <article className="group bg-white rounded-2xl border border-stone-200/80 hover:border-emerald-300/90 hover:shadow-[0_10px_28px_rgba(5,142,99,0.08)] transition-all duration-200 flex flex-col justify-between overflow-hidden h-full">
      {/* 1. Clean Light Product Image Stage */}
      <div className="relative aspect-square overflow-hidden bg-[#F4F8F6] border-b border-stone-100">
        <LocaleLink
          href={`/product/${product.slug}`}
          className="flex items-center justify-center w-full h-full p-2.5 sm:p-3.5"
        >
          <img
            src={product.primaryImage}
            alt={displayTitle}
            className="w-full h-full object-contain rounded-xl group-hover:scale-[1.04] transition-transform duration-300"
            loading="lazy"
          />
        </LocaleLink>

        {/* Minimal Top Corner Badges */}
        {product.isPreorder ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-white/95 border border-emerald-200/90 text-[#058E63] text-[10px] font-bold shadow-2xs pointer-events-none">
            {pc.preOrderBadge}
          </span>
        ) : isSourcePreorder ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-emerald-50/95 border border-emerald-300 text-[#045D41] text-[10px] font-bold shadow-2xs pointer-events-none inline-flex items-center gap-1">
            <Calendar className="w-2.5 h-2.5" />
            <span>{isBn ? "মৌসুমি প্রি-অর্ডার" : "Harvest Pre-Order"}</span>
          </span>
        ) : isComingSoon ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-amber-50/95 border border-amber-300 text-amber-900 text-[10px] font-bold shadow-2xs pointer-events-none inline-flex items-center gap-1">
            <Calendar className="w-2.5 h-2.5" />
            <span>{isBn ? "শীঘ্রই আসছে" : "Coming Soon"}</span>
          </span>
        ) : null}

        {discountPercent > 0 && (
          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[#FFF3E8] border border-[#F7D1AE] text-[#D95D24] text-[10px] font-bold pointer-events-none">
            -{formatPercent(discountPercent)}
          </span>
        )}
      </div>

      {/* 2. Clean Product Details */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          {/* Category & Rating */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#058E63] truncate">
              {displayCategory}
            </span>
            <span className="inline-flex items-center gap-1 text-stone-500 font-medium shrink-0">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              <span className="text-stone-700 font-semibold">
                {toDigits(product.rating)}
              </span>
            </span>
          </div>

          {/* Product Title */}
          <LocaleLink
            href={`/product/${product.slug}`}
            className="text-[13px] sm:text-sm font-bold text-stone-900 group-hover:text-[#058E63] line-clamp-2 leading-snug transition block min-h-[2.4rem]"
            title={displayTitle}
          >
            {displayTitle}
          </LocaleLink>

          {/* Verified Village Source Pill (STRICTLY for owner_type = 'source', NEVER on Admin's own products) */}
          {verifiedSource && (
            <LocaleLink
              href={`/sources/${verifiedSource.slug}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50/80 hover:bg-emerald-100 border border-emerald-200/70 text-[10px] font-bold text-[#046245] max-w-full transition"
            >
              <Sprout className="w-3 h-3 text-[#058E63] shrink-0" />
              <span className="truncate">
                {pick(
                  verifiedSource.businessName || verifiedSource.fullName,
                  verifiedSource.businessNameBn || verifiedSource.fullNameBn
                )}{" "}
                · {verifiedSource.district}
              </span>
              {(verifiedSource.reviewCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 pl-1 border-l border-emerald-200 text-amber-800 shrink-0">
                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                  <span>{toDigits((verifiedSource.avgRating ?? 0).toFixed(1))}</span>
                </span>
              )}
            </LocaleLink>
          )}

          {/* Weight / Pack Variant Selector */}
          {product.variants.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-nowrap">
              {product.variants.map((variant) => {
                const active = variant.id === activeVariant?.id;
                const vLabel = pick(variant.label, variant.labelBn);
                const variantOut =
                  !product.isPreorder &&
                  !isSourcePreorder &&
                  variant.stockQty <= 0;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-semibold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                      active
                        ? "bg-[#ECF8F3] border-[#058E63]/70 text-[#046245]"
                        : variantOut
                        ? "bg-stone-50 border-stone-200 text-stone-400 line-through"
                        : "bg-white border-stone-200 text-stone-600 hover:border-stone-300 hover:text-stone-900"
                    }`}
                  >
                    {vLabel}
                  </button>
                );
              })}
            </div>
          )}

          {/* Subtle Pre-Order Batch Line OR Coming Soon Date Line */}
          {product.isPreorder ? (
            <div
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[10px] sm:text-[11px] ${
                isPreorderClosed
                  ? "bg-amber-50/90 border-amber-200 text-amber-900"
                  : "bg-[#F6FBF8] border-emerald-100"
              }`}
            >
              <span className="text-stone-600 font-medium truncate">
                {displayDelivery}
              </span>
              <span
                className={`font-bold shrink-0 ${
                  isPreorderClosed ? "text-amber-800" : "text-[#058E63]"
                }`}
              >
                {isPreorderClosed
                  ? isBn
                    ? "বুকিং বন্ধ"
                    : "Batch Closed"
                  : `${toDigits(remainingSlots)} ${displayUnit} ${pc.leftSuffix}`}
              </span>
            </div>
          ) : isComingSoon && product.availableFromDate ? (
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] sm:text-[11px] font-semibold border ${
                isSourcePreorder
                  ? "bg-emerald-50/80 border-emerald-200 text-[#045D41]"
                  : "bg-amber-50 border-amber-200/80 text-amber-900"
              }`}
            >
              <Calendar className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {isSourcePreorder
                  ? isBn
                    ? `সম্ভাব্য সংগ্রহ: ${product.availableFromDate}`
                    : `Est. Harvest: ${product.availableFromDate}`
                  : isBn
                    ? `সম্ভাব্য তারিখ: ${product.availableFromDate}`
                    : `Available around ${product.availableFromDate}`}
              </span>
            </div>
          ) : null}
        </div>

        {/* Price & Action Row */}
        <div className="pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2 mt-auto">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-[15px] sm:text-base font-extrabold text-[#058E63] leading-none">
                {formatPrice(activeVariant?.price || 0)}
              </span>
              {activeVariant?.compareAtPrice &&
                activeVariant.compareAtPrice > activeVariant.price && (
                  <span className="text-[11px] text-stone-400 line-through font-medium leading-none">
                    {formatPrice(activeVariant.compareAtPrice)}
                  </span>
                )}
            </div>
            <span className="text-[10px] sm:text-[11px] text-stone-400 font-medium truncate block leading-tight mt-1">
              {activeVariant
                ? pick(activeVariant.label, activeVariant.labelBn)
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isComingSoonBlocked ? (
              <LocaleLink
                href={`/product/${product.slug}`}
                className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-amber-100 text-amber-900 font-bold text-[10px] sm:text-xs flex items-center justify-center whitespace-nowrap"
              >
                {isBn ? "শীঘ্রই আসছে" : "Coming Soon"}
              </LocaleLink>
            ) : isPreorderClosed ? (
              <span className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold text-[10px] sm:text-xs flex items-center justify-center whitespace-nowrap">
                {isBn ? "বুকিং শেষ" : "Batch Closed"}
              </span>
            ) : isOutOfStock ? (
              <span className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-stone-100 border border-stone-200 text-stone-500 font-bold text-[10px] sm:text-xs flex items-center justify-center whitespace-nowrap">
                {isBn ? "স্টক শেষ" : "Out of Stock"}
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    activeVariant && addToCart(product, activeVariant, 1)
                  }
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-stone-200 bg-white hover:border-[#058E63] hover:bg-[#ECF8F3] text-stone-700 hover:text-[#058E63] transition flex items-center justify-center cursor-pointer"
                  title={pc.addToBasketTitle}
                  aria-label={pc.addToBasketTitle}
                >
                  <ShoppingBag className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleOneClickOrder}
                  className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white font-bold text-[11px] sm:text-xs transition flex items-center justify-center cursor-pointer whitespace-nowrap"
                  title={
                    product.isPreorder || isSourcePreorder
                      ? pc.oneClickPreOrderTitle
                      : pc.oneClickOrderTitle
                  }
                >
                  <span>
                    {product.isPreorder || isSourcePreorder
                      ? pc.preOrderCta
                      : pc.orderCta}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
