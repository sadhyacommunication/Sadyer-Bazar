"use client";

import React from "react";
import { usePathname } from "next/navigation";
import {
  PhoneCall,
  MapPin,
  ShieldCheck,
  Truck,
  Leaf,
  Clock,
  MessageCircle,
  Lock,
  ShoppingBag,
  ArrowRight,
  Banknote,
  Home,
  Store,
  Flame,
  PackageSearch,
  Download,
  CheckCircle2,
  Smartphone,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { usePwa } from "@/context/PwaContext";
import { stripLocalePrefix } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";

export default function Footer() {
  const pathname = usePathname();
  const { dict, pick, formatPrice, formatPhone, toDigits } = useI18n();
  const { settings, cartCount, cartSubtotal, setIsCartOpen } = useStore();
  const { isInstalled, isPrompting, promptInstall } = usePwa();

  if (pathname?.startsWith("/admin")) {
    return null;
  }

  const currentRoute = stripLocalePrefix(pathname);
  const f = dict.storefront.footer;

  const brandName = pick(
    settings.brandNameEn || dict.common.brand.name,
    settings.brandNameBn || dict.common.brand.name
  );
  const brandParts = brandName.split(" ");
  const brandFirst = brandParts[0] || brandName;
  const brandRest = brandParts.length > 1 ? brandParts.slice(1).join(" ") : "";

  const slogan = pick(
    settings.sloganEn || dict.common.brand.slogan,
    settings.sloganBn || dict.common.brand.slogan
  );

  const deliveryTrustDesc = f.trust[1].desc
    .replace("{insideFee}", formatPrice(settings.insideDhakaFee))
    .replace("{outsideFee}", formatPrice(settings.outsideDhakaFee));

  const waDisplayPhone = `0${settings.whatsappNumber.replace(/^88/, "")}`;
  const currentYear = toDigits(new Date().getFullYear());

  return (
    <>
      <footer className="bg-[#045D41] text-emerald-50 border-t border-[#058E63]/40 no-print">
        {/* Top Trust Guarantee Bar */}
        <div className="border-b border-white/10">
          <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center shrink-0">
                <Leaf className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">{f.trust[0].title}</h3>
                <p className="text-xs text-emerald-100/80 mt-0.5">{f.trust[0].desc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">{f.trust[1].title}</h3>
                <p className="text-xs text-emerald-100/80 mt-0.5">{deliveryTrustDesc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">{f.trust[2].title}</h3>
                <p className="text-xs text-emerald-100/80 mt-0.5">{f.trust[2].desc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">{f.trust[3].title}</h3>
                <p className="text-xs text-emerald-100/80 mt-0.5">{f.trust[3].desc}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Main Footer Links */}
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              {settings.logoMode === "custom" && settings.logoUrl ? (
                <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center p-1 overflow-hidden">
                  <img
                    src={settings.logoUrl}
                    alt={brandName}
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-xl bg-white flex flex-col items-center justify-center">
                  <span className="text-[9px] font-extrabold text-[#058E63] leading-none">
                    {brandFirst}
                  </span>
                  {brandRest && (
                    <span className="text-[8px] font-bold text-[#D95D24] leading-tight">
                      {brandRest}
                    </span>
                  )}
                </div>
              )}
              <div>
                <span className="text-xl font-extrabold text-white">{brandName}</span>
                <p className="text-xs text-emerald-200">{slogan}</p>
              </div>
            </div>
            <p className="text-xs text-emerald-100/80 leading-relaxed">
              {f.brandBlurb}
            </p>
            <div className="pt-1 space-y-2 text-xs text-emerald-100">
              <p className="flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-amber-300 shrink-0" />
                {f.hotlineLabel} <strong>{formatPhone(settings.supportPhone)}</strong>
              </p>
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">{f.dhakaOfficeLabel}</strong>{" "}
                  {f.dhakaOfficeAddress}
                </span>
              </p>
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">{f.villageHubLabel}</strong>{" "}
                  {f.villageHubAddress}
                </span>
              </p>
            </div>

            {/* Install App Card */}
            <div className="pt-2">
              {isInstalled ? (
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 border border-emerald-300/30 text-emerald-100 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{dict.common.pwa.installedBadge}</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isPrompting}
                  onClick={() => {
                    void promptInstall();
                  }}
                  className="w-full sm:w-auto inline-flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-left transition cursor-pointer group"
                >
                  <span className="w-9 h-9 rounded-lg bg-amber-400 text-[#0F3D2E] flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                    <Smartphone className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-extrabold text-white leading-tight">
                      {dict.common.pwa.footerTitle}
                    </span>
                    <span className="block text-[11px] text-emerald-200 leading-tight mt-0.5">
                      {dict.common.pwa.footerDesc}
                    </span>
                  </span>
                  <Download className="w-4 h-4 text-amber-300 shrink-0" />
                </button>
              )}
            </div>
          </div>

          <div>
            <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">
              {f.categoriesHeading}
            </h4>
            <ul className="space-y-2.5 text-xs text-emerald-100/85">
              <li>
                <LocaleLink
                  href="/shop?category=jamuna-river-fish"
                  className="hover:text-amber-300 transition"
                >
                  {f.categoriesLinks.riverFish}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/shop?category=ghee-and-dairy"
                  className="hover:text-amber-300 transition"
                >
                  {f.categoriesLinks.gheeDoi}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/shop?category=deshi-meat-poultry"
                  className="hover:text-amber-300 transition"
                >
                  {f.categoriesLinks.deshiChicken}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/shop?category=farm-fresh-eggs"
                  className="hover:text-amber-300 transition"
                >
                  {f.categoriesLinks.deshiEggs}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/shop?category=organic-rice-honey"
                  className="hover:text-amber-300 transition"
                >
                  {f.categoriesLinks.riceHoney}
                </LocaleLink>
              </li>
            </ul>
          </div>

          {/* Column 3: Customer Care & Quick Services */}
          <div>
            <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">
              {f.customerCareHeading}
            </h4>
            <ul className="space-y-2.5 text-xs text-emerald-100/85">
              <li>
                <LocaleLink
                  href="/track-order"
                  className="hover:text-amber-300 transition font-semibold text-amber-200"
                >
                  {f.customerCareLinks.trackOrder}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/pre-orders"
                  className="hover:text-amber-300 transition"
                >
                  {f.customerCareLinks.preOrderSchedule}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/shop"
                  className="hover:text-amber-300 transition"
                >
                  {f.customerCareLinks.allGroceries}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/checkout"
                  className="hover:text-amber-300 transition"
                >
                  {f.customerCareLinks.expressCheckout}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/become-a-source"
                  className="hover:text-amber-300 transition font-semibold text-emerald-200"
                >
                  {dict.common.nav.joinAsSource}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/login"
                  className="hover:text-amber-300 transition text-emerald-100/90"
                >
                  {dict.common.nav.sourceSignIn}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/admin"
                  className="hover:text-amber-300 transition text-emerald-200/70 hover:text-emerald-100"
                >
                  {f.customerCareLinks.adminPortal}
                </LocaleLink>
              </li>
            </ul>
          </div>

          {/* Column 4: Company & Policies */}
          <div>
            <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">
              {f.companyHeading}
            </h4>
            <ul className="space-y-2.5 text-xs text-emerald-100/85">
              <li>
                <LocaleLink href="/about" className="hover:text-amber-300 transition">
                  {f.companyLinks.about}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink href="/contact" className="hover:text-amber-300 transition">
                  {f.companyLinks.contact}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/terms-and-conditions"
                  className="hover:text-amber-300 transition"
                >
                  {f.companyLinks.terms}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/refund-policy"
                  className="hover:text-amber-300 transition"
                >
                  {f.companyLinks.refund}
                </LocaleLink>
              </li>
              <li>
                <LocaleLink
                  href="/privacy-policy"
                  className="hover:text-amber-300 transition"
                >
                  {f.companyLinks.privacy}
                </LocaleLink>
              </li>
            </ul>
          </div>
        </div>

        {/* Payment Partners & Security Showcase */}
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 pb-10">
          <div className="pt-8 border-t border-white/15 flex flex-col lg:flex-row items-center justify-between gap-5">
            <div className="flex items-center gap-3.5 text-center sm:text-left">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <p className="text-xs font-bold text-white uppercase tracking-wider">
                  {f.paymentHeading}
                </p>
                <p className="text-[11px] text-emerald-100/80 mt-0.5">
                  {f.paymentSubtitle}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              {/* Cash on Delivery (Primary Active) */}
              <div
                className="h-9 px-3.5 bg-[#034933] text-white rounded-xl border border-emerald-300/60 flex items-center gap-2 select-none cursor-default"
                title={f.codBadgeTitle}
              >
                <div className="w-5 h-5 rounded-md bg-[#058E63] text-white flex items-center justify-center shrink-0">
                  <Banknote className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-white font-bold text-[11px] leading-tight flex items-center gap-1">
                    {f.codBadgeTitle}
                    <span className="text-[9px] font-bold px-1.5 py-0.2 bg-emerald-300 text-[#034933] rounded">
                      {f.codBadgeActive}
                    </span>
                  </span>
                  <span className="text-emerald-200 font-medium text-[9px] leading-none">
                    {f.codBadgeSubtitle}
                  </span>
                </div>
              </div>

              {/* bKash (On Hold) */}
              <div className="h-9 px-3 bg-white/90 rounded-xl border border-white/20 flex items-center gap-1.5 select-none opacity-65 cursor-default">
                <svg
                  viewBox="0 0 45 40"
                  className="h-5 w-auto shrink-0"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="bKash"
                >
                  <path d="M21.5 2L35 15.5L21.5 29L21.5 2Z" fill="#D12053" />
                  <path d="M21.5 2L8 15.5L21.5 29L21.5 2Z" fill="#E2136E" />
                  <path d="M21.5 29L35 15.5L28 37L21.5 29Z" fill="#9E0836" />
                  <path d="M21.5 29L8 15.5L15 37L21.5 29Z" fill="#C4164B" />
                  <path d="M35 15.5L43 12.5L38 19L35 15.5Z" fill="#E2136E" />
                </svg>
                <span className="text-[#D12053] font-black text-xs tracking-tight">
                  bKash
                </span>
                <span className="text-[8px] font-extrabold bg-stone-200 text-stone-600 px-1 rounded">
                  {f.onHoldBadge}
                </span>
              </div>

              {/* Nagad (On Hold) */}
              <div className="h-9 px-3 bg-white/90 rounded-xl border border-white/20 flex items-center gap-1.5 select-none opacity-65 cursor-default">
                <svg
                  viewBox="0 0 36 32"
                  className="h-5 w-auto shrink-0"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="Nagad"
                >
                  <path
                    d="M18 2C11 2 5.5 7.5 5.5 14C5.5 21.5 13 27.5 18 30C23 27.5 30.5 21.5 30.5 14C30.5 7.5 25 2 18 2Z"
                    fill="url(#nagad-grad-footer)"
                  />
                  <path
                    d="M18 8C14.5 8 11.8 10.7 11.8 14C11.8 18.5 18 23.5 18 23.5C18 23.5 24.2 18.5 24.2 14C24.2 10.7 21.5 8 18 8Z"
                    fill="#FFFFFF"
                  />
                  <circle cx="18" cy="14" r="3.8" fill="#ED1C24" />
                  <defs>
                    <linearGradient
                      id="nagad-grad-footer"
                      x1="5"
                      y1="2"
                      x2="30"
                      y2="30"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop stopColor="#F7931E" />
                      <stop offset="1" stopColor="#ED1C24" />
                    </linearGradient>
                  </defs>
                </svg>
                <span className="text-[#ED1C24] font-black text-xs tracking-tight">
                  nagad
                </span>
                <span className="text-[8px] font-extrabold bg-stone-200 text-stone-600 px-1 rounded">
                  {f.onHoldBadge}
                </span>
              </div>

              {/* Visa */}
              <div className="h-9 px-3.5 bg-white/90 rounded-xl border border-white/20 flex items-center justify-center select-none opacity-65 cursor-default">
                <svg
                  viewBox="0 0 54 18"
                  className="h-4 w-auto shrink-0"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="Visa"
                >
                  <path
                    d="M21.2 1.2L14.2 16.8H9.9L6.1 3.7C5.8 2.7 5.6 2.3 4.8 1.9C3.4 1.2 1.6 0.6 0 0.3L0.2 0H7.7C8.7 0 9.7 0.7 9.9 1.8L11.8 11.2L16.1 1.2H21.2ZM39.8 10.8C39.8 6.7 34.2 6.4 34.2 4.6C34.2 4 34.8 3.3 36.1 3.1C36.8 3 38.6 2.9 40.4 3.8L41.2 0.7C40.1 0.3 38.7 0 37 0C32.4 0 29.2 2.4 29.2 5.9C29.2 11 36.2 11.3 36.2 13.4C36.2 14.1 35.5 14.8 34.1 14.8C32.4 14.8 30.6 14.3 29.3 13.6L28.5 16.9C30 17.6 32.3 18 34.6 18C39.4 18 42.6 15.6 42.6 12L39.8 10.8ZM51.8 16.8H56.5L52.4 1.2H48.1C47.2 1.2 46.4 1.7 46.1 2.6L39.4 16.8H43.9L44.8 14.3H51.2L51.8 16.8ZM46.1 11L48.8 3.6L50.4 11H46.1ZM28.2 1.2L24.6 16.8H20.4L24 1.2H28.2Z"
                    fill="#1A1F71"
                  />
                  <path
                    d="M7.7 0H0.2L0 0.3C3 1.1 5.9 2.2 7.7 4.5L9.9 1.8C9.7 0.7 8.7 0 7.7 0Z"
                    fill="#F7B600"
                  />
                </svg>
              </div>

              {/* Mastercard */}
              <div className="h-9 px-3 bg-white/90 rounded-xl border border-white/20 flex items-center gap-1.5 select-none opacity-65 cursor-default">
                <svg
                  viewBox="0 0 36 22"
                  className="h-4.5 w-auto shrink-0"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="Mastercard"
                >
                  <circle cx="11" cy="11" r="9" fill="#EB001B" />
                  <circle cx="25" cy="11" r="9" fill="#F79E1B" />
                  <path
                    d="M18 4.2C20.2 5.9 21.6 8.8 21.6 11C21.6 13.2 20.2 16.1 18 17.8C15.8 16.1 14.4 13.2 14.4 11C14.4 8.8 15.8 5.9 18 4.2Z"
                    fill="#FF5F00"
                  />
                </svg>
                <span className="text-stone-900 font-bold text-[11px] tracking-tight">
                  mastercard
                </span>
              </div>

              {/* Bangla QR Scan & Pay (Active) */}
              <div className="h-9 px-3 bg-white rounded-xl border border-emerald-200 flex items-center gap-1.5 select-none cursor-default">
                <div className="w-5 h-5 rounded-md bg-[#058E63] text-white flex items-center justify-center font-extrabold text-[9px] shrink-0">
                  QR
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[#045D41] font-black text-[11px] tracking-tight leading-tight">
                    Bangla QR
                  </span>
                  <span className="text-emerald-700 font-semibold text-[8px] leading-none uppercase">
                    {f.codBadgeActive}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="border-t border-white/10 bg-[#034933] py-5 pb-28 sm:pb-5 text-center text-xs text-emerald-200/80">
          <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row items-center justify-between gap-3">
            <span className="text-center lg:text-left">
              © {currentYear} {brandName}. {f.rightsReserved}
            </span>
            <div className="text-xs text-emerald-200/90">
              {f.developedBy}{" "}
              <a
                href="https://abuhanifmia.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-300 hover:text-white font-semibold transition hover:underline underline-offset-4"
              >
                &quot;Abu Hanif&quot;
              </a>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-emerald-100/80 lg:pr-32">
              <LocaleLink href="/about" className="hover:text-white transition">
                {f.bottomLinks.about}
              </LocaleLink>
              <span>·</span>
              <LocaleLink href="/contact" className="hover:text-white transition">
                {f.bottomLinks.contact}
              </LocaleLink>
              <span>·</span>
              <LocaleLink
                href="/terms-and-conditions"
                className="hover:text-white transition"
              >
                {f.bottomLinks.terms}
              </LocaleLink>
              <span>·</span>
              <LocaleLink
                href="/refund-policy"
                className="hover:text-white transition"
              >
                {f.bottomLinks.refund}
              </LocaleLink>
              <span>·</span>
              <LocaleLink
                href="/privacy-policy"
                className="hover:text-white transition"
              >
                {f.bottomLinks.privacy}
              </LocaleLink>
            </div>
          </div>
        </div>
      </footer>

      {/* Compact Unobtrusive WhatsApp Quick Button (Bottom-Right, Never Overlaps Content) */}
      <a
        href={`https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(
          f.whatsappPrefill
        )}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`fixed right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold shadow-lg border border-white/20 transition no-print ${
          currentRoute !== "/checkout" ? "bottom-20 sm:bottom-5" : "bottom-5"
        }`}
        title={`${f.whatsappTitle} (${formatPhone(waDisplayPhone)})`}
        aria-label={f.whatsappTitle}
      >
        <MessageCircle className="w-4 h-4 fill-current shrink-0" />
        <span className="hidden sm:inline">{dict.common.nav.whatsapp}</span>
      </a>

      {/* Mobile Sticky Bottom Thumb Navigation Dock */}
      {cartCount === 0 &&
        currentRoute !== "/checkout" &&
        !currentRoute.startsWith("/product") && (
          <div className="fixed bottom-0 inset-x-0 z-40 sm:hidden bg-white/95 backdrop-blur-md border-t border-stone-200/90 px-2 pt-1.5 pb-safe shadow-lg flex items-center justify-around no-print">
            <LocaleLink
              href="/"
              className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition ${
                currentRoute === "/"
                  ? "text-[#058E63] font-bold"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[10px]">{f.mobileDock.home}</span>
            </LocaleLink>

            <LocaleLink
              href="/shop"
              className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition ${
                currentRoute === "/shop"
                  ? "text-[#058E63] font-bold"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Store className="w-5 h-5" />
              <span className="text-[10px]">{f.mobileDock.shop}</span>
            </LocaleLink>

            <LocaleLink
              href="/pre-orders"
              className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition ${
                currentRoute === "/pre-orders"
                  ? "text-[#D95D24] font-bold"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Flame className="w-5 h-5 text-[#D95D24]" />
              <span className="text-[10px]">{f.mobileDock.preOrders}</span>
            </LocaleLink>

            <LocaleLink
              href="/track-order"
              className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition ${
                currentRoute === "/track-order"
                  ? "text-[#058E63] font-bold"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <PackageSearch className="w-5 h-5" />
              <span className="text-[10px]">{f.mobileDock.track}</span>
            </LocaleLink>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl text-stone-500 hover:text-stone-800 cursor-pointer"
            >
              <ShoppingBag className="w-5 h-5" />
              <span className="text-[10px]">{f.mobileDock.bag}</span>
            </button>
          </div>
        )}

      {/* Mobile Sticky Bottom Basket & Express 1-Click Checkout Ribbon */}
      {cartCount > 0 && currentRoute !== "/checkout" && (
        <div className="fixed bottom-0 inset-x-0 z-40 sm:hidden bg-[#045D41] text-white border-t border-white/15 px-4 pt-2.5 pb-safe shadow-xl flex items-center justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="relative w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center font-extrabold">
              <ShoppingBag className="w-4 h-4" />
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#D97706] text-white text-[9px] font-extrabold flex items-center justify-center">
                {toDigits(cartCount)}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-emerald-200 block leading-none">
                {f.mobileDock.yourBasket}
              </span>
              <strong className="text-sm font-extrabold text-white">
                {formatPrice(cartSubtotal)}
              </strong>
            </div>
          </button>

          <LocaleLink
            href="/checkout"
            className="px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <span>{f.mobileDock.oneClickCheckout}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </LocaleLink>
        </div>
      )}
    </>
  );
}
