"use client";

import React from "react";
import Image from "next/image";
import {
  ShieldCheck,
  Truck,
  Leaf,
  Heart,
  Scale,
  Award,
  Sparkles,
  CheckCircle2,
  Fish,
  Users,
  Compass,
  ArrowRight,
  Building2,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPhoneDisplay } from "@/i18n/format";

const PILLAR_ICONS = [ShieldCheck, Scale, Truck, Users, Award, Heart] as const;

export default function AboutPage() {
  const { settings } = useStore();
  const { locale, dict } = useI18n();
  const t = dict.about;

  const cleanPhone = settings.supportPhone.replace(/[^0-9]/g, "");
  const phoneDisplay = formatPhoneDisplay(settings.supportPhone, locale);

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-[#1A1A1A] pb-20">
      {/* Hero Section */}
      <div className="bg-[#0F3D2E] text-white py-16 sm:py-20 px-4 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:20px_20px]" />

        <div className="max-w-6xl mx-auto relative z-10">
          <nav className="text-xs text-white/70 mb-4 flex items-center space-x-2">
            <LocaleLink href="/" className="hover:text-white transition">
              {t.breadcrumbHome}
            </LocaleLink>
            <span>/</span>
            <span className="text-white font-medium">{t.breadcrumbCurrent}</span>
          </nav>

          <div className="inline-flex items-center space-x-2 bg-white/10 px-3.5 py-1.5 rounded-full text-xs font-semibold text-emerald-200 mb-4 backdrop-blur-xs">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t.heroBadge}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold font-serif tracking-tight leading-tight max-w-4xl">
            {t.heroTitle}
          </h1>

          <p className="text-base sm:text-lg text-white/85 max-w-3xl mt-4 leading-relaxed font-light">
            {t.heroSubtitle}
          </p>

          {/* Quick Stats Banner */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-10 pt-8 border-t border-white/15">
            {t.stats.map((stat, idx) => (
              <div key={idx}>
                <span className="block text-2xl sm:text-3xl font-extrabold text-amber-400 font-serif">
                  {stat.value}
                </span>
                <span className="text-xs sm:text-sm text-white/80 font-medium">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 mt-12 space-y-16 sm:space-y-24">
        {/* Origin Story */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
              {t.story.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold font-serif text-stone-900 leading-snug">
              {t.story.heading}
            </h2>
            <p className="text-stone-700 text-sm sm:text-base leading-relaxed">
              {t.story.p1}
            </p>
            <p className="text-stone-700 text-sm sm:text-base leading-relaxed">
              {t.story.p2Prefix} <strong>{t.story.brandHighlight}</strong>{" "}
              {t.story.p2Suffix}
            </p>
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/80 text-stone-800 text-xs sm:text-sm leading-relaxed italic">
              {t.story.quote}
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="relative h-80 sm:h-96 w-full rounded-3xl overflow-hidden shadow-lg border border-stone-200">
              <Image
                src="/images/banners/jamuna-fisherman-banner.jpg"
                alt={t.story.imageAlt}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white">
                <span className="inline-block px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold uppercase tracking-wide mb-2">
                  {t.story.imageBadge}
                </span>
                <p className="text-sm sm:text-base font-serif font-bold">
                  {t.story.imageCaption}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Mission, Vision & Core Philosophy */}
        <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-stone-200/90">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
              {t.philosophy.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold font-serif text-stone-900 mt-1">
              {t.philosophy.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              {t.philosophy.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-emerald-50/60 border border-emerald-100 flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-xl bg-emerald-100 text-[#0F3D2E] flex items-center justify-center mb-4">
                  <Compass className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-[#0F3D2E] mb-2 font-serif">
                  {t.philosophy.missionTitle}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {t.philosophy.missionDesc}
                </p>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-amber-50/60 border border-amber-100 flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center mb-4">
                  <Leaf className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-amber-900 mb-2 font-serif">
                  {t.philosophy.visionTitle}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {t.philosophy.visionDesc}
                </p>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-rose-50/60 border border-rose-100 flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-xl bg-rose-100 text-[#C83E2B] flex items-center justify-center mb-4">
                  <Heart className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-[#C83E2B] mb-2 font-serif">
                  {t.philosophy.valuesTitle}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {t.philosophy.valuesDesc}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Direct Sourcing Hubs Section */}
        <div>
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
              {t.hubsSection.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold font-serif text-stone-900 mt-1">
              {t.hubsSection.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1.5">
              {t.hubsSection.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            {t.hubsSection.items.map((hub, idx) => (
              <div
                key={idx}
                className="bg-white rounded-3xl overflow-hidden border border-stone-200/90 shadow-sm hover:shadow-md transition flex flex-col"
              >
                <div className="relative h-56 w-full">
                  <Image
                    src={hub.image}
                    alt={hub.title}
                    fill
                    className="object-cover"
                    sizes="(max-width: 768px) 100vw, 50vw"
                  />
                  <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-xs text-white px-3 py-1 rounded-full text-xs font-bold">
                    {hub.badge}
                  </div>
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold font-serif text-stone-900">
                      {hub.title}
                    </h3>
                    <span className="text-xs text-stone-400 font-sans block mb-2">
                      {hub.subtitle}
                    </span>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      {hub.desc}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-stone-100 flex flex-wrap gap-2">
                    {hub.highlights.map((h, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-medium"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{h}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* The 6 Quality Pillars */}
        <div className="bg-gradient-to-br from-emerald-950 via-[#0F3D2E] to-emerald-900 text-white rounded-3xl p-8 sm:p-12 shadow-xl relative overflow-hidden">
          <div className="relative z-10">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                {t.pillarsSection.eyebrow}
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold font-serif mt-1">
                {t.pillarsSection.heading}
              </h2>
              <p className="text-xs sm:text-sm text-white/80 mt-1">
                {t.pillarsSection.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {t.pillarsSection.items.map((p, idx) => {
                const Icon = PILLAR_ICONS[idx] || ShieldCheck;
                return (
                  <div
                    key={idx}
                    className="bg-white/10 backdrop-blur-xs p-6 rounded-2xl border border-white/15 hover:bg-white/15 transition"
                  >
                    <div className="w-11 h-11 rounded-xl bg-white/15 text-amber-300 flex items-center justify-center mb-3">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-white text-base mb-1.5 font-serif">
                      {p.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-white/80 leading-relaxed font-light">
                      {p.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3-Step Cold-Chain Journey */}
        <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-stone-200/90">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
              {t.journeySection.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold font-serif text-stone-900 mt-1">
              {t.journeySection.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              {t.journeySection.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
            {t.journeySection.steps.map((step, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl bg-stone-50 border border-stone-200/80 relative flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-2xl font-black text-[#0F3D2E] font-serif">
                      {step.step}
                    </span>
                    <span className="text-xs font-bold text-[#C83E2B] bg-red-50 px-2.5 py-1 rounded-full">
                      {step.time}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-stone-900 mb-2 font-serif">
                    {step.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Corporate Transparency & Legal Governance */}
        <div className="bg-white rounded-3xl p-8 sm:p-10 shadow-sm border border-stone-200/90">
          <div className="flex items-center space-x-2 text-xs font-bold text-[#0F3D2E] uppercase tracking-wider mb-2">
            <Building2 className="w-4 h-4" />
            <span>{t.corporate.eyebrow}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900 mb-4">
            {t.corporate.heading}
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 max-w-3xl leading-relaxed mb-6">
            {t.corporate.desc}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {t.corporate.cards.map((card, idx) => {
              const isPhoneCard = card.value === "{phone}";
              const isEmailCard = card.value.includes("@");
              return (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200/80"
                >
                  <span className="text-stone-400 uppercase font-bold block text-[10px]">
                    {card.label}
                  </span>
                  {isPhoneCard ? (
                    <a
                      href={`tel:${cleanPhone}`}
                      className="text-[#0F3D2E] text-sm font-bold block mt-0.5 hover:underline"
                    >
                      {phoneDisplay}
                    </a>
                  ) : isEmailCard ? (
                    <a
                      href={`mailto:${card.value}`}
                      className="text-[#0F3D2E] text-sm font-bold block mt-0.5 hover:underline"
                    >
                      {card.value}
                    </a>
                  ) : (
                    <strong className="text-stone-900 text-sm block mt-0.5">
                      {card.value}
                    </strong>
                  )}
                  <span className="text-stone-500 block text-[11px] mt-1">
                    {card.sub}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* CTA Section */}
        <div className="bg-[#0F3D2E] text-white rounded-3xl p-8 sm:p-12 text-center shadow-lg relative overflow-hidden">
          <div className="max-w-2xl mx-auto space-y-4 relative z-10">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              {t.cta.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold font-serif leading-tight">
              {t.cta.heading}
            </h2>
            <p className="text-xs sm:text-sm text-white/80 leading-relaxed font-light">
              {t.cta.subtitle}
            </p>
            <div className="pt-4 flex flex-wrap justify-center gap-3">
              <LocaleLink
                href="/shop"
                className="px-6 py-3 bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold rounded-xl text-sm transition shadow-sm flex items-center space-x-2"
              >
                <span>{t.cta.shopAll}</span>
                <ArrowRight className="w-4 h-4" />
              </LocaleLink>
              <LocaleLink
                href="/pre-orders"
                className="px-6 py-3 bg-[#C83E2B] hover:bg-red-700 text-white font-bold rounded-xl text-sm transition shadow-sm flex items-center space-x-2"
              >
                <Fish className="w-4 h-4" />
                <span>{t.cta.livePreorders}</span>
              </LocaleLink>
              <LocaleLink
                href="/contact"
                className="px-6 py-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-sm transition"
              >
                {t.cta.contactUs}
              </LocaleLink>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
