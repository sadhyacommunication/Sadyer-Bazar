"use client";

import React, { useEffect, useState } from "react";
import {
  Phone,
  MessageSquare,
  MapPin,
  Clock,
  Mail,
  Send,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  Sparkles,
  Truck,
  ShieldCheck,
  Fish,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { createContactMessageSchema } from "@/lib/validations/schemas";
import { normalizeBdPhone } from "@/lib/security";
import TurnstileWidget from "@/components/security/TurnstileWidget";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPhoneDisplay } from "@/i18n/format";
import { localizeError } from "@/i18n/errorMap";

const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

export default function ContactPage() {
  const { settings } = useStore();
  const { locale, isBn, dict } = useI18n();
  const t = dict.contact;

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    subject: t.form.subjects[0] as string,
    message: "",
    website: "", // Honeypot spam trap
  });

  // Sync subject option if user switches language without choosing another subject
  useEffect(() => {
    setFormData((prev) => {
      if (!t.form.subjects.includes(prev.subject)) {
        return { ...prev, subject: t.form.subjects[0] };
      }
      return prev;
    });
  }, [t.form.subjects]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);

  const cleanPhone = settings.supportPhone.split(/[-/,]/)[0].replace(/\D/g, "");
  const cleanWhatsappRaw = settings.whatsappNumber.replace(/[^0-9]/g, "");
  const cleanWhatsapp = cleanWhatsappRaw.startsWith("88")
    ? cleanWhatsappRaw
    : `88${cleanWhatsappRaw}`;
  const supportPhoneDisplay = formatPhoneDisplay(settings.supportPhone, locale);

  const handleInputChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const normalizedPayload = {
      ...formData,
      phone: normalizeBdPhone(formData.phone),
    };

    const validation = createContactMessageSchema.safeParse(normalizedPayload);
    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const fieldName = String(issue.path[0]);
        if (!fieldErrors[fieldName]) {
          fieldErrors[fieldName] = localizeError(issue.message, locale);
        }
      }
      setErrors(fieldErrors);
      return;
    }

    // Honeypot check
    if (formData.website && formData.website.trim().length > 0) {
      setSubmitSuccess(true);
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrors({
        form: isBn
          ? "অনুগ্রহ করে নিচের সিকিউরিটি ভেরিফিকেশন সম্পন্ন করুন।"
          : "Please complete the security verification below.",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/contact/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name.trim(),
          phone: normalizedPayload.phone,
          email: formData.email.trim() || "",
          subject: formData.subject,
          message: formData.message.trim(),
          turnstileToken: turnstileToken || undefined,
          websiteHoneypot: formData.website,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: { message?: string } | string;
      };
      if (!res.ok || !data.success) {
        const msg =
          typeof data.error === "string"
            ? data.error
            : data.error?.message || t.form.submitError;
        setTurnstileToken("");
        setTurnstileReset((v) => v + 1);
        setErrors({ form: localizeError(msg, locale, t.form.submitError) });
        return;
      }

      setSubmitSuccess(true);
      setTurnstileToken("");
      setTurnstileReset((v) => v + 1);
      setFormData({
        name: "",
        phone: "",
        email: "",
        subject: t.form.subjects[0],
        message: "",
        website: "",
      });
    } catch {
      setTurnstileToken("");
      setTurnstileReset((v) => v + 1);
      setErrors({ form: t.form.submitError });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FBF9] text-[#13221C] pb-16">
      {/* Airy Hero-Matched Top Banner */}
      <div className="bg-gradient-to-b from-[#E9F7F1] via-[#F4FBF8] to-[#F8FBF9] border-b border-emerald-100/90 py-10 sm:py-14">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="text-xs text-stone-500 mb-3 flex items-center gap-2">
            <LocaleLink href="/" className="hover:text-[#058E63] transition">
              {t.breadcrumbHome}
            </LocaleLink>
            <span>/</span>
            <span className="text-stone-900 font-semibold">
              {t.breadcrumbCurrent}
            </span>
          </nav>
          <div className="inline-flex items-center gap-2 bg-white border border-emerald-200 px-3 py-1 rounded-full text-xs font-bold text-[#058E63] mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t.heroBadge}</span>
          </div>
          <h1 className="text-2xl md:text-4xl font-extrabold text-stone-900 tracking-tight leading-tight">
            {t.heroTitle}
          </h1>
          <p className="text-sm md:text-base text-stone-600 max-w-2xl mt-2 leading-relaxed">
            {t.heroSubtitle}
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        {/* Quick Contact Action Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {/* Hotline Card */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-stone-200/80 hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-[#058E63] flex items-center justify-center mb-3">
              <Phone className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-stone-900 text-sm">
              {t.cards.hotlineTitle}
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">{t.cards.hotlineSub}</p>
            <a
              href={`tel:${cleanPhone}`}
              className="mt-3 block text-base font-extrabold text-[#058E63] hover:underline"
            >
              {supportPhoneDisplay}
            </a>
            <div className="flex items-center space-x-1 text-[11px] text-stone-400 mt-1">
              <Clock className="w-3 h-3" />
              <span>{t.cards.hotlineHours}</span>
            </div>
          </div>

          {/* WhatsApp Card */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-stone-200/80 hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-green-50 text-green-700 flex items-center justify-center mb-3">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-stone-900 text-sm">
              {t.cards.whatsappTitle}
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {t.cards.whatsappSub}
            </p>
            <a
              href={`https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
                t.cards.whatsappPrefill
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center space-x-1.5 text-xs font-bold text-green-700 bg-green-50 hover:bg-green-100 px-3 py-1.5 rounded-lg transition"
            >
              <span>{t.cards.whatsappCta}</span>
              <span>→</span>
            </a>
            <p className="text-[11px] text-stone-400 mt-2">
              {t.cards.whatsappReplyTime}
            </p>
          </div>

          {/* Sourcing Hubs */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-stone-200/80 hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-3">
              <MapPin className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-stone-900 text-sm">
              {t.cards.hubTitle}
            </h3>
            <p className="text-xs text-stone-600 mt-1.5 leading-snug">
              {t.cards.hubAddress}
            </p>
            <p className="text-xs text-stone-500 mt-1 leading-snug">
              {t.cards.hubSub}
            </p>
            <div className="flex items-center space-x-1 text-[11px] text-amber-700 font-medium mt-2">
              <Fish className="w-3 h-3" />
              <span>{t.cards.hubTag}</span>
            </div>
          </div>

          {/* Dispatch Center & Email */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-stone-200/80 hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-rose-50 text-[#058E63] flex items-center justify-center mb-3">
              <Truck className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-stone-900 text-sm">
              {t.cards.officeTitle}
            </h3>
            <p className="text-xs text-stone-600 mt-1.5 leading-snug">
              {t.cards.officeAddress}
            </p>
            <div className="flex items-center space-x-1 text-xs text-stone-500 mt-2">
              <Mail className="w-3.5 h-3.5 text-stone-400" />
              <a
                href="mailto:support@sadhyerbazar.com"
                className="hover:text-[#058E63] transition"
              >
                support@sadhyerbazar.com
              </a>
            </div>
            <div className="flex items-center space-x-1 text-[11px] text-stone-400 mt-1">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>{t.cards.officeTag}</span>
            </div>
          </div>
        </div>

        {/* Contact Form & Side Info Section */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start mb-14">
          {/* Form Column */}
          <div className="lg:col-span-7 bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-stone-200/80">
            <div className="mb-6">
              <span className="text-xs font-bold uppercase tracking-wider text-[#058E63]">
                {t.form.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900 mt-1">
                {t.form.heading}
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 mt-1">
                {t.form.subtitle}
              </p>
            </div>

            {submitSuccess ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center animate-fade-in">
                <div className="w-14 h-14 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto mb-3">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-emerald-950">
                  {t.form.successTitle}
                </h3>
                <p className="text-xs sm:text-sm text-emerald-800 mt-1 max-w-md mx-auto">
                  {t.form.successDesc}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSubmitSuccess(false)}
                    className="px-4 py-2 bg-[#058E63] text-white text-xs font-semibold rounded-lg hover:bg-emerald-900 transition cursor-pointer"
                  >
                    {t.form.sendAnotherBtn}
                  </button>
                  <LocaleLink
                    href="/shop"
                    className="px-4 py-2 bg-stone-100 text-stone-700 text-xs font-semibold rounded-lg hover:bg-stone-200 transition"
                  >
                    {t.form.continueShoppingBtn}
                  </LocaleLink>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Honeypot field for bot defense */}
                <input
                  type="text"
                  name="website"
                  value={formData.website}
                  onChange={handleInputChange}
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                  aria-hidden="true"
                />

                {errors.form && (
                  <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{errors.form}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      {t.form.nameLabel}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleInputChange}
                      placeholder={t.form.namePlaceholder}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition focus:outline-none ${
                        errors.name
                          ? "border-red-400 bg-red-50/20 focus:border-red-500"
                          : "border-stone-200 focus:border-[#058E63]"
                      }`}
                    />
                    {errors.name && (
                      <p className="text-[11px] text-red-600 mt-1">
                        {errors.name}
                      </p>
                    )}
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      {t.form.phoneLabel}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleInputChange}
                      placeholder={t.form.phonePlaceholder}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition focus:outline-none ${
                        errors.phone
                          ? "border-red-400 bg-red-50/20 focus:border-red-500"
                          : "border-stone-200 focus:border-[#058E63]"
                      }`}
                    />
                    {errors.phone && (
                      <p className="text-[11px] text-red-600 mt-1">
                        {errors.phone}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Email */}
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      {t.form.emailLabel}{" "}
                      <span className="text-stone-400 font-normal">
                        {t.form.optionalTag}
                      </span>
                    </label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder={t.form.emailPlaceholder}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition focus:outline-none ${
                        errors.email
                          ? "border-red-400 bg-red-50/20 focus:border-red-500"
                          : "border-stone-200 focus:border-[#058E63]"
                      }`}
                    />
                    {errors.email && (
                      <p className="text-[11px] text-red-600 mt-1">
                        {errors.email}
                      </p>
                    )}
                  </div>

                  {/* Subject Dropdown */}
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      {t.form.subjectLabel}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <select
                      name="subject"
                      value={formData.subject}
                      onChange={handleInputChange}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 bg-white text-sm transition focus:outline-none focus:border-[#058E63]"
                    >
                      {t.form.subjects.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Message */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {t.form.messageLabel}{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    name="message"
                    value={formData.message}
                    onChange={handleInputChange}
                    placeholder={t.form.messagePlaceholder}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition focus:outline-none resize-none ${
                      errors.message
                        ? "border-red-400 bg-red-50/20 focus:border-red-500"
                        : "border-stone-200 focus:border-[#058E63]"
                    }`}
                  />
                  {errors.message && (
                    <p className="text-[11px] text-red-600 mt-1">
                      {errors.message}
                    </p>
                  )}
                </div>

                {/* Turnstile Bot Verification */}
                {TURNSTILE_SITE_KEY && (
                  <div className="pt-1">
                    <TurnstileWidget
                      onToken={setTurnstileToken}
                      resetTrigger={turnstileReset}
                    />
                  </div>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto px-7 py-3 bg-[#058E63] hover:bg-emerald-950 text-white font-bold rounded-xl text-sm transition flex items-center justify-center space-x-2 shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {isSubmitting ? t.form.submittingBtn : t.form.submitBtn}
                  </span>
                </button>
              </form>
            )}
          </div>

          {/* Right Trust & Direct Assurance Column */}
          <div className="lg:col-span-5 space-y-5">
            {/* Direct WhatsApp Callout Banner */}
            <div className="bg-[#045D41] text-white p-6 rounded-2xl">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                  {t.sidebar.quickBadge}
                </span>
                <h3 className="text-lg font-extrabold mt-1">
                  {t.sidebar.quickTitle}
                </h3>
                <p className="text-xs text-emerald-100/85 mt-1.5 leading-relaxed">
                  {t.sidebar.quickDesc}
                </p>
                <a
                  href={`https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
                    t.sidebar.quickPrefill
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 bg-[#D97706] hover:bg-[#B45309] text-white font-bold px-4 py-2.5 rounded-xl text-xs transition"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t.sidebar.quickCta}</span>
                </a>
              </div>
            </div>

            {/* Business Commitment Highlights */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-stone-200/80">
              <h3 className="font-bold text-stone-900 text-sm mb-3">
                {t.sidebar.promiseTitle}
              </h3>
              <ul className="space-y-3 text-xs text-stone-600">
                {t.sidebar.promises.map((item, idx) => (
                  <li key={idx} className="flex items-start space-x-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span>
                      <strong>{item.title}</strong> {item.desc}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* FAQ Section */}
        <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-stone-200/80">
          <div className="text-center max-w-2xl mx-auto mb-6">
            <div className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#058E63] bg-emerald-50 px-3 py-1 rounded-full mb-2">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{t.faq.badge}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-serif text-stone-900">
              {t.faq.heading}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              {t.faq.subtitle}
            </p>
          </div>

          <div className="max-w-3xl mx-auto divide-y divide-stone-100">
            {t.faq.items.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between text-left text-sm font-bold text-stone-800 hover:text-[#058E63] transition focus:outline-none cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-400 transition-transform ${
                        isOpen ? "transform rotate-180 text-[#058E63]" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 text-xs sm:text-sm text-stone-600 leading-relaxed animate-fade-in pr-6">
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
