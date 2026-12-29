"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Sprout,
  Star,
} from "lucide-react";
import { Product } from "@/types";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";

export default function ProductCard({ product }: { product: Product }) {
  const router = useRouter();
  const {
    cart,
    addToCart,
    updateCartQty,
    sourceProfilesById,
    comingSoonOrderMode,
  } = useStore();
  const { dict, isBn, pick, formatPrice, formatPercent, toDigits, href } =
    useI18n();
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
    (Boolean(product.sourcePreorderEnabled) ||
      comingSoonOrderMode === "preorder");
  const isComingSoonBlocked = isComingSoon && !isSourcePreorder;

  const defaultVariant =
    product.variants.find((v) => v.isDefault) || product.variants[0];
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    defaultVariant?.id || ""
  );
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    if (!justAdded) return;
    const t = window.setTimeout(() => setJustAdded(false), 1100);
    return () => window.clearTimeout(t);
  }, [justAdded]);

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
  const isUnavailable = isComingSoonBlocked || isPreorderClosed || isOutOfStock;

  const remainingSlots = isPreorderClosed
    ? 0
    : Math.max(1, product.batchTargetQty - product.batchBookedQty);
  const batchProgressPct =
    product.batchTargetQty > 0
      ? Math.min(
          100,
          Math.max(
            8,
            Math.round((product.batchBookedQty / product.batchTargetQty) * 100)
          )
        )
      : 0;

  const isLowReadyStock =
    !product.isPreorder &&
    !isComingSoon &&
    Boolean(
      activeVariant && activeVariant.stockQty > 0 && activeVariant.stockQty <= 5
    );

  // Match active variant in basket for inline grocery quantity stepper
  const defaultCut =
    product.cuttingOptions.length > 0 ? product.cuttingOptions[0] : undefined;
  const matchingCartItem = activeVariant
    ? cart.find(
        (ci) =>
          ci.productId === product.id &&
          ci.variantId === activeVariant.id &&
          (ci.cuttingPreference || "std") === (defaultCut || "std")
      ) ||
      cart.find(
        (ci) => ci.productId === product.id && ci.variantId === activeVariant.id
      )
    : undefined;
  const inCartQty = matchingCartItem?.quantity || 0;
  const maxAllowedQty = product.isPreorder
    ? product.ownerType !== "source" && product.batchTargetQty > 0
      ? Math.max(1, Math.min(25, remainingSlots))
      : 25
    : Math.max(1, Math.min(25, activeVariant?.stockQty ?? 25));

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
  const displayOrigin = pick(product.originSource, product.originSourceBn);
  const displayDelivery =
    pick(product.expectedDeliveryDate, product.expectedDeliveryDateBn) ||
    pc.nextCatchFallback;
  const displayUnit = dict.common.units[product.unitType] || product.unitType;
  const hasVerifiedReviews = (product.reviewCount || 0) > 0;

  const handleQuickAddToBasket = () => {
    if (!activeVariant || isUnavailable) return;
    addToCart(product, activeVariant, 1, undefined, false);
    setJustAdded(true);
  };

  const handleOneClickOrder = () => {
    if (!activeVariant || isUnavailable) return;
    if (!matchingCartItem) {
      addToCart(product, activeVariant, 1, undefined, false);
    }
    router.push(href("/checkout"));
  };

  return (
    <article
      className={`group bg-white rounded-2xl border transition-all duration-200 flex flex-col justify-between overflow-hidden h-full ${
        inCartQty > 0
          ? "border-[#058E63]/65 shadow-[0_8px_24px_rgba(5,142,99,0.09)]"
          : "border-stone-200/85 hover:border-emerald-300 hover:shadow-[0_12px_30px_rgba(15,61,46,0.08)]"
      }`}
    >
      {/* 1. Crisp Product Image Stage */}
      <div className="relative aspect-square overflow-hidden bg-gradient-to-b from-[#F3F8F5] to-[#F8FBF9] border-b border-stone-100">
        <LocaleLink
          href={`/product/${product.slug}`}
          className="flex items-center justify-center w-full h-full p-2.5 sm:p-3.5"
        >
          <img
            src={product.primaryImage}
            alt={displayTitle}
            className={`w-full h-full object-contain rounded-xl transition-transform duration-300 ${
              isUnavailable
                ? "opacity-75 saturate-75"
                : "group-hover:scale-[1.05]"
            }`}
            loading="lazy"
          />
        </LocaleLink>

        {/* Top-Left Availability / Batch Status Pill */}
        {product.isPreorder ? (
          <span
            className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shadow-2xs pointer-events-none inline-flex items-center gap-1 ${
              isPreorderClosed
                ? "bg-amber-50/95 border border-amber-300 text-amber-900"
                : "bg-white/95 border border-emerald-200 text-[#046245]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPreorderClosed ? "bg-amber-500" : "bg-[#058E63]"
              }`}
            />
            <span>
              {isPreorderClosed
                ? isBn
                  ? "বুকিং শেষ"
                  : "BATCH CLOSED"
                : pc.preOrderBadge}
            </span>
          </span>
        ) : isSourcePreorder ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-emerald-50/95 border border-emerald-300 text-[#045D41] text-[10px] font-extrabold shadow-2xs pointer-events-none inline-flex items-center gap-1">
            <Calendar className="w-2.5 h-2.5" />
            <span>{isBn ? "মৌসুমি প্রি-অর্ডার" : "Harvest Pre-Order"}</span>
          </span>
        ) : isComingSoon ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-amber-50/95 border border-amber-300 text-amber-900 text-[10px] font-extrabold shadow-2xs pointer-events-none inline-flex items-center gap-1">
            <Calendar className="w-2.5 h-2.5" />
            <span>{isBn ? "শীঘ্রই আসছে" : "Coming Soon"}</span>
          </span>
        ) : isOutOfStock ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-stone-900/80 text-white text-[10px] font-extrabold shadow-2xs pointer-events-none">
            {isBn ? "স্টক শেষ" : "SOLD OUT"}
          </span>
        ) : (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-white/95 border border-emerald-200/80 text-[#046245] text-[10px] font-bold shadow-2xs pointer-events-none inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#058E63]" />
            <span>{pc.inStockBadge}</span>
          </span>
        )}

        {/* Top-Right Savings Pill */}
        {discountPercent > 0 && (
          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[#D97706] text-white text-[10px] font-extrabold shadow-2xs pointer-events-none tabular-nums">
            -{formatPercent(discountPercent)}
          </span>
        )}

        {/* Low Ready-Stock Scarcity Ribbon */}
        {isLowReadyStock && activeVariant && (
          <span className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded-md bg-amber-50/95 border border-amber-200 text-[#B45309] text-[10px] font-bold pointer-events-none">
            {isBn
              ? `মাত্র ${toDigits(activeVariant.stockQty)}টি বাকি`
              : `Only ${activeVariant.stockQty} left`}
          </span>
        )}

        {/* In-Basket Count Indicator */}
        {inCartQty > 0 && (
          <span className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded-full bg-[#0F3D2E] text-white text-[10px] font-extrabold shadow-xs pointer-events-none inline-flex items-center gap-1 tabular-nums">
            <Check className="w-2.5 h-2.5 text-emerald-300" />
            <span>
              {toDigits(inCartQty)} {isBn ? "ঝুড়িতে" : "in bag"}
            </span>
          </span>
        )}
      </div>

      {/* 2. Product Details & Conversion Controls */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-2">
          {/* Category & Authentic Social Proof / Fresh Badge */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-[#058E63] truncate">
              {displayCategory}
            </span>
            {hasVerifiedReviews ? (
              <span className="inline-flex items-center gap-0.5 text-stone-500 font-medium shrink-0 tabular-nums">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                <span className="text-stone-800 font-bold">
                  {toDigits(Number(product.rating).toFixed(1))}
                </span>
                <span className="text-stone-400 text-[10px]">
                  ({toDigits(product.reviewCount)})
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[#ECF8F3] text-[#046245] text-[10px] font-bold shrink-0">
                <Sparkles className="w-2.5 h-2.5 text-[#058E63]" />
                <span>{isBn ? "নতুন" : "New"}</span>
              </span>
            )}
          </div>

          {/* Product Title */}
          <LocaleLink
            href={`/product/${product.slug}`}
            className="text-[13px] sm:text-sm font-extrabold text-[#11201A] group-hover:text-[#058E63] line-clamp-2 leading-snug transition block min-h-[2.4rem]"
            title={displayTitle}
          >
            {displayTitle}
          </LocaleLink>

          {/* Verified Village Source Pill (STRICTLY for owner_type = 'source') OR Origin Provenance Line */}
          {verifiedSource ? (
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
                <span className="inline-flex items-center gap-0.5 pl-1 border-l border-emerald-200 text-amber-800 shrink-0 tabular-nums">
                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                  <span>
                    {toDigits((verifiedSource.avgRating ?? 0).toFixed(1))}
                  </span>
                </span>
              )}
            </LocaleLink>
          ) : displayOrigin ? (
            <p className="flex items-center gap-1 text-[10px] sm:text-[11px] text-stone-500 font-medium truncate">
              <MapPin className="w-3 h-3 text-[#058E63]/80 shrink-0" />
              <span className="truncate">{displayOrigin}</span>
            </p>
          ) : null}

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
                    aria-pressed={active}
                    className={`px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                      active
                        ? "bg-[#ECF8F3] border-[#058E63] text-[#045D41] shadow-2xs"
                        : variantOut
                        ? "bg-stone-50 border-stone-200 text-stone-400 line-through"
                        : "bg-white border-stone-200 text-stone-600 hover:border-emerald-300 hover:text-stone-900"
                    }`}
                  >
                    {vLabel}
                  </button>
                );
              })}
            </div>
          )}

          {/* Pre-Order Batch Status + Momentum Bar OR Coming Soon Date Line */}
          {product.isPreorder ? (
            <div
              className={`px-2.5 py-1.5 rounded-lg border text-[10px] sm:text-[11px] space-y-1 ${
                isPreorderClosed
                  ? "bg-amber-50/90 border-amber-200 text-amber-900"
                  : "bg-[#F4FAF7] border-emerald-100/90"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600 font-medium truncate">
                  {displayDelivery}
                </span>
                <span
                  className={`font-bold shrink-0 tabular-nums ${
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
              {!isPreorderClosed && product.batchTargetQty > 0 && (
                <div className="w-full h-1 rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#058E63] transition-all duration-300"
                    style={{ width: `${batchProgressPct}%` }}
                  />
                </div>
              )}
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

        {/* 3. Price & Conversion Action Row */}
        <div className="pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2 mt-auto">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
              <span className="text-[15px] sm:text-base font-extrabold text-[#0F3D2E] leading-none">
                {formatPrice(activeVariant?.price || 0)}
              </span>
              {activeVariant?.compareAtPrice &&
                activeVariant.compareAtPrice > activeVariant.price && (
                  <span className="text-[11px] text-stone-400 line-through font-medium leading-none">
                    {formatPrice(activeVariant.compareAtPrice)}
                  </span>
                )}
            </div>
            <span className="text-[10px] sm:text-[11px] text-stone-500 font-medium truncate block leading-tight mt-1">
              {activeVariant
                ? pick(activeVariant.label, activeVariant.labelBn)
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isComingSoonBlocked ? (
              <LocaleLink
                href={`/product/${product.slug}`}
                className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-amber-100 hover:bg-amber-200/80 text-amber-950 font-bold text-[10px] sm:text-xs flex items-center justify-center whitespace-nowrap transition"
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
                {matchingCartItem ? (
                  <div className="inline-flex items-center h-8 sm:h-9 rounded-xl bg-[#ECF8F3] border border-[#058E63]/60 text-[#045D41] overflow-hidden tabular-nums">
                    <button
                      type="button"
                      onClick={() =>
                        updateCartQty(
                          matchingCartItem.cartItemId,
                          matchingCartItem.quantity - 1
                        )
                      }
                      className="w-6 sm:w-7 h-full flex items-center justify-center hover:bg-[#058E63]/15 transition cursor-pointer"
                      aria-label={isBn ? "পরিমাণ কমান" : "Decrease quantity"}
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-1 text-[11px] sm:text-xs font-extrabold min-w-[18px] text-center">
                      {toDigits(matchingCartItem.quantity)}
                    </span>
                    <button
                      type="button"
                      disabled={matchingCartItem.quantity >= maxAllowedQty}
                      onClick={() =>
                        updateCartQty(
                          matchingCartItem.cartItemId,
                          Math.min(maxAllowedQty, matchingCartItem.quantity + 1)
                        )
                      }
                      className="w-6 sm:w-7 h-full flex items-center justify-center hover:bg-[#058E63]/15 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                      aria-label={isBn ? "পরিমাণ বাড়ান" : "Increase quantity"}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleQuickAddToBasket}
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border transition flex items-center justify-center cursor-pointer ${
                      justAdded
                        ? "border-[#058E63] bg-[#058E63] text-white"
                        : "border-stone-200 bg-white hover:border-[#058E63] hover:bg-[#ECF8F3] text-stone-700 hover:text-[#058E63]"
                    }`}
                    title={pc.addToBasketTitle}
                    aria-label={pc.addToBasketTitle}
                  >
                    {justAdded ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <ShoppingBag className="w-4 h-4" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleOneClickOrder}
                  className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-[#058E63] hover:bg-[#047852] active:scale-[0.98] text-white font-bold text-[11px] sm:text-xs shadow-2xs transition flex items-center justify-center cursor-pointer whitespace-nowrap"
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
