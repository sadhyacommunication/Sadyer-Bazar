"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Fish,
  Flame,
  Award,
  Wheat,
  Leaf,
  Truck,
  Clock,
  Star,
  Heart,
  Gift,
  Phone,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import {
  DEFAULT_SECTION_SETTINGS,
  DEFAULT_SECTION_SLIDES,
  isSectionSlideLive,
  type SectionSlide,
  type SectionSliderSettings,
} from "@/lib/sections/content";
import type { DepartmentSectionKey } from "@/lib/sections/schema";
import type { HeroIconKey } from "@/lib/hero/schema";
import type { Locale } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import { getDictionary } from "@/i18n/dictionaries";
import { pickList, pickText } from "@/i18n/pick";
import { padTwoDigits } from "@/i18n/format";
import LocaleLink from "@/i18n/LocaleLink";

export function renderSectionIcon(
  iconKey: HeroIconKey,
  className = "w-3.5 h-3.5 text-[#058E63] shrink-0"
) {
  switch (iconKey) {
    case "fish":
      return <Fish className={className} />;
    case "award":
      return <Award className={className} />;
    case "flame":
      return <Flame className={className} />;
    case "wheat":
      return <Wheat className={className} />;
    case "leaf":
      return <Leaf className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "truck":
      return <Truck className={className} />;
    case "shield":
      return <ShieldCheck className={className} />;
    case "clock":
      return <Clock className={className} />;
    case "star":
      return <Star className={className} />;
    case "heart":
      return <Heart className={className} />;
    case "gift":
      return <Gift className={className} />;
    case "phone":
      return <Phone className={className} />;
    default:
      return <Leaf className={className} />;
  }
}

export const THEME_STYLES = {
  emerald: {
    wrapperBg: "bg-white",
    badgeBg: "bg-[#ECF8F3] text-[#046245] border-emerald-200/80",
    quoteBox: "bg-[#F6FBF8] border-emerald-200/80 text-stone-700",
    ctaBtn: "bg-[#058E63] hover:bg-[#047852] text-white",
    sectionPill: "text-[#058E63]",
    activeDot: "bg-[#058E63]",
  },
  amber: {
    wrapperBg: "bg-white",
    badgeBg: "bg-[#FFF7EB] text-[#B45309] border-amber-200/80",
    quoteBox: "bg-[#FDFBF6] border-amber-200/80 text-stone-700",
    ctaBtn: "bg-[#058E63] hover:bg-[#047852] text-white",
    sectionPill: "text-[#058E63]",
    activeDot: "bg-[#D97706]",
  },
  terracotta: {
    wrapperBg: "bg-white",
    badgeBg: "bg-[#ECF8F3] text-[#046245] border-emerald-200/80",
    quoteBox: "bg-[#F6FBF8] border-emerald-200/80 text-stone-700",
    ctaBtn: "bg-[#058E63] hover:bg-[#047852] text-white",
    sectionPill: "text-[#058E63]",
    activeDot: "bg-[#058E63]",
  },
  royal: {
    wrapperBg: "bg-white",
    badgeBg: "bg-[#FFF7EB] text-[#B45309] border-amber-200/80",
    quoteBox: "bg-[#FDFBF6] border-amber-200/80 text-stone-700",
    ctaBtn: "bg-[#D97706] hover:bg-[#B45309] text-white",
    sectionPill: "text-[#058E63]",
    activeDot: "bg-[#D97706]",
  },
} as const;

export interface DepartmentSliderProps {
  sectionId: DepartmentSectionKey;
  accentTheme: "emerald" | "amber" | "terracotta" | "royal";
  categorySlug: string;
  defaultLayout?: "default" | "reversed";
  previewSlides?: SectionSlide[];
  previewSettings?: SectionSliderSettings;
  previewMode?: boolean;
  /** Optional locale override for Admin EN/BN live preview */
  previewLocale?: Locale;
}

