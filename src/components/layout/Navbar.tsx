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
  const [mobileSearchFocused, setMobileSearchFocused] = useState(false);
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
    setMobileSearchFocused(false);
    setMobileMenuOpen(false);
    router.push(href(`/shop?q=${encodeURIComponent(searchQuery.trim())}`));
  };

  const showMobileQuickSearch =
    !mobileMenuOpen &&
    currentRoute !== "/checkout" &&
    currentRoute !== "/login" &&
    !currentRoute.startsWith("/source");

  const renderSearchDropdown = () => (
    <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl border border-stone-200/85 overflow-hidden z-50">
      <div className="px-3.5 py-2 bg-[#F4FAF7] border-b border-emerald-100 text-[11px] font-bold uppercase tracking-wider text-[#046245]">
        {searchDict.matchingHeading}
      </div>
      <div className="divide-y divide-stone-100">
        {searchResults.map((item) => {
          const itemTitle = pick(item.title, item.titleBn);
          const itemCat = pick(item.categoryName, item.categoryNameBn);
          const defVar =
            item.variants.find((v) => v.isDefault) || item.variants[0];
          return (
            <LocaleLink
              key={item.id}
              href={`/product/${item.slug}`}
              onClick={() => {
                setSearchFocused(false);
                setMobileSearchFocused(false);
              }}
              className="flex items-center gap-3 p-3 hover:bg-emerald-50/55 transition"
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
                <p className="text-sm font-bold text-stone-900 truncate">
                  {itemTitle}
                </p>
                <p className="text-xs text-stone-500 tabular-nums">
                  {searchDict.fromPrice}{" "}
                  <span className="font-extrabold text-[#0F3D2E]">
                    {formatPrice(defVar?.price || 0)}
                  </span>
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-stone-400 shrink-0" />
            </LocaleLink>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {/* 1. Top Deep-Forest-to-Emerald Utility Bar */}
      <div className="bg-gradient-to-r from-[#0F3D2E] via-[#045D41] to-[#058E63] text-white text-[11px] sm:text-xs no-print">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 h-9 sm:h-10 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Hotline Pill, WhatsApp Pill, Open Hours */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 overflow-hidden">
            <a
              href={`tel:${hotlineRaw}`}
              className="inline-flex items-center gap-1.5 hover:opacity-95 transition shrink-0"
              title={nav.callHotline}
            >
              <span className="w-5 h-5 rounded-full bg-amber-400 text-[#0F3D2E] flex items-center justify-center shadow-2xs shrink-0">
                <Phone className="w-3 h-3 fill-current" />
              </span>
              <span className="font-semibold text-white/95 hidden xs:inline sm:inline">
                {nav.callHotline}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 font-bold tracking-tight transition whitespace-nowrap tabular-nums">
                {formatPhone(settings.supportPhone)}
              </span>
            </a>

            <a
              href={`https://wa.me/${whatsappDigits}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 font-bold tracking-tight transition whitespace-nowrap shrink-0 tabular-nums"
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
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-emerald-100/90 shadow-[0_2px_14px_rgba(15,61,46,0.05)] no-print">
        <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 h-15 sm:h-[72px] flex items-center justify-between gap-3 sm:gap-6">
          {/* Left: Heritage Emblem / Custom Logo + Forest & Emerald Brand Wordmark */}
          <LocaleLink
            href="/"
            className="flex items-center gap-2.5 sm:gap-3 group shrink-0"
          >
            {settings.logoMode === "custom" && settings.logoUrl ? (
              <div className="h-10 sm:h-11 px-2.5 sm:px-3 rounded-2xl bg-white border border-stone-200/85 shadow-[0_1px_4px_rgba(0,0,0,0.04)] flex items-center justify-center overflow-hidden group-hover:border-emerald-300 transition">
                <img
                  src={settings.logoUrl}
                  alt={brandName}
                  className="h-8 sm:h-9 w-auto max-w-[115px] object-contain"
                />
              </div>
            ) : (
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-[#0F3D2E] to-[#058E63] text-white shadow-[0_4px_12px_rgba(5,142,99,0.22)] flex items-center justify-center shrink-0 group-hover:scale-[1.03] transition-transform">
                <Leaf className="w-5 h-5 text-emerald-100" />
              </div>
            )}

            <div className="min-w-0">
              <span className="block text-base sm:text-xl font-extrabold tracking-tight leading-tight truncate">
                <span className="text-[#0F3D2E]">{brandFirst}</span>
                {brandRest ? (
                  <span className="text-[#058E63]"> {brandRest}</span>
                ) : null}
              </span>
              <p className="text-[10px] sm:text-[11px] text-stone-500 font-medium leading-tight mt-0.5 truncate max-w-[165px] sm:max-w-[255px]">
                {slogan}
              </p>
            </div>
          </LocaleLink>

          {/* Center: Wide Pill Search Bar (Desktop/Tablet) */}
          <div className="hidden md:block relative flex-1 max-w-xl xl:max-w-3xl 2xl:max-w-4xl">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-[#F3F8F5] hover:bg-[#ECF4F0] focus-within:bg-white border border-stone-200/90 focus-within:border-[#058E63] focus-within:ring-2 focus-within:ring-[#058E63]/15 rounded-full p-1 pl-4 transition shadow-2xs"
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
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={dict.common.actions.close}
                  className="p-1.5 text-stone-400 hover:text-stone-700 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-[#058E63] hover:bg-[#047852] text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer shrink-0"
              >
                {searchDict.searchBtn}
              </button>
            </form>

            {searchFocused && searchResults.length > 0 && renderSearchDropdown()}
          </div>

          {/* Right: Clean Active-State Nav Links + Circular Cart Button */}
          <div className="flex items-center gap-3 lg:gap-4 shrink-0">
            <nav className="hidden lg:flex items-center gap-1.5 xl:gap-2">
              <LocaleLink
                href="/shop"
                className={`px-3 py-1.5 rounded-full text-sm font-semibold transition whitespace-nowrap ${
                  currentRoute === "/shop"
                    ? "bg-[#ECF8F3] text-[#045D41] font-bold"
                    : "text-stone-700 hover:text-[#058E63] hover:bg-stone-50"
                }`}
              >
                {nav.shopShort}
              </LocaleLink>
              <LocaleLink
                href="/pre-orders"
                className={`px-3 py-1.5 rounded-full text-sm font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                  currentRoute === "/pre-orders"
                    ? "bg-[#FFF6E8] text-[#B45309] border border-amber-200/80"
                    : "text-[#058E63] hover:bg-[#ECF8F3]"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                <span>{nav.preOrders}</span>
              </LocaleLink>
              <LocaleLink
                href="/track-order"
                className={`px-3 py-1.5 rounded-full text-sm font-semibold transition whitespace-nowrap ${
                  currentRoute === "/track-order"
                    ? "bg-[#ECF8F3] text-[#045D41] font-bold"
                    : "text-stone-700 hover:text-[#058E63] hover:bg-stone-50"
                }`}
              >
                {nav.trackOrder}
              </LocaleLink>
              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="px-3 py-1.5 rounded-full text-sm font-semibold text-stone-700 hover:text-[#058E63] hover:bg-stone-50 transition whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5"
              >
                <span>{nav.myCart}</span>
                {cartCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#ECF8F3] text-[#058E63] text-[11px] font-extrabold tabular-nums">
                    {toDigits(cartCount)}
                  </span>
                )}
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className={`relative w-10 h-10 rounded-full border flex items-center justify-center shadow-2xs transition cursor-pointer ${
                  cartCount > 0
                    ? "bg-[#ECF8F3] border-[#058E63]/50 text-[#045D41] hover:bg-emerald-100"
                    : "bg-white hover:bg-emerald-50 border-stone-200/90 hover:border-emerald-300 text-stone-800 hover:text-[#058E63]"
                }`}
                aria-label={nav.basket}
              >
                <ShoppingCart className="w-[18px] h-[18px]" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[19px] h-[19px] px-1 rounded-full bg-[#D97706] text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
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

        {/* Always-Visible Thumb-Friendly Mobile Search Strip (< md) */}
        {showMobileQuickSearch && (
          <div className="md:hidden px-4 pb-2.5 relative">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-[#F3F8F5] focus-within:bg-white border border-stone-200/90 focus-within:border-[#058E63] rounded-full p-1 pl-3.5 transition"
            >
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setMobileSearchFocused(true)}
                onBlur={() =>
                  setTimeout(() => setMobileSearchFocused(false), 200)
                }
                placeholder={nav.searchMobilePlaceholder}
                className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={dict.common.actions.close}
                  className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-full bg-[#058E63] hover:bg-[#047852] text-white text-[11px] font-bold shrink-0 cursor-pointer transition"
              >
                {searchDict.searchBtn}
              </button>
            </form>

            {mobileSearchFocused &&
              searchResults.length > 0 &&
              renderSearchDropdown()}
          </div>
        )}

        {/* Mobile Menu & Search Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-t border-stone-200 px-4 pt-3 pb-5 space-y-3 shadow-lg">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-[#F3F8F5] border border-stone-200 rounded-full p-1 pl-3.5"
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
                className="px-4 py-1.5 rounded-full bg-[#058E63] text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                {searchDict.searchBtn}
              </button>
            </form>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <LocaleLink
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className={`px-3.5 py-2.5 rounded-xl font-semibold text-sm ${
                  currentRoute === "/"
                    ? "bg-[#ECF8F3] text-[#045D41] font-bold border border-emerald-200"
                    : "bg-stone-50 text-stone-800"
                }`}
              >
                {nav.home}
              </LocaleLink>
              <LocaleLink
                href="/shop"
                onClick={() => setMobileMenuOpen(false)}
                className={`px-3.5 py-2.5 rounded-xl font-semibold text-sm ${
                  currentRoute === "/shop"
                    ? "bg-[#ECF8F3] text-[#045D41] font-bold border border-emerald-200"
                    : "bg-stone-50 text-stone-800"
                }`}
              >
                {nav.shopShort}
              </LocaleLink>
              <LocaleLink
                href="/pre-orders"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#058E63] font-bold text-sm flex items-center gap-1.5 border border-emerald-100"
              >
                <Flame className="w-4 h-4 text-[#D97706]" /> {nav.preOrders}
              </LocaleLink>
              <LocaleLink
                href="/track-order"
                onClick={() => setMobileMenuOpen(false)}
                className={`px-3.5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-1.5 ${
                  currentRoute === "/track-order"
                    ? "bg-[#ECF8F3] text-[#045D41] font-bold border border-emerald-200"
                    : "bg-stone-50 text-stone-800"
                }`}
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
                className="col-span-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 text-[#058E63] font-bold text-sm flex items-center justify-center gap-2 border border-emerald-200 tabular-nums"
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

      {/* Non-Overlapping Floating Toast Notification with Instant Basket Action */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 sm:bottom-6 left-3 right-3 sm:left-auto sm:right-6 z-50 sm:max-w-md bg-[#0F3D2E] text-white px-4 py-3 rounded-2xl shadow-2xl border border-emerald-400/35 flex items-center justify-between gap-3 no-print"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />
            <p className="text-xs sm:text-sm font-medium leading-snug line-clamp-2">
              {toastMessage}
            </p>
          </div>
          {cartCount > 0 && currentRoute !== "/checkout" && (
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-amber-300 text-xs font-extrabold whitespace-nowrap transition cursor-pointer shrink-0"
            >
              {nav.basket} ({toDigits(cartCount)})
            </button>
          )}
        </div>
      )}
    </>
  );
}
