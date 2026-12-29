"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  MapPin,
  ShieldCheck,
  Truck,
  CheckCircle2,
  ArrowLeft,
  Scissors,
  Plus,
  Minus,
  PhoneCall,
  MessageSquarePlus,
  Clock,
  Calendar,
  Loader2,
  Sprout,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { checkRateLimit, sanitizeText } from "@/lib/security";
import { submitReviewViaEdgeApi } from "@/services/supabaseSync";
import { useI18n } from "@/i18n/context";
import { localizeError } from "@/i18n/errorMap";
import { toAsciiDigits } from "@/i18n/format";
import LocaleLink from "@/i18n/LocaleLink";
import ProductCard from "@/components/storefront/ProductCard";

export default function ProductDetailClient({
  slug: initialSlug,
}: {
  slug: string;
}) {
  const params = useParams<{ slug?: string }>();
  const rawSlug = params?.slug || initialSlug;
  const [resolvedSlug, setResolvedSlug] = useState<string>(rawSlug);
  const router = useRouter();
  const {
    locale,
    dict,
    isBn,
    pick,
    pickList,
    formatPrice,
    formatPercent,
    formatDate,
    formatPhone,
    toDigits,
    href,
  } = useI18n();
  const pd = dict.pages.product;

  const {
    products,
    reviews,
    settings,
    supabaseStatus,
    sourceProfilesById,
    comingSoonOrderMode,
    cartCount,
    setIsCartOpen,
    addToCart,
    addProductReview,
  } = useStore();

  useEffect(() => {
    if (rawSlug === "view" && typeof window !== "undefined") {
      const m = /^\/(?:en|bn)\/product\/([^/?#]+)\/?$/i.exec(
        window.location.pathname
      );
      if (m?.[1] && m[1] !== "view") {
        setResolvedSlug(decodeURIComponent(m[1]));
        return;
      }
    }
    setResolvedSlug(rawSlug);
  }, [rawSlug]);

  const slug = resolvedSlug;
  const product = products.find((p) => p.slug === slug);

  const defaultVariant =
    product?.variants.find((v) => v.isDefault) || product?.variants[0];

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    defaultVariant?.id || ""
  );
  // Always keep canonical English cutting key in state for backend zero-client-trust safety
  const [selectedCutting, setSelectedCutting] = useState<string>(
    product?.cuttingOptions[0] || ""
  );
  const [quantity, setQuantity] = useState<number>(1);

  useEffect(() => {
    if (product) {
      const defVar =
        product.variants.find((v) => v.isDefault) || product.variants[0];
      if (defVar) setSelectedVariantId(defVar.id);
      setSelectedCutting(product.cuttingOptions[0] || "");
    }
  }, [product?.id]);

  // Verified Order-ID Review Form State
  const [revOrderCode, setRevOrderCode] = useState("");
  const [revPhoneLast4, setRevPhoneLast4] = useState("");
  const [revName, setRevName] = useState("");
  const [revDistrict, setRevDistrict] = useState(pd.defaultDistrict);
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState("");
  const [revError, setRevError] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  if (!product) {
    if (supabaseStatus === "checking" || (rawSlug === "view" && slug === "view")) {
      return (
        <div className="max-w-4xl mx-auto px-4 py-24 flex flex-col items-center justify-center gap-3 text-stone-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
          <p className="text-sm font-semibold">
            {isBn ? "পণ্যের তথ্য লোড হচ্ছে..." : "Loading product details..."}
          </p>
        </div>
      );
    }
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-stone-900">
          {pd.notFoundTitle}
        </h1>
        <p className="text-sm text-stone-600">{pd.notFoundDesc}</p>
        <LocaleLink
          href="/shop"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold transition"
        >
          <ArrowLeft className="w-4 h-4" /> {pd.backToStore}
        </LocaleLink>
      </div>
    );
  }

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ||
    product.variants[0];

  const productReviews = reviews.filter((r) => r.productId === product.id);
  const relatedProducts = products
    .filter((p) => p.isActive && p.id !== product.id)
    .slice(0, 4);

  const bookedPercentage = Math.min(
    98,
    Math.round(
      (product.batchBookedQty / Math.max(1, product.batchTargetQty)) * 100
    )
  );

  const displayTitle = pick(product.title, product.titleBn);
  const displayCategory = pick(product.categoryName, product.categoryNameBn);
  const displayShortDesc = pick(
    product.shortDescription,
    product.shortDescriptionBn
  );
  const displayDesc = pick(product.description, product.descriptionBn);
  const displayOrigin = pick(product.originSource, product.originSourceBn);
  const displayDelivery = pick(
    product.expectedDeliveryDate,
    product.expectedDeliveryDateBn
  );
  const displayQualityNotes = pick(
    product.qualityNotes || "",
    product.qualityNotesBn || ""
  );
  const verifiedSource =
    product.ownerType === "source" && product.sourceId
      ? sourceProfilesById[product.sourceId] || null
      : null;
  const isSourcePreorder =
    !product.isPreorder &&
    product.ownerType === "source" &&
    product.availabilityType === "coming_soon" &&
    (Boolean(product.sourcePreorderEnabled) || comingSoonOrderMode === "preorder");
  const isComingSoonBlocked =
    !product.isPreorder &&
    product.availabilityType === "coming_soon" &&
    !isSourcePreorder;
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
  const maxOrderQty = product.isPreorder
    ? product.ownerType !== "source" && product.batchTargetQty > 0
      ? Math.max(1, Math.min(25, product.batchTargetQty - product.batchBookedQty))
      : 25
    : isSourcePreorder
    ? Math.max(1, Math.min(25, activeVariant?.stockQty ?? 25))
    : Math.max(1, Math.min(25, activeVariant?.stockQty ?? 1));
  const isOrderDisabled = isComingSoonBlocked || isOutOfStock || isPreorderClosed;
  const displayHighlights = pickList(
    product.nutritionHighlights,
    product.nutritionHighlightsBn
  );
  const displayUnit =
    dict.common.units[product.unitType] || product.unitType;
  const activeVariantLabel = activeVariant
    ? pick(activeVariant.label, activeVariant.labelBn)
    : "";

  const handleDirectOrder = () => {
    if (!activeVariant || isOrderDisabled) return;
    addToCart(
      product,
      activeVariant,
      Math.min(quantity, maxOrderQty),
      selectedCutting || undefined,
      false
    );
    router.push(href("/checkout"));
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevError(null);
    const cleanCode = toAsciiDigits(revOrderCode).trim().toUpperCase();
    const cleanLast4 = toAsciiDigits(revPhoneLast4).replace(/\D/g, "").slice(-4);
    if (!/^SB-\d{4}-[A-Z0-9]{5,12}$/.test(cleanCode)) {
      setRevError(pd.errInvalidOrderCode);
      return;
    }

    if (cleanLast4.length !== 4) {
      setRevError(pd.errInvalidLast4);
      return;
    }

    const rl = checkRateLimit(`review_${cleanCode}`, 5, 60_000);
    if (!rl.allowed) {
      setRevError(pd.errRateLimit);
      return;
    }

    const cleanComment = sanitizeText(revComment);
    if (cleanComment.length < 4) {
      setRevError(pd.errShortComment);
      return;
    }

    setSubmittingReview(true);
    try {
      const serverRes = await submitReviewViaEdgeApi({
        productId: product.id,
        orderCode: cleanCode,
        phoneLast4: cleanLast4,
        rating: revRating,
        comment: cleanComment,
      });

      if (!serverRes.success) {
        setRevError(localizeError(serverRes.error, locale, pd.errOrderMismatch));
        return;
      }

      addProductReview({
        id: `rev-${Date.now()}`,
        productId: product.id,
        orderCode: cleanCode,
        customerName: sanitizeText(revName) || pd.verifiedBuyerFallback,
        customerDistrict: sanitizeText(revDistrict) || pd.defaultDistrict,
        rating: revRating,
        comment: cleanComment,
        isVerifiedPurchase: true,
        createdAt: new Date().toISOString(),
      });
      setRevOrderCode("");
      setRevPhoneLast4("");
      setRevName("");
      setRevComment("");
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 pb-28 sm:pb-16 space-y-14">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-stone-500 font-medium">
        <LocaleLink href="/" className="hover:text-[#058E63]">
          {dict.common.nav.home}
        </LocaleLink>
        <span>/</span>
        <LocaleLink
          href={`/shop?category=${product.categorySlug}`}
          className="hover:text-[#058E63]"
        >
          {displayCategory}
        </LocaleLink>
        <span>/</span>
        <span className="text-stone-900 font-semibold truncate">
          {displayTitle}
        </span>
      </nav>

      {/* Main Product Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Clean Light Product Image Stage */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative aspect-square rounded-2xl sm:rounded-3xl overflow-hidden bg-[#F4F8F6] p-4 sm:p-6 border border-stone-200/85">
            <img
              src={product.primaryImage}
              alt={displayTitle}
              className="w-full h-full object-contain rounded-xl block"
            />
            <div className="absolute top-4 left-4 flex flex-col gap-2">
              {product.isPreorder ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 border border-emerald-200 text-[#058E63] text-xs font-bold shadow-2xs">
                  <Clock className="w-3.5 h-3.5" />
                  {pd.preorderBatchBadge}
                  {displayDelivery ? ` (${displayDelivery})` : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 border border-emerald-200 text-[#058E63] text-xs font-bold shadow-2xs">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {pd.readyDispatchBadge}
                </span>
              )}
            </div>
          </div>

          {/* Purity & Sourcing Highlights */}
          <div className="grid grid-cols-3 gap-3">
            {displayHighlights.map((highlight, idx) => (
              <div
                key={idx}
                className="bg-white p-3.5 rounded-2xl border border-stone-200/85 text-center space-y-1.5"
              >
                <CheckCircle2 className="w-4 h-4 text-[#058E63] mx-auto" />
                <p className="text-[11px] font-semibold text-stone-700 leading-snug">
                  {highlight}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Product Configuration & Order Panel */}
        <div className="lg:col-span-6 bg-white rounded-2xl sm:rounded-3xl border border-stone-200/85 p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECF8F3] border border-emerald-200/80 text-[#046245] text-xs font-semibold">
                <MapPin className="w-3.5 h-3.5 text-[#058E63]" />
                {pd.sourceLabel} {displayOrigin}
              </span>
              {(product.reviewCount || 0) > 0 ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 tabular-nums">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <strong className="text-stone-900">
                    {toDigits(Number(product.rating).toFixed(1))}
                  </strong>{" "}
                  ({toDigits(product.reviewCount)} {pd.verifiedReviewsSuffix})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-900 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>
                    {isBn
                      ? "নতুন সংযোজন · ১০০% বিশুদ্ধতা যাচাইকৃত"
                      : "Fresh Arrival · 100% Purity Checked"}
                  </span>
                </span>
              )}
            </div>

            <p className="text-xs font-bold text-[#058E63] pt-1">
              {displayCategory}
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 leading-tight tracking-tight">
              {displayTitle}
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              {displayShortDesc}
            </p>
          </div>

          {/* Verified Rural Source Attribution Card (STRICTLY for owner_type = 'source', NEVER Admin's own products) */}
          {verifiedSource && (
            <LocaleLink
              href={`/sources/${verifiedSource.slug}`}
              className="group p-3.5 sm:p-4 rounded-2xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/90 flex items-center justify-between gap-3 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                {verifiedSource.profilePhotoUrl ? (
                  <img
                    src={verifiedSource.profilePhotoUrl}
                    alt={pick(verifiedSource.fullName, verifiedSource.fullNameBn)}
                    className="w-11 h-11 rounded-xl object-cover border border-emerald-200 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-emerald-100 text-[#045D41] font-black text-sm flex items-center justify-center shrink-0">
                    {(verifiedSource.fullName || "S").slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#046245]">
                    <Sprout className="w-3 h-3 text-[#058E63]" />
                    <span>
                      {isBn ? "ভেরিফায়েড গ্রামীণ সোর্স" : "Verified Rural Source"}
                    </span>
                  </span>
                  <p className="text-xs sm:text-sm font-extrabold text-stone-900 group-hover:text-[#058E63] truncate">
                    {pick(
                      verifiedSource.businessName || verifiedSource.fullName,
                      verifiedSource.businessNameBn || verifiedSource.fullNameBn
                    )}
                  </p>
                  <p className="text-[11px] text-stone-600 truncate">
                    {[verifiedSource.village, verifiedSource.upazila, verifiedSource.district]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  {((verifiedSource.reviewCount ?? 0) > 0 ||
                    (verifiedSource.verifiedDeliveries ?? 0) > 0) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                      {(verifiedSource.reviewCount ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-extrabold text-amber-800">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          <span>
                            {toDigits((verifiedSource.avgRating ?? 0).toFixed(1))} (
                            {toDigits(verifiedSource.reviewCount ?? 0)})
                          </span>
                        </span>
                      )}
                      {(verifiedSource.verifiedDeliveries ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-bold text-[#046245]">
                          <CheckCircle2 className="w-3 h-3 text-[#058E63]" />
                          <span>
                            {toDigits(verifiedSource.verifiedDeliveries ?? 0)}{" "}
                            {isBn ? "সফল ডেলিভারি" : "verified deliveries"}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <span className="text-xs font-extrabold text-[#058E63] shrink-0">
                {isBn ? "প্রোফাইল →" : "Profile →"}
              </span>
            </LocaleLink>
          )}

          {/* Informational Coming Soon OR Isolated Seasonal Source Pre-Order Banner (§2.8) */}
          {!product.isPreorder && product.availabilityType === "coming_soon" && (
            <div
              className={`p-4 rounded-2xl border space-y-1 ${
                isSourcePreorder
                  ? "bg-emerald-50/80 border-emerald-200"
                  : "bg-amber-50 border-amber-200"
              }`}
            >
              <div
                className={`flex items-center gap-2 text-xs font-extrabold ${
                  isSourcePreorder ? "text-[#045D41]" : "text-amber-950"
                }`}
              >
                <Calendar
                  className={`w-4 h-4 shrink-0 ${
                    isSourcePreorder ? "text-[#058E63]" : "text-amber-600"
                  }`}
                />
                <span>
                  {isSourcePreorder
                    ? isBn
                      ? `মৌসুমি ফসল প্রি-অর্ডার চালু আছে${product.availableFromDate ? ` · সম্ভাব্য সংগ্রহ: ${product.availableFromDate}` : ""}`
                      : `Seasonal Harvest Pre-Order Open${product.availableFromDate ? ` · Est. Harvest: ${product.availableFromDate}` : ""}`
                    : isBn
                      ? `শীঘ্রই আসছে${product.availableFromDate ? ` · সম্ভাব্য তারিখ: ${product.availableFromDate}` : ""}`
                      : `Coming soon${product.availableFromDate ? ` · Available around ${product.availableFromDate}` : ""}`}
                </span>
              </div>
              <p
                className={`text-[11px] ${
                  isSourcePreorder ? "text-emerald-900/90" : "text-amber-900/90"
                }`}
              >
                {isSourcePreorder
                  ? isBn
                    ? `এখনই অগ্রিম রিজার্ভ করুন${product.sourcePreorderAdvancePercent ? ` (অগ্রিম ${toDigits(product.sourcePreorderAdvancePercent)}%)` : ""} — খামারির ফসল প্রস্তুত হলেই সরাসরি সংগ্রহ ও ডেলিভারি করা হবে।`
                    : `Reserve now${product.sourcePreorderAdvancePercent ? ` (${product.sourcePreorderAdvancePercent}% advance option)` : ""} — freshly harvested and dispatched directly once the village producer's batch is ready.`
                  : isBn
                    ? "তাজা ব্যাচ সংগ্রহের জন্য প্রস্তুত হলেই অর্ডার নেওয়া শুরু হবে।"
                    : "Ordering will open automatically once this fresh village batch is ready for collection."}
              </p>
            </div>
          )}

          {/* Pre-Order Batch Progress Box */}
          {product.isPreorder && (
            <div className="p-4 rounded-2xl bg-[#F6FBF8] border border-emerald-200/80 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-800 gap-2 flex-wrap">
                <span className="flex items-center gap-1.5 text-[#046245]">
                  <Clock className="w-4 h-4 text-[#058E63]" />
                  {pd.nextDispatchLabel} {displayDelivery}
                </span>
                <span className="text-[#058E63] font-bold">
                  {toDigits(product.batchBookedQty)} /{" "}
                  {toDigits(product.batchTargetQty)} {displayUnit}{" "}
                  {pd.bookedSuffix} ({formatPercent(bookedPercentage)})
                </span>
              </div>
              <div className="w-full h-1.5 bg-emerald-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#058E63]"
                  style={{ width: `${bookedPercentage}%` }}
                />
              </div>
              <p className="text-[11px] text-stone-500">{pd.preorderLockNote}</p>
            </div>
          )}

          {/* Price Display */}
          <div className="flex items-baseline gap-3 py-3 border-y border-stone-100 tabular-nums">
            <span className="text-3xl sm:text-4xl font-extrabold text-[#0F3D2E]">
              {formatPrice((activeVariant?.price || 0) * quantity)}
            </span>
            {activeVariant?.compareAtPrice &&
              activeVariant.compareAtPrice > activeVariant.price && (
                <span className="text-base text-stone-400 line-through font-medium">
                  {formatPrice(activeVariant.compareAtPrice * quantity)}
                </span>
              )}
            <span className="text-xs font-medium text-stone-500 ml-auto">
              {formatPrice(activeVariant?.price || 0)} {pd.perUnitLabel}{" "}
              {activeVariantLabel}
            </span>
          </div>

          {/* 1. Select Weight / Pack Variant */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-stone-700 block">
              {pd.step1Weight}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {product.variants.map((variant) => {
                const isSelected = variant.id === activeVariant?.id;
                const vLabel = pick(variant.label, variant.labelBn);
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => {
                      setSelectedVariantId(variant.id);
                      if (!product.isPreorder && !isSourcePreorder && variant.stockQty > 0) {
                        setQuantity((q) => Math.min(q, Math.min(25, variant.stockQty)));
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
                      isSelected
                        ? "border-2 border-[#058E63] bg-[#ECF8F3]/60"
                        : "border-stone-200 hover:border-emerald-300 bg-white"
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-stone-900">
                        {vLabel}
                      </p>
                      <p className={`text-[11px] ${!product.isPreorder && !isSourcePreorder && variant.stockQty <= 0 ? "text-red-600 font-bold" : "text-stone-500"}`}>
                        {!product.isPreorder && !isSourcePreorder && variant.stockQty <= 0
                          ? isBn
                            ? "স্টক শেষ"
                            : "Out of Stock"
                          : pd.inStockAvailableTemplate.replace(
                              "{qty}",
                              toDigits(variant.stockQty)
                            )}
                      </p>
                    </div>
                    <span className="text-sm font-extrabold text-[#058E63]">
                      {formatPrice(variant.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Cutting / Preparation Preference */}
          {product.cuttingOptions.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-[#058E63]" />
                {pd.step2Cutting}
              </label>
              <div className="flex flex-wrap gap-2">
                {product.cuttingOptions.map((canonicalOption, idx) => {
                  const displayOption = pick(
                    canonicalOption,
                    product.cuttingOptionsBn?.[idx]
                  );
                  return (
                    <button
                      key={canonicalOption}
                      type="button"
                      onClick={() => setSelectedCutting(canonicalOption)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        selectedCutting === canonicalOption
                          ? "bg-[#ECF8F3] border-[#058E63] text-[#046245]"
                          : "bg-white border-stone-200 text-stone-700 hover:border-stone-300"
                      }`}
                    >
                      {displayOption}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Action CTAs */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-stone-200 rounded-xl bg-[#F8FBF9] p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-2.5 text-stone-600 hover:text-stone-950 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-extrabold text-stone-900">
                  {toDigits(quantity)}
                </span>
                <button
                  type="button"
                  disabled={isOrderDisabled || quantity >= maxOrderQty}
                  onClick={() => setQuantity((q) => Math.min(maxOrderQty, q + 1))}
                  className="p-2.5 text-stone-600 hover:text-stone-950 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={isOrderDisabled}
                onClick={() =>
                  !isOrderDisabled &&
                  activeVariant &&
                  addToCart(
                    product,
                    activeVariant,
                    Math.min(quantity, maxOrderQty),
                    selectedCutting || undefined,
                    true
                  )
                }
                className="flex-1 py-3.5 px-5 rounded-xl bg-white hover:bg-[#ECF8F3] disabled:opacity-50 disabled:cursor-not-allowed border border-[#058E63] text-[#058E63] font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {isComingSoonBlocked
                    ? isBn
                      ? "শীঘ্রই আসছে"
                      : "Coming Soon"
                    : isPreorderClosed
                    ? isBn
                      ? "বুকিং বন্ধ"
                      : "Batch Closed"
                    : isOutOfStock
                    ? isBn
                      ? "স্টক শেষ"
                      : "Out of Stock"
                    : pd.addToBasket}
                </span>
              </button>
            </div>

            <button
              type="button"
              disabled={isOrderDisabled}
              onClick={() => !isOrderDisabled && handleDirectOrder()}
              className="w-full py-3.5 px-6 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:bg-stone-300 disabled:text-stone-600 disabled:cursor-not-allowed text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>
                {isComingSoonBlocked
                  ? isBn
                    ? `শীঘ্রই আসছে${product.availableFromDate ? ` (${product.availableFromDate})` : ""}`
                    : `Coming Soon${product.availableFromDate ? ` (${product.availableFromDate})` : ""}`
                  : isPreorderClosed
                  ? isBn
                    ? "এই ব্যাচের প্রি-অর্ডার বুকিং শেষ — পরবর্তী ব্যাচ শীঘ্রই খুলবে"
                    : "Pre-Order Batch Closed — Next Fresh Batch Opens Soon"
                  : isOutOfStock
                  ? isBn
                    ? "স্টক শেষ"
                    : "Out of Stock"
                  : `${
                      product.isPreorder || isSourcePreorder
                        ? pd.oneClickPreOrder
                        : pd.oneClickOrder
                    } — ${formatPrice((activeVariant?.price || 0) * Math.min(quantity, maxOrderQty))}`}
              </span>
            </button>
          </div>

          {/* Delivery Charge & Payment Transparency Box */}
          <div className="p-4 rounded-xl bg-[#F8FBF9] border border-emerald-100 space-y-2 text-xs text-stone-600">
            <div className="flex items-center justify-between font-semibold text-stone-800 gap-2 flex-wrap">
              <span className="flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#058E63]" />
                {pd.deliveryChargeLabel}
              </span>
              <span>
                {pd.insideDhaka}{" "}
                <strong>{formatPrice(settings.insideDhakaFee)}</strong> ·{" "}
                {pd.outsideDhaka}{" "}
                <strong>{formatPrice(settings.outsideDhakaFee)}</strong>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#058E63]" />
                {pd.acceptedPaymentsLabel}
              </span>
              <span className="font-semibold text-stone-800">
                {pd.acceptedPaymentsValue}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-emerald-100">
              <span className="flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-[#D97706]" />
                {pd.directPhoneOrder}
              </span>
              <a
                href={`tel:${settings.supportPhone.split("-")[0]}`}
                className="font-bold text-[#058E63] hover:underline"
              >
                {formatPhone(settings.supportPhone)}
              </a>
            </div>
          </div>

          {/* Full Product Description */}
          <div className="pt-3 border-t border-stone-100 space-y-2">
            <h2 className="text-sm font-bold text-stone-900">
              {pd.aboutProductHeading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              {displayDesc}
            </p>
            {displayQualityNotes && (
              <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70 text-xs text-emerald-950 space-y-0.5">
                <span className="font-extrabold block">
                  {isBn ? "বিশুদ্ধতা ও মানের তথ্য" : "Purity & Preparation Notes"}
                </span>
                <p className="leading-relaxed">{displayQualityNotes}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ORDER-ID VERIFIED BUYER REVIEWS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 border-t border-stone-200/80">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <span className="text-xs font-bold text-[#058E63]">
              {pd.verifiedFeedbackEyebrow}
            </span>
            <h2 className="text-2xl font-extrabold text-stone-900">
              {pd.customerReviewsHeading} ({toDigits(productReviews.length)})
            </h2>
          </div>

          {productReviews.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white border border-stone-200/85 text-xs text-stone-500">
              {pd.beFirstReviewTemplate.replace("{title}", displayTitle)}
            </div>
          ) : (
            <div className="space-y-3">
              {productReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-5 rounded-2xl bg-white border border-stone-200/85 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-0.5 text-amber-400">
                      {[...Array(rev.rating)].map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ECF8F3] text-[#046245] text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3 text-[#058E63]" />{" "}
                      {pd.verifiedOrderBadge} ({rev.orderCode})
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
                    &ldquo;{pick(rev.comment, rev.commentBn)}&rdquo;
                  </p>
                  <div className="text-[11px] text-stone-500 flex items-center justify-between pt-1">
                    <strong className="text-stone-900">
                      {pick(rev.customerName, rev.customerNameBn)} ·{" "}
                      {pick(rev.customerDistrict, rev.customerDistrictBn)}
                    </strong>
                    <span>{formatDate(rev.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200/85 p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
            <MessageSquarePlus className="w-4 h-4 text-[#058E63]" />
            <span>{pd.writeReviewTitle}</span>
          </div>
          <p className="text-xs text-stone-500">
            {pd.writeReviewHintBefore}{" "}
            <code className="font-mono font-bold text-[#046245]">
              SB-2610-XXXXXXXXXX
            </code>
            {pd.writeReviewHintAfter}
          </p>

          {revError && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 p-2.5 rounded-xl border border-red-200">
              {revError}
            </p>
          )}

          <form onSubmit={handleReviewSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  {pd.orderIdLabel}
                </label>
                <input
                  type="text"
                  required
                  value={revOrderCode}
                  onChange={(e) =>
                    setRevOrderCode(e.target.value.toUpperCase())
                  }
                  placeholder="SB-2610-XXXXXXXXXX"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FBF9] border border-stone-200 focus:border-[#058E63] focus:outline-none font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  {pd.phoneLast4Label}
                </label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  value={revPhoneLast4}
                  onChange={(e) =>
                    setRevPhoneLast4(
                      toAsciiDigits(e.target.value).replace(/\D/g, "")
                    )
                  }
                  placeholder="7780"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FBF9] border border-stone-200 focus:border-[#058E63] focus:outline-none font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  {pd.yourNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={revName}
                  onChange={(e) => setRevName(e.target.value)}
                  placeholder={pd.yourNamePlaceholder}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FBF9] border border-stone-200 focus:border-[#058E63] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  {pd.districtLabel}
                </label>
                <input
                  type="text"
                  value={revDistrict}
                  onChange={(e) => setRevDistrict(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FBF9] border border-stone-200 focus:border-[#058E63] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  {pd.ratingLabel}
                </label>
                <select
                  value={revRating}
                  onChange={(e) => setRevRating(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FBF9] border border-stone-200 focus:border-[#058E63] focus:outline-none font-semibold"
                >
                  <option value={5}>{pd.rating5}</option>
                  <option value={4}>{pd.rating4}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                {pd.experienceLabelTemplate.replace("{title}", displayTitle)}
              </label>
              <textarea
                rows={3}
                required
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
                placeholder={pd.experiencePlaceholder}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F8FBF9] border border-stone-200 focus:border-[#058E63] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReview}
              className="w-full py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold transition cursor-pointer"
            >
              {submittingReview ? pd.submittingReview : pd.submitReview}
            </button>
          </form>
        </div>
      </div>

      {/* Related Products */}
      <div className="space-y-5 pt-8 border-t border-stone-200/80">
        <h2 className="text-xl sm:text-2xl font-extrabold text-stone-900">
          {pd.relatedHeading}
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {relatedProducts.map((item) => (
            <ProductCard key={item.id} product={item} />
          ))}
        </div>
      </div>

      {/* Mobile Sticky Bottom Quick-Buy Bar (Safe-Area Aware + Unavailable Protected + Basket Trigger) */}
      <div className="fixed bottom-0 inset-x-0 z-40 sm:hidden bg-white/97 backdrop-blur-md border-t border-stone-200/90 px-3.5 pt-2.5 pb-safe shadow-xl flex items-center justify-between gap-2.5 no-print">
        <div className="min-w-0 flex items-center gap-2">
          <img
            src={product.primaryImage}
            alt={displayTitle}
            className="w-10 h-10 rounded-xl object-contain bg-[#F4F8F6] p-1 border border-stone-200/80 shrink-0"
          />
          <div className="min-w-0 tabular-nums">
            <span className="text-[10px] font-semibold text-stone-500 block truncate">
              {activeVariantLabel}
            </span>
            <span className="text-base font-extrabold text-[#0F3D2E] block leading-tight">
              {formatPrice((activeVariant?.price || 0) * quantity)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {cartCount > 0 && (
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative p-2.5 rounded-xl bg-[#ECF8F3] text-[#045D41] border border-emerald-200 active:scale-95 transition cursor-pointer"
              aria-label={dict.common.nav.basket}
            >
              <ShoppingCart className="w-4 h-4" />
              <span className="absolute -top-1.5 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D97706] text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                {toDigits(cartCount)}
              </span>
            </button>
          )}

          {isOrderDisabled ? (
            <span className="py-2.5 px-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold text-xs whitespace-nowrap">
              {isComingSoonBlocked
                ? isBn
                  ? "শীঘ্রই আসছে"
                  : "Coming Soon"
                : isPreorderClosed
                ? isBn
                  ? "বুকিং বন্ধ"
                  : "Batch Closed"
                : isBn
                ? "স্টক শেষ"
                : "Out of Stock"}
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  activeVariant &&
                  addToCart(
                    product,
                    activeVariant,
                    Math.min(quantity, maxOrderQty),
                    selectedCutting || undefined,
                    true
                  )
                }
                className="p-2.5 rounded-xl bg-white text-[#058E63] border border-[#058E63] active:scale-95 transition cursor-pointer"
                title={pd.addToBasket}
                aria-label={pd.addToBasket}
              >
                <ShoppingBag className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleDirectOrder}
                className="py-2.5 px-4 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white font-bold text-xs flex items-center gap-1 active:scale-95 transition cursor-pointer whitespace-nowrap"
              >
                <span>
                  {product.isPreorder || isSourcePreorder
                    ? pd.mobilePreOrderBtn
                    : pd.mobileOrderBtn}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
