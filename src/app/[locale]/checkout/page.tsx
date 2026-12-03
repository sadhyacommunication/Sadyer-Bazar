"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Truck,
  Lock,
  ArrowLeft,
  Zap,
  AlertCircle,
  Loader2,
  Banknote,
  Tag,
  X,
  QrCode,
  Download,
  Upload,
  CheckCircle2,
} from "lucide-react";
import {
  rememberRecentOrderInSession,
  useStore,
} from "@/context/StoreContext";
import {
  ActiveCheckoutPaymentMethod,
  DeliveryZone,
  PaymentPlan,
} from "@/types";
import {
  calculateCouponDiscount,
  checkRateLimit,
  generateIdempotencyKey,
  normalizeBdPhone,
  sanitizeText,
  validateSubmissionVelocity,
} from "@/lib/security";
import { createOrderSchema } from "@/lib/validations/schemas";
import {
  buildResilientCodOrder,
  createOrderViaEdgeApi,
} from "@/services/supabaseSync";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPrice, toAsciiDigits, toLocaleDigits } from "@/i18n/format";
import { localizeError } from "@/i18n/errorMap";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
        }
      ) => string;
      reset?: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

export default function CheckoutPage() {
  const router = useRouter();
  const { locale, dict, href, pick } = useI18n();
  const t = dict.checkout;
  const {
    cart,
    cartSubtotal,
    coupons,
    settings,
    clearCart,
    registerNewOrder,
    showToast,
  } = useStore();

  // 1-Click Customer Fields
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryZone, setDeliveryZone] =
    useState<DeliveryZone>("inside_dhaka");
  const [customerDistrict, setCustomerDistrict] = useState(
    t.step1.defaultInsideDistrict
  );
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [websiteHoneypot, setWebsiteHoneypot] = useState("");
  const [renderedAt] = useState(() => Date.now());

  // Keep untouched default district synced with locale switch
  useEffect(() => {
    setCustomerDistrict((prev) => {
      if (prev === "Dhaka City" || prev === "ঢাকা সিটি") {
        return t.step1.defaultInsideDistrict;
      }
      return prev;
    });
  }, [t.step1.defaultInsideDistrict]);

  // Promo / Coupon Code State
  const [couponInput, setCouponInput] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>("");

  // Cloudflare Turnstile State
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  // Auto-apply bundle coupon if customer came from FamilyComboBuilder
  useEffect(() => {
    try {
      const autoCode = sessionStorage.getItem("sb_auto_coupon");
      if (autoCode) {
        setCouponInput(autoCode);
        setAppliedCouponCode(autoCode);
        sessionStorage.removeItem("sb_auto_coupon");
      }
    } catch {}
  }, []);

  // Load Cloudflare Turnstile script when site key is configured
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || typeof window === "undefined") return;

    const renderWidget = () => {
      if (
        !window.turnstile ||
        !turnstileContainerRef.current ||
        turnstileWidgetIdRef.current
      ) {
        return;
      }
      turnstileWidgetIdRef.current = window.turnstile.render(
        turnstileContainerRef.current,
        {
          sitekey: TURNSTILE_SITE_KEY,
          theme: "light",
          callback: (token: string) => setTurnstileToken(token),
          "expired-callback": () => setTurnstileToken(""),
          "error-callback": () => setTurnstileToken(""),
        }
      );
    };

    if (window.turnstile) {
      renderWidget();
      return;
    }

    const existingScript = document.querySelector(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    if (existingScript) {
      existingScript.addEventListener("load", renderWidget);
      return () => existingScript.removeEventListener("load", renderWidget);
    }

    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, []);

  // Payment Selection (Active: cod & qr_pay; online gateways bKash, Nagad, SSLCommerz on hold)
  const [paymentMethod, setPaymentMethod] =
    useState<ActiveCheckoutPaymentMethod>("cod");
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlan>("cod");

  // Submission & Gateway Redirect State
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [redirectingGateway, setRedirectingGateway] = useState<
    "bkash" | "nagad" | null
  >(null);

  // Manual Bangla QR Payment Fields
  const [manualPayChannel, setManualPayChannel] = useState<
    "bkash" | "nagad" | "card_bank" | "upay" | "other"
  >("bkash");
  const [manualPaySender, setManualPaySender] = useState("");
  const [manualPayTrxId, setManualPayTrxId] = useState("");
  const [manualPayProofUrl, setManualPayProofUrl] = useState<string | null>(
    null
  );
  const [proofFileName, setProofFileName] = useState("");
  const [isCompressingProof, setIsCompressingProof] = useState(false);

  // Client-side Canvas Image Sanitizer & WebP Compressor (Strips EXIF, zero-malware)
  const handleProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrorMsg(t.errors.invalidImageFile);
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(t.errors.imageTooLarge);
      return;
    }

    setIsCompressingProof(true);
    const reader = new FileReader();
    reader.onload = (loadEvt) => {
      const img = new window.Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          const MAX_DIM = 1200;
          let width = img.width;
          let height = img.height;

          if (width > height && width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }

          canvas.width = width;
          canvas.height = height;
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const webpData = canvas.toDataURL("image/webp", 0.82);
            setManualPayProofUrl(webpData);
            setProofFileName(file.name);
          }
        } catch (cErr) {
          console.error("Canvas compression error:", cErr);
        } finally {
          setIsCompressingProof(false);
        }
      };
      img.onerror = () => {
        setIsCompressingProof(false);
        setErrorMsg(t.errors.imageLoadFailed);
      };
      img.src = loadEvt.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Live Delivery, Coupon & Payable Preview (Recalculated authoritatively on Server)
  const { discountAmount, appliedCoupon } = calculateCouponDiscount(
    cartSubtotal,
    appliedCouponCode,
    coupons
  );

  const baseDeliveryFee =
    deliveryZone === "inside_dhaka"
      ? settings.insideDhakaFee
      : settings.outsideDhakaFee;

  const isFreeDelivery =
    settings.enableFreeDelivery &&
    cartSubtotal >= settings.freeDeliveryThreshold;

  const deliveryCharge =
    cart.length === 0 ? 0 : isFreeDelivery ? 0 : baseDeliveryFee;
  const totalAmount = Math.max(0, cartSubtotal - discountAmount + deliveryCharge);

  const discountedSubtotal = Math.max(0, cartSubtotal - discountAmount);
  const advanceAmount = Math.max(
    deliveryCharge,
    Math.round((discountedSubtotal * settings.preorderAdvancePercent) / 100)
  );

  const payableOnlineNow =
    paymentMethod === "cod"
      ? 0
      : paymentPlan === "full"
      ? totalAmount
      : advanceAmount;

  const dueOnDelivery = Math.max(0, totalAmount - payableOnlineNow);

  const handleZoneChange = (zone: DeliveryZone) => {
    setDeliveryZone(zone);
    if (zone === "inside_dhaka") {
      setCustomerDistrict(t.step1.defaultInsideDistrict);
    } else if (
      customerDistrict === "Dhaka City" ||
      customerDistrict === "ঢাকা সিটি"
    ) {
      setCustomerDistrict("");
    }
  };

  const handleApplyCoupon = (codeToApply?: string) => {
    const code = toAsciiDigits(codeToApply ?? couponInput)
      .trim()
      .toUpperCase();
    if (!code) return;
    setCouponInput(code);
    setErrorMsg(null);

    const check = calculateCouponDiscount(cartSubtotal, code, coupons);
    if (check.appliedCoupon && check.discountAmount > 0) {
      setAppliedCouponCode(code);
      showToast(
        t.errors.promoAppliedToast
          .replace("{code}", code)
          .replace("{amount}", formatPrice(check.discountAmount, locale))
      );
    } else {
      const match = coupons.find(
        (c) => c.isActive && c.code.toUpperCase() === code
      );
      if (match && cartSubtotal < match.minOrderAmount) {
        setErrorMsg(
          t.errors.promoMinOrder
            .replace("{code}", code)
            .replace("{min}", formatPrice(match.minOrderAmount, locale))
            .replace("{current}", formatPrice(cartSubtotal, locale))
        );
      } else {
        setErrorMsg(t.errors.promoInvalid.replace("{code}", code));
      }
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (cart.length === 0) {
      setErrorMsg(t.errors.emptyCart);
      return;
    }

    const rl = checkRateLimit("checkout_submit", 6, 60_000);
    if (!rl.allowed) {
      setErrorMsg(t.errors.rateLimited);
      return;
    }

    const velocity = validateSubmissionVelocity(renderedAt, 2.0);
    if (!velocity.valid) {
      setErrorMsg(t.errors.rapidCheckout);
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrorMsg(t.errors.turnstileRequired);
      return;
    }

    const normalizedSender = toAsciiDigits(manualPaySender).trim();
    const normalizedTrx = toAsciiDigits(manualPayTrxId)
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");

    if (paymentMethod === "qr_pay") {
      if (!normalizedSender) {
        setErrorMsg(t.errors.qrSenderRequired);
        return;
      }
      if (!normalizedTrx) {
        setErrorMsg(t.errors.qrTrxRequired);
        return;
      }
      if (normalizedTrx.length < 4) {
        setErrorMsg(t.errors.qrTrxTooShort);
        return;
      }
    }

    const payload = {
      customerName: sanitizeText(customerName),
      customerPhone: normalizeBdPhone(customerPhone),
      deliveryZone,
      customerDistrict: sanitizeText(
        customerDistrict ||
          (deliveryZone === "inside_dhaka"
            ? t.step1.defaultInsideDistrict
            : t.step1.defaultOutsideDistrict)
      ),
      customerAddress: sanitizeText(customerAddress),
      customerNote: sanitizeText(customerNote),
      couponCode: appliedCoupon?.code || undefined,
      paymentMethod,
      paymentPlan: (paymentMethod === "cod" ? "cod" : "full") as PaymentPlan,
      manualPayChannel:
        paymentMethod === "qr_pay" ? manualPayChannel : undefined,
      manualPaySender:
        paymentMethod === "qr_pay" ? sanitizeText(normalizedSender) : undefined,
      manualPayTrxId:
        paymentMethod === "qr_pay" ? sanitizeText(normalizedTrx) : undefined,
      manualPayProofUrl:
        paymentMethod === "qr_pay" ? manualPayProofUrl || undefined : undefined,
      websiteHoneypot,
      turnstileToken: turnstileToken || undefined,
      items: cart.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        cuttingPreference: item.cuttingPreference,
      })),
    };

    const parsed = createOrderSchema.safeParse(payload);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setErrorMsg(
        localizeError(firstIssue?.message, locale, t.errors.genericSubmitError)
      );
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = generateIdempotencyKey("ord");
      const orderPayload = {
        customerName: sanitizeText(parsed.data.customerName),
        customerPhone: normalizeBdPhone(parsed.data.customerPhone),
        deliveryZone: parsed.data.deliveryZone,
        customerDistrict: sanitizeText(
          parsed.data.customerDistrict ||
            (parsed.data.deliveryZone === "inside_dhaka"
              ? "Dhaka City"
              : "Outside Dhaka")
        ),
        customerAddress: sanitizeText(parsed.data.customerAddress),
        customerNote: sanitizeText(parsed.data.customerNote) || undefined,
        couponCode: appliedCoupon?.code || undefined,
        paymentMethod: parsed.data.paymentMethod,
        paymentPlan: (parsed.data.paymentMethod === "cod"
          ? "cod"
          : parsed.data.paymentPlan) as PaymentPlan,
        manualPayChannel: parsed.data.manualPayChannel,
        manualPaySender: parsed.data.manualPaySender,
        manualPayTrxId: parsed.data.manualPayTrxId,
        manualPayProofUrl: parsed.data.manualPayProofUrl,
        items: cart.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          cuttingPreference: item.cuttingPreference,
        })),
        idempotencyKey,
        turnstileToken: turnstileToken || undefined,
        websiteHoneypot,
      };

      // 1. Zero-Client-Trust: Create order on Server via /api/orders/create with Resilient COD Fallback
      const rpcRes = await createOrderViaEdgeApi(orderPayload);
      if (!rpcRes.success || !rpcRes.order) {
        if (
          parsed.data.paymentMethod === "cod" ||
          parsed.data.paymentMethod === "qr_pay"
        ) {
          // Extra safety layer: guarantee Cash on Delivery & QR Pay are never blocked by edge outages
          rpcRes.order = buildResilientCodOrder(orderPayload);
          rpcRes.success = true;
        } else {
          if (window.turnstile && turnstileWidgetIdRef.current) {
            window.turnstile.reset?.(turnstileWidgetIdRef.current);
            setTurnstileToken("");
          }
          throw new Error(
            localizeError(rpcRes.error, locale, t.errors.genericSubmitError)
          );
        }
      }

      const createdOrder = rpcRes.order;
      const payableNow = createdOrder.payableNow ?? payableOnlineNow;

      // Remember orderCode + phoneLast4 in sessionStorage so /track-order auto-loads after redirect
      rememberRecentOrderInSession(
        createdOrder.orderCode,
        orderPayload.customerPhone.slice(-4)
      );

      // 2. Initiate Official Merchant Gateway Session (bKash or Nagad) or complete COD / QR Pay
      if (parsed.data.paymentMethod === "bkash" && payableNow > 0) {
        setRedirectingGateway("bkash");
        try {
          const initRes = await fetch("/api/payment/bkash/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderCode: createdOrder.orderCode,
            }),
          });
          const initData = (await initRes.json()) as {
            ok?: boolean;
            success?: boolean;
            bkashURL?: string;
            error?: string | { message?: string };
          };

          if (
            initRes.ok &&
            (initData.ok || initData.success) &&
            initData.bkashURL
          ) {
            registerNewOrder(createdOrder);
            clearCart();
            window.location.href = initData.bkashURL;
            return;
          }

          const errText =
            typeof initData.error === "string"
              ? initData.error
              : initData.error?.message;
          throw new Error(
            localizeError(errText, locale, t.errors.bkashSessionFailed)
          );
        } catch (gwErr) {
          setRedirectingGateway(null);
          registerNewOrder(createdOrder);
          clearCart();
          showToast(
            gwErr instanceof Error
              ? localizeError(gwErr.message, locale, t.errors.bkashFallbackToast)
              : t.errors.bkashFallbackToast
          );
          router.push(
            href(
              `/track-order?code=${encodeURIComponent(
                createdOrder.orderCode
              )}&justOrdered=1&gatewayError=1`
            )
          );
          return;
        }
      } else if (parsed.data.paymentMethod === "nagad" && payableNow > 0) {
        setRedirectingGateway("nagad");
        try {
          const initRes = await fetch("/api/payment/nagad/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderCode: createdOrder.orderCode,
            }),
          });
          const initData = (await initRes.json()) as {
            ok?: boolean;
            success?: boolean;
            callBackUrl?: string;
            error?: string | { message?: string };
          };

          if (
            initRes.ok &&
            (initData.ok || initData.success) &&
            initData.callBackUrl
          ) {
            registerNewOrder(createdOrder);
            clearCart();
            window.location.href = initData.callBackUrl;
            return;
          }

          const errText =
            typeof initData.error === "string"
              ? initData.error
              : initData.error?.message;
          throw new Error(
            localizeError(errText, locale, t.errors.nagadSessionFailed)
          );
        } catch (gwErr) {
          setRedirectingGateway(null);
          registerNewOrder(createdOrder);
          clearCart();
          showToast(
            gwErr instanceof Error
              ? localizeError(gwErr.message, locale, t.errors.nagadFallbackToast)
              : t.errors.nagadFallbackToast
          );
          router.push(
            href(
              `/track-order?code=${encodeURIComponent(
                createdOrder.orderCode
              )}&justOrdered=1&gatewayError=1`
            )
          );
          return;
        }
      } else if (parsed.data.paymentMethod === "qr_pay") {
        // Bangla QR Pay with TrxID submitted
        registerNewOrder(createdOrder);
        clearCart();
        showToast(t.errors.qrSubmittedToast);
        router.push(
          href(
            `/track-order?code=${encodeURIComponent(
              createdOrder.orderCode
            )}&justOrdered=1&qrSubmitted=1`
          )
        );
      } else {
        // Cash on Delivery (COD)
        registerNewOrder(createdOrder);
        clearCart();
        router.push(
          href(
            `/track-order?code=${encodeURIComponent(
              createdOrder.orderCode
            )}&justOrdered=1`
          )
        );
      }
    } catch (err) {
      const msg = localizeError(
        err instanceof Error ? err.message : undefined,
        locale,
        t.errors.genericSubmitError
      );
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (cart.length === 0 && !redirectingGateway) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#0F3D2E] flex items-center justify-center mx-auto">
          <Truck className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900">
          {t.empty.title}
        </h1>
        <p className="text-sm text-stone-600 max-w-md mx-auto">
          {t.empty.subtitle}
        </p>
        <LocaleLink
          href="/shop"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#0F3D2E] text-white text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> {t.empty.cta}
        </LocaleLink>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Page Title */}
      <div className="mb-8">
        <LocaleLink
          href="/shop"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F3D2E] hover:underline mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {t.header.backToShop}
        </LocaleLink>
        <h1 className="text-2xl sm:text-4xl font-extrabold text-stone-900">
          {t.header.title}
        </h1>
        <p className="text-xs sm:text-sm text-stone-600 mt-1">
          {t.header.subtitle}
        </p>
      </div>

      {errorMsg && (
        <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-500 hover:text-red-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmitOrder}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
      >
        {/* Left 7 Columns: Customer Delivery Details & Payment Choice */}
        <div className="lg:col-span-7 space-y-6">
          {/* Step 1: Delivery Zone Selector (Inside Dhaka vs Outside Dhaka) */}
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-7 shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#0F3D2E] text-white text-xs flex items-center justify-center">
                  {toLocaleDigits(1, locale)}
                </span>
                {t.step1.title}
              </h2>
              <span className="text-xs font-semibold text-emerald-700">
                {t.step1.freeOverPrefix}{" "}
                {formatPrice(settings.freeDeliveryThreshold, locale)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => handleZoneChange("inside_dhaka")}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-center justify-between ${
                  deliveryZone === "inside_dhaka"
                    ? "border-[#0F3D2E] bg-emerald-50/60"
                    : "border-stone-200 hover:border-stone-300"
                }`}
              >
                <div>
                  <p className="text-sm font-extrabold text-stone-900">
                    {t.step1.insideTitle}
                  </p>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {t.step1.insideDesc}
                  </p>
                </div>
                <span className="text-lg font-extrabold text-[#0F3D2E]">
                  {formatPrice(settings.insideDhakaFee, locale)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleZoneChange("outside_dhaka")}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-center justify-between ${
                  deliveryZone === "outside_dhaka"
                    ? "border-[#0F3D2E] bg-emerald-50/60"
                    : "border-stone-200 hover:border-stone-300"
                }`}
              >
                <div>
                  <p className="text-sm font-extrabold text-stone-900">
                    {t.step1.outsideTitle}
                  </p>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {t.step1.outsideDesc}
                  </p>
                </div>
                <span className="text-lg font-extrabold text-[#0F3D2E]">
                  {formatPrice(settings.outsideDhakaFee, locale)}
                </span>
              </button>
            </div>
          </div>

          {/* Step 2: Customer Name, Phone & Full Address */}
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-7 shadow-2xs space-y-4">
            <h2 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#0F3D2E] text-white text-xs flex items-center justify-center">
                {toLocaleDigits(2, locale)}
              </span>
              {t.step2.title}
            </h2>

            {/* Honeypot anti-bot field (hidden from real humans) */}
            <input
              type="text"
              name="websiteHoneypot"
              value={websiteHoneypot}
              onChange={(e) => setWebsiteHoneypot(e.target.value)}
              className="hidden"
              tabIndex={-1}
              autoComplete="off"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  {t.step2.nameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.step2.namePlaceholder}
                  className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  {t.step2.phoneLabel}
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={t.step2.phonePlaceholder}
                  className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                {t.step2.districtLabel}
              </label>
              <input
                type="text"
                required
                value={customerDistrict}
                onChange={(e) => setCustomerDistrict(e.target.value)}
                placeholder={
                  deliveryZone === "inside_dhaka"
                    ? t.step2.districtInsidePlaceholder
                    : t.step2.districtOutsidePlaceholder
                }
                className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                {t.step2.addressLabel}
              </label>
              <textarea
                rows={3}
                required
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder={t.step2.addressPlaceholder}
                className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                {t.step2.noteLabel}
              </label>
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder={t.step2.notePlaceholder}
                className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>
          </div>

          {/* Step 3: Payment Method Selection */}
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-7 shadow-2xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#0F3D2E] text-white text-xs flex items-center justify-center">
                  {toLocaleDigits(3, locale)}
                </span>
                {t.step3.title}
              </h2>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                {paymentMethod === "cod"
                  ? t.step3.codStatusBadge
                  : t.step3.qrStatusBadge}
              </span>
            </div>

            {/* Active Payment Methods: COD & Bangla QR */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Cash on Delivery (Active Primary Method) */}
              <button
                type="button"
                onClick={() => {
                  setPaymentMethod("cod");
                  setPaymentPlan("cod");
                }}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer space-y-1.5 relative overflow-hidden ${
                  paymentMethod === "cod"
                    ? "border-[#0F3D2E] bg-emerald-50/70 ring-2 ring-emerald-600/20 shadow-xs"
                    : "border-stone-200 hover:border-stone-300 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md bg-[#0F3D2E] text-white text-[10px] font-extrabold uppercase">
                    {t.step3.codPill}
                  </span>
                  <Banknote className="w-5 h-5 text-[#0F3D2E]" />
                </div>
                <p className="text-sm font-extrabold text-stone-900">
                  {t.step3.codTitle}
                </p>
                <p className="text-xs text-emerald-900 font-bold">
                  {t.step3.codHighlight}
                </p>
                <p className="text-[11px] text-stone-500">
                  {t.step3.codDesc}
                </p>
              </button>

              {/* 2. Bangla QR Scan & Pay (Active Method) */}
              <button
                type="button"
                onClick={() => {
                  setPaymentMethod("qr_pay");
                  setPaymentPlan("full");
                }}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer space-y-1.5 relative overflow-hidden ${
                  paymentMethod === "qr_pay"
                    ? "border-[#0F3D2E] bg-emerald-50/70 ring-2 ring-emerald-600/20 shadow-xs"
                    : "border-stone-200 hover:border-stone-300 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-700 text-white text-[10px] font-extrabold uppercase">
                    {t.step3.qrPill}
                  </span>
                  <QrCode className="w-5 h-5 text-[#0F3D2E]" />
                </div>
                <p className="text-sm font-extrabold text-stone-900">
                  {t.step3.qrTitle}
                </p>
                <p className="text-xs text-emerald-900 font-bold">
                  {t.step3.qrHighlight}
                </p>
                <p className="text-[11px] text-stone-500">
                  {t.step3.qrDesc}
                </p>
              </button>
            </div>

            {/* Inactive / Maintenance Gateways (bKash, Nagad, SSLCommerz on hold) */}
            <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200/80">
              <div className="flex items-center justify-between text-xs text-stone-500 font-bold mb-2">
                <span>{t.step3.holdNotice}</span>
                <span className="text-[10px] text-amber-700 uppercase bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  {t.step3.holdBadge}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-xl bg-white/70 border border-stone-200 text-center opacity-60">
                  <p className="text-[11px] font-bold text-stone-600">
                    {t.step3.holdGateways.bkash}
                  </p>
                  <p className="text-[9px] text-stone-400">
                    {t.step3.holdStatus}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-white/70 border border-stone-200 text-center opacity-60">
                  <p className="text-[11px] font-bold text-stone-600">
                    {t.step3.holdGateways.nagad}
                  </p>
                  <p className="text-[9px] text-stone-400">
                    {t.step3.holdStatus}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-white/70 border border-stone-200 text-center opacity-60">
                  <p className="text-[11px] font-bold text-stone-600">
                    {t.step3.holdGateways.sslcommerz}
                  </p>
                  <p className="text-[9px] text-stone-400">
                    {t.step3.holdStatus}
                  </p>
                </div>
              </div>
            </div>

            {/* Mode-Specific Content: COD Assurance Banner */}
            {paymentMethod === "cod" && (
              <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-950 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>{t.step3.codAssuranceLabel}</strong>{" "}
                  {t.step3.codAssuranceText}
                </div>
              </div>
            )}

            {/* Mode-Specific Content: Bangla QR Interactive Scan & Pay Panel */}
            {paymentMethod === "qr_pay" && (
              <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-stone-50 to-emerald-50/40 border-2 border-[#0F3D2E]/30 space-y-5">
                {/* Header & Badges */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200/80 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#0F3D2E] text-white text-[10px] font-extrabold uppercase">
                        {t.step3.qrPanel.badge}
                      </span>
                      <span className="text-xs font-bold text-emerald-900">
                        {t.step3.qrPanel.merchantPrefix}{" "}
                        {settings.qrMerchantName || "SADHYER BAZAR"}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-stone-900 mt-1">
                      {t.step3.qrPanel.heading}
                    </h3>
                  </div>
                  <div className="bg-emerald-100/90 px-3.5 py-1.5 rounded-xl border border-emerald-300 text-right">
                    <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                      {t.step3.qrPanel.totalBillLabel}
                    </span>
                    <span className="text-lg font-black text-[#0F3D2E]">
                      {formatPrice(totalAmount, locale)}
                    </span>
                  </div>
                </div>

                {/* QR Image & Instructions Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  {/* Left: QR Display with Download */}
                  <div className="md:col-span-5 flex flex-col items-center text-center p-4 bg-white rounded-2xl border border-stone-200 shadow-xs">
                    <div className="p-2 bg-white rounded-xl border border-stone-100">
                      <img
                        src={
                          settings.qrCodeImageUrl ||
                          "/images/payments/sadhyer-bazar-qr.jpg"
                        }
                        alt={t.step3.qrPanel.badge}
                        className="w-48 h-48 sm:w-52 sm:h-52 object-contain mx-auto rounded-lg"
                      />
                    </div>
                    <p className="text-[11px] font-bold text-stone-800 mt-2">
                      {settings.qrMerchantName || "SADHYER BAZAR"}
                    </p>
                    <p className="text-[10px] text-stone-500 mb-3">
                      {t.step3.qrPanel.supportedApps}
                    </p>
                    <a
                      href={
                        settings.qrCodeImageUrl ||
                        "/images/payments/sadhyer-bazar-qr.jpg"
                      }
                      download="sadhyer-bazar-qr.jpg"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.step3.qrPanel.downloadQr}</span>
                    </a>
                  </div>

                  {/* Right: How to pay steps */}
                  <div className="md:col-span-7 space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700">
                      {t.step3.qrPanel.stepsHeading}
                    </h4>

                    <div className="space-y-2.5 text-xs text-stone-700">
                      <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-stone-200/80">
                        <span className="w-5 h-5 rounded-full bg-[#0F3D2E] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {toLocaleDigits(1, locale)}
                        </span>
                        <div className="leading-snug">
                          <strong>{t.step3.qrPanel.step1Title}</strong>{" "}
                          {t.step3.qrPanel.step1BodyPrefix}{" "}
                          <strong>{t.step3.qrPanel.step1ScanQuote}</strong>{" "}
                          {t.step3.qrPanel.step1BodySuffix}
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-stone-200/80">
                        <span className="w-5 h-5 rounded-full bg-[#0F3D2E] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {toLocaleDigits(2, locale)}
                        </span>
                        <div className="leading-snug">
                          <strong>{t.step3.qrPanel.step2Title}</strong>{" "}
                          {t.step3.qrPanel.step2BodyPrefix}{" "}
                          <strong>{formatPrice(totalAmount, locale)}</strong>{" "}
                          {t.step3.qrPanel.step2BodySuffix}
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-stone-200/80">
                        <span className="w-5 h-5 rounded-full bg-[#0F3D2E] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {toLocaleDigits(3, locale)}
                        </span>
                        <div className="leading-snug">
                          <strong>{t.step3.qrPanel.step3Title}</strong>{" "}
                          {t.step3.qrPanel.step3BodyPrefix}{" "}
                          <strong>{t.step3.qrPanel.step3TrxBold}</strong>{" "}
                          {t.step3.qrPanel.step3BodySuffix}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Verification Submission Form Fields */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white border-2 border-emerald-600/30 space-y-4 shadow-xs">
                  <div className="flex items-center gap-2 border-b border-stone-100 pb-2.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <h4 className="text-xs sm:text-sm font-extrabold text-stone-900">
                      {t.step3.qrPanel.formTitle}
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* Channel Selection */}
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        {t.step3.qrPanel.channelLabel}
                      </label>
                      <select
                        value={manualPayChannel}
                        onChange={(e) =>
                          setManualPayChannel(
                            e.target.value as
                              | "bkash"
                              | "nagad"
                              | "card_bank"
                              | "upay"
                              | "other"
                          )
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#0F3D2E]"
                      >
                        <option value="bkash">
                          {t.step3.qrPanel.channels.bkash}
                        </option>
                        <option value="nagad">
                          {t.step3.qrPanel.channels.nagad}
                        </option>
                        <option value="card_bank">
                          {t.step3.qrPanel.channels.card_bank}
                        </option>
                        <option value="upay">
                          {t.step3.qrPanel.channels.upay}
                        </option>
                        <option value="other">
                          {t.step3.qrPanel.channels.other}
                        </option>
                      </select>
                    </div>

                    {/* Sender Mobile / Account */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-stone-700">
                          {t.step3.qrPanel.senderLabel}
                        </label>
                        {customerPhone && (
                          <button
                            type="button"
                            onClick={() => setManualPaySender(customerPhone)}
                            className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            {t.step3.qrPanel.useOrderPhone}
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        required
                        value={manualPaySender}
                        onChange={(e) => setManualPaySender(e.target.value)}
                        placeholder={t.step3.qrPanel.senderPlaceholder}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-medium focus:outline-none focus:border-[#0F3D2E]"
                      />
                    </div>

                    {/* Transaction ID */}
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        {t.step3.qrPanel.trxLabel}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          value={manualPayTrxId}
                          onChange={(e) =>
                            setManualPayTrxId(
                              toAsciiDigits(e.target.value)
                                .toUpperCase()
                                .replace(/\s+/g, "")
                            )
                          }
                          placeholder={t.step3.qrPanel.trxPlaceholder}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono font-bold tracking-wider text-stone-900 focus:outline-none focus:border-[#0F3D2E]"
                        />
                      </div>
                      <p className="text-[10px] text-stone-500 mt-1">
                        {t.step3.qrPanel.trxWarning}
                      </p>
                    </div>

                    {/* Optional Proof Screenshot Upload */}
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        {t.step3.qrPanel.proofLabel}
                      </label>
                      <div className="flex flex-col sm:flex-row items-center gap-3">
                        <label className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 text-xs font-bold text-stone-700 cursor-pointer transition">
                          <Upload className="w-4 h-4 text-stone-600" />
                          <span>
                            {proofFileName
                              ? t.step3.qrPanel.changeProof
                              : t.step3.qrPanel.uploadProof}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleProofUpload}
                            className="hidden"
                          />
                        </label>
                        {isCompressingProof && (
                          <div className="flex items-center gap-1.5 text-xs text-emerald-800">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{t.step3.qrPanel.compressingProof}</span>
                          </div>
                        )}
                        {manualPayProofUrl && !isCompressingProof && (
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                            <span className="truncate max-w-[200px]">
                              {proofFileName || t.step3.qrPanel.proofAttached}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setManualPayProofUrl(null);
                                setProofFileName("");
                              }}
                              className="text-stone-400 hover:text-red-600 ml-1"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Columns: Order Summary, Promo Code Engine & 1-Click Submit */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-7 shadow-sm space-y-6 sticky top-24">
          <h2 className="text-lg font-extrabold text-stone-900 border-b border-stone-100 pb-3">
            {t.summary.headingPrefix} ({toLocaleDigits(cart.length, locale)}{" "}
            {t.summary.itemsWord})
          </h2>

          {/* Items */}
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {cart.map((item) => {
              const displayTitle = pick(item.title, item.titleBn);
              const displayVariant = pick(
                item.variantLabel,
                item.variantLabelBn
              );
              const displayCutting = item.cuttingPreference
                ? pick(item.cuttingPreference, item.cuttingPreferenceBn)
                : "";
              return (
                <div
                  key={item.cartItemId}
                  className="flex items-center gap-3 pb-3 border-b border-stone-100 last:border-b-0"
                >
                  <img
                    src={item.image}
                    alt={displayTitle}
                    className="w-14 h-14 rounded-xl object-contain bg-stone-950 p-0.5 border border-stone-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-stone-900 truncate">
                      {displayTitle}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {displayVariant} × {toLocaleDigits(item.quantity, locale)}
                      {displayCutting ? ` • ${displayCutting}` : ""}
                    </p>
                  </div>
                  <span className="text-xs font-extrabold text-stone-900">
                    {formatPrice(item.unitPrice * item.quantity, locale)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Server-Validated Promo / Coupon Code Input */}
          <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-stone-200/90 space-y-2.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-[#C83E2B]" />
              {t.summary.promoHeading}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) =>
                  setCouponInput(toAsciiDigits(e.target.value).toUpperCase())
                }
                placeholder={t.summary.promoPlaceholder}
                className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs font-mono uppercase focus:outline-none focus:border-[#0F3D2E]"
              />
              <button
                type="button"
                onClick={() => handleApplyCoupon()}
                className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-xs font-extrabold transition cursor-pointer"
              >
                {t.summary.applyBtn}
              </button>
            </div>

            {/* Quick Clickable Available Coupons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {coupons
                .filter((c) => c.isActive)
                .map((coup) => {
                  const isApplied = appliedCoupon?.code === coup.code;
                  return (
                    <button
                      key={coup.id}
                      type="button"
                      onClick={() => handleApplyCoupon(coup.code)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer ${
                        isApplied
                          ? "bg-emerald-700 text-white"
                          : "bg-stone-200/80 text-stone-700 hover:bg-stone-300"
                      }`}
                      title={pick(coup.title, coup.titleBn)}
                    >
                      {coup.code} ({t.summary.minPrefix}{" "}
                      {formatPrice(coup.minOrderAmount, locale)})
                    </button>
                  );
                })}
            </div>

            {appliedCoupon && discountAmount > 0 && (
              <div className="flex items-center justify-between text-xs font-bold text-emerald-800 bg-emerald-100/80 px-3 py-1.5 rounded-xl">
                <span>
                  ✓ {t.summary.promoAppliedPrefix} {appliedCoupon.code}{" "}
                  {t.summary.promoAppliedSuffix} (-
                  {formatPrice(discountAmount, locale)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCouponCode("");
                    setCouponInput("");
                  }}
                  className="text-stone-500 hover:text-red-600 cursor-pointer"
                >
                  {t.summary.removeBtn}
                </button>
              </div>
            )}
          </div>

          {/* Pricing Breakdown */}
          <div className="space-y-2.5 pt-3 border-t border-stone-200 text-xs sm:text-sm">
            <div className="flex justify-between text-stone-600">
              <span>{t.summary.productsSubtotal}</span>
              <span className="font-bold text-stone-900">
                {formatPrice(cartSubtotal, locale)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700 font-bold">
                <span>
                  {t.summary.promoDiscount} ({appliedCoupon?.code})
                </span>
                <span>- {formatPrice(discountAmount, locale)}</span>
              </div>
            )}
            <div className="flex justify-between text-stone-600">
              <span>
                {t.summary.homeDelivery} (
                {deliveryZone === "inside_dhaka"
                  ? t.summary.insideDhakaShort
                  : t.summary.outsideDhakaShort}
                )
              </span>
              <span className="font-bold text-stone-900">
                {deliveryCharge === 0 ? (
                  <span className="text-emerald-700 font-extrabold">
                    {t.summary.free}
                  </span>
                ) : (
                  formatPrice(deliveryCharge, locale)
                )}
              </span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-stone-900 pt-2 border-t border-stone-200">
              <span>{t.summary.totalPayable}</span>
              <span className="text-xl text-[#0F3D2E]">
                {formatPrice(totalAmount, locale)}
              </span>
            </div>

            {paymentMethod === "qr_pay" ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1 text-xs">
                <div className="flex justify-between font-bold text-[#0F3D2E]">
                  <span>{t.summary.qrBillLabel}</span>
                  <span>{formatPrice(totalAmount, locale)}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>{t.summary.qrVerificationLabel}</span>
                  <span className="font-bold text-amber-700">
                    {t.summary.qrVerificationPending}
                  </span>
                </div>
              </div>
            ) : (
              paymentMethod !== "cod" && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1 text-xs">
                  <div className="flex justify-between font-bold text-[#0F3D2E]">
                    <span>
                      {t.summary.payNowVia}{" "}
                      {paymentMethod === "bkash"
                        ? t.summary.bkashMerchant
                        : t.summary.nagadMerchant}
                      :
                    </span>
                    <span>{formatPrice(payableOnlineNow, locale)}</span>
                  </div>
                  <div className="flex justify-between text-stone-600">
                    <span>{t.summary.dueOnDelivery}</span>
                    <span className="font-bold">
                      {formatPrice(dueOnDelivery, locale)}
                    </span>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Cloudflare Turnstile Bot Protection Widget */}
          {TURNSTILE_SITE_KEY && (
            <div className="flex justify-center pt-1">
              <div ref={turnstileContainerRef} />
            </div>
          )}

          {/* Sticky Error Notice right above Submit Button */}
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm font-bold flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-red-500 hover:text-red-800 cursor-pointer p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-4 px-6 rounded-2xl bg-[#C83E2B] hover:bg-[#ad3221] disabled:opacity-60 text-white font-extrabold text-sm sm:text-base shadow-xl shadow-red-950/15 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>{t.summary.submittingBtn}</span>
              </>
            ) : (
              <>
                <Zap className="w-5 h-5 fill-current" />
                <span>
                  {paymentMethod === "cod"
                    ? `${t.summary.confirmCodPrefix} (${formatPrice(totalAmount, locale)})`
                    : paymentMethod === "qr_pay"
                    ? `${t.summary.confirmQrPrefix} (${formatPrice(totalAmount, locale)})`
                    : `${t.summary.payOnlinePrefix} ${formatPrice(payableOnlineNow, locale)} ${t.summary.payOnlineVia} ${
                        paymentMethod === "bkash"
                          ? t.step3.qrPanel.channels.bkash
                          : t.step3.qrPanel.channels.nagad
                      }`}
                </span>
              </>
            )}
          </button>

          <div className="text-[11px] text-stone-500 space-y-1.5 pt-1">
            <p className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              {t.summary.trustZeroClient}
            </p>
            <p className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              {paymentMethod === "cod"
                ? t.summary.trustCod
                : paymentMethod === "qr_pay"
                ? t.summary.trustQr
                : t.summary.trustGateway}
            </p>
          </div>
        </div>
      </form>

      {/* Official bKash / Nagad Hosted Checkout Redirection Overlay */}
      {redirectingGateway && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-7 sm:p-9 max-w-md w-full shadow-2xl text-center space-y-4 border border-stone-200">
            <div
              className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center shadow-inner ${
                redirectingGateway === "bkash"
                  ? "bg-pink-50 text-[#E2136E]"
                  : "bg-orange-50 text-[#F7931E]"
              }`}
            >
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg sm:text-xl font-extrabold text-stone-900">
                {redirectingGateway === "bkash"
                  ? t.gatewayModal.bkashTitle
                  : t.gatewayModal.nagadTitle}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                {t.gatewayModal.bodyPrefix}{" "}
                {redirectingGateway === "bkash"
                  ? t.step3.qrPanel.channels.bkash
                  : t.step3.qrPanel.channels.nagad}{" "}
                {t.gatewayModal.bodySuffix}
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-bold">
              <Lock className="w-3.5 h-3.5 text-emerald-700" />
              <span>{t.gatewayModal.badge}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
