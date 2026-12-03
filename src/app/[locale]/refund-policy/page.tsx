"use client";

import React from "react";
import {
  RotateCcw,
  CheckCircle2,
  MessageSquare,
  Printer,
  ChevronRight,
  FileText,
  Building2,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPhoneDisplay } from "@/i18n/format";

export default function RefundPolicyPage() {
  const { settings } = useStore();
  const { locale, dict } = useI18n();
  const s = dict.legal.shared;
  const t = dict.legal.refund;

  const cleanPhone = settings.supportPhone.replace(/[^0-9]/g, "");
  const cleanWhatsappRaw = settings.whatsappNumber.replace(/[^0-9]/g, "");
  const cleanWhatsapp = cleanWhatsappRaw.startsWith("88")
    ? cleanWhatsappRaw
    : `88${cleanWhatsappRaw}`;
  const phoneDisplay = formatPhoneDisplay(settings.supportPhone, locale);
  const whatsappDisplay = formatPhoneDisplay(settings.whatsappNumber, locale);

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
            <RotateCcw className="w-4 h-4 text-emerald-300" />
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

      {/* Main Content Area */}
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
            <section id="promise" className="scroll-mt-24 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c1.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c1.title}
              </h2>
              <p className="text-stone-700">{t.c1.p1}</p>
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-950 text-xs sm:text-sm">
                <strong className="block text-[#0F3D2E] mb-1">
                  {t.c1.boxLead}
                </strong>
                {t.c1.boxBeforeStrong1} <strong>{t.c1.boxStrong1}</strong>{" "}
                {t.c1.boxBetween} <strong>{t.c1.boxStrong2}</strong>{" "}
                {t.c1.boxAfter}
              </div>
            </section>

            {/* Clause 2 */}
            <section
              id="eligibility"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c2.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c2.title}
              </h2>
              <p className="text-stone-700">{t.c2.intro}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {t.c2.items.map((item, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1"
                  >
                    <div className="flex items-center space-x-1.5 text-stone-900 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>{item.title}</span>
                    </div>
                    <p className="text-stone-600">{item.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Clause 3 */}
            <section
              id="timeline"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
                {t.c3.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c3.title}
              </h2>
              <p className="text-stone-700">{t.c3.intro}</p>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-stone-200 rounded-xl overflow-hidden">
                  <thead className="bg-stone-50 font-bold text-stone-700">
                    <tr>
                      <th className="py-2.5 px-3.5 border-b border-stone-200">
                        {t.c3.colCategory}
                      </th>
                      <th className="py-2.5 px-3.5 border-b border-stone-200">
                        {t.c3.colWindow}
                      </th>
                      <th className="py-2.5 px-3.5 border-b border-stone-200">
                        {t.c3.colProof}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-stone-600">
                    {t.c3.rows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3.5 font-semibold text-stone-900">
                          {row.category}
                        </td>
                        <td
                          className={`py-2.5 px-3.5 font-bold ${
                            row.tone === "rose"
                              ? "text-rose-700"
                              : row.tone === "amber"
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {row.window}
                        </td>
                        <td className="py-2.5 px-3.5">{row.proof}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Clause 4 */}
            <section
              id="how-to"
              className="scroll-mt-24 space-y-4 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c4.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c4.title}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {t.c4.steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-stone-50 border border-stone-200 flex flex-col justify-between"
                  >
                    <div>
                      <span
                        className={`text-xs font-black px-2 py-0.5 rounded-full mb-2 inline-block ${
                          idx === 0
                            ? "text-[#C83E2B] bg-red-100"
                            : idx === 1
                            ? "text-[#0F3D2E] bg-emerald-100"
                            : "text-amber-700 bg-amber-100"
                        }`}
                      >
                        {step.badge}
                      </span>
                      <strong className="block text-stone-900 text-sm mb-1">
                        {step.title}
                      </strong>
                      <p className="text-stone-600">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <a
                  href={`https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
                    t.c4.whatsappPrefill
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-xs"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>
                    {t.c4.whatsappBtnPrefix} ({whatsappDisplay})
                  </span>
                </a>
              </div>
            </section>

            {/* Clause 5 */}
            <section
              id="methods"
              className="scroll-mt-24 space-y-4 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F3D2E]">
                {t.c5.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c5.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c5.intro}</p>

              <div className="space-y-3">
                {t.c5.channels.map((ch, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl bg-stone-50 border border-stone-200 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-stone-900 text-sm">
                        {ch.title}
                      </strong>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                          ch.tone === "pink"
                            ? "bg-pink-100 text-pink-800"
                            : ch.tone === "blue"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {ch.eta}
                      </span>
                    </div>
                    <p className="text-stone-600">{ch.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Clause 6 */}
            <section
              id="scale-refund"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c6.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c6.title}
              </h2>
              <p className="text-stone-700 text-xs sm:text-sm">{t.c6.body}</p>
            </section>

            {/* Clause 7 */}
            <section
              id="cancellation"
              className="scroll-mt-24 space-y-3 pt-6 border-t border-stone-100"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                {t.c7.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
                {t.c7.title}
              </h2>
              <ul className="space-y-2 text-xs sm:text-sm text-stone-700">
                {t.c7.rules.map((rule, idx) => (
                  <li key={idx} className="flex items-start space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>{rule.lead}</strong> {rule.body}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Clause 8 */}
            <section
              id="contact"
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
                  <strong>{s.whatsappLabel}</strong>{" "}
                  <a
                    href={`https://wa.me/${cleanWhatsapp}`}
                    className="text-[#0F3D2E] font-bold hover:underline"
                  >
                    {whatsappDisplay}
                  </a>
                </p>
                <p className="text-stone-600">
                  <strong>{t.c8.refundEmailLabel}</strong>{" "}
                  <a
                    href="mailto:support@sadhyerbazar.com"
                    className="text-[#0F3D2E] font-bold hover:underline"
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
