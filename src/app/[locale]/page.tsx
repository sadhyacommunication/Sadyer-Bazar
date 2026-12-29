"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Truck,
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  Fish,
  Award,
  PhoneCall,
  PackageSearch,
  Star,
  Compass,
  Zap,
  ShoppingCart,
  Wheat,
  Droplets,
  Leaf,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import { formatBanglaCalendarPill } from "@/i18n/format";
import LocaleLink from "@/i18n/LocaleLink";
import ProductCard from "@/components/storefront/ProductCard";
import FamilyComboBuilder from "@/components/storefront/FamilyComboBuilder";
import DepartmentShowcase from "@/components/storefront/DepartmentShowcase";
import HeroSlider, { renderHeroIcon } from "@/components/storefront/HeroSlider";
import { applyHeroPlaceholders } from "@/lib/hero/content";
import { calculatePreorderCountdown } from "@/lib/preorder/content";

export default function HomePage() {
  const router = useRouter();
  const {
    locale,
    isBn,
    dict,
    pick,
    formatNumber,
    formatPrice,
    formatPercent,
    formatPhone,
    pad2,
    toDigits,
    href,
  } = useI18n();
  const h = dict.pages.home;
  const {
    products,
    categories,
    settings,
    heroSettings,
    preorderSettings,
    comingSoonOrderMode,
  } = useStore();
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [quickTrackCode, setQuickTrackCode] = useState("");
  const [recentOrderCode, setRecentOrderCode] = useState<string | null>(null);
  const [todayDate, setTodayDate] = useState<Date>(() => new Date());

  const [countdown, setCountdown] = useState(() =>
    calculatePreorderCountdown(preorderSettings.cutoffTime)
  );

  useEffect(() => {
    setTodayDate(new Date());
    try {
      const raw = sessionStorage.getItem("sb_recent_orders");
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        const latestCode = Object.keys(parsed).pop();
        if (latestCode) setRecentOrderCode(latestCode);
      }
    } catch {}
  }, []);

  useEffect(() => {
    setCountdown(calculatePreorderCountdown(preorderSettings.cutoffTime));
    const timer = setInterval(() => {
      setCountdown(calculatePreorderCountdown(preorderSettings.cutoffTime));
    }, 1000);
    return () => clearInterval(timer);
  }, [preorderSettings.cutoffTime]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  // Top 4 available discounted/featured products for the "Today's offers" hero sidebar card
  const todaysOffers = useMemo(() => {
    const scored = activeProducts
      .map((product) => {
        const defaultVar =
          product.variants.find((v) => v.isDefault) || product.variants[0];
        if (!defaultVar) return null;
        const isSourcePreorder =
          product.ownerType === "source" &&
          !product.isPreorder &&
          product.availabilityType === "coming_soon" &&
          (Boolean(product.sourcePreorderEnabled) ||
            comingSoonOrderMode === "preorder");
        const isComingSoonBlocked =
          !product.isPreorder &&
          product.availabilityType === "coming_soon" &&
          !isSourcePreorder;
        const isPreorderClosed = Boolean(
          product.isPreorder &&
            ((product.preorderCutoffAt &&
              !Number.isNaN(Date.parse(product.preorderCutoffAt)) &&
              Date.parse(product.preorderCutoffAt) < Date.now()) ||
              (product.ownerType !== "source" &&
                product.batchTargetQty > 0 &&
                product.batchBookedQty >= product.batchTargetQty))
        );
        const isOutOfStock =
          !product.isPreorder && !isSourcePreorder && defaultVar.stockQty <= 0;
        if (isComingSoonBlocked || isPreorderClosed || isOutOfStock) {
          return null;
        }
        const price = defaultVar.price;
        const compareAt =
          defaultVar.compareAtPrice && defaultVar.compareAtPrice > price
            ? defaultVar.compareAtPrice
            : 0;
        const discountPct =
          compareAt > 0
            ? Math.round(((compareAt - price) / compareAt) * 100)
            : 0;
        return { product, variant: defaultVar, price, compareAt, discountPct };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    scored.sort(
      (a, b) =>
        b.discountPct - a.discountPct ||
        Number(b.product.isFeatured) - Number(a.product.isFeatured)
    );
    return scored.slice(0, 4);
  }, [activeProducts, comingSoonOrderMode]);

  const datePillLabel = formatBanglaCalendarPill(todayDate, locale);
  const preorderProducts = activeProducts.filter((p) => p.isPreorder);
  const filteredProducts =
    selectedCategory === "all"
      ? activeProducts
      : activeProducts.filter((p) => p.categorySlug === selectedCategory);

  const jamunaFishProducts = activeProducts.filter(
    (p) => p.categorySlug === "jamuna-river-fish"
  );

  const villagePoultryProducts = activeProducts.filter(
    (p) =>
      p.categorySlug === "deshi-meat-poultry" ||
      p.categorySlug === "farm-fresh-eggs"
  );

  const heritageRiceProducts = activeProducts.filter(
    (p) =>
      p.id === "prod-kataribhog-rice" ||
      p.id === "prod-basmati-rice" ||
      p.id === "prod-red-rice" ||
      p.id === "prod-chinigura-rice" ||
      (p.categorySlug === "organic-rice-honey" &&
        p.id !== "prod-sundarban-honey")
  );

  const gheeAndDoiProducts = [
    ...activeProducts.filter((p) => p.categorySlug === "ghee-and-dairy"),
    ...activeProducts.filter((p) => p.id === "prod-sundarban-honey"),
  ];

  const handleQuickTrack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTrackCode.trim()) return;
    router.push(
      href(
        `/track-order?code=${encodeURIComponent(quickTrackCode.trim().toUpperCase())}`
      )
    );
  };

  const heroHeadline = pick(heroSettings.headlineEn, heroSettings.headline);
  const heroSubheadline = pick(
    heroSettings.subheadlineEn,
    heroSettings.subheadline
  );
  const activeTrustItems = isBn
    ? heroSettings.trustItems
    : heroSettings.trustItemsEn && heroSettings.trustItemsEn.length > 0
      ? heroSettings.trustItemsEn
      : heroSettings.trustItems;

  const poBannerAlert = pick(
    preorderSettings.bannerAlertEn,
    preorderSettings.bannerAlert
  );
  const poBadge = pick(
    preorderSettings.badgeText,
    preorderSettings.badgeTextBn
  );
  const poDelivery = pick(
    preorderSettings.expectedDeliveryDate,
    preorderSettings.expectedDeliveryDateBn
  );
  const poHeadline = pick(
    preorderSettings.headline,
    preorderSettings.headlineBn
  );
  const poSubheadline = pick(
    preorderSettings.subheadline,
    preorderSettings.subheadlineBn
  );
  const poClosedMessage =
    pick(preorderSettings.closedMessageEn, preorderSettings.closedMessage) ||
    h.batchCompletedFallback;

  const stepIcons = [Leaf, Fish, Award, Truck];

  return (
    <div className="space-y-12 sm:space-y-16 pb-16">
      {/* 1. HERO SECTION — Airy Mint-to-Canvas Layout with Date Pill, "Today's offers" Sidebar & Full-Bleed Slider */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#E9F7F1] via-[#F4FBF8] to-[#F8FBF9] pt-4 pb-8 sm:pt-5 sm:pb-10 border-b border-emerald-100/80">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          {/* Accessible Primary Heading (Preserves SEO H1 from Hero CMS) */}
          {heroSettings.showHeadline && (
            <h1 className="sr-only">
              {heroHeadline}
              {heroSubheadline ? ` — ${heroSubheadline}` : ""}
            </h1>
          )}

          {/* Top-Left Live Date Pill (Gregorian + Bangladesh Bangla Calendar) */}
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-amber-200/70 shadow-[0_2px_8px_rgba(0,0,0,0.03)] text-xs font-bold text-stone-700">
              <span className="w-5 h-5 rounded-full bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0">
                <ShoppingCart className="w-3 h-3" />
              </span>
              <span suppressHydrationWarning>{datePillLabel}</span>
            </div>
          </div>

          {/* 2-Column Asymmetric Hero Grid: Left "Today's offers" + Right Full-Bleed Slider */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT COLUMN: Today's Offers White Card */}
            <aside className="lg:col-span-4 xl:col-span-3 order-2 lg:order-1 bg-white rounded-2xl sm:rounded-3xl border border-emerald-100/90 shadow-[0_6px_24px_rgba(5,142,99,0.05)] p-4 sm:p-5 flex flex-col justify-between">
              <div>
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <span className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#058E63]">
                      {h.offers.eyebrow}
                    </span>
                    <h2 className="text-lg font-extrabold text-stone-900 tracking-tight mt-0.5 leading-snug">
                      {h.offers.title}
                    </h2>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-[#FFF6E5] border border-amber-200/70 text-[#D97706] flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" />
                  </div>
                </div>

                {/* 4 Discounted Offer Rows */}
                <div className="divide-y divide-stone-100/90 mt-1">
                  {todaysOffers.map(
                    ({ product, price, compareAt, discountPct }) => {
                      const title = pick(product.title, product.titleBn);
                      return (
                        <LocaleLink
                          key={product.id}
                          href={`/product/${product.slug}`}
                          className="flex items-center gap-3 py-2.5 px-1.5 -mx-1.5 rounded-xl hover:bg-[#F3FAF6] transition group"
                        >
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#F4F8F6] border border-stone-200/70 p-1 shrink-0">
                            <img
                              src={product.primaryImage}
                              alt={title}
                              className="w-full h-full object-contain rounded-lg group-hover:scale-105 transition-transform"
                              loading="eager"
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-[13px] font-bold text-stone-800 group-hover:text-[#058E63] transition line-clamp-1">
                              {title}
                            </p>
                            <div className="flex items-baseline gap-1.5 mt-0.5">
                              <span className="text-xs sm:text-[13px] font-extrabold text-[#058E63]">
                                {formatPrice(price)}
                              </span>
                              {compareAt > price && (
                                <span className="text-[11px] text-stone-400 line-through">
                                  {formatPrice(compareAt)}
                                </span>
                              )}
                            </div>
                          </div>

                          {discountPct > 0 ? (
                            <div className="text-right shrink-0 leading-tight pl-1 tabular-nums">
                              <span className="block text-xs font-extrabold text-[#D97706]">
                                {formatPercent(discountPct)}
                              </span>
                              <span className="block text-[9px] font-bold uppercase text-[#B45309]">
                                {h.offers.offLabel}
                              </span>
                            </div>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#ECF8F3] text-[#046245] text-[10px] font-bold shrink-0">
                              {isBn ? "সেরা বাছাই" : "Top Pick"}
                            </span>
                          )}
                        </LocaleLink>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="pt-3 mt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#058E63]">
                  {h.offers.footerNote}
                </span>
                <LocaleLink
                  href="/shop"
                  aria-label={h.offers.viewAllAria}
                  className="w-6 h-6 rounded-lg bg-[#ECF8F3] hover:bg-[#058E63] text-[#058E63] hover:text-white flex items-center justify-center transition shrink-0"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </LocaleLink>
              </div>
            </aside>

            {/* RIGHT COLUMN: Full-Bleed Rounded Hero Banner Carousel */}
            <div className="lg:col-span-8 xl:col-span-9 order-1 lg:order-2 flex">
              <HeroSlider className="lg:h-full lg:min-h-[430px]" />
            </div>
          </div>

          {/* Subtle Light Trust Pillars Row (Preserves Admin Hero CMS Trust Settings) */}
          {heroSettings.showTrustItems && activeTrustItems.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 text-xs pt-1">
              {activeTrustItems.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-emerald-100/90 rounded-2xl p-3 sm:px-4 sm:py-3.5 flex items-center gap-3 shadow-2xs"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#ECF8F3] text-[#058E63] border border-emerald-100 flex items-center justify-center shrink-0">
                    {renderHeroIcon(item.icon, "w-4 h-4 text-[#058E63]")}
                  </div>
                  <div className="min-w-0">
                    <strong className="text-stone-900 block font-bold text-xs sm:text-sm truncate">
                      {item.title}
                    </strong>
                    {item.subtitle && (
                      <span className="text-stone-500 text-[11px] block truncate">
                        {applyHeroPlaceholders(item.subtitle, settings, (n) =>
                          formatNumber(n)
                        )}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. LIVE PRE-ORDER CATCH BOARD */}
      <section className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-stone-200/85 shadow-[0_4px_20px_rgba(5,142,99,0.04)] p-4 sm:p-6 lg:p-7">
          {preorderSettings.showBannerAlert && poBannerAlert && (
            <div className="mb-4 px-4 py-2.5 rounded-xl bg-[#FFF8EB] border border-amber-200/90 text-amber-950 text-xs font-semibold flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-[#D97706] shrink-0" />
              <span>{poBannerAlert}</span>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6 pb-5 border-b border-stone-100">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#058E63]">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      preorderSettings.isBatchActive &&
                      preorderSettings.batchStatus === "booking_open"
                        ? "bg-[#058E63]"
                        : "bg-stone-400"
                    }`}
                  />
                  {poBadge}
                </div>
                {poDelivery && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ECF8F3] text-[#046245] text-[11px] font-semibold border border-emerald-200/80">
                    <Truck className="w-3 h-3 text-[#058E63] shrink-0" />
                    <span>{poDelivery}</span>
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
                {poHeadline}
              </h2>
              {poSubheadline && (
                <p className="text-xs sm:text-sm text-stone-500">
                  {poSubheadline}
                </p>
              )}
            </div>

            {/* Clean Hero-Matched Countdown Module */}
            {preorderSettings.showCountdown && (
              <div className="w-full sm:w-auto max-w-full bg-[#ECF8F3] border border-emerald-200/80 text-stone-800 px-4 py-3 rounded-2xl flex flex-col sm:flex-row items-center justify-between sm:justify-start gap-2.5 sm:gap-3.5 self-stretch sm:self-start lg:self-center shrink-0">
                {countdown.isExpired ||
                preorderSettings.batchStatus !== "booking_open" ? (
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#B45309]">
                    <Clock className="w-4 h-4 text-[#D97706] shrink-0" />
                    <span className="line-clamp-1">{poClosedMessage}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#046245]">
                      <Clock className="w-4 h-4 text-[#058E63] shrink-0" />
                      <span className="whitespace-nowrap">
                        {h.batchCutoffLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-1 font-mono text-xs sm:text-sm font-bold">
                      <span className="px-2 py-1 rounded-lg bg-white border border-emerald-200/80 text-[#046245] min-w-[38px] text-center">
                        {pad2(countdown.days)}
                        {h.countdownUnits.d}
                      </span>
                      <span className="text-emerald-400 font-bold">:</span>
                      <span className="px-2 py-1 rounded-lg bg-white border border-emerald-200/80 text-[#046245] min-w-[38px] text-center">
                        {pad2(countdown.hours)}
                        {h.countdownUnits.h}
                      </span>
                      <span className="text-emerald-400 font-bold">:</span>
                      <span className="px-2 py-1 rounded-lg bg-white border border-emerald-200/80 text-[#046245] min-w-[38px] text-center">
                        {pad2(countdown.minutes)}
                        {h.countdownUnits.m}
                      </span>
                      <span className="text-emerald-400 font-bold">:</span>
                      <span className="px-2 py-1 rounded-lg bg-[#D97706] text-white min-w-[38px] text-center">
                        {pad2(countdown.seconds)}
                        {h.countdownUnits.s}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 pt-5">
            {preorderProducts.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {preorderProducts.length > 4 && (
            <div className="pt-5 mt-5 border-t border-stone-100 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs text-stone-500 font-medium">
                {isBn
                  ? `এই ব্যাচে মোট ${toDigits(preorderProducts.length)}টি প্রি-অর্ডার পণ্য বুকিং চলছে`
                  : `${preorderProducts.length} fresh village pre-order items available in this batch`}
              </span>
              <LocaleLink
                href="/pre-orders"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#ECF8F3] hover:bg-[#058E63] text-[#045D41] hover:text-white border border-emerald-200/80 text-xs font-extrabold transition"
              >
                <span>
                  {isBn
                    ? `সব প্রি-অর্ডার দেখুন (${toDigits(preorderProducts.length)})`
                    : `View All Pre-Orders (${preorderProducts.length})`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </LocaleLink>
            </div>
          )}
        </div>
      </section>

      {/* 2.5 QUICK-JUMP DEPARTMENT NAVIGATION RIBBON */}
      <section className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-2xl border border-stone-200/85 p-4 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#ECF8F3] border border-emerald-100 text-[#058E63] flex items-center justify-center">
              <Compass className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-[#058E63] block leading-tight">
                {h.quickJumpEyebrow}
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-stone-900">
                {h.quickJumpTitle}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 -mx-1 px-1">
            <a
              href="#dept-jamuna-fish"
              className="px-3.5 py-2 rounded-xl bg-[#F6FBF8] hover:bg-[#058E63] text-stone-800 hover:text-white border border-emerald-200/80 text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 shrink-0"
            >
              <Fish className="w-3.5 h-3.5 shrink-0" />
              <span>{h.quickJumpItems.fish}</span>
            </a>
            <a
              href="#dept-village-chicken"
              className="px-3.5 py-2 rounded-xl bg-[#F6FBF8] hover:bg-[#058E63] text-stone-800 hover:text-white border border-emerald-200/80 text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 shrink-0"
            >
              <Award className="w-3.5 h-3.5 shrink-0" />
              <span>{h.quickJumpItems.chicken}</span>
            </a>
            <a
              href="#dept-heritage-rice"
              className="px-3.5 py-2 rounded-xl bg-[#F6FBF8] hover:bg-[#058E63] text-stone-800 hover:text-white border border-emerald-200/80 text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 shrink-0"
            >
              <Wheat className="w-3.5 h-3.5 shrink-0" />
              <span>{h.quickJumpItems.rice}</span>
            </a>
            <a
              href="#dept-ghee-doi"
              className="px-3.5 py-2 rounded-xl bg-[#F6FBF8] hover:bg-[#058E63] text-stone-800 hover:text-white border border-emerald-200/80 text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 shrink-0"
            >
              <Droplets className="w-3.5 h-3.5 shrink-0" />
              <span>{h.quickJumpItems.gheeDoi}</span>
            </a>
          </div>
        </div>
      </section>

      {/* THEMATIC DEPARTMENT SECTIONS (1 to 4) */}
      <DepartmentShowcase
        id="dept-jamuna-fish"
        departmentNumber="01"
        badgeTextEn="Fresh Fish from Jamuna River"
        badgeTextBn="যমুনা নদীর ভোরের তাজা মাছ"
        titleEn="Wild-Caught Fresh Fish Directly from Jamuna River"
        headlineBn="যমুনার ভোরের তাজা মাছ — জেলের জাল থেকে সরাসরি আপনার ঘরে!"
        convincingSubtextBn=""
        descriptionEn=""
        originLocation=""
        bannerImageUrl="/images/banners/jamuna-fisherman-banner.jpg"
        bannerAlt=""
        highlights={[]}
        pairingTipText=""
        pairingTargetHref="#dept-heritage-rice"
        pairingTargetLabel=""
        categorySlug="jamuna-river-fish"
        accentTheme="emerald"
        reverseBannerLayout={false}
        products={jamunaFishProducts.slice(0, 4)}
      />

      <DepartmentShowcase
        id="dept-village-chicken"
        departmentNumber="02"
        badgeTextEn="Deshi Chicken & Eggs from Village"
        badgeTextBn="গ্রামের আসল দেশি মুরগি, হাঁস ও ডিম"
        titleEn="Free-Range Deshi Chicken, Wetland Duck & Golden-Yolk Eggs"
        headlineBn="গ্রামীণ উঠানে প্রাকৃতিক খাবারে বেড়ে ওঠা আসল দেশি মুরগি ও ডিম!"
        convincingSubtextBn=""
        descriptionEn=""
        originLocation=""
        bannerImageUrl="/images/banners/village-chicken-banner.jpg"
        bannerAlt=""
        highlights={[]}
        pairingTipText=""
        pairingTargetHref="#dept-heritage-rice"
        pairingTargetLabel=""
        categorySlug="deshi-meat-poultry"
        accentTheme="amber"
        reverseBannerLayout={true}
        products={villagePoultryProducts.slice(0, 4)}
      />

      <DepartmentShowcase
        id="dept-heritage-rice"
        departmentNumber="03"
        badgeTextEn="Kataribhog, Basmati & Red Rice"
        badgeTextBn="দিনাজপুরের কাটারিভোগ, বাসমতি ও লাল চাল"
        titleEn="Royal Heritage Rice: Kataribhog, Aged Basmati, Chinigura & Red Rice"
        headlineBn="দিনাজপুরের ঐতিহ্যবাহী সুগন্ধি কাটারিভোগ, প্রিমিয়াম বাসমতি ও ঢেঁকি ছাঁটা লাল চাল!"
        convincingSubtextBn=""
        descriptionEn=""
        originLocation=""
        bannerImageUrl="/images/banners/heritage-rice-banner.jpg"
        bannerAlt=""
        highlights={[]}
        pairingTipText=""
        pairingTargetHref="#dept-ghee-doi"
        pairingTargetLabel=""
        categorySlug="organic-rice-honey"
        accentTheme="terracotta"
        reverseBannerLayout={false}
        products={heritageRiceProducts.slice(0, 4)}
      />

      <DepartmentShowcase
        id="dept-ghee-doi"
        departmentNumber="04"
        badgeTextEn="Pure Gawa Ghee & Bogura Doi"
        badgeTextBn="খাঁটি গাওয়া ঘি ও বগুড়ার শাহী দই"
        titleEn="Sirajganj Bilona Gawa Ghee, Bogura Clay-Pot Shahi Doi & Raw Honey"
        headlineBn="সিরাজগঞ্জের দানাদার গাওয়া ঘি ও বগুড়ার ঐতিহ্যবাহী মাটির সরার শাহী দই!"
        convincingSubtextBn=""
        descriptionEn=""
        originLocation=""
        bannerImageUrl="/images/banners/ghee-bogura-doi-banner.jpg"
        bannerAlt=""
        highlights={[]}
        pairingTipText=""
        pairingTargetHref="#combo-builder"
        pairingTargetLabel=""
        categorySlug="ghee-and-dairy"
        accentTheme="royal"
        reverseBannerLayout={true}
        products={gheeAndDoiProducts.slice(0, 4)}
      />

      {/* 3. COMPLETE PRODUCT CATALOG WITH INSTANT FILTER */}
      <section
        id="catalog"
        className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-24"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-[#058E63] tracking-wide">
              {h.catalogEyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-0.5 tracking-tight">
              {h.catalogTitlePrefix} ({toDigits(activeProducts.length)})
            </h2>
          </div>
          <LocaleLink
            href="/shop"
            className="text-sm font-bold text-[#058E63] hover:text-[#047852] inline-flex items-center gap-1.5 transition"
          >
            <span>{h.viewFullStore}</span>
            <ArrowRight className="w-4 h-4" />
          </LocaleLink>
        </div>

        {/* Clean Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => setSelectedCategory("all")}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
              selectedCategory === "all"
                ? "bg-[#058E63] text-white"
                : "bg-white border border-stone-200 text-stone-700 hover:border-emerald-300 hover:text-[#058E63]"
            }`}
          >
            {h.allProductsTab} ({toDigits(activeProducts.length)})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.slug)}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-2 ${
                selectedCategory === cat.slug
                  ? "bg-[#058E63] text-white"
                  : "bg-white border border-stone-200 text-stone-700 hover:border-emerald-300 hover:text-[#058E63]"
              }`}
            >
              <span>{pick(cat.name, cat.nameBn)}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* 3.5 INTERACTIVE FAMILY COMBO BOX BUILDER */}
      <div id="combo-builder" className="scroll-mt-24">
        <FamilyComboBuilder />
      </div>

      {/* 4. FARM-TO-DOORSTEP AUTHENTICITY STORY (Clean Light Editorial Band) */}
      <section className="bg-[#EFF8F4] border-y border-emerald-100/90 py-14 sm:py-16">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-white border border-emerald-200 text-[#058E63] text-xs font-bold">
              {h.journeyBadge}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
              {h.journeyTitle}
            </h2>
            <p className="text-sm text-stone-600">{h.journeySubtitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {h.journeySteps.map((item, idx) => {
              const IconComponent = stepIcons[idx] ?? Sparkles;
              return (
                <div
                  key={item.step}
                  className="bg-white border border-emerald-100/90 rounded-2xl p-6 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-[#ECF8F3] border border-emerald-100 text-[#058E63] flex items-center justify-center">
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-[#058E63] bg-[#F6FBF8] px-2.5 py-1 rounded-full border border-emerald-100">
                      {item.step}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#D97706]">{item.tag}</p>
                  <h3 className="text-base font-extrabold text-stone-900">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. INSTANT ORDER TRACKING & CUSTOMER REVIEWS */}
      <section className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Quick Order Tracker Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200/85 p-6 sm:p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#058E63]">
              <PackageSearch className="w-4 h-4" /> {h.trackerEyebrow}
            </span>
            <h3 className="text-xl sm:text-2xl font-extrabold text-stone-900">
              {h.trackerTitle}
            </h3>
            <p className="text-xs sm:text-sm text-stone-600">
              {h.trackerDescBefore}{" "}
              <code className="px-1.5 py-0.5 rounded bg-[#F4F8F6] border border-emerald-100 font-mono text-[#046245] font-bold">
                SB-2610-8K4M2
              </code>
              {h.trackerDescAfter}
            </p>
          </div>

          <form onSubmit={handleQuickTrack} className="space-y-3">
            <input
              type="text"
              value={quickTrackCode}
              onChange={(e) => setQuickTrackCode(e.target.value)}
              placeholder={h.trackerPlaceholder}
              className="w-full px-4 py-3 rounded-xl bg-[#F8FBF9] border border-stone-200 text-sm font-mono uppercase focus:outline-none focus:border-[#058E63] focus:bg-white transition"
            />
            <button
              type="submit"
              className="w-full py-3 px-5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{h.trackerSubmit}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2 text-xs text-stone-500">
            {recentOrderCode ? (
              <>
                <span>
                  {isBn ? "আপনার সাম্প্রতিক অর্ডার:" : "Your recent order:"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      href(
                        `/track-order?code=${encodeURIComponent(recentOrderCode)}`
                      )
                    )
                  }
                  className="font-mono font-bold text-[#058E63] hover:underline cursor-pointer"
                >
                  {recentOrderCode} →
                </button>
              </>
            ) : (
              <>
                <span>
                  {isBn ? "অর্ডার সহায়তা প্রয়োজন?" : "Need help finding your order?"}
                </span>
                <a
                  href={`https://wa.me/${(settings.whatsappNumber || "8801713477780").replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#058E63] hover:underline"
                >
                  {dict.common.nav.whatsapp} →
                </a>
              </>
            )}
          </div>
        </div>

        {/* Customer Testimonials */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/85 p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#058E63]">
                {h.reviewsEyebrow}
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-stone-900">
                {h.reviewsTitle}
              </h3>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 bg-[#FFF8EB] border border-amber-200/80 px-3 py-1.5 rounded-full text-xs font-bold text-amber-900">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {h.avgRatingText}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {h.testimonials.map((tItem, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[#F8FBF9] border border-emerald-100/80 space-y-2.5"
              >
                <div className="flex items-center gap-0.5 text-amber-400">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </div>
                <p className="text-xs sm:text-[13px] text-stone-700 leading-relaxed">
                  &ldquo;{tItem.quote}&rdquo;
                </p>
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <strong className="text-stone-900">{tItem.author}</strong>
                  <span className="text-[#058E63] font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {tItem.location}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-[#ECF8F3] border border-emerald-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <PhoneCall className="w-4 h-4 text-[#058E63]" />
              <span className="text-xs sm:text-sm font-semibold text-stone-800">
                {h.bulkOrderPrompt}
              </span>
            </div>
            <a
              href={`tel:${settings.supportPhone.split("-")[0]}`}
              className="px-4 py-2 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold transition"
            >
              {formatPhone(settings.supportPhone)}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
