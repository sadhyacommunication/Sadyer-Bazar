"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Sparkles,
  Fish,
  Flame,
  Award,
  Wheat,
  Leaf,
  Truck,
  ShieldCheck,
  Clock,
  Star,
  Heart,
  Gift,
  Phone,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { DEFAULT_HERO_SETTINGS, DEFAULT_HERO_SLIDES, isHeroSlideLive } from "@/lib/hero/content";
import type { HeroIconKey, HeroImagePosition, HeroSettings, HeroSlide } from "@/types";
import type { Locale } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import { getDictionary } from "@/i18n/dictionaries";
import { pickText } from "@/i18n/pick";
import { padTwoDigits } from "@/i18n/format";
import LocaleLink from "@/i18n/LocaleLink";

export function renderHeroIcon(
  iconKey: HeroIconKey,
  className = "w-3.5 h-3.5 text-amber-300 shrink-0"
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
      return <Sparkles className={className} />;
  }
}

function getImagePositionClass(pos?: HeroImagePosition): string {
  switch (pos) {
    case "top":
      return "object-top";
    case "bottom":
      return "object-bottom";
    case "left":
      return "object-left";
    case "right":
      return "object-right";
    case "center":
    default:
      return "object-center";
  }
}

export interface HeroSliderProps {
  slides?: HeroSlide[];
  settings?: HeroSettings;
  /** When true, shows all provided slides even if scheduled/inactive (used in admin live preview) */
  previewMode?: boolean;
  /** Optional locale override for Admin EN/BN live preview */
  previewLocale?: Locale;
  /** Optional wrapper height/layout class override */
  className?: string;
}

