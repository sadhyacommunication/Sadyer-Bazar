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

  const cleanPhone = settings.supportPhone.split(/[-/,]/)[0].replace(/[^0-9+]/g, "");
  const phoneDisplay = formatPhoneDisplay(settings.supportPhone, locale);

  return (
    <div className="min-h-screen bg-[#F8FBF9] text-[#13221C] pb-20">
      {/* Airy Hero-Matched Page Header */}
      <div className="bg-gradient-to-b from-[#E9F7F1] via-[#F4FBF8] to-[#F8FBF9] border-b border-emerald-100/90 py-12 sm:py-16">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="text-xs text-stone-500 mb-4 flex items-center gap-2">
            <LocaleLink href="/" className="hover:text-[#058E63] transition">
              {t.breadcrumbHome}
            </LocaleLink>
            <span>/</span>
            <span className="text-stone-900 font-semibold">{t.breadcrumbCurrent}</span>
          </nav>

          <div className="inline-flex items-center gap-2 bg-white border border-emerald-200 px-3.5 py-1.5 rounded-full text-xs font-bold text-[#058E63] mb-4">
            <Leaf className="w-3.5 h-3.5" />
            <span>{t.heroBadge}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold text-stone-900 tracking-tight leading-tight max-w-4xl">
            {t.heroTitle}
          </h1>

          <p className="text-base sm:text-lg text-stone-600 max-w-3xl mt-4 leading-relaxed">
            {t.heroSubtitle}
          </p>

          {/* Quick Stats Banner */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-10 pt-8 border-t border-emerald-200/70">
            {t.stats.map((stat, idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-emerald-100/90 p-4 sm:p-5"
              >
                <span className="block text-2xl sm:text-3xl font-extrabold text-[#058E63]">
                  {stat.value}
                </span>
                <span className="text-xs sm:text-sm text-stone-600 font-medium mt-0.5 block">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 mt-12 space-y-14 sm:space-y-18">
        {/* Origin Story */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
              {t.story.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-stone-900 leading-snug tracking-tight">
              {t.story.heading}
            </h2>
            <p className="text-stone-600 text-sm sm:text-base leading-relaxed">
              {t.story.p1}
            </p>
            <p className="text-stone-600 text-sm sm:text-base leading-relaxed">
              {t.story.p2Prefix}{" "}
              <strong className="text-stone-900">{t.story.brandHighlight}</strong>{" "}
              {t.story.p2Suffix}
            </p>
            <div className="p-4 rounded-2xl bg-[#ECF8F3] border border-emerald-200/80 text-stone-700 text-xs sm:text-sm leading-relaxed">
              {t.story.quote}
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="relative h-80 sm:h-96 w-full rounded-2xl sm:rounded-3xl overflow-hidden border border-stone-200/85">
              <Image
                src="/images/banners/jamuna-fisherman-banner.jpg"
                alt={t.story.imageAlt}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white">
                <span className="inline-block px-2.5 py-1 rounded-full bg-[#058E63] text-white text-[11px] font-bold uppercase tracking-wide mb-2">
                  {t.story.imageBadge}
                </span>
                <p className="text-sm sm:text-base font-bold">
                  {t.story.imageCaption}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Mission, Vision & Core Philosophy */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-10 border border-stone-200/85">
          <div className="text-center max-w-2xl mx-auto mb-9">
            <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
              {t.philosophy.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1 tracking-tight">
              {t.philosophy.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              {t.philosophy.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-6 rounded-2xl bg-[#F6FBF8] border border-emerald-100">
              <div className="w-11 h-11 rounded-xl bg-[#ECF8F3] text-[#058E63] flex items-center justify-center mb-4">
                <Compass className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-stone-900 mb-2">
                {t.philosophy.missionTitle}
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                {t.philosophy.missionDesc}
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#FFFBF2] border border-amber-100">
              <div className="w-11 h-11 rounded-xl bg-[#FFF4DC] text-[#D97706] flex items-center justify-center mb-4">
                <Leaf className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-stone-900 mb-2">
                {t.philosophy.visionTitle}
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                {t.philosophy.visionDesc}
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#F6FBF8] border border-emerald-100">
              <div className="w-11 h-11 rounded-xl bg-[#ECF8F3] text-[#058E63] flex items-center justify-center mb-4">
                <Heart className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-stone-900 mb-2">
                {t.philosophy.valuesTitle}
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                {t.philosophy.valuesDesc}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Direct Sourcing Hubs Section */}
        <div>
          <div className="text-center max-w-2xl mx-auto mb-9">
            <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
              {t.hubsSection.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1 tracking-tight">
              {t.hubsSection.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1.5">
              {t.hubsSection.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {t.hubsSection.items.map((hub, idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl overflow-hidden border border-stone-200/85 hover:border-emerald-300 transition flex flex-col"
              >
                <div className="relative h-56 w-full">
                  <Image
                    src={hub.image}
                    alt={hub.title}
                    fill
                    className="object-cover"
                    sizes="(max-width: 768px) 100vw, 50vw"
                  />
                  <div className="absolute top-4 left-4 bg-black/55 backdrop-blur-xs text-white px-3 py-1 rounded-full text-xs font-semibold">
                    {hub.badge}
                  </div>
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="text-lg font-extrabold text-stone-900">
                      {hub.title}
                    </h3>
                    <span className="text-xs text-[#058E63] font-medium block mb-2">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F6FBF8] border border-emerald-100 text-stone-700 text-xs font-medium"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#058E63]" />
                        <span>{h}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* The 6 Quality Pillars (Clean Airy Mint Band) */}
        <div className="bg-[#EFF8F4] border border-emerald-200/80 text-stone-900 rounded-2xl sm:rounded-3xl p-6 sm:p-10">
          <div className="text-center max-w-2xl mx-auto mb-9">
            <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
              {t.pillarsSection.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1 tracking-tight">
              {t.pillarsSection.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 mt-1">
              {t.pillarsSection.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {t.pillarsSection.items.map((p, idx) => {
              const Icon = PILLAR_ICONS[idx] || ShieldCheck;
              return (
                <div
                  key={idx}
                  className="bg-white p-6 rounded-2xl border border-emerald-100/90"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#ECF8F3] text-[#058E63] flex items-center justify-center mb-3">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-stone-900 text-base mb-1.5">
                    {p.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {p.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3-Step Cold-Chain Journey */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-10 border border-stone-200/85">
          <div className="text-center max-w-2xl mx-auto mb-9">
            <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
              {t.journeySection.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1 tracking-tight">
              {t.journeySection.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              {t.journeySection.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.journeySection.steps.map((step, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl bg-[#F8FBF9] border border-emerald-100 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xl font-extrabold text-[#058E63]">
                      {step.step}
                    </span>
                    <span className="text-xs font-bold text-[#B45309] bg-[#FFF7EB] border border-amber-200/80 px-2.5 py-1 rounded-full">
                      {step.time}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-stone-900 mb-2">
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
        <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-10 border border-stone-200/85">
          <div className="flex items-center gap-2 text-xs font-bold text-[#058E63] uppercase tracking-wider mb-2">
            <Building2 className="w-4 h-4" />
            <span>{t.corporate.eyebrow}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-stone-900 mb-3">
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
                  className="p-4 rounded-xl bg-[#F8FBF9] border border-emerald-100"
                >
                  <span className="text-stone-400 uppercase font-bold block text-[10px]">
                    {card.label}
                  </span>
                  {isPhoneCard ? (
                    <a
                      href={`tel:${cleanPhone}`}
                      className="text-[#058E63] text-sm font-bold block mt-0.5 hover:underline"
                    >
                      {phoneDisplay}
                    </a>
                  ) : isEmailCard ? (
                    <a
                      href={`mailto:${card.value}`}
                      className="text-[#058E63] text-sm font-bold block mt-0.5 hover:underline"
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

        {/* Clean CTA Section */}
        <div className="bg-gradient-to-r from-[#E9F7F1] via-[#F4FBF8] to-[#FFFDF7] border border-emerald-200/80 text-stone-900 rounded-2xl sm:rounded-3xl p-8 sm:p-12 text-center">
          <div className="max-w-2xl mx-auto space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
              {t.cta.eyebrow}
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-stone-900 leading-tight tracking-tight">
              {t.cta.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              {t.cta.subtitle}
            </p>
            <div className="pt-3 flex flex-wrap justify-center gap-3">
              <LocaleLink
                href="/shop"
                className="px-6 py-3 bg-[#058E63] hover:bg-[#047852] text-white font-bold rounded-xl text-sm transition flex items-center gap-2"
              >
                <span>{t.cta.shopAll}</span>
                <ArrowRight className="w-4 h-4" />
              </LocaleLink>
              <LocaleLink
                href="/pre-orders"
                className="px-6 py-3 bg-[#D97706] hover:bg-[#B45309] text-white font-bold rounded-xl text-sm transition flex items-center gap-2"
              >
                <Fish className="w-4 h-4" />
                <span>{t.cta.livePreorders}</span>
              </LocaleLink>
              <LocaleLink
                href="/contact"
                className="px-6 py-3 bg-white hover:bg-[#ECF8F3] border border-emerald-200 text-[#058E63] font-bold rounded-xl text-sm transition"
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
