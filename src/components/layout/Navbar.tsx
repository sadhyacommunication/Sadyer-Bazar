"use client";

import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  ShoppingBag,
  PhoneCall,
  Truck,
  Flame,
  ShieldCheck,
  PackageSearch,
  Menu,
  X,
  Leaf,
  ArrowRight,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { stripLocalePrefix } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import LanguageSwitcher from "./LanguageSwitcher";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    locale,
    isBn,
    dict,
    pick,
    formatPrice,
    formatPhone,
    toDigits,
    href,
  } = useI18n();
  const {
    cartCount,
    cartSubtotal,
    setIsCartOpen,
    settings,
    preorderSettings,
    products,
    toastMessage,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (pathname?.startsWith("/admin")) {
    return null;
  }

  const currentRoute = stripLocalePrefix(pathname);
  const nav = dict.common.nav;
  const searchDict = dict.storefront.search;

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
  const announcement = pick(settings.announcementEn, settings.announcementBn);
  const nextDispatchDate = pick(
    preorderSettings.expectedDeliveryDate,
    preorderSettings.expectedDeliveryDateBn
  );
  const bannerAlert = pick(
    preorderSettings.bannerAlertEn,
    preorderSettings.bannerAlert
  );

  // Bilingual cross-language search: works regardless of whether user types EN or BN
  const searchResults =
    searchQuery.trim().length > 1
      ? products
          .filter((p) => {
            if (!p.isActive) return false;
            const q = searchQuery.toLowerCase();
            return (
              p.title.toLowerCase().includes(q) ||
              p.titleBn.toLowerCase().includes(q) ||
              p.categoryName.toLowerCase().includes(q) ||
              (p.categoryNameBn || "").toLowerCase().includes(q) ||
              p.searchKeywords.some((k) => k.toLowerCase().includes(q))
            );
          })
          .slice(0, 5)
      : [];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchFocused(false);
    setMobileMenuOpen(false);
    router.push(href(`/shop?q=${encodeURIComponent(searchQuery.trim())}`));
  };

  const tickerTrack = (
    <div className="flex items-center gap-6 shrink-0 font-medium text-emerald-100/95">
      <span className="inline-flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
        <span>{announcement}</span>
      </span>
      {nextDispatchDate && (
        <span className="inline-flex items-center gap-1.5 text-amber-300">
          <span className="opacity-60">✦</span>
          <Truck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            {nav.nextCatchDispatch}: <strong>{nextDispatchDate}</strong>
          </span>
        </span>
      )}
      {bannerAlert && (
        <span className="inline-flex items-center gap-1.5 text-emerald-200">
          <span className="opacity-60">✦</span>
          <span>{bannerAlert}</span>
        </span>
      )}
      <span className="inline-flex items-center gap-1.5 text-emerald-200/90">
        <span className="opacity-60">✦</span>
        <span>
          {slogan} • {dict.common.brand.tagline}
        </span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-amber-200/90 sm:hidden">
        <span className="opacity-60">✦</span>
        <span>
          {nav.deliveryShort}: {nav.dhakaShort} {formatPrice(settings.insideDhakaFee)} |{" "}
          {nav.outsideShort} {formatPrice(settings.outsideDhakaFee)}
        </span>
      </span>
    </div>
  );

  return (
    <>
      {/* Top Announcement & Live Running News Ticker Bar */}
      <div className="bg-[#0F3D2E] text-emerald-50 text-xs sm:text-[13px] border-b border-emerald-800/70 no-print overflow-hidden h-9 sm:h-10 flex items-center">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 w-full flex items-center justify-between gap-2 sm:gap-4 flex-nowrap">
          {/* Pinned Left: Live Batch Badge */}
          <LocaleLink
            href="/pre-orders"
            className="flex items-center gap-1.5 shrink-0 z-20 bg-[#0F3D2E] pr-2 shadow-[6px_0_8px_#0F3D2E] group"
          >
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#C83E2B] group-hover:bg-[#d94835] text-white text-[10px] sm:text-[11px] font-extrabold tracking-wide uppercase shadow-xs transition-colors whitespace-nowrap">
              <Flame className="w-3 h-3 fill-current text-amber-300 animate-pulse" />
              <span>{nav.liveBatch}</span>
            </span>
          </LocaleLink>

          {/* Center: Running News Ticker */}
          <div className="relative flex-1 overflow-hidden whitespace-nowrap min-w-0 mx-1 sm:mx-2 py-0.5">
            <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-4 sm:w-6 bg-gradient-to-r from-[#0F3D2E] to-transparent z-10" />
            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-4 sm:w-6 bg-gradient-to-l from-[#0F3D2E] to-transparent z-10" />
            <div className="animate-news-ticker flex items-center gap-8">
              {tickerTrack}
              {tickerTrack}
            </div>
          </div>

          {/* Pinned Right: Delivery Charges & Hotline */}
          <div className="flex items-center gap-2.5 sm:gap-4 text-[11px] sm:text-xs shrink-0 z-20 bg-[#0F3D2E] pl-2 sm:pl-3 shadow-[-6px_0_8px_#0F3D2E]">
            <span className="hidden lg:inline-flex items-center gap-1.5 text-emerald-100/90 whitespace-nowrap">
              <Truck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {nav.dhakaShort}:{" "}
                <strong className="text-white">
                  {formatPrice(settings.insideDhakaFee)}
                </strong>
              </span>
              <span className="text-emerald-500/70">|</span>
              <span>
                {nav.outsideShort}:{" "}
                <strong className="text-white">
                  {formatPrice(settings.outsideDhakaFee)}
                </strong>
              </span>
            </span>

            <a
              href={`tel:${settings.supportPhone.split("-")[0].replace(/\s+/g, "")}`}
              className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-extrabold whitespace-nowrap transition cursor-pointer"
              title={nav.callHotline}
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span className="hidden md:inline font-bold">{nav.callHotline}:</span>
              <span className="tracking-tight">{formatPhone(settings.supportPhone)}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main Sticky Glass Header */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-stone-200/80 shadow-xs no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand Logo & Identity */}
          <LocaleLink href="/" className="flex items-center gap-2 sm:gap-3 group shrink-0">
            {settings.logoMode === "custom" && settings.logoUrl ? (
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-white border border-stone-200/90 shadow-xs flex items-center justify-center p-1 overflow-hidden group-hover:scale-105 transition-transform">
                <img
                  src={settings.logoUrl}
                  alt={brandName}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-white border-2 border-[#0F3D2E] shadow-xs flex flex-col items-center justify-center relative overflow-hidden group-hover:scale-105 transition-transform">
                <Leaf className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 -mb-0.5" />
                <span className="text-[8px] sm:text-[10px] font-extrabold text-[#0F3D2E] leading-none tracking-tight">
                  {brandFirst}
                </span>
                {brandRest && (
                  <span className="text-[8px] sm:text-[9px] font-bold text-[#C83E2B] leading-tight">
                    {brandRest}
                  </span>
                )}
              </div>
            )}
            <div>
              <div className="flex items-center gap-1 sm:gap-1.5">
                <span className="text-base sm:text-xl lg:text-2xl font-extrabold tracking-tight text-[#0F3D2E]">
                  {brandFirst}
                </span>
                {brandRest && (
                  <span className="text-base sm:text-xl lg:text-2xl font-extrabold tracking-tight text-[#C83E2B]">
                    {brandRest}
                  </span>
                )}
              </div>
              <p className="text-[9px] sm:text-[11px] text-stone-500 font-medium tracking-tight leading-none">
                {slogan}
              </p>
            </div>
          </LocaleLink>

          {/* Bilingual Instant Search Bar */}
          <div className="hidden md:block relative flex-1 max-w-xs lg:max-w-sm mx-2 lg:mx-4">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 200)}
                placeholder={nav.searchPlaceholder}
                className="w-full pl-10 pr-20 py-2.5 bg-white border border-stone-200/90 rounded-full text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-[#0F3D2E] focus:ring-2 focus:ring-[#0F3D2E]/10 transition shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="submit"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1 rounded-full bg-[#0F3D2E] text-white text-xs font-semibold hover:bg-[#165b44] transition"
                >
                  {searchDict.searchBtn}
                </button>
              )}
            </form>

            {/* Instant Live Dropdown Results */}
            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl border border-stone-200/80 overflow-hidden z-50">
                <div className="px-3.5 py-2 bg-stone-50 border-b border-stone-100 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  {searchDict.matchingHeading}
                </div>
                <div className="divide-y divide-stone-100">
                  {searchResults.map((item) => {
                    const itemTitle = pick(item.title, item.titleBn);
                    const itemCat = pick(item.categoryName, item.categoryNameBn);
                    return (
                      <LocaleLink
                        key={item.id}
                        href={`/product/${item.slug}`}
                        className="flex items-center gap-3 p-3 hover:bg-emerald-50/50 transition"
                      >
                        <img
                          src={item.primaryImage}
                          alt={itemTitle}
                          className="w-12 h-12 rounded-lg object-contain bg-stone-950 p-0.5 border border-stone-200 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold text-emerald-800 truncate">
                            {itemCat}
                          </p>
                          <p className="text-sm font-semibold text-stone-900 truncate">
                            {itemTitle}
                          </p>
                          <p className="text-xs text-stone-500">
                            {searchDict.fromPrice}{" "}
                            <span className="font-bold text-[#0F3D2E]">
                              {formatPrice(item.variants[0]?.price || 0)}
                            </span>
                          </p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-stone-400 shrink-0" />
                      </LocaleLink>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Primary Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 lg:gap-1.5 shrink-0">
            <LocaleLink
              href="/"
              className={`px-3 py-2 rounded-full text-sm font-semibold transition whitespace-nowrap ${
                currentRoute === "/"
                  ? "bg-[#0F3D2E] text-white shadow-xs"
                  : "text-stone-700 hover:text-stone-900 hover:bg-stone-200/60"
              }`}
            >
              {nav.home}
            </LocaleLink>
            <LocaleLink
              href="/shop"
              className={`px-3 py-2 rounded-full text-sm font-semibold transition whitespace-nowrap ${
                currentRoute === "/shop"
                  ? "bg-[#0F3D2E] text-white shadow-xs"
                  : "text-stone-700 hover:text-stone-900 hover:bg-stone-200/60"
              }`}
            >
              {nav.shop}
            </LocaleLink>
            <LocaleLink
              href="/pre-orders"
              className={`px-3 py-2 rounded-full text-sm font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                currentRoute === "/pre-orders"
                  ? "bg-[#C83E2B] text-white shadow-xs"
                  : "text-[#C83E2B] bg-red-50 hover:bg-red-100/80 border border-red-200/50"
              }`}
            >
              <Flame className="w-3.5 h-3.5 fill-current" />
              {nav.preOrders}
            </LocaleLink>
            <LocaleLink
              href="/track-order"
              className={`px-3 py-2 rounded-full text-sm font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                currentRoute === "/track-order"
                  ? "bg-[#0F3D2E] text-white shadow-xs"
                  : "text-stone-700 hover:text-stone-900 hover:bg-stone-200/60"
              }`}
            >
              <PackageSearch className="w-4 h-4 text-emerald-700" />
              {nav.trackOrder}
            </LocaleLink>
          </nav>

          {/* Right Actions: Language Switcher + Basket + Mobile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <LanguageSwitcher />
            </div>
            <div className="sm:hidden">
              <LanguageSwitcher compact />
            </div>

            <button
              onClick={() => setIsCartOpen(true)}
              className="relative inline-flex items-center gap-2 pl-3 pr-3.5 py-2 sm:py-2.5 rounded-full bg-[#0F3D2E] hover:bg-[#165b44] text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer"
              aria-label={nav.basket}
            >
              <div className="relative">
                <ShoppingBag className="w-4 h-4" />
                {cartCount > 0 && (
                  <span className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-[#C83E2B] text-white text-[10px] font-bold flex items-center justify-center">
                    {toDigits(cartCount)}
                  </span>
                )}
              </div>
              <span className="hidden sm:inline whitespace-nowrap">
                {cartCount > 0 ? formatPrice(cartSubtotal) : nav.basket}
              </span>
            </button>

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-xl bg-white border border-stone-200 text-stone-700 hover:bg-stone-100"
              aria-label={mobileMenuOpen ? nav.closeMenu : nav.openMenu}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Menu & Search Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-t border-stone-200 px-4 pt-3 pb-5 space-y-3">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={nav.searchMobilePlaceholder}
                className="w-full pl-10 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm"
              />
            </form>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <LocaleLink
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-50 text-stone-800 font-semibold text-sm"
              >
                {nav.home}
              </LocaleLink>
              <LocaleLink
                href="/shop"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-50 text-stone-800 font-semibold text-sm"
              >
                {nav.shop}
              </LocaleLink>
              <LocaleLink
                href="/pre-orders"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-red-50 text-[#C83E2B] font-semibold text-sm flex items-center gap-1.5"
              >
                <Flame className="w-4 h-4" /> {nav.preOrders}
              </LocaleLink>
              <LocaleLink
                href="/track-order"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#0F3D2E] font-semibold text-sm flex items-center gap-1.5"
              >
                <PackageSearch className="w-4 h-4" /> {nav.trackOrder}
              </LocaleLink>
              <LocaleLink
                href="/about"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-50 text-stone-800 font-semibold text-sm"
              >
                {nav.about}
              </LocaleLink>
              <LocaleLink
                href="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-50 text-stone-800 font-semibold text-sm"
              >
                {nav.contact}
              </LocaleLink>
              <a
                href={`tel:${settings.supportPhone.split("-")[0]}`}
                className="col-span-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#0F3D2E] font-semibold text-sm flex items-center justify-center gap-2 border border-emerald-200"
              >
                <PhoneCall className="w-4 h-4 text-emerald-700" />
                {nav.callHotline}: {formatPhone(settings.supportPhone)}
              </a>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-stone-100">
              <span className="text-xs font-semibold text-stone-500">
                {isBn ? "ভাষা নির্বাচন করুন" : "Language"} ({locale.toUpperCase()})
              </span>
              <LanguageSwitcher onSwitch={() => setMobileMenuOpen(false)} />
            </div>
          </div>
        )}
      </header>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm bg-[#0F3D2E] text-white px-4 py-3 rounded-2xl shadow-2xl border border-emerald-700 flex items-center gap-3 animate-bounce no-print">
          <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
          <p className="text-xs sm:text-sm font-medium">{toastMessage}</p>
        </div>
      )}
    </>
  );
}
