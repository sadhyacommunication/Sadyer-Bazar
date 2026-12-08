"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  PackageSearch,
  CheckCircle2,
  Printer,
  Copy,
  Check,
  PhoneCall,
  Lock,
  Sparkles,
  CreditCard,
  Loader2,
  X,
  Smartphone,
  AlertCircle,
  Share2,
  MessageCircle,
  ShoppingBag,
  ArrowRight,
  FileText,
  Download,
} from "lucide-react";
import {
  getOrderStatusOverrides,
  getRecentOrderPhoneLast4,
  rememberRecentOrderInSession,
  useStore,
} from "@/context/StoreContext";
import { Order } from "@/types";
import { checkRateLimit, maskAddress, maskPhoneNumber } from "@/lib/security";
import { trackOrderViaEdgeApi } from "@/services/supabaseSync";
import MotionStageViewer from "@/components/tracking/MotionStageViewer";
import FreshnessTelemetry from "@/components/tracking/FreshnessTelemetry";
import TransitRadar from "@/components/tracking/TransitRadar";
import PrintableInvoice from "@/components/tracking/PrintableInvoice";
import OrderComplaintSection from "@/components/tracking/OrderComplaintSection";
import OrderReceiptModal from "@/components/receipt/OrderReceiptModal";
import { useI18n } from "@/i18n/context";
import {
  formatPhoneDisplay,
  formatPrice,
  toAsciiDigits,
  toLocaleDigits,
} from "@/i18n/format";
import { pickOptionLabel } from "@/i18n/pick";
import { localizeError } from "@/i18n/errorMap";

