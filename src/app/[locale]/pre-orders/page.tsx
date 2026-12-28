"use client";

import React, { useState, useEffect } from "react";
import {
  Calendar,
  Truck,
  ShieldCheck,
  Fish,
  Clock,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import ProductCard from "@/components/storefront/ProductCard";
import { calculatePreorderCountdown } from "@/lib/preorder/content";

export default function PreOrdersPage() {
  const { products, settings, preorderSettings, comingSoonOrderMode } = useStore();
  const { dict, isBn, pick, formatPrice, formatPercent, pad2, toDigits } = useI18n();
  const p = dict.pages.preorders;
  const cu = dict.pages.home.countdownUnits;

  const preorderProducts = products.filter(
    (prod) =>
      prod.isActive &&
      (prod.isPreorder ||
        (prod.ownerType === "source" &&
          prod.availabilityType === "coming_soon" &&
          (Boolean(prod.sourcePreorderEnabled) ||
            comingSoonOrderMode === "preorder")))
  );

  const [countdown, setCountdown] = useState(() =>
    calculatePreorderCountdown(preorderSettings.cutoffTime)
  );

  useEffect(() => {
    setCountdown(calculatePreorderCountdown(preorderSettings.cutoffTime));
    const timer = setInterval(() => {
      setCountdown(calculatePreorderCountdown(preorderSettings.cutoffTime));
    }, 1000);
    return () => clearInterval(timer);
  }, [preorderSettings.cutoffTime]);

  const advancePct =
    preorderSettings.advancePercent ?? settings.preorderAdvancePercent ?? 25;

  // Never fall back to Bangla CMS copy on English `/en/pre-orders` when the English CMS field is blank
  const bannerAlert = isBn
    ? preorderSettings.bannerAlert?.trim() || preorderSettings.bannerAlertEn?.trim() || ""
    : preorderSettings.bannerAlertEn?.trim() || "";
  const badgeText =
    pick(preorderSettings.badgeText, preorderSettings.badgeTextBn) ||
    p.defaultBadge;
  const headline =
    pick(preorderSettings.headline, preorderSettings.headlineBn) ||
    p.defaultHeadline;
  const subheadline =
    pick(preorderSettings.subheadline, preorderSettings.subheadlineBn) ||
    p.defaultSubheadline;
  const deliverySchedule =
    pick(
      preorderSettings.expectedDeliveryDate,
      preorderSettings.expectedDeliveryDateBn
    ) || p.scheduleFallback;
  const closedMessage = isBn
    ? preorderSettings.closedMessage?.trim() || p.closedFallback
    : preorderSettings.closedMessageEn?.trim() || p.closedFallback;

  const deliveryCopy = p.deliveryTemplate
    .replace("{insideFee}", formatPrice(settings.insideDhakaFee))
    .replace("{outsideFee}", formatPrice(settings.outsideDhakaFee));

  const paymentTitle = p.paymentTitleTemplate.replace(
    "{percent}",
    formatPercent(advancePct)
  );

  return (
    <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {preorderSettings.showBannerAlert && bannerAlert && (
        <div className="px-4 py-3 rounded-xl bg-[#FFF8EB] border border-amber-200/90 text-amber-950 text-xs sm:text-sm font-semibold flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#D97706] shrink-0" />
          <span>{bannerAlert}</span>
        </div>
      )}

      {/* Hero-Matched Clean Pre-Order Header */}
      <div className="bg-gradient-to-br from-[#E9F7F1] via-[#F4FBF8] to-[#FFFDF7] border border-emerald-200/80 text-stone-900 rounded-2xl sm:rounded-3xl p-6 sm:p-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-emerald-200 text-[#058E63] text-xs font-bold self-start">
            <span className="w-2 h-2 rounded-full bg-[#058E63]" />
            {badgeText}
          </div>

          {preorderSettings.showCountdown && (
            <div className="bg-white border border-emerald-200/90 px-4 py-2.5 rounded-2xl flex items-center gap-3 self-start sm:self-auto">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#046245]">
                <Clock className="w-4 h-4 text-[#058E63]" />
                <span className="hidden sm:inline">{p.cutoffShort}</span>
              </div>
              {countdown.isExpired ||
              preorderSettings.batchStatus !== "booking_open" ? (
                <span className="text-xs font-bold text-[#B45309]">
                  {closedMessage}
                </span>
              ) : (
                <div className="flex items-center gap-1 font-mono text-xs sm:text-sm font-bold text-[#046245]">
                  <span className="px-2 py-0.5 rounded-md bg-[#ECF8F3]">
                    {pad2(countdown.days)}
                    {cu.d}
                  </span>
                  <span className="text-emerald-400">:</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#ECF8F3]">
                    {pad2(countdown.hours)}
                    {cu.h}
                  </span>
                  <span className="text-emerald-400">:</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#ECF8F3]">
                    {pad2(countdown.minutes)}
                    {cu.m}
                  </span>
                  <span className="text-emerald-400">:</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#D97706] text-white">
                    {pad2(countdown.seconds)}
                    {cu.s}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2 max-w-3xl">
          <h1 className="text-2xl sm:text-4xl font-extrabold text-stone-900 leading-tight tracking-tight">
            {headline}
          </h1>
          <p className="text-xs sm:text-base text-stone-600 leading-relaxed">
            {subheadline}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="bg-white p-4 rounded-2xl border border-emerald-100/90 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#ECF8F3] text-[#058E63] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900">{p.scheduleTitle}</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                {deliverySchedule}
              </p>
            </div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-emerald-100/90 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#ECF8F3] text-[#058E63] flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900">{p.deliveryTitle}</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                {deliveryCopy}
              </p>
            </div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-emerald-100/90 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#ECF8F3] text-[#058E63] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900">{paymentTitle}</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                {p.paymentSubtitle}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Active Pre-Order Batch Grid */}
      <div className="space-y-5">
        <div>
          <span className="text-xs font-bold text-[#058E63] flex items-center gap-1.5">
            <Fish className="w-4 h-4" /> {p.gridEyebrow}
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-0.5 tracking-tight">
            {p.gridTitle} ({toDigits(preorderProducts.length)})
          </h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
          {preorderProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </div>
  );
}
