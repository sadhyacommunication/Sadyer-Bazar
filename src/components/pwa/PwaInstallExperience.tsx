"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  WifiOff,
  X,
} from "lucide-react";
import { stripLocalePrefix } from "@/i18n/config";
import { useI18n } from "@/i18n/context";
import { usePwa } from "@/context/PwaContext";
import { useStore } from "@/context/StoreContext";

const BANNER_SUPPRESSED_PREFIXES = [
  "/checkout",
  "/login",
  "/source",
  "/become-a-source",
  "/admin",
];

export default function PwaInstallExperience() {
  const pathname = usePathname();
  const { dict } = useI18n();
  const { cartCount } = useStore();
  const {
    isReady,
    isInstalled,
    canNativeInstall,
    isIos,
    isInAppBrowser,
    platformHint,
    isOffline,
    updateAvailable,
    isPrompting,
    justInstalled,
    isBannerDismissed,
    isGuideOpen,
    closeGuide,
    dismissBanner,
    promptInstall,
    applyUpdate,
  } = usePwa();

  const [delayElapsed, setDelayElapsed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const pwa = dict.common.pwa;
  const currentRoute = stripLocalePrefix(pathname);

  useEffect(() => {
    const timer = window.setTimeout(() => setDelayElapsed(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeGuide();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isGuideOpen, closeGuide]);

  const isSuppressedRoute = BANNER_SUPPRESSED_PREFIXES.some(
    (prefix) =>
      currentRoute === prefix ||
      (prefix !== "/source" && currentRoute.startsWith(`${prefix}/`)) ||
      (prefix === "/source" &&
        (currentRoute === "/source" || currentRoute.startsWith("/source/")))
  );

  const showFloatingBanner =
    isReady &&
    delayElapsed &&
    !isInstalled &&
    !isBannerDismissed &&
    !isGuideOpen &&
    !isSuppressedRoute &&
    (canNativeInstall || (isIos && !isInAppBrowser));

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <>
      {/* 1. Offline Status Pill (Top Center) */}
      {isReady && isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2 rounded-full bg-amber-950/95 text-amber-100 border border-amber-500/40 shadow-lg flex items-center gap-2 text-xs font-semibold no-print"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="truncate">{pwa.offlineBanner}</span>
        </div>
      )}

      {/* 2. App Update Available Toast */}
      {isReady && updateAvailable && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-2xl bg-[#0F3D2E] text-white border border-emerald-400/40 shadow-xl flex items-center gap-3 text-xs sm:text-sm font-semibold no-print"
        >
          <RefreshCw className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{pwa.updateAvailable}</span>
          <button
            type="button"
            onClick={applyUpdate}
            className="px-3 py-1 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold transition cursor-pointer shrink-0"
          >
            {pwa.updateNow}
          </button>
        </div>
      )}

      {/* 3. Installed Confirmation Toast */}
      {justInstalled && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-3 rounded-2xl bg-[#045D41] text-white border border-emerald-400/40 shadow-xl flex items-center gap-2.5 text-xs sm:text-sm font-semibold no-print"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{pwa.installedSuccess}</span>
        </div>
      )}

      {/* 4. Smart Floating Install Prompt (Never collides with bottom-right WhatsApp or mobile dock) */}
      {showFloatingBanner && (
        <aside
          aria-label={pwa.bannerTitle}
          className={`fixed left-3 right-3 sm:left-5 sm:right-auto sm:w-[360px] z-40 bg-white/98 backdrop-blur-md border border-emerald-200/90 rounded-2xl shadow-[0_14px_38px_rgba(15,61,46,0.16)] p-3.5 no-print ${
            cartCount > 0 ? "bottom-20 sm:bottom-5" : "bottom-[72px] sm:bottom-5"
          }`}
        >
          <div className="flex items-start gap-3">
            <img
              src="/icon-192.png"
              alt={dict.common.brand.name}
              width={48}
              height={48}
              className="w-12 h-12 rounded-xl shadow-xs border border-emerald-100 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#058E63]">
                    <Smartphone className="w-3 h-3" />
                    {pwa.bannerEyebrow}
                  </span>
                  <h3 className="text-sm font-extrabold text-[#0F3D2E] leading-snug mt-0.5">
                    {pwa.bannerTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={dismissBanner}
                  aria-label={pwa.notNow}
                  className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed mt-1">
                {pwa.bannerDesc}
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  disabled={isPrompting}
                  onClick={() => {
                    void promptInstall();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {isPrompting
                      ? pwa.installing
                      : canNativeInstall
                      ? pwa.installNow
                      : pwa.howToInstall}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={dismissBanner}
                  className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200/80 text-stone-600 text-xs font-semibold transition cursor-pointer"
                >
                  {pwa.notNow}
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* 5. Guided Install Modal (iOS Safari, Facebook/Messenger In-App Browser, or Manual Fallback) */}
      {isGuideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
          onClick={closeGuide}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-emerald-100 shadow-2xl overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#0F3D2E] to-[#058E63] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/icon-192.png"
                  alt={dict.common.brand.name}
                  width={44}
                  height={44}
                  className="w-11 h-11 rounded-xl border border-white/25 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <h2
                    id="pwa-guide-title"
                    className="text-base font-extrabold leading-tight truncate"
                  >
                    {pwa.modalTitle}
                  </h2>
                  <p className="text-[11px] text-emerald-100 mt-0.5 line-clamp-2">
                    {pwa.modalSubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeGuide}
                aria-label={dict.common.actions.close}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Platform-Specific Steps */}
            <div className="p-5 space-y-4">
              {platformHint === "in_app" ? (
                <>
                  <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-3.5 text-xs text-amber-900 leading-relaxed">
                    <p className="font-extrabold text-amber-950 mb-1 flex items-center gap-1.5">
                      <ExternalLink className="w-4 h-4 text-amber-700 shrink-0" />
                      {pwa.inAppTitle}
                    </p>
                    <p>{pwa.inAppDesc}</p>
                  </div>
                  <ol className="space-y-3 text-sm text-stone-700">
                    <li className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 text-[#045D41] text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        1
                      </span>
                      <span>{pwa.inAppStep1}</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 text-[#045D41] text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        2
                      </span>
                      <span>{pwa.inAppStep2}</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-100 text-[#045D41] text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        3
                      </span>
                      <span>{pwa.inAppStep3}</span>
                    </li>
                  </ol>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#045D41] border border-emerald-200 text-xs font-bold transition cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#058E63]" />
                        <span>{pwa.linkCopied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>{pwa.copyLink}</span>
                      </>
                    )}
                  </button>
                </>
              ) : platformHint === "ios" ? (
                <>
                  <h3 className="text-sm font-extrabold text-[#0F3D2E] flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[#058E63]" />
                    {pwa.iosTitle}
                  </h3>
                  <ol className="space-y-3 text-sm text-stone-700">
                    <li className="flex items-start gap-3 bg-stone-50 rounded-xl p-3 border border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#045D41] flex items-center justify-center shrink-0">
                        <Share className="w-4 h-4" />
                      </span>
                      <span className="pt-0.5">{pwa.iosStep1}</span>
                    </li>
                    <li className="flex items-start gap-3 bg-stone-50 rounded-xl p-3 border border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#045D41] flex items-center justify-center shrink-0">
                        <PlusSquare className="w-4 h-4" />
                      </span>
                      <span className="pt-0.5">{pwa.iosStep2}</span>
                    </li>
                    <li className="flex items-start gap-3 bg-stone-50 rounded-xl p-3 border border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#045D41] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                      <span className="pt-0.5">{pwa.iosStep3}</span>
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <h3 className="text-sm font-extrabold text-[#0F3D2E] flex items-center gap-2">
                    <Download className="w-4 h-4 text-[#058E63]" />
                    {pwa.browserTitle}
                  </h3>
                  <ol className="space-y-3 text-sm text-stone-700">
                    <li className="flex items-start gap-3 bg-stone-50 rounded-xl p-3 border border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#045D41] flex items-center justify-center shrink-0">
                        <MoreVertical className="w-4 h-4" />
                      </span>
                      <span className="pt-0.5">{pwa.browserStep1}</span>
                    </li>
                    <li className="flex items-start gap-3 bg-stone-50 rounded-xl p-3 border border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#045D41] flex items-center justify-center shrink-0">
                        <Download className="w-4 h-4" />
                      </span>
                      <span className="pt-0.5">{pwa.browserStep2}</span>
                    </li>
                    <li className="flex items-start gap-3 bg-stone-50 rounded-xl p-3 border border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#045D41] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                      <span className="pt-0.5">{pwa.browserStep3}</span>
                    </li>
                  </ol>
                </>
              )}

              <button
                type="button"
                onClick={closeGuide}
                className="w-full py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-sm font-bold shadow-xs transition cursor-pointer"
              >
                {pwa.gotIt}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