function TrackOrderContent() {
  const { locale, dict, pick } = useI18n();
  const t = dict.tracking.page;
  const paymentStatuses = dict.tracking.paymentStatuses;
  const paymentMethods = dict.tracking.paymentMethods;

  const searchParams = useSearchParams();
  const initialCode = toAsciiDigits(searchParams.get("code") || "")
    .trim()
    .toUpperCase();
  const justOrdered = searchParams.get("justOrdered") === "1";
  const gatewayError = searchParams.get("gatewayError") === "1";
  const paymentStatusParam = searchParams.get("payment");
  const gatewayParam = searchParams.get("gateway");
  const qrSubmitted = searchParams.get("qrSubmitted") === "1";

  const { findOrderByCode, orders, products, settings } = useStore();

  const [orderCodeInput, setOrderCodeInput] = useState(initialCode);
  const [phoneLast4, setPhoneLast4] = useState("");
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [needsPhonePrompt, setNeedsPhonePrompt] = useState(false);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Official Viewable, Downloadable & Printable Digital Receipt Modal
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  // Pay Online / Pay Remaining Due Modal State (Official bKash & Nagad Merchant Gateways)
  const [isPayDueModalOpen, setIsPayDueModalOpen] = useState(false);
  const [selectedDueGateway, setSelectedDueGateway] = useState<
    "bkash" | "nagad"
  >("bkash");
  const [dueTrxError, setDueTrxError] = useState<string | null>(null);
  const [payingDue, setPayingDue] = useState(false);

  const performLookup = useCallback(
    async (codeToTrack: string, last4ToTrack: string) => {
      const cleanCode = toAsciiDigits(codeToTrack).trim().toUpperCase();
      const cleanLast4 = toAsciiDigits(last4ToTrack)
        .replace(/\D/g, "")
        .slice(-4);
      if (!cleanCode) return;

      if (cleanLast4.length !== 4) {
        // Check if order is already in current memory session (e.g. just placed)
        const inMemory = findOrderByCode(cleanCode);
        if (inMemory) {
          const derivedLast4 = inMemory.customerPhone
            .replace(/\D/g, "")
            .slice(-4);
          if (derivedLast4.length === 4) {
            setPhoneLast4(derivedLast4);
            rememberRecentOrderInSession(cleanCode, derivedLast4);
          }
          setActiveOrder(inMemory);
          setNotFound(false);
          setNeedsPhonePrompt(false);
          return;
        }
        setNeedsPhonePrompt(true);
        return;
      }

      setLoadingTrack(true);
      setTrackError(null);
      setNeedsPhonePrompt(false);

      try {
        const res = await trackOrderViaEdgeApi(cleanCode, cleanLast4);
        const overrides = getOrderStatusOverrides();
        const ov = overrides[cleanCode];

        if (res.success && res.order) {
          rememberRecentOrderInSession(cleanCode, cleanLast4);
          const finalOrder: Order = ov
            ? {
                ...res.order,
                orderStatus: ov.orderStatus || res.order.orderStatus,
                paymentStatus: ov.paymentStatus || res.order.paymentStatus,
                dueAmount:
                  ov.dueAmount !== undefined
                    ? ov.dueAmount
                    : res.order.dueAmount,
                advancePaid:
                  ov.advancePaid !== undefined
                    ? ov.advancePaid
                    : res.order.advancePaid,
                courierName: ov.courierName || res.order.courierName,
                trackingReference:
                  ov.trackingReference || res.order.trackingReference,
                riderName: ov.riderName || res.order.riderName,
                riderPhone: ov.riderPhone || res.order.riderPhone,
                weightAdjustmentAmount:
                  ov.weightAdjustmentAmount !== undefined
                    ? ov.weightAdjustmentAmount
                    : res.order.weightAdjustmentAmount,
                weightAdjustmentNote:
                  ov.weightAdjustmentNote || res.order.weightAdjustmentNote,
                updatedAt: ov.updatedAt || res.order.updatedAt,
              }
            : res.order;
          setActiveOrder(finalOrder);
          setNotFound(false);
          return;
        }

        // Fallback to in-memory seed order only if matching code + last4
        const localMatch = findOrderByCode(cleanCode);
        if (
          localMatch &&
          localMatch.customerPhone.replace(/\D/g, "").endsWith(cleanLast4)
        ) {
          const finalOrder: Order = ov
            ? {
                ...localMatch,
                orderStatus: ov.orderStatus || localMatch.orderStatus,
                paymentStatus: ov.paymentStatus || localMatch.paymentStatus,
                dueAmount:
                  ov.dueAmount !== undefined
                    ? ov.dueAmount
                    : localMatch.dueAmount,
                advancePaid:
                  ov.advancePaid !== undefined
                    ? ov.advancePaid
                    : localMatch.advancePaid,
                courierName: ov.courierName || localMatch.courierName,
                trackingReference:
                  ov.trackingReference || localMatch.trackingReference,
                riderName: ov.riderName || localMatch.riderName,
                riderPhone: ov.riderPhone || localMatch.riderPhone,
                weightAdjustmentAmount:
                  ov.weightAdjustmentAmount !== undefined
                    ? ov.weightAdjustmentAmount
                    : localMatch.weightAdjustmentAmount,
                weightAdjustmentNote:
                  ov.weightAdjustmentNote || localMatch.weightAdjustmentNote,
                updatedAt: ov.updatedAt || localMatch.updatedAt,
              }
            : localMatch;
          setActiveOrder(finalOrder);
          setNotFound(false);
          return;
        }

        setActiveOrder(null);
        setNotFound(true);
        if (res.error) setTrackError(res.error);
      } catch {
        setActiveOrder(null);
        setNotFound(true);
      } finally {
        setLoadingTrack(false);
      }
    },
    [findOrderByCode]
  );

  useEffect(() => {
    if (!initialCode) return;
    setOrderCodeInput(initialCode);
    const savedLast4 = getRecentOrderPhoneLast4(initialCode);
    if (savedLast4) {
      setPhoneLast4(savedLast4);
      void performLookup(initialCode, savedLast4);
    } else {
      const inMemory = findOrderByCode(initialCode);
      if (inMemory) {
        const derivedLast4 = inMemory.customerPhone
          .replace(/\D/g, "")
          .slice(-4);
        setPhoneLast4(derivedLast4);
        void performLookup(initialCode, derivedLast4);
      } else {
        setNeedsPhonePrompt(true);
      }
    }
  }, [initialCode, findOrderByCode, performLookup]);

  // Keep activeOrder synced when orders update in context or via cross-tab broadcast
  useEffect(() => {
    if (activeOrder) {
      const updated = findOrderByCode(activeOrder.orderCode);
      if (
        updated &&
        (updated.orderStatus !== activeOrder.orderStatus ||
          updated.updatedAt > activeOrder.updatedAt)
      ) {
        setActiveOrder((prev) => (prev ? { ...prev, ...updated } : updated));
      }
    }
  }, [orders, activeOrder, findOrderByCode]);

  // Cross-Tab BroadcastChannel & Event Synchronization
  useEffect(() => {
    if (typeof window === "undefined") return;

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("sb_orders_sync");
      channel.onmessage = (event) => {
        const data = event.data;
        if (
          data?.orderCode &&
          activeOrder &&
          activeOrder.orderCode.toUpperCase() === data.orderCode.toUpperCase()
        ) {
          setActiveOrder((prev) => {
            if (!prev) return null;
            return {
              ...prev,
              orderStatus: data.status || data.orderStatus || prev.orderStatus,
              paymentStatus: data.paymentStatus || prev.paymentStatus,
              dueAmount:
                data.dueAmount !== undefined ? data.dueAmount : prev.dueAmount,
              advancePaid:
                data.advancePaid !== undefined
                  ? data.advancePaid
                  : prev.advancePaid,
              courierName: data.courierName || prev.courierName,
              trackingReference:
                data.trackingReference || prev.trackingReference,
              riderName: data.riderName || prev.riderName,
              riderPhone: data.riderPhone || prev.riderPhone,
              weightAdjustmentAmount:
                data.weightAdjustmentAmount !== undefined
                  ? data.weightAdjustmentAmount
                  : prev.weightAdjustmentAmount,
              weightAdjustmentNote:
                data.weightAdjustmentNote || prev.weightAdjustmentNote,
              updatedAt: data.updatedAt || new Date().toISOString(),
            };
          });
        }
      };
    } catch {}

    const handleStatusEvent = (e: Event) => {
      const data = (e as CustomEvent).detail;
      if (
        data?.orderCode &&
        activeOrder &&
        activeOrder.orderCode.toUpperCase() === data.orderCode.toUpperCase()
      ) {
        setActiveOrder((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            orderStatus: data.status || data.orderStatus || prev.orderStatus,
            paymentStatus: data.paymentStatus || prev.paymentStatus,
            dueAmount:
              data.dueAmount !== undefined ? data.dueAmount : prev.dueAmount,
            advancePaid:
              data.advancePaid !== undefined
                ? data.advancePaid
                : prev.advancePaid,
            courierName: data.courierName || prev.courierName,
            trackingReference:
              data.trackingReference || prev.trackingReference,
            riderName: data.riderName || prev.riderName,
            riderPhone: data.riderPhone || prev.riderPhone,
            weightAdjustmentAmount:
              data.weightAdjustmentAmount !== undefined
                ? data.weightAdjustmentAmount
                : prev.weightAdjustmentAmount,
            weightAdjustmentNote:
              data.weightAdjustmentNote || prev.weightAdjustmentNote,
            updatedAt: data.updatedAt || new Date().toISOString(),
          };
        });
      }
    };

    window.addEventListener("sb_order_status_changed", handleStatusEvent);

    return () => {
      channel?.close();
      window.removeEventListener("sb_order_status_changed", handleStatusEvent);
    };
  }, [activeOrder]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = toAsciiDigits(orderCodeInput).trim().toUpperCase();
    const cleanLast4 = toAsciiDigits(phoneLast4).replace(/\D/g, "").slice(-4);
    if (!clean) return;

    if (cleanLast4.length !== 4) {
      setTrackError(t.phoneRequiredError);
      setNeedsPhonePrompt(true);
      return;
    }

    const rl = checkRateLimit(`track_${clean}`, 15, 60_000);
    if (!rl.allowed) {
      setTrackError(t.rateLimitError);
      return;
    }

    await performLookup(clean, cleanLast4);
  };

  const handlePayDueWithBkash = async () => {
    if (!activeOrder || activeOrder.dueAmount <= 0) return;
    setPayingDue(true);
    setDueTrxError(null);
    try {
      const res = await fetch("/api/payment/bkash/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: activeOrder.orderCode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        success?: boolean;
        bkashURL?: string;
        error?: string | { message?: string };
      };

      if (res.ok && (data.ok || data.success) && data.bkashURL) {
        window.location.href = data.bkashURL;
      } else {
        const errText =
          typeof data.error === "string" ? data.error : data.error?.message;
        throw new Error(
          localizeError(errText, locale, t.payDueModal.bkashError)
        );
      }
    } catch (err) {
      setDueTrxError(
        localizeError(
          err instanceof Error ? err.message : undefined,
          locale,
          t.payDueModal.bkashError
        )
      );
      setPayingDue(false);
    }
  };

  const handlePayDueWithNagad = async () => {
    if (!activeOrder || activeOrder.dueAmount <= 0) return;
    setPayingDue(true);
    setDueTrxError(null);
    try {
      const res = await fetch("/api/payment/nagad/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: activeOrder.orderCode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        success?: boolean;
        callBackUrl?: string;
        error?: string | { message?: string };
      };

      if (res.ok && (data.ok || data.success) && data.callBackUrl) {
        window.location.href = data.callBackUrl;
      } else {
        const errText =
          typeof data.error === "string" ? data.error : data.error?.message;
        throw new Error(
          localizeError(errText, locale, t.payDueModal.nagadError)
        );
      }
    } catch (err) {
      setDueTrxError(
        localizeError(
          err instanceof Error ? err.message : undefined,
          locale,
          t.payDueModal.nagadError
        )
      );
      setPayingDue(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareTracking = async () => {
    if (!activeOrder) return;
    const shareUrl = `${window.location.origin}/${locale}/track-order?code=${activeOrder.orderCode}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: t.shareTitle.replace("{code}", activeOrder.orderCode),
          text: t.shareText.replace("{code}", activeOrder.orderCode),
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(shareUrl);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2500);
  };

  const gatewayDisplayName =
    gatewayParam === "bkash"
      ? paymentMethods.bkash
      : gatewayParam === "nagad"
      ? paymentMethods.nagad
      : t.onlineGatewayFallback;

  const waDigits = (settings.whatsappNumber || "01713477780").replace(/\D/g, "");
  const waHrefBase = `https://wa.me/${waDigits.startsWith("88") ? waDigits : `88${waDigits}`}`;

  const whatsappDirectUrl = activeOrder
    ? `${waHrefBase}?text=${encodeURIComponent(
        t.whatsappOrderPrefill.replace("{code}", activeOrder.orderCode)
      )}`
    : waHrefBase;

  const supportPhoneRaw = settings.supportPhone || "01713477780";
  const supportPhoneDisplay = formatPhoneDisplay(supportPhoneRaw, locale);

  return (
    <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* 1. Airy Hero-Matched Order Search Card */}
      <div className="bg-gradient-to-br from-[#E9F7F1] via-[#F4FBF8] to-[#FFFDF7] border border-emerald-200/85 text-stone-900 rounded-2xl sm:rounded-3xl p-6 sm:p-9 space-y-5 no-print">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-emerald-200 text-[#058E63] text-xs font-bold">
            <PackageSearch className="w-3.5 h-3.5" />
            <span>{t.heroBadge}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
            {t.heroTitle}
          </h1>

          <p className="text-xs sm:text-sm text-stone-600 max-w-2xl leading-relaxed">
            {t.heroDescPrefix}{" "}
            <code className="px-2 py-0.5 rounded bg-white border border-emerald-200 font-mono text-[#046245] font-bold">
              SB-YYMM-XXXXXXXXXX
            </code>
            {t.heroDescSuffix}
          </p>
        </div>

        <form
          onSubmit={handleSearch}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <input
            type="text"
            required
            value={orderCodeInput}
            onChange={(e) =>
              setOrderCodeInput(toAsciiDigits(e.target.value).toUpperCase())
            }
            placeholder={t.orderIdPlaceholder}
            className="sm:col-span-6 px-4 py-3 rounded-xl bg-white border border-emerald-200/90 text-stone-900 text-sm font-mono uppercase focus:outline-none focus:border-[#058E63] focus:ring-2 focus:ring-[#058E63]/15"
          />
          <input
            type="text"
            required
            maxLength={4}
            value={phoneLast4}
            onChange={(e) =>
              setPhoneLast4(toAsciiDigits(e.target.value).replace(/\D/g, ""))
            }
            placeholder={t.phoneLast4Placeholder}
            className="sm:col-span-4 px-4 py-3 rounded-xl bg-white border border-emerald-200/90 text-stone-900 text-xs sm:text-sm font-mono focus:outline-none focus:border-[#058E63] focus:ring-2 focus:ring-[#058E63]/15"
          />
          <button
            type="submit"
            disabled={loadingTrack}
            className="sm:col-span-2 py-3 px-5 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
          >
            {loadingTrack ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <span>{t.trackNowBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Security & Anti-Harvesting Privacy Notice */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 pt-1">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Lock className="w-3.5 h-3.5 text-[#058E63] shrink-0" />
            <span>{t.privacyGuard}</span>
          </span>
        </div>
      </div>

      {/* 2. Prompt for 4 digits if opened with ?code= on new device */}
      {needsPhonePrompt && !activeOrder && (
        <div className="p-6 rounded-3xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm font-semibold flex items-center gap-3.5 no-print shadow-xs">
          <Lock className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            {t.phonePromptPrefix}{" "}
            <strong className="font-mono">{orderCodeInput}</strong>
            {t.phonePromptSuffix}
          </span>
        </div>
      )}

      {/* 3. Official Gateway Alerts (Success, Cancelled, Failed, Review) */}
      {qrSubmitted && (
        <div className="p-6 rounded-3xl bg-emerald-50 border-2 border-emerald-600/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#058E63] text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-black text-[#058E63]">
                {t.qrSubmittedTitle}
              </h2>
              <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
                {t.qrSubmittedDesc}
              </p>
            </div>
          </div>
          {activeOrder && (
            <button
              type="button"
              onClick={() => setIsReceiptModalOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-black shrink-0 cursor-pointer transition shadow-md flex items-center justify-center gap-2 self-start sm:self-center"
            >
              <FileText className="w-4 h-4 text-emerald-300" />
              <span>{t.viewDownloadReceiptBtn}</span>
            </button>
          )}
        </div>
      )}

      {paymentStatusParam === "success" && (
        <div className="p-6 rounded-3xl bg-emerald-50 border-2 border-emerald-600/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#058E63] text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-black text-[#058E63]">
                {t.paymentSuccessTitlePrefix} {gatewayDisplayName}{" "}
                {t.paymentSuccessTitleSuffix}
              </h2>
              <p className="text-xs sm:text-sm text-stone-700">
                {t.paymentSuccessDesc}
              </p>
            </div>
          </div>
          {activeOrder && (
            <button
              type="button"
              onClick={() => setIsReceiptModalOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-black shrink-0 cursor-pointer transition shadow-md flex items-center justify-center gap-2 self-start sm:self-center"
            >
              <FileText className="w-4 h-4 text-emerald-300" />
              <span>{t.downloadMoneyReceiptBtn}</span>
            </button>
          )}
        </div>
      )}

      {(paymentStatusParam === "failed" || gatewayError) && (
        <div className="p-6 rounded-3xl bg-red-50 border-2 border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#C83E2B] text-white flex items-center justify-center shrink-0">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-black text-[#C83E2B]">
                {t.paymentFailedTitle}
              </h2>
              <p className="text-xs sm:text-sm text-stone-700">
                {t.paymentFailedDesc}
              </p>
            </div>
          </div>
          {activeOrder && activeOrder.dueAmount > 0 && (
            <button
              type="button"
              onClick={() => {
                setDueTrxError(null);
                setIsPayDueModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-2xl bg-[#E2136E] hover:bg-[#c20f5d] text-white text-xs font-black shrink-0 cursor-pointer transition shadow-md"
            >
              {t.payOnlinePrefix} ({formatPrice(activeOrder.dueAmount, locale)})
            </button>
          )}
        </div>
      )}

      {paymentStatusParam === "cancelled" && (
        <div className="p-6 rounded-3xl bg-amber-50 border-2 border-amber-500/40 flex items-start gap-3.5 no-print shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-black text-amber-950">
              {t.paymentCancelledTitle}
            </h2>
            <p className="text-xs sm:text-sm text-stone-700">
              {t.paymentCancelledDesc}
            </p>
          </div>
        </div>
      )}

      {/* 4. Just Ordered Confirmation Banner */}
      {justOrdered && activeOrder && (
        <div className="p-6 rounded-3xl bg-emerald-50 border-2 border-emerald-600/40 flex flex-col md:flex-row md:items-center justify-between gap-4 no-print shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#058E63] text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-[#058E63]">
                {t.justOrderedTitle}
              </h2>
              <p className="text-xs sm:text-sm text-stone-700 mt-0.5">
                {t.justOrderedDescPrefix}{" "}
                <strong className="font-mono text-[#C83E2B]">
                  {activeOrder.orderCode}
                </strong>
                . {t.justOrderedDescSuffix}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-center">
            <button
              type="button"
              onClick={() => setIsReceiptModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-black shadow-md transition cursor-pointer"
            >
              <FileText className="w-4 h-4 text-emerald-300" />
              <span>{t.viewReceiptMemoBtn}</span>
            </button>
            <button
              onClick={() => handleCopyCode(activeOrder.orderCode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-emerald-300 text-xs font-black text-[#058E63] hover:bg-emerald-100 transition cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" /> {t.copiedId}
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" /> {t.copyId}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* 5. Not Found State */}
      {notFound && (
        <div className="bg-white rounded-3xl border border-stone-200 p-8 sm:p-10 text-center space-y-4 shadow-sm max-w-xl mx-auto">
          <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto border border-amber-200/60 shadow-xs">
            <PackageSearch className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg sm:text-xl font-black text-stone-900">
              {t.notFoundTitlePrefix} &ldquo;{orderCodeInput}&rdquo;
            </h3>
            <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
              {trackError &&
              !trackError
                .toLowerCase()
                .includes("service temporarily unavailable") &&
              !trackError.toLowerCase().includes("upstream_error")
                ? localizeError(trackError, locale, t.notFoundDefaultDesc)
                : t.notFoundDefaultDesc}
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => performLookup(orderCodeInput, phoneLast4)}
              disabled={loadingTrack}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs sm:text-sm shadow-sm transition cursor-pointer"
            >
              {loadingTrack ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.checkingBtn}</span>
                </>
              ) : (
                <>
                  <PackageSearch className="w-4 h-4" />
                  <span>{t.retryBtn}</span>
                </>
              )}
            </button>

            <a
              href={`${waHrefBase}?text=${encodeURIComponent(
                t.whatsappNotFoundPrefill.replace(
                  "{code}",
                  orderCodeInput || ""
                )
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold text-xs sm:text-sm shadow-xs transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{t.whatsappHelp}</span>
            </a>

            <a
              href={`tel:${supportPhoneRaw}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs sm:text-sm transition"
            >
              <PhoneCall className="w-4 h-4 text-emerald-700" />
              <span>
                {t.hotlinePrefix} {supportPhoneDisplay}
              </span>
            </a>
          </div>
        </div>
      )}

      {/* 6. Active Order Main Journey & Telemetry Hub */}
      {activeOrder && (
        <div className="space-y-6">
          {/* Action Toolbar (Share, WhatsApp, Print, Copy) */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-3xl bg-white border border-stone-200/80 shadow-xs no-print">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm sm:text-base font-black text-stone-900">
                #{activeOrder.orderCode}
              </span>
              <button
                onClick={() => handleCopyCode(activeOrder.orderCode)}
                className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition cursor-pointer"
                title={t.copyOrderIdTitle}
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShareTracking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition cursor-pointer"
              >
                {shareCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{t.copiedLink}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-stone-600" />
                    <span>{t.shareTracking}</span>
                  </>
                )}
              </button>

              <a
                href={whatsappDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t.whatsappCare}</span>
              </a>

              {activeOrder.dueAmount > 0 &&
                activeOrder.orderStatus !== "cancelled" && (
                  <button
                    onClick={() => {
                      setSelectedDueGateway(
                        activeOrder.paymentMethod === "nagad"
                          ? "nagad"
                          : "bkash"
                      );
                      setDueTrxError(null);
                      setIsPayDueModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E2136E] hover:bg-[#c20f5d] text-white text-xs font-black shadow-sm transition cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {t.payDuePrefix} (
                      {formatPrice(activeOrder.dueAmount, locale)})
                    </span>
                  </button>
                )}

              <button
                type="button"
                onClick={() => setIsReceiptModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                <FileText className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.officialReceiptBtn}</span>
              </button>

              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t.printInvoiceBtn}</span>
              </button>
            </div>
          </div>

          {/* Module 1: CINEMATIC MOTION VIDEO GRAPHICS STAGE VIEWER */}
          <div className="no-print">
            <MotionStageViewer
              currentStatus={activeOrder.orderStatus}
              orderCode={activeOrder.orderCode}
              orderDate={activeOrder.createdAt}
              hasPreorderItems={activeOrder.hasPreorderItems}
            />
          </div>

          {/* Module 2: FRESHNESS & COLD-CHAIN TELEMETRY */}
          <div className="no-print">
            <FreshnessTelemetry
              orderStatus={activeOrder.orderStatus}
              weightAdjustmentAmount={activeOrder.weightAdjustmentAmount}
              weightAdjustmentNote={activeOrder.weightAdjustmentNote}
              hasPreorderItems={activeOrder.hasPreorderItems}
            />
          </div>

          {/* Module 3: TRANSIT RADAR & RIDER DISPATCH */}
          <div className="no-print">
            <TransitRadar
              orderStatus={activeOrder.orderStatus}
              deliveryZone={activeOrder.deliveryZone}
              deliveryAddress={activeOrder.customerAddress}
              courierName={activeOrder.courierName}
              trackingReference={activeOrder.trackingReference}
              riderName={activeOrder.riderName}
              riderPhone={activeOrder.riderPhone}
              supportPhone={supportPhoneRaw}
            />
          </div>

          {/* Module 4: CUSTOMER DETAILS & FINANCIAL PAYMENT LEDGER */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 no-print">
            {/* Customer Recipient Details */}
            <div className="p-6 rounded-3xl bg-white border border-stone-200/90 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-stone-500">
                  {t.recipientHeading}
                </h4>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  <Lock className="w-3 h-3" /> {t.piiProtected}
                </span>
              </div>

              <p className="text-base font-black text-stone-900">
                {activeOrder.customerName}
              </p>

              <div className="space-y-1 text-xs text-stone-600">
                <p>
                  {t.mobileLabel}{" "}
                  <strong className="font-mono text-stone-900">
                    {formatPhoneDisplay(
                      activeOrder.customerPhone.includes("*")
                        ? activeOrder.customerPhone
                        : maskPhoneNumber(activeOrder.customerPhone),
                      locale
                    )}
                  </strong>
                </p>
                <p>
                  {t.deliveryZoneLabel}{" "}
                  <strong className="text-stone-900">
                    {activeOrder.deliveryZone === "inside_dhaka"
                      ? t.insideDhaka
                      : t.outsideDhaka}
                  </strong>{" "}
                  ({activeOrder.customerDistrict})
                </p>
                <p>
                  {t.addressLabel}{" "}
                  <strong className="text-stone-900">
                    {activeOrder.customerAddress.includes("*")
                      ? activeOrder.customerAddress
                      : maskAddress(
                          activeOrder.customerAddress,
                          activeOrder.customerDistrict
                        )}
                  </strong>
                </p>
              </div>
            </div>

            {/* Verified Payment Ledger */}
            <div className="p-6 rounded-2xl bg-[#045D41] text-white space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                  {t.ledgerHeading}
                </h4>
                <span
                  className={`px-3 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                    activeOrder.paymentStatus === "paid"
                      ? "bg-emerald-300 text-[#034933]"
                      : activeOrder.paymentStatus === "review_pending"
                      ? "bg-amber-300 text-stone-950"
                      : activeOrder.paymentStatus === "advance_paid"
                      ? "bg-amber-300 text-stone-950"
                      : "bg-white/15 text-white"
                  }`}
                >
                  {paymentStatuses[activeOrder.paymentStatus] ??
                    activeOrder.paymentStatus.replace("_", " ")}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-emerald-100">
                  <span>{t.subtotalLabel}</span>
                  <span className="font-mono">
                    {formatPrice(activeOrder.subtotal, locale)}
                  </span>
                </div>

                {activeOrder.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-300 font-semibold">
                    <span>
                      {t.promoDiscountLabel}{" "}
                      {activeOrder.couponCode
                        ? `(${activeOrder.couponCode})`
                        : ""}
                      :
                    </span>
                    <span className="font-mono">
                      - {formatPrice(activeOrder.discountAmount, locale)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-emerald-100">
                  <span>{t.deliveryChargeLabel}</span>
                  <span className="font-mono">
                    {formatPrice(activeOrder.deliveryCharge, locale)}
                  </span>
                </div>

                {activeOrder.weightAdjustmentAmount !== undefined &&
                  activeOrder.weightAdjustmentAmount !== 0 && (
                    <div className="flex justify-between text-amber-300 font-semibold">
                      <span>{t.scaleAdjustmentLabel}</span>
                      <span className="font-mono">
                        {formatPrice(activeOrder.weightAdjustmentAmount, locale, {
                          signed: true,
                        })}
                      </span>
                    </div>
                  )}

                <div className="flex justify-between text-sm font-bold text-white pt-2 border-t border-emerald-800">
                  <span>{t.totalPayableLabel}</span>
                  <span className="font-mono font-black">
                    {formatPrice(activeOrder.totalAmount, locale)}
                  </span>
                </div>

                <div className="flex justify-between text-emerald-300 font-bold">
                  <span>
                    {t.advancePaidLabel} (
                    {paymentMethods[activeOrder.paymentMethod] ??
                      activeOrder.paymentMethod.toUpperCase()}
                    ):
                  </span>
                  <span className="font-mono">
                    - {formatPrice(activeOrder.advancePaid, locale)}
                  </span>
                </div>

                <div className="flex justify-between text-base font-black text-amber-300 pt-2 border-t border-emerald-800">
                  <span>{t.dueOnDeliveryLabel}</span>
                  <span className="font-mono">
                    {formatPrice(activeOrder.dueAmount, locale)}
                  </span>
                </div>
              </div>

              {activeOrder.transactionId && (
                <p className="text-[11px] font-mono text-emerald-300/80 pt-1 border-t border-emerald-800/60">
                  {t.verifiedTrxLabel} {activeOrder.transactionId}
                </p>
              )}

              {activeOrder.manualPayTrxId && (
                <div className="text-[11px] font-mono text-emerald-200/95 pt-1.5 border-t border-emerald-800/60 flex items-center justify-between">
                  <span>
                    {t.qrTrxLabel} ({activeOrder.manualPayChannel || "MFS"}):
                  </span>
                  <span className="font-bold tracking-wider">
                    {activeOrder.manualPayTrxId}
                  </span>
                </div>
              )}

              {activeOrder.manualPayRejectReason && (
                <div className="p-3 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{t.paymentNoticeTitle}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-100">
                    {activeOrder.manualPayRejectReason}
                  </p>
                  <p className="text-[10px] text-amber-200/80 pt-1">
                    {t.paymentNoticeContactPrefix}{" "}
                    <a
                      href={`tel:${supportPhoneRaw}`}
                      className="underline font-bold text-amber-300"
                    >
                      {supportPhoneDisplay}
                    </a>
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-emerald-800/60">
                <button
                  type="button"
                  onClick={() => setIsReceiptModalOpen(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-emerald-400/30 text-emerald-100 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5 text-amber-300" />
                  <span>{t.downloadDigitalMemoBtn}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Module 5: ITEMIZED ORGANIC CATCH & CUSTOM CUTTING SPECIFICATIONS */}
          <div className="p-6 sm:p-8 rounded-3xl bg-white border border-stone-200/90 shadow-xs space-y-5 no-print">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-xs font-black uppercase tracking-wider text-[#058E63] flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-emerald-700" />
                  {t.itemsBadge}
                </span>
                <h3 className="text-lg font-black text-stone-900">
                  {t.itemsHeading} (
                  {toLocaleDigits(activeOrder.items.length, locale)})
                </h3>
              </div>
              <span className="text-xs font-bold text-stone-500 font-mono">
                {t.batchLabel}
              </span>
            </div>

            <div className="divide-y divide-stone-100 border border-stone-200 rounded-2xl overflow-hidden">
              {activeOrder.items.map((item) => {
                const matchedProduct = products.find(
                  (p) => p.id === item.productId
                );
                const matchedVariant = matchedProduct?.variants.find(
                  (v) => v.id === item.variantId
                );
                const displayTitle = pick(
                  item.productTitle,
                  item.productTitleBn
                );
                const displayVariant = matchedVariant
                  ? pick(matchedVariant.label, matchedVariant.labelBn)
                  : item.variantLabel;
                const displayCutting = item.cuttingPreference
                  ? pickOptionLabel(
                      locale,
                      item.cuttingPreference,
                      matchedProduct?.cuttingOptions,
                      matchedProduct?.cuttingOptionsBn
                    )
                  : "";

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white hover:bg-stone-50/50 transition"
                  >
                    <div className="flex items-start sm:items-center gap-4">
                      {item.productImage && (
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#F4F8F6] p-1 border border-stone-200/80 shrink-0 relative">
                          <img
                            src={item.productImage}
                            alt={displayTitle}
                            className="w-full h-full object-contain rounded-lg"
                          />
                        </div>
                      )}
                      <div>
                        <h4 className="text-sm sm:text-base font-extrabold text-stone-900">
                          {displayTitle}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 text-xs font-medium">
                            {t.packLabel} <strong>{displayVariant}</strong> ×{" "}
                            {toLocaleDigits(item.quantity, locale)}
                          </span>
                          {displayCutting && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-bold">
                              {t.cuttingLabel} {displayCutting}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="text-base font-black text-stone-900 font-mono">
                        {formatPrice(item.lineTotal, locale)}
                      </p>
                      <p className="text-xs text-stone-500 font-mono">
                        {formatPrice(item.unitPrice, locale)} {t.eachSuffix}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Module 5b: POST-DELIVERY QUALITY ASSURANCE & COMPLAINT INTAKE (Phase 2) */}
          <OrderComplaintSection
            order={activeOrder}
            phoneLast4={
              phoneLast4.replace(/\D/g, "").slice(-4) ||
              activeOrder.customerPhone.replace(/\D/g, "").slice(-4)
            }
            onComplaintSubmitted={() => {
              const last4 =
                phoneLast4.replace(/\D/g, "").slice(-4) ||
                activeOrder.customerPhone.replace(/\D/g, "").slice(-4);
              if (last4.length === 4) {
                void performLookup(activeOrder.orderCode, last4);
              }
            }}
          />

          {/* Module 6: HIGH-RES PRINTABLE INVOICE (ONLY VISIBLE ON PRINT) */}
          <PrintableInvoice
            order={activeOrder}
            supportPhone={supportPhoneRaw}
          />
        </div>
      )}

      {/* 7. MODAL: PAY REMAINING DUE ONLINE VIA OFFICIAL BKASH OR NAGAD MERCHANT GATEWAY */}
      {isPayDueModalOpen && activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-xs no-print overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl bg-white border border-stone-200 my-6">
            {(() => {
              const isBkash = selectedDueGateway === "bkash";
              const headerBg = isBkash ? "bg-[#E2136E]" : "bg-[#E35124]";

              return (
                <>
                  <div className={`p-6 text-white ${headerBg}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[11px] uppercase tracking-widest font-black opacity-90 inline-block px-2 py-0.5 rounded bg-white/20 mb-1">
                          {t.payDueModal.badge}
                        </span>
                        <h3 className="text-xl sm:text-2xl font-black">
                          {isBkash
                            ? t.payDueModal.bkashTitle
                            : t.payDueModal.nagadTitle}
                        </h3>
                        <p className="text-xs opacity-90 font-mono mt-1">
                          {t.payDueModal.orderRefPrefix} {activeOrder.orderCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsPayDueModalOpen(false)}
                        className="p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white cursor-pointer transition"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="mt-4 p-3.5 rounded-2xl bg-black/20 backdrop-blur-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] opacity-80 block font-semibold">
                          {t.payDueModal.payableLabel}
                        </span>
                        <strong className="text-2xl font-black font-mono">
                          {formatPrice(activeOrder.dueAmount, locale)}
                        </strong>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-white/20 text-[11px] font-bold">
                        {t.payDueModal.zeroTrustBadge}
                      </span>
                    </div>
                  </div>

                  <div className="p-6 space-y-5 text-xs">
                    {/* Method Selector */}
                    <div>
                      <label className="block font-bold text-stone-700 mb-2">
                        {t.payDueModal.chooseMethodLabel}
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedDueGateway("bkash")}
                          className={`py-3 px-3 rounded-2xl font-bold border-2 transition cursor-pointer flex flex-col items-center gap-1 ${
                            selectedDueGateway === "bkash"
                              ? "border-[#E2136E] bg-pink-50 text-[#E2136E]"
                              : "border-stone-200 text-stone-600 hover:border-stone-300"
                          }`}
                        >
                          <Smartphone className="w-4 h-4" />
                          <span className="text-xs font-black">
                            {paymentMethods.bkash}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedDueGateway("nagad")}
                          className={`py-3 px-3 rounded-2xl font-bold border-2 transition cursor-pointer flex flex-col items-center gap-1 ${
                            selectedDueGateway === "nagad"
                              ? "border-orange-500 bg-orange-50 text-orange-700"
                              : "border-stone-200 text-stone-600 hover:border-stone-300"
                          }`}
                        >
                          <Smartphone className="w-4 h-4" />
                          <span className="text-xs font-black">
                            {paymentMethods.nagad}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2 text-stone-700 leading-relaxed">
                      <p className="font-extrabold text-stone-900 flex items-center gap-1.5">
                        <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
                        {t.payDueModal.secureHeading}
                      </p>
                      <p>
                        {t.payDueModal.secureBodyPrefix}{" "}
                        <strong>
                          {isBkash
                            ? t.payDueModal.bkashGatewayName
                            : t.payDueModal.nagadGatewayName}
                        </strong>
                        . {t.payDueModal.secureBodySuffix}
                      </p>
                    </div>

                    {dueTrxError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                        <span>{dueTrxError}</span>
                      </div>
                    )}

                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsPayDueModalOpen(false)}
                        className="px-4 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold cursor-pointer"
                      >
                        {t.payDueModal.cancelBtn}
                      </button>
                      <button
                        type="button"
                        disabled={payingDue}
                        onClick={
                          isBkash
                            ? handlePayDueWithBkash
                            : handlePayDueWithNagad
                        }
                        className={`flex-1 py-3 px-5 rounded-xl text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition ${
                          isBkash
                            ? "bg-[#E2136E] hover:bg-[#c20f5d]"
                            : "bg-[#E35124] hover:bg-[#c44119]"
                        }`}
                      >
                        {payingDue ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{t.payDueModal.connectingBtn}</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-4 h-4" />
                            <span>
                              {t.payDueModal.payWithPrefix}{" "}
                              {isBkash
                                ? paymentMethods.bkash
                                : paymentMethods.nagad}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* 8. MODAL: OFFICIAL DIGITAL RECEIPT / CASH MEMO */}
      {activeOrder && (
        <OrderReceiptModal
          order={activeOrder}
          settings={settings}
          isOpen={isReceiptModalOpen}
          onClose={() => setIsReceiptModalOpen(false)}
        />
      )}
    </div>
  );
}

function TrackOrderFallback() {
  const { dict } = useI18n();
  return (
    <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-stone-500">
      {dict.tracking.loadingFallback}
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense fallback={<TrackOrderFallback />}>
      <TrackOrderContent />
    </Suspense>
  );
}
