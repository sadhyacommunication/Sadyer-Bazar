"use client";

import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  ShoppingCart,
  Phone,
  Flame,
  ShieldCheck,
  PackageSearch,
  Menu,
  X,
  Leaf,
  ArrowRight,
  MessageCircle,
  Download,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { usePwa } from "@/context/PwaContext";
import { stripLocalePrefix } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import LanguageSwitcher from "./LanguageSwitcher";

function formatLocalWhatsapp(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("880") ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `${local.slice(0, 5)}-${local.slice(5)}`;
  }
  return local || raw;
}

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
    setIsCartOpen,
    settings,
    products,
    toastMessage,
  } = useStore();
  const { isInstalled, isPrompting, promptInstall } = usePwa();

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

  const hotlineRaw = settings.supportPhone.split("-")[0].replace(/\s+/g, "");
  const whatsappDigits = (settings.whatsappNumber || "8801713477780").replace(
    /\D/g,
    ""
  );
  const whatsappDisplay = formatPhone(formatLocalWhatsapp(whatsappDigits));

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

  return (
    <>
      {/* 1. Top Vibrant Emerald Utility Bar */}
      <div className="bg-[#058E63] text-white text-[11px] sm:text-xs no-print">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 h-9 sm:h-10 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Hotline Pill, WhatsApp Pill, Open Hours */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 overflow-hidden">
            <a
              href={`tel:${hotlineRaw}`}
              className="inline-flex items-center gap-1.5 hover:opacity-95 transition shrink-0"
              title={nav.callHotline}
            >
              <span className="w-5 h-5 rounded-full bg-white text-[#D95D24] flex items-center justify-center shadow-2xs shrink-0">
                <Phone className="w-3 h-3 fill-current" />
              </span>
              <span className="font-semibold text-white/95 hidden xs:inline sm:inline">
                {nav.callHotline}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 font-bold tracking-tight transition whitespace-nowrap">
                {formatPhone(settings.supportPhone)}
              </span>
            </a>

            <a
              href={`https://wa.me/${whatsappDigits}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 font-bold tracking-tight transition whitespace-nowrap shrink-0"
            >
              <span>{nav.whatsapp}</span>
              <span>{whatsappDisplay}</span>
            </a>

            <span className="hidden lg:inline text-emerald-100/95 font-medium whitespace-nowrap truncate">
              {nav.open24Hours}
            </span>
          </div>

          {/* Right: Cash on Delivery Indicator + Source Links + Install App + Compact EN | বাংলা Switcher */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {!isInstalled && (
              <button
                type="button"
                disabled={isPrompting}
                onClick={() => {
                  void promptInstall();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/95 hover:bg-amber-300 text-[#0F3D2E] font-extrabold transition whitespace-nowrap shadow-2xs cursor-pointer"
                title={dict.common.pwa.bannerTitle}
              >
                <Download className="w-3 h-3 shrink-0" />
                <span>{dict.common.pwa.installBtn}</span>
              </button>
            )}

            <LocaleLink
              href="/become-a-source"
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-bold transition whitespace-nowrap"
            >
              <span>{nav.joinAsSource}</span>
            </LocaleLink>

            <LocaleLink
              href="/login"
              className="hidden md:inline-flex items-center text-emerald-50 hover:text-white font-semibold transition whitespace-nowrap"
            >
              <span>{nav.sourceSignIn}</span>
            </LocaleLink>

            <span className="hidden md:block h-3.5 w-px bg-white/25" />

            <span className="hidden sm:inline-flex items-center gap-1.5 font-medium text-emerald-50 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC] shadow-[0_0_6px_#86EFAC]" />
              <span>{nav.cashOnDelivery}</span>
            </span>

            <span className="hidden sm:block h-3.5 w-px bg-white/25" />

            <LanguageSwitcher compact variant="emerald" />
          </div>
        </div>
      </div>

      {/* 2. Main Clean White Sticky Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-emerald-100/90 shadow-[0_2px_12px_rgba(5,142,99,0.04)] no-print">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[74px] flex items-center justify-between gap-3 sm:gap-6">
          {/* Left: Boxed Logo Card + Warm Brand Name & Tagline */}
          <LocaleLink
            href="/"
            className="flex items-center gap-2.5 sm:gap-3 group shrink-0"
          >
            <div className="h-11 sm:h-12 px-2.5 sm:px-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-[0_1px_4px_rgba(0,0,0,0.04)] flex items-center justify-center gap-1.5 overflow-hidden group-hover:border-emerald-300 transition">
              {settings.logoMode === "custom" && settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={brandName}
                  className="h-8 sm:h-9 w-auto max-w-[110px] object-contain"
                />
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0">
                    <Leaf className="w-4 h-4 text-[#058E63]" />
                  </span>
                  <div className="hidden sm:flex flex-col leading-none">
                    <span className="text-[11px] font-black text-[#058E63] tracking-tight">
                      {brandFirst}
                    </span>
                    {brandRest && (
                      <span className="text-[10px] font-extrabold text-[#D95D24]">
                        {brandRest}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="min-w-0">
              <span className="block text-base sm:text-xl font-extrabold tracking-tight text-[#D95D24] leading-tight truncate">
                {brandName}
              </span>
              <p className="text-[10px] sm:text-[11px] text-stone-500 font-medium leading-tight mt-0.5 truncate max-w-[155px] sm:max-w-[245px]">
                {slogan}
              </p>
            </div>
          </LocaleLink>

          {/* Center: Wide Pill Search Bar with Persistent Warm Orange Search Button */}
          <div className="hidden md:block relative flex-1 max-w-xl xl:max-w-3xl 2xl:max-w-4xl">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-[#F4F7F6] hover:bg-[#EEF4F1] focus-within:bg-white border border-stone-200/90 focus-within:border-[#058E63] focus-within:ring-2 focus-within:ring-[#058E63]/15 rounded-full p-1 pl-4 transition shadow-2xs"
            >
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 200)}
                placeholder={nav.searchPlaceholder}
                className="flex-1 min-w-0 bg-transparent px-2.5 py-1.5 text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer shrink-0"
              >
                {searchDict.searchBtn}
              </button>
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
                          className="w-12 h-12 rounded-xl object-contain bg-[#F4F8F6] p-1 border border-stone-200/80 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold text-[#058E63] truncate">
                            {itemCat}
                          </p>
                          <p className="text-sm font-semibold text-stone-900 truncate">
                            {itemTitle}
                          </p>
                          <p className="text-xs text-stone-500">
                            {searchDict.fromPrice}{" "}
                            <span className="font-bold text-[#058E63]">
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

          {/* Right: Clean Text Nav Links + Circular Cart Button */}
          <div className="flex items-center gap-4 lg:gap-5 shrink-0">
            <nav className="hidden lg:flex items-center gap-5 xl:gap-6">
              <LocaleLink
                href="/shop"
                className={`text-sm font-semibold transition whitespace-nowrap ${
                  currentRoute === "/shop"
                    ? "text-[#058E63]"
                    : "text-stone-700 hover:text-[#058E63]"
                }`}
              >
                {nav.shopShort}
              </LocaleLink>
              <LocaleLink
                href="/track-order"
                className={`text-sm font-semibold transition whitespace-nowrap ${
                  currentRoute === "/track-order"
                    ? "text-[#058E63]"
                    : "text-stone-700 hover:text-[#058E63]"
                }`}
              >
                {nav.trackOrder}
              </LocaleLink>
              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="text-sm font-semibold text-stone-700 hover:text-[#058E63] transition whitespace-nowrap cursor-pointer"
              >
                {nav.myCart}
              </button>
              <LocaleLink
                href="/pre-orders"
                className={`text-sm font-bold transition whitespace-nowrap ${
                  currentRoute === "/pre-orders"
                    ? "text-[#D95D24]"
                    : "text-[#058E63] hover:text-[#047852]"
                }`}
              >
                {nav.preOrders}
              </LocaleLink>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="relative w-10 h-10 rounded-full bg-white hover:bg-emerald-50 border border-stone-200/90 hover:border-emerald-300 text-stone-800 hover:text-[#058E63] flex items-center justify-center shadow-2xs transition cursor-pointer"
                aria-label={nav.basket}
              >
                <ShoppingCart className="w-[18px] h-[18px]" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D95D24] text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                    {toDigits(cartCount)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden w-10 h-10 rounded-full bg-white border border-stone-200/90 text-stone-700 hover:bg-stone-50 flex items-center justify-center transition cursor-pointer"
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
        </div>

        {/* Mobile Menu & Search Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-t border-stone-200 px-4 pt-3 pb-5 space-y-3">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-[#F4F7F6] border border-stone-200 rounded-full p-1 pl-3.5"
            >
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={nav.searchMobilePlaceholder}
                className="flex-1 bg-transparent px-2 py-1.5 text-sm text-stone-800 focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 py-1.5 rounded-full bg-[#D97706] text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                {searchDict.searchBtn}
              </button>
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
                {nav.shopShort}
              </LocaleLink>
              <LocaleLink
                href="/pre-orders"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#058E63] font-bold text-sm flex items-center gap-1.5"
              >
                <Flame className="w-4 h-4" /> {nav.preOrders}
              </LocaleLink>
              <LocaleLink
                href="/track-order"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-50 text-stone-800 font-semibold text-sm flex items-center gap-1.5"
              >
                <PackageSearch className="w-4 h-4 text-[#058E63]" />{" "}
                {nav.trackOrder}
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
              <LocaleLink
                href="/become-a-source"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#045D41] font-bold text-sm border border-emerald-200"
              >
                {nav.joinAsSource}
              </LocaleLink>
              <LocaleLink
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-50 text-stone-800 font-semibold text-sm"
              >
                {nav.sourceSignIn}
              </LocaleLink>
              {!isInstalled && (
                <button
                  type="button"
                  disabled={isPrompting}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void promptInstall();
                  }}
                  className="col-span-2 px-3.5 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#045D41] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
                >
                  <Download className="w-4 h-4 text-amber-300" />
                  <span>{dict.common.pwa.installBtn}</span>
                </button>
              )}
              <a
                href={`https://wa.me/${whatsappDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="col-span-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#058E63] font-bold text-sm flex items-center justify-center gap-2 border border-emerald-200"
              >
                <MessageCircle className="w-4 h-4" />
                {nav.whatsapp}: {whatsappDisplay}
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
        <div className="fixed bottom-6 right-6 z-50 max-w-sm bg-[#045D41] text-white px-4 py-3 rounded-2xl shadow-xl border border-emerald-500/40 flex items-center gap-3 no-print">
          <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />
          <p className="text-xs sm:text-sm font-medium">{toastMessage}</p>
        </div>
      )}
    </>
  );
}
