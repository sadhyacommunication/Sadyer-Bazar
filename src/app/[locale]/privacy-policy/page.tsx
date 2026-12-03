"use client";

import React from "react";
import {
  ShieldCheck,
  Lock,
  FileText,
  Building2,
  Printer,
  ChevronRight,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPhoneDisplay } from "@/i18n/format";

export default function PrivacyPolicyPage() {
  const { settings } = useStore();
  const { locale, dict } = useI18n();
  const s = dict.legal.shared;
  const t = dict.legal.privacy;

  const cleanPhone = settings.supportPhone.replace(/[^0-9]/g, "");
  const phoneDisplay = formatPhoneDisplay(settings.supportPhone, locale);

  const scrollToSection = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-[#1A1A1A] pb-20">
      {/* Top Banner / Breadcrumb */}
      <div className="bg-[#0F3D2E] text-white py-14 sm:py-16 px-4 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:20px_20px]" />
        <div className="max-w-5xl mx-auto relative z-10">
          <nav className="text-xs text-white/70 mb-3 flex items-center space-x-2">
            <LocaleLink href="/" className="hover:text-white transition">
              {s.breadcrumbHome}
            </LocaleLink>
            <span>/</span>
            <span className="text-white font-medium">{t.breadcrumb}</span>
          </nav>

          <div className="inline-flex items-center space-x-2 bg-white/10 px-3.5 py-1.5 rounded-full text-xs font-semibold text-emerald-200 mb-3 backdrop-blur-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            <span>{t.badge}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold font-serif tracking-tight leading-tight">
            {t.title}
          </h1>

          <p className="text-sm sm:text-base text-white/80 max-w-2xl mt-2 leading-relaxed font-light">
            {t.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-4 text-xs text-white/70 mt-6 pt-4 border-t border-white/15">
            <span>{s.lastUpdatedLabel}</span>
            <span>•</span>
            <span>{s.versionCompliant}</span>
            <span>•</span>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center space-x-1.5 text-amber-300 hover:text-amber-200 font-semibold cursor-pointer transition no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{s.printOrSave}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area with Sticky Navigation */}
      <div className="max-w-5xl mx-auto px-4 mt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Table of Contents */}
          <div className="hidden lg:block lg:col-span-4 sticky top-24 no-print">
            <div className="bg-white rounded-2xl p-5 border border-stone-200/90 shadow-xs space-y-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-[#0F3D2E] mb-3 flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                <span>{s.tocTitle}</span>
              </h3>
              <nav className="space-y-1 text-xs">
                {t.toc.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => scrollToSection(item.id)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-stone-600 hover:text-[#0F3D2E] hover:bg-emerald-50 transition cursor-pointer flex items-center justify-between group"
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
                  className="font-bold text-[#0F3D2E] hover:underline block"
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
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c1.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c1.title}
              </h2>
              <p className="text-stone-700">{t.c1.p1}</p>
              <p className="text-stone-700">
                {t.c1.p2BeforeLink}
                <LocaleLink
                  href="/"
                  className="text-[#0F3D2E] font-medium underline"
                >
                  https://sadhyerbazar.com
                </LocaleLink>
                {t.c1.p2AfterLink}
              </p>
            </section>

            {/* Clause 2 */}
            <section
              id="collection"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c2.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c2.title}
              </h2>
              <p className="text-stone-700">{t.c2.intro}</p>

              <div className="space-y-3 pl-2">
                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                  <strong className="block text-stone-900 text-xs uppercase mb-1">
                    {t.c2.piiTitle}
                  </strong>
                  <ul className="list-disc list-inside text-xs text-stone-600 space-y-1">
                    {t.c2.piiItems.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                  <strong className="block text-stone-900 text-xs uppercase mb-1">
                    {t.c2.orderTitle}
                  </strong>
                  <ul className="list-disc list-inside text-xs text-stone-600 space-y-1">
                    {t.c2.orderItems.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                  <strong className="block text-stone-900 text-xs uppercase mb-1">
                    {t.c2.techTitle}
                  </strong>
                  <ul className="list-disc list-inside text-xs text-stone-600 space-y-1">
                    {t.c2.techItems.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* Clause 3 */}
            <section
              id="payment-security"
              className="scroll-mt-24 space-y-4 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
                {t.c3.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c3.title}
              </h2>

              <div className="p-5 rounded-2xl bg-emerald-50/80 border-2 border-emerald-600/40 space-y-2">
                <div className="flex items-center space-x-2 text-[#0F3D2E] font-bold">
                  <Lock className="w-5 h-5 text-emerald-700" />
                  <span>{t.c3.alertTitle}</span>
                </div>
                <p className="text-xs sm:text-sm text-emerald-950 leading-relaxed font-medium">
                  <strong>{t.c3.alertBold}</strong>
                </p>
                <p className="text-xs text-emerald-900/90 leading-relaxed">
                  {t.c3.alertDesc}
                </p>
              </div>

              <p className="text-stone-700 text-xs sm:text-sm">
                {t.c3.codNote}
              </p>
            </section>

            {/* Clause 4 */}
            <section
              id="usage"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c4.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c4.title}
              </h2>
              <p className="text-stone-700">{t.c4.intro}</p>
              <ul className="space-y-2 text-xs sm:text-sm text-stone-700">
                {t.c4.items.map((item, i) => (
                  <li key={i} className="flex items-start space-x-2">
                    <span className="text-emerald-700 font-bold">•</span>
                    <span>
                      <strong>{item.lead}</strong> {item.body}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Clause 5 */}
            <section
              id="sharing"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c5.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c5.title}
              </h2>
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-stone-800 text-xs sm:text-sm">
                <strong>{t.c5.calloutLead}</strong> {t.c5.calloutBody}
              </div>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c5.intro}</p>
              <ul className="list-disc list-inside text-xs sm:text-sm text-stone-600 space-y-1.5 pl-2">
                {t.c5.items.map((item, i) => (
                  <li key={i}>
                    <strong>{item.lead}</strong> {item.body}
                  </li>
                ))}
              </ul>
            </section>

            {/* Clause 6 */}
            <section
              id="storage"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c6.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c6.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c6.intro}</p>
              <ul className="list-disc list-inside text-xs sm:text-sm text-stone-600 space-y-1 pl-2">
                {t.c6.items.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>

            {/* Clause 7 */}
            <section
              id="rights"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c7.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c7.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c7.intro}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {t.c7.rights.map((right, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl bg-stone-50 border border-stone-200"
                  >
                    <strong className="text-stone-900 block mb-1">
                      {right.title}
                    </strong>
                    <p className="text-stone-600">{right.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Clause 8 */}
            <section
              id="officer"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
                {t.c8.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c8.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c8.intro}</p>

              <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                <div className="flex items-center space-x-2 text-stone-900 font-bold text-sm">
                  <Building2 className="w-4 h-4 text-[#0F3D2E]" />
                  <span>{t.c8.orgTitle}</span>
                </div>
                <p className="text-stone-600">
                  <strong>{t.c8.roleLabel}</strong> {t.c8.roleValue}
                </p>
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
                    className="text-[#0F3D2E] font-bold hover:underline"
                  >
                    {phoneDisplay}
                  </a>{" "}
                  {s.dailyHours}
                </p>
                <p className="text-stone-600">
                  <strong>{s.officialEmailLabel}</strong>{" "}
                  <a
                    href="mailto:privacy@sadhyerbazar.com"
                    className="text-[#0F3D2E] font-bold hover:underline"
                  >
                    privacy@sadhyerbazar.com
                  </a>{" "}
                  /{" "}
                  <a
                    href="mailto:support@sadhyerbazar.com"
                    className="text-[#0F3D2E] hover:underline"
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
