"use client";

import React from "react";
import { Globe, CheckCircle2, AlertTriangle } from "lucide-react";
import type { Locale } from "@/i18n/config";

interface BilingualFieldTabsProps {
  activeLang: Locale;
  onChange: (lang: Locale) => void;
  enComplete?: boolean;
  bnComplete?: boolean;
  label?: string;
}

/**
 * Reusable English-only Admin UI tab bar for authoring English & Bangla content
 * cleanly inside Product, Category, Hero CMS, Section Slider, and Pre-Order editors.
 */
export function BilingualFieldTabs({
  activeLang,
  onChange,
  enComplete,
  bnComplete,
  label = "Content Language",
}: BilingualFieldTabsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-2xl bg-stone-100/90 border border-stone-200">
      <div className="flex items-center gap-1.5 pl-1.5 text-[11px] font-extrabold uppercase tracking-wider text-stone-600">
        <Globe className="w-3.5 h-3.5 text-[#0F3D2E]" />
        <span>{label}</span>
      </div>

      <div className="inline-flex items-center gap-1 bg-white p-1 rounded-xl border border-stone-200 shadow-2xs">
        <button
          type="button"
          onClick={() => onChange("en")}
          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer ${
            activeLang === "en"
              ? "bg-[#0F3D2E] text-white shadow-xs"
              : "text-stone-600 hover:text-stone-900 hover:bg-stone-50"
          }`}
        >
          <span>English (Default)</span>
          {enComplete !== undefined &&
            (enComplete ? (
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  activeLang === "en" ? "text-emerald-300" : "text-emerald-600"
                }`}
              />
            ) : (
              <AlertTriangle
                className={`w-3.5 h-3.5 ${
                  activeLang === "en" ? "text-amber-300" : "text-amber-500"
                }`}
              />
            ))}
        </button>

        <button
          type="button"
          onClick={() => onChange("bn")}
          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer ${
            activeLang === "bn"
              ? "bg-[#0F3D2E] text-white shadow-xs"
              : "text-stone-600 hover:text-stone-900 hover:bg-stone-50"
          }`}
        >
          <span>বাংলা (Bangla)</span>
          {bnComplete !== undefined &&
            (bnComplete ? (
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  activeLang === "bn" ? "text-emerald-300" : "text-emerald-600"
                }`}
              />
            ) : (
              <AlertTriangle
                className={`w-3.5 h-3.5 ${
                  activeLang === "bn" ? "text-amber-300" : "text-amber-500"
                }`}
              />
            ))}
        </button>
      </div>
    </div>
  );
}

interface LocalePreviewToggleProps {
  value: Locale;
  onChange: (lang: Locale) => void;
}

/**
 * Compact EN / BN preview toggle for Admin storefront preview panels.
 */
export function LocalePreviewToggle({
  value,
  onChange,
}: LocalePreviewToggleProps) {
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-stone-100 border border-stone-200 text-xs font-extrabold">
      <button
        type="button"
        onClick={() => onChange("en")}
        className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
          value === "en"
            ? "bg-[#0F3D2E] text-white shadow-xs"
            : "text-stone-600 hover:text-stone-900"
        }`}
      >
        Preview EN
      </button>
      <button
        type="button"
        onClick={() => onChange("bn")}
        className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
          value === "bn"
            ? "bg-[#0F3D2E] text-white shadow-xs"
            : "text-stone-600 hover:text-stone-900"
        }`}
      >
        Preview BN
      </button>
    </div>
  );
}
