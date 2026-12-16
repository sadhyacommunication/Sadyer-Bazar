"use client";

import React from "react";
import {
  FileText,
  ShieldCheck,
  Scale,
  CreditCard,
  Building2,
  Printer,
  ChevronRight,
  CheckCircle2,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPhoneDisplay, formatPrice } from "@/i18n/format";

export default function TermsAndConditionsPage() {
  const { settings } = useStore();
  const { locale, dict } = useI18n();
  const s = dict.legal.shared;
  const t = dict.legal.terms;

  const cleanPhone = settings.supportPhone.split(/[-/,]/)[0].replace(/[^0-9+]/g, "");
  const phoneDisplay = formatPhoneDisplay(settings.supportPhone, locale);
  const insideFee = formatPrice(settings.insideDhakaFee, locale);
  const outsideFee = formatPrice(settings.outsideDhakaFee, locale);

  const scrollToSection = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FBF9] text-[#13221C] pb-20">
      {/* Airy Hero-Matched Top Banner */}
      <div className="bg-gradient-to-b from-[#E9F7F1] via-[#F4FBF8] to-[#F8FBF9] border-b border-emerald-100/90 py-10 sm:py-14">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="text-xs text-stone-500 mb-3 flex items-center gap-2">
            <LocaleLink href="/" className="hover:text-[#058E63] transition">
              {s.breadcrumbHome}
            </LocaleLink>
            <span>/</span>
            <span className="text-stone-900 font-semibold">{t.breadcrumb}</span>
          </nav>

          <div className="inline-flex items-center gap-2 bg-white border border-emerald-200 px-3.5 py-1.5 rounded-full text-xs font-bold text-[#058E63] mb-3">
            <ShieldCheck className="w-4 h-4 text-[#058E63]" />
            <span>{t.badge}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold text-stone-900 tracking-tight leading-tight">
            {t.title}
          </h1>

          <p className="text-sm sm:text-base text-stone-600 max-w-2xl mt-2 leading-relaxed">
            {t.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-4 text-xs text-stone-500 mt-6 pt-4 border-t border-emerald-200/70">
            <span>{s.lastUpdatedLabel}</span>
            <span>·</span>
            <span>{s.versionApproved}</span>
            <span>·</span>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 text-[#058E63] hover:text-[#047852] font-semibold cursor-pointer transition no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{s.printOrSave}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 mt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Table of Contents */}
          <div className="hidden lg:block lg:col-span-4 sticky top-24 no-print">
            <div className="bg-white rounded-2xl p-5 border border-stone-200/90 shadow-xs space-y-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-[#058E63] mb-3 flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                <span>{s.tocTitle}</span>
              </h3>
              <nav className="space-y-1 text-xs">
                {t.toc.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => scrollToSection(item.id)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-stone-600 hover:text-[#058E63] hover:bg-emerald-50 transition cursor-pointer flex items-center justify-between group"
                  >
                    <span className="truncate">{item.title}</span>
                    <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </button>
                ))}
              </nav>

              <div className="pt-4 border-t border-stone-100 text-[11px] text-stone-500 space-y-1">
                <p>{t.sidebarHotlineLabel}</p>
                <a
                  href={`tel:${cleanPhone}`}
                  className="font-bold text-[#058E63] hover:underline block"
                >
                  {phoneDisplay}
                </a>
              </div>
            </div>
          </div>

          {/* Right Detailed Clauses */}
          <div className="lg:col-span-8 bg-white rounded-3xl p-6 sm:p-10 border border-stone-200/90 shadow-xs space-y-10 leading-relaxed text-stone-800 text-sm">
            {/* Clause 1 */}
            <section id="intro" className="scroll-mt-24 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c1.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c1.title}
              </h2>
              <p className="text-stone-700">
                {t.c1.p1BeforeLink}
                <LocaleLink
                  href="/"
                  className="text-[#058E63] font-medium underline"
                >
                  https://sadhyerbazar.com
                </LocaleLink>
                {t.c1.p1AfterLink}
              </p>
              <p className="text-stone-700">{t.c1.p2}</p>
            </section>

            {/* Clause 2 */}
            <section
              id="products"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c2.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c2.title}
              </h2>
              <p className="text-stone-700">{t.c2.intro}</p>
              <div className="space-y-2 pl-2">
                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80 text-xs">
                  <strong className="text-stone-900 block mb-1">
                    {t.c2.card1Title}
                  </strong>
                  <p className="text-stone-600">{t.c2.card1Body}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80 text-xs">
                  <strong className="text-stone-900 block mb-1">
                    {t.c2.card2Title}
                  </strong>
                  <p className="text-stone-600">{t.c2.card2Body}</p>
                </div>
              </div>
            </section>

            {/* Clause 3 */}
            <section
              id="scale"
              className="scroll-mt-24 space-y-4 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c3.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c3.title}
              </h2>

              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-stone-800 text-xs sm:text-sm space-y-2">
                <div className="flex items-center space-x-2 font-bold text-amber-900">
                  <Scale className="w-5 h-5 text-amber-700" />
                  <span>{t.c3.boxTitle}</span>
                </div>
                <p className="leading-relaxed">{t.c3.boxP1}</p>
                <p className="leading-relaxed font-semibold">{t.c3.boxP2}</p>
              </div>

              <ul className="list-disc list-inside text-xs sm:text-sm text-stone-600 space-y-1 pl-2">
                {t.c3.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </section>

            {/* Clause 4 */}
            <section
              id="pricing"
              className="scroll-mt-24 space-y-4 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c4.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c4.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c4.intro}</p>

              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-emerald-950 text-xs sm:text-sm space-y-2">
                <div className="flex items-center space-x-2 font-bold text-[#058E63]">
                  <CreditCard className="w-5 h-5 text-emerald-700" />
                  <span>{t.c4.boxTitle}</span>
                </div>
                <p className="leading-relaxed">{t.c4.boxP1}</p>
                <p className="leading-relaxed font-medium">
                  <strong>{t.c4.boxP2}</strong>
                </p>
              </div>

              <p className="text-stone-600 text-xs">{t.c4.preorderNote}</p>
            </section>

            {/* Clause 5 */}
            <section
              id="delivery"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c5.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c5.title}
              </h2>
              <ul className="space-y-2.5 text-xs sm:text-sm text-stone-700">
                {t.c5.items.map((item, idx) => (
                  <li key={idx} className="flex items-start space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>{item.lead}</strong>{" "}
                      {item.body
                        .replace("{insideFee}", insideFee)
                        .replace("{outsideFee}", outsideFee)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Clause 6 */}
            <section
              id="cancellation"
              className="scroll-mt-24 space-y-4 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c6.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c6.title}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                  <strong className="text-stone-900 text-sm block">
                    {t.c6.cancelTitle}
                  </strong>
                  <p className="text-stone-600">{t.c6.cancelBody}</p>
                </div>

                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                  <strong className="text-stone-900 text-sm block">
                    {t.c6.returnTitle}
                  </strong>
                  <p className="text-stone-600">{t.c6.returnBody}</p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-950 space-y-1">
                <strong className="block text-[#058E63]">
                  {t.c6.settleLead}
                </strong>
                <p className="leading-relaxed">{t.c6.settleBody}</p>
              </div>
            </section>

            {/* Clause 7 */}
            <section
              id="ip"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c7.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c7.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c7.body}</p>
            </section>

            {/* Clause 8 */}
            <section
              id="liability"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c8.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c8.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c8.body}</p>
            </section>

            {/* Clause 9 */}
            <section
              id="law"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c9.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c9.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c9.body}</p>
            </section>

            {/* Clause 10 */}
            <section
              id="contact"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.c10.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c10.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c10.intro}</p>

              <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                <div className="flex items-center space-x-2 text-stone-900 font-bold text-sm">
                  <Building2 className="w-4 h-4 text-[#058E63]" />
                  <span>{t.c10.orgTitle}</span>
                </div>
                <p className="text-stone-600">
                  <strong>{s.dhakaOfficeLabel}</strong> {s.dhakaOfficeValue}
                </p>
                <p className="text-stone-600">
                  <strong>{s.ruralHubLabel}</strong> {s.ruralHubValue}
                </p>
                <p className="text-stone-600">
                  <strong>{s.hotlineLabel}</strong>{" "}
                  <a
                    href={`tel:${cleanPhone}`}
                    className="text-[#058E63] font-bold hover:underline"
                  >
                    {phoneDisplay}
                  </a>{" "}
                  {s.dailyHours}
                </p>
                <p className="text-stone-600">
                  <strong>{s.officialEmailLabel}</strong>{" "}
                  <a
                    href="mailto:support@sadhyerbazar.com"
                    className="text-[#058E63] font-bold hover:underline"
                  >
                    support@sadhyerbazar.com
                  </a>
                </p>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