export default function HeroSlider({
  slides: propSlides,
  settings: propSettings,
  previewMode = false,
  previewLocale,
  className = "",
}: HeroSliderProps) {
  const { heroSlides: storeSlides, heroSettings: storeSettings } = useStore();
  const { locale: ctxLocale } = useI18n();
  const activeLocale = previewLocale ?? ctxLocale;
  const hDict = getDictionary(activeLocale).storefront.hero;

  const settings = propSettings ?? storeSettings ?? DEFAULT_HERO_SETTINGS;
  const rawSlides = propSlides ?? storeSlides ?? DEFAULT_HERO_SLIDES;

  const slides = useMemo(() => {
    if (previewMode && propSlides && propSlides.length > 0) {
      return propSlides;
    }
    const live = rawSlides.filter((s) => isHeroSlideLive(s));
    return live.length > 0 ? live : DEFAULT_HERO_SLIDES;
  }, [previewMode, propSlides, rawSlides]);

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
    const intervalMs = Math.max(2, Math.min(20, settings.autoplaySeconds || 4.5)) * 1000;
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

  const guaranteeText = pickText(
    activeLocale,
    settings.guaranteeTextEn,
    settings.guaranteeText
  );

  return (
    <div
      className={`relative w-full h-[300px] sm:h-[380px] lg:h-[440px] rounded-2xl sm:rounded-3xl overflow-hidden shadow-[0_8px_28px_rgba(5,142,99,0.09)] border border-emerald-200/60 bg-[#063A29] select-none group ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-label={hDict.carouselAria}
    >
      {/* Slides Container */}
      <div className="relative w-full h-full">
        {slides.map((slide, idx) => {
          const isActive = idx === currentIndex;
          const slideImage =
            activeLocale === "en" && slide.imageUrlEn
              ? slide.imageUrlEn
              : slide.imageUrl;
          const slideTitle = pickText(activeLocale, slide.titleEn, slide.title);
          const slideSubtitle = pickText(activeLocale, slide.subtitleEn, slide.subtitle);
          const slideBadge = pickText(activeLocale, slide.badgeTextEn, slide.badgeText);
          const slideCta = pickText(activeLocale, slide.ctaTextEn, slide.ctaText);
          const slideAlt =
            pickText(activeLocale, slide.imageAltEn, slide.imageAlt) || slideTitle;

          return (
            <div
              key={slide.id || idx}
              className={`absolute inset-0 w-full h-full transition-all duration-700 ease-in-out ${
                isActive
                  ? "opacity-100 scale-100 pointer-events-auto z-10"
                  : "opacity-0 scale-[1.02] pointer-events-none z-0"
              }`}
            >
              <img
                src={slideImage}
                alt={slideAlt}
                loading={idx === 0 ? "eager" : "lazy"}
                className={`w-full h-full object-cover ${getImagePositionClass(
                  slide.imagePosition
                )}`}
              />

              <div className="absolute inset-0 bg-gradient-to-t from-[#042D1F]/88 via-[#042D1F]/35 to-transparent sm:bg-gradient-to-r sm:from-[#042D1F]/85 sm:via-[#042D1F]/30 sm:to-transparent" />

              <div className="absolute inset-x-0 bottom-0 sm:inset-y-0 sm:left-0 sm:w-3/5 lg:w-1/2 p-6 sm:pl-16 sm:pr-8 lg:pl-16 lg:pr-10 flex flex-col justify-end sm:justify-center text-left">
                {slideBadge && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/35 border border-white/20 backdrop-blur-xs text-amber-200 text-xs font-semibold w-fit mb-3">
                    {renderHeroIcon(slide.badgeIcon, "w-3.5 h-3.5 text-amber-300 shrink-0")}
                    <span>{slideBadge}</span>
                  </div>
                )}

                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-white tracking-tight leading-tight">
                  {slideTitle}
                </h2>

                {slideSubtitle && (
                  <p className="text-xs sm:text-sm lg:text-base text-white/90 mt-2.5 line-clamp-2 max-w-lg leading-relaxed">
                    {slideSubtitle}
                  </p>
                )}

                {slideCta && slide.ctaLink && (
                  <div className="pt-5 sm:pt-6">
                    <LocaleLink
                      href={slide.ctaLink}
                      localeOverride={activeLocale}
                      className="inline-flex items-center gap-2 px-5 py-2.5 sm:px-6 sm:py-3 rounded-full bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-bold shadow-sm transition active:scale-[0.98]"
                    >
                      <span>{slideCta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </LocaleLink>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle Top Guarantee / Counter (Only rendered when explicitly enabled in Admin CMS) */}
      {(previewMode && (settings.showGuarantee || settings.showCounter)) && (
        <div className="absolute top-4 inset-x-4 sm:inset-x-6 flex items-center justify-between pointer-events-none z-20">
          {settings.showGuarantee && guaranteeText ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/40 backdrop-blur-xs text-white/90 text-[11px] font-medium border border-white/15">
              <span>{guaranteeText}</span>
            </span>
          ) : (
            <span />
          )}

          {settings.showCounter && slides.length > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-xs text-white/90 font-mono text-[11px] font-semibold border border-white/15">
              {padTwoDigits(currentIndex + 1, activeLocale)} /{" "}
              {padTwoDigits(slides.length, activeLocale)}
            </span>
          )}
        </div>
      )}

      {/* Navigation Arrows & Dots */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={prevSlide}
            className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-xs text-white border border-white/20 flex items-center justify-center opacity-85 group-hover:opacity-100 transition cursor-pointer"
            aria-label={hDict.prevSlideAria}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={nextSlide}
            className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-xs text-white border border-white/20 flex items-center justify-center opacity-85 group-hover:opacity-100 transition cursor-pointer"
            aria-label={hDict.nextSlideAria}
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <div className="absolute bottom-3.5 sm:bottom-4 inset-x-0 z-20 flex items-center justify-center gap-2 px-4 pointer-events-auto">
            {slides.map((_, idx) => {
              const isActive = idx === currentIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    isActive
                      ? "w-7 bg-white"
                      : "w-2 bg-white/45 hover:bg-white/75"
                  }`}
                  aria-label={`${hDict.goToSlideAria} ${idx + 1}`}
                />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
