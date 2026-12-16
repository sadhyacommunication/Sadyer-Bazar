"use client";

import React, { useEffect } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { isBn } = useI18n();

  useEffect(() => {
    console.error("[LocaleError]", error);
  }, [error]);

  return (
    <div className="min-h-[65vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center shadow-sm space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-stone-900">
            {isBn ? "সাময়িক একটি ত্রুটি ঘটেছে" : "Something went wrong"}
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
            {isBn
              ? "পেজটি দেখাতে গিয়ে একটি অপ্রত্যাশিত সমস্যা হয়েছে। আপনার ঝুড়ি ও অর্ডার নিরাপদ আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।"
              : "An unexpected display error occurred. Your basket and orders remain safe — please try again or return home."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs sm:text-sm font-bold transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isBn ? "পুনরায় চেষ্টা করুন" : "Try Again"}</span>
          </button>
          <LocaleLink
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs sm:text-sm font-bold transition"
          >
            <Home className="w-4 h-4" />
            <span>{isBn ? "হোম পেজে যান" : "Go Home"}</span>
          </LocaleLink>
        </div>
      </div>
    </div>
  );
}
