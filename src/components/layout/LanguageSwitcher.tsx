"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Globe } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import { setLocaleCookie, switchLocaleHref } from "@/i18n/href";

interface LanguageSwitcherProps {
  /** Compact variant for tight mobile/top bar layouts */
  compact?: boolean;
  /** Surface variant: light (white header), dark (deep forest), emerald (vibrant green utility bar) */
  variant?: "light" | "dark" | "emerald";
  onSwitch?: () => void;
}

/**
 * Clean, accessible segmented EN | বাংলা switcher (no country flags).
 * Preserves current pathname, query parameters, hash, and active Cart/Store state.
 */
export default function LanguageSwitcher({
  compact = false,
  variant = "light",
  onSwitch,
}: LanguageSwitcherProps) {
  const { locale, dict } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const ls = dict.common.languageSwitcher;

  const handleSelect = (target: Locale) => {
    if (target === locale) return;
    setLocaleCookie(target);
    const search = typeof window !== "undefined" ? window.location.search : "";
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const nextUrl = switchLocaleHref(pathname, target, search, hash);
    onSwitch?.();
    router.push(nextUrl);
  };

  const containerCls =
    variant === "emerald"
      ? "inline-flex items-center rounded-full bg-white/15 border border-white/25 p-0.5 backdrop-blur-xs"
      : variant === "dark"
      ? "inline-flex items-center rounded-full bg-emerald-950/90 border border-emerald-700/80 p-0.5 shadow-xs"
      : "inline-flex items-center rounded-full bg-white border border-stone-200/90 p-0.5 shadow-2xs";

  const activeCls =
    variant === "emerald"
      ? "bg-white text-[#058E63] shadow-2xs"
      : variant === "dark"
      ? "bg-amber-400 text-stone-950 shadow-2xs"
      : "bg-[#058E63] text-white shadow-2xs";

  const inactiveCls =
    variant === "emerald"
      ? "text-white/90 hover:text-white"
      : variant === "dark"
      ? "text-emerald-100 hover:text-white"
      : "text-stone-600 hover:text-stone-900";

  return (
    <div
      role="group"
      aria-label={ls.ariaLabel}
      className={containerCls}
    >
      {!compact && (
        <Globe
          className={`w-3.5 h-3.5 ml-2 mr-1 shrink-0 ${
            variant === "emerald"
              ? "text-white"
              : variant === "dark"
              ? "text-amber-300"
              : "text-[#058E63]"
          }`}
          aria-hidden="true"
        />
      )}
      <button
        type="button"
        onClick={() => handleSelect("en")}
        aria-pressed={locale === "en"}
        aria-label={ls.switchToEn}
        className={`${
          compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
        } rounded-full font-extrabold tracking-tight transition cursor-pointer ${
          locale === "en" ? activeCls : inactiveCls
        }`}
      >
        {ls.enShort}
      </button>
      <button
        type="button"
        onClick={() => handleSelect("bn")}
        aria-pressed={locale === "bn"}
        aria-label={ls.switchToBn}
        className={`${
          compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
        } rounded-full font-extrabold tracking-tight transition cursor-pointer ${
          locale === "bn" ? activeCls : inactiveCls
        }`}
      >
        {ls.bnShort}
      </button>
    </div>
  );
}