export default function DepartmentSlider({
  sectionId,
  accentTheme,
  categorySlug,
  defaultLayout = "default",
  previewSlides,
  previewSettings,
  previewMode = false,
  previewLocale,
}: DepartmentSliderProps) {
  const { sectionSlides: storeSlides, sectionSettings: storeSettings } = useStore();
  const { locale: ctxLocale } = useI18n();
  const activeLocale = previewLocale ?? ctxLocale;
  const d = getDictionary(activeLocale).storefront.department;

  const theme = THEME_STYLES[accentTheme] ?? THEME_STYLES.emerald;
  const settings =
    previewSettings ??
    storeSettings[sectionId] ??
    DEFAULT_SECTION_SETTINGS[sectionId] ??
    DEFAULT_SECTION_SETTINGS.dept_jamuna_fish;

  const slides = useMemo(() => {
    if (previewMode && previewSlides && previewSlides.length > 0) {
      return previewSlides;
    }
    const filtered = (storeSlides || []).filter((s) => s.sectionId === sectionId);
    const live = filtered.filter((s) => isSectionSlideLive(s));
    if (live.length > 0) return live;
    const defaults = DEFAULT_SECTION_SLIDES.filter((s) => s.sectionId === sectionId);
    return defaults.length > 0 ? defaults : DEFAULT_SECTION_SLIDES.slice(0, 2);
  }, [previewMode, previewSlides, storeSlides, sectionId]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  useEffect(() => {
    if (currentIndex >= slides.length) {
      setCurrentIndex(0);
    }
  }, [currentIndex, slides.length]);

  const nextSlide = useCallback(() => {
    if (slides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  const prevSlide = useCallback(() => {
    if (slides.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  useEffect(() => {
    if (isHovered || !settings.autoplay || slides.length <= 1) return;
    const intervalMs = Math.max(2, Math.min(20, settings.autoplaySeconds || 5.0)) * 1000;
    const timer = setInterval(() => {
      nextSlide();
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isHovered, nextSlide, settings.autoplay, settings.autoplaySeconds, slides.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const diff = touchStartX.current - touchEndX.current;
    const threshold = 40;

    if (diff > threshold) {
      nextSlide();
    } else if (diff < -threshold) {
      prevSlide();
    }

    touchStartX.current = null;
    touchEndX.current = null;
  };

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-stone-200/85 shadow-[0_4px_20px_rgba(5,142,99,0.04)] ${theme.wrapperBg} text-stone-900 select-none group`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-label={`${sectionId} department banner carousel`}
    >
      {/* Subtle Slide Counter (Only in Admin preview or when explicitly enabled with >1 slide) */}
      {previewMode && settings.showCounter && slides.length > 1 && (
        <div className="absolute top-4 right-4 z-20 pointer-events-none">
          <span className="px-2.5 py-1 rounded-full bg-white/90 text-stone-700 font-mono text-[11px] font-semibold border border-stone-200">
            {padTwoDigits(currentIndex + 1, activeLocale)} /{" "}
            {padTwoDigits(slides.length, activeLocale)}
          </span>
        </div>
      )}

      {/* Crossfade Slides Container */}
      <div className="relative">
        {slides.map((slide, idx) => {
          const isActive = idx === currentIndex;
          const isReversed = (slide.bannerLayout || defaultLayout) === "reversed";

          const slideImage =
            activeLocale === "en" && slide.imageUrlEn
              ? slide.imageUrlEn
              : slide.imageUrl;
          const slideAlt =
            pickText(activeLocale, slide.imageAltEn, slide.imageAlt) ||
            pickText(activeLocale, slide.titleEn, slide.headlineBn);
          const badge = pickText(activeLocale, slide.badgeTextEn, slide.badgeTextBn);
          const headline = pickText(activeLocale, slide.titleEn, slide.headlineBn);
          const bodyCopy = pickText(
            activeLocale,
            slide.descriptionEn,
            slide.convincingSubtextBn
          );
          const origin = pickText(
            activeLocale,
            slide.originLocation,
            slide.originLocationBn
          );
          const highlights = pickList(
            activeLocale,
            slide.highlights,
            slide.highlightsBn
          );
          const pairingTip = pickText(
            activeLocale,
            slide.pairingTipText,
            slide.pairingTipTextBn
          );
          const pairingLabel = pickText(
            activeLocale,
            slide.pairingTargetLabel,
            slide.pairingTargetLabelBn
          );
          const ctaLabel =
            pickText(activeLocale, slide.ctaText, slide.ctaTextBn) ||
            `${d.shopAllPrefix} ${badge}`;

          return (
            <div
              key={slide.id || idx}
              className={`w-full transition-opacity duration-500 ease-in-out ${
                isActive
                  ? "relative opacity-100 z-10 pointer-events-auto"
                  : "absolute inset-0 opacity-0 z-0 pointer-events-none"
              }`}
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                {/* Visual Promotional Banner Column */}
                <div
                  className={`lg:col-span-7 p-3 sm:p-4 flex flex-col justify-between bg-[#F4F8F6] ${
                    isReversed
                      ? "lg:order-2 lg:border-l border-stone-100"
                      : "lg:order-1 lg:border-r border-stone-100"
                  }`}
                >
                  <div className="w-full rounded-xl overflow-hidden bg-white border border-stone-200/70">
                    <img
                      src={slideImage}
                      alt={slideAlt}
                      loading={idx === 0 ? "eager" : "lazy"}
                      className="w-full h-auto object-contain block"
                    />
                  </div>

                  {/* Clean Metadata Strip Below Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 px-1 text-[11px] font-medium text-stone-500">
                    {origin && (
                      <span className="inline-flex items-center gap-1.5 text-stone-600">
                        <MapPin className="w-3.5 h-3.5 text-[#058E63] shrink-0" />
                        <span>
                          {d.originLabel} {origin}
                        </span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-[#058E63] font-semibold ml-auto">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{d.verifiedBadge}</span>
                    </span>
                  </div>
                </div>

                {/* Clean Editorial Copy & Action Column */}
                <div
                  className={`lg:col-span-5 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5 bg-white ${
                    isReversed ? "lg:order-1" : "lg:order-2"
                  }`}
                >
                  <div className="space-y-3.5">
                    {badge && (
                      <div
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${theme.badgeBg}`}
                      >
                        {renderSectionIcon(slide.badgeIcon)}
                        <span>{badge}</span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <h3 className="text-lg sm:text-xl font-extrabold text-stone-900 leading-snug tracking-tight">
                        {headline}
                      </h3>
                      {bodyCopy && (
                        <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                          {bodyCopy}
                        </p>
                      )}
                    </div>

                    {/* Quality Guarantees */}
                    {highlights.length > 0 && (
                      <ul className="space-y-2 pt-1">
                        {highlights.map((point, pIdx) => (
                          <li
                            key={pIdx}
                            className="flex items-start gap-2 text-xs sm:text-[13px] font-medium text-stone-700"
                          >
                            <CheckCircle2 className="w-4 h-4 text-[#058E63] shrink-0 mt-0.5" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Bottom Pairing Note + Action CTA */}
                  <div className="pt-4 border-t border-stone-100 space-y-3.5">
                    {pairingTip && (
                      <div className="flex items-center justify-between gap-3 text-xs bg-[#F6FBF8] border border-emerald-100 rounded-xl px-3.5 py-2.5">
                        <span className="text-stone-600 leading-snug">
                          <strong className="text-[#046245] font-semibold">
                            {d.pairingTipLabel}
                          </strong>{" "}
                          {pairingTip}
                        </span>
                        {slide.pairingTargetHref && pairingLabel && (
                          <LocaleLink
                            href={slide.pairingTargetHref}
                            localeOverride={activeLocale}
                            className="text-[#058E63] hover:text-[#047852] hover:underline font-bold whitespace-nowrap shrink-0"
                          >
                            {pairingLabel} →
                          </LocaleLink>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <LocaleLink
                        href={
                          slide.ctaLink ||
                          `/shop?category=${encodeURIComponent(categorySlug)}`
                        }
                        localeOverride={activeLocale}
                        className={`px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm inline-flex items-center gap-2 transition ${theme.ctaBtn}`}
                      >
                        <span>{ctaLabel}</span>
                        <ArrowRight className="w-4 h-4" />
                      </LocaleLink>
                      <span className="text-[11px] text-stone-400 font-medium">
                        {d.checkoutMicroNote}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle Navigation Chevrons */}
      {settings.showNavigation && slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={prevSlide}
            className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-stone-700 hover:text-[#058E63] border border-stone-200/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer shadow-sm"
            aria-label={d.prevSlideAria}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={nextSlide}
            className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-stone-700 hover:text-[#058E63] border border-stone-200/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer shadow-sm"
            aria-label={d.nextSlideAria}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {/* Clean Minimal Dot Indicators */}
      {settings.showDots && slides.length > 1 && (
        <div className="py-2.5 bg-white border-t border-stone-100 flex items-center justify-center gap-2">
          {slides.map((_, idx) => {
            const isActive = idx === currentIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isActive
                    ? `w-6 ${theme.activeDot}`
                    : "w-2 bg-stone-300 hover:bg-stone-400"
                }`}
                aria-label={`Slide ${idx + 1}`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
