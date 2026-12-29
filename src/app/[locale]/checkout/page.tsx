"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Truck,
  Lock,
  ArrowLeft,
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
  Order,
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
  createOrderViaEdgeApi,
  quoteOrderViaEdgeApi,
  uploadQrPaymentProofViaEdgeApi,
} from "@/services/supabaseSync";
import TurnstileWidget from "@/components/security/TurnstileWidget";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { formatPrice, toAsciiDigits, toLocaleDigits } from "@/i18n/format";
import { localizeError } from "@/i18n/errorMap";

const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

interface LiveServerQuote {
  subtotal: number;
  deliveryCharge: number;
  discountAmount: number;
  couponCode?: string;
  totalAmount: number;
  payableNow: number;
  dueAfterPayable: number;
  hasPreorder: boolean;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { locale, isBn, dict, href, pick } = useI18n();
  const t = dict.checkout;
  const {
    cart,
    cartSubtotal,
    products,
    categories,
    comingSoonOrderMode,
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

  // Promo / Coupon Code & Live Server Quote State
  const [couponInput, setCouponInput] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [serverQuote, setServerQuote] = useState<LiveServerQuote | null>(null);

  // Cloudflare Turnstile State (mounts reliably after cart hydration via TurnstileWidget)
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const [turnstileResetTrigger, setTurnstileResetTrigger] = useState(0);

  // If a Bangla QR order was created on the server but proof submission failed (e.g. duplicate TrxID),
  // reuse the already-created order instead of creating a duplicate order on retry!
  const pendingQrOrderRef = useRef<{
    order: Order & { payableNow: number };
    phoneLast4: string;
  } | null>(null);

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

  // Derive perishable COD restriction & pre-order eligibility from live catalog + categories
  const { cartRequiresAdvancePayment, cartHasPreorder, liveCartSubtotal } =
    useMemo(() => {
      const catById = new Map(categories.map((c) => [c.id, c]));
      const catBySlug = new Map(categories.map((c) => [c.slug, c]));
      let requiresAdvance = false;
      let hasPreorder = false;
      let subtotalSum = 0;

      for (const item of cart) {
        const prod = products.find((p) => p.id === item.productId);
        const liveVar = prod?.variants.find((v) => v.id === item.variantId);
        subtotalSum += (liveVar?.price ?? item.unitPrice) * item.quantity;

        const cat = prod
          ? catById.get(prod.categoryId) || catBySlug.get(prod.categorySlug)
          : undefined;
        if (cat?.requiresAdvancePayment) {
          requiresAdvance = true;
        }
        const isSourcePreorder =
          prod?.ownerType === "source" &&
          prod.availabilityType === "coming_soon" &&
          (Boolean(prod.sourcePreorderEnabled) ||
            comingSoonOrderMode === "preorder");
        if (item.isPreorder || prod?.isPreorder || isSourcePreorder) {
          hasPreorder = true;
        }
      }

      return {
        cartRequiresAdvancePayment: requiresAdvance,
        cartHasPreorder: hasPreorder,
        liveCartSubtotal: subtotalSum > 0 ? subtotalSum : cartSubtotal,
      };
    }, [cart, products, categories, comingSoonOrderMode, cartSubtotal]);

  const codDisabled = !settings.codEnabled || cartRequiresAdvancePayment;

  // Payment Selection (Active: cod & qr_pay; online gateways bKash, Nagad, SSLCommerz on hold)
  const [paymentMethod, setPaymentMethod] =
    useState<ActiveCheckoutPaymentMethod>(() => (codDisabled ? "qr_pay" : "cod"));
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlan>(() =>
    codDisabled ? "full" : "cod"
  );

  // Auto-switch off COD whenever cart contains a perishable advance-payment-required item or COD is disabled
  useEffect(() => {
    if (codDisabled && paymentMethod === "cod") {
      setPaymentMethod("qr_pay");
      setPaymentPlan(cartHasPreorder ? "advance" : "full");
    }
  }, [codDisabled, paymentMethod, cartHasPreorder]);

  // Reset advance plan back to full if cart no longer has pre-order items
  useEffect(() => {
    if (paymentMethod === "qr_pay" && !cartHasPreorder && paymentPlan === "advance") {
      setPaymentPlan("full");
    }
  }, [paymentMethod, cartHasPreorder, paymentPlan]);

  // Submission & Gateway Redirect State
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [redirectingGateway, setRedirectingGateway] = useState<
    "bkash" | "nagad" | null
  >(null);

  // Manual Bangla QR Payment Fields (screenshot uploaded via signed private storage, never base64 in JSON!)
  const [manualPayChannel, setManualPayChannel] = useState<
    "bkash" | "nagad" | "card_bank" | "upay" | "other"
  >("bkash");
  const [manualPaySender, setManualPaySender] = useState("");
  const [manualPayTrxId, setManualPayTrxId] = useState("");
  const [proofBlob, setProofBlob] = useState<Blob | null>(null);
  const [proofMimeType, setProofMimeType] = useState<string>("image/webp");
  const [proofFileName, setProofFileName] = useState("");
  const [isCompressingProof, setIsCompressingProof] = useState(false);

  // Client-side Canvas Image Sanitizer & WebP/JPEG Compressor (Strips EXIF, zero-malware)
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
    setErrorMsg(null);
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const MAX_DIM = 1400;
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
        if (!ctx) {
          setIsCompressingProof(false);
          setErrorMsg(t.errors.imageLoadFailed);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size > 0) {
              setProofBlob(blob);
              setProofMimeType(blob.type === "image/jpeg" ? "image/jpeg" : "image/webp");
              setProofFileName(file.name);
              setIsCompressingProof(false);
            } else {
              // Fallback to JPEG if browser cannot encode WebP
              canvas.toBlob(
                (jpgBlob) => {
                  if (jpgBlob && jpgBlob.size > 0) {
                    setProofBlob(jpgBlob);
                    setProofMimeType("image/jpeg");
                    setProofFileName(file.name);
                  } else {
                    setErrorMsg(t.errors.imageLoadFailed);
                  }
                  setIsCompressingProof(false);
                },
                "image/jpeg",
                0.85
              );
            }
          },
          "image/webp",
          0.82
        );
      } catch (cErr) {
        console.error("Canvas compression error:", cErr);
        setErrorMsg(t.errors.imageLoadFailed);
        setIsCompressingProof(false);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setIsCompressingProof(false);
      setErrorMsg(t.errors.imageLoadFailed);
    };
    img.src = objectUrl;
  };

  // Authoritative Live Server Quote (syncs live prices, DB coupons, delivery fees, & advance %!)
  useEffect(() => {
    if (cart.length === 0) {
      setServerQuote(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await quoteOrderViaEdgeApi({
        items: cart.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          cuttingPreference: item.cuttingPreference,
        })),
        deliveryZone,
        couponCode: appliedCouponCode || undefined,
        paymentMethod,
        paymentPlan: paymentMethod === "cod" ? "cod" : paymentPlan,
      });
      if (!cancelled && res.success && res.quote) {
        setServerQuote(res.quote);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cart, deliveryZone, appliedCouponCode, paymentMethod, paymentPlan]);

  // Live Delivery, Coupon & Payable Preview (Prefers live server quote when ready)
  const localCouponCheck = calculateCouponDiscount(
    liveCartSubtotal,
    appliedCouponCode,
    coupons
  );
  const effectiveSubtotal = serverQuote?.subtotal ?? liveCartSubtotal;
  const discountAmount = serverQuote
    ? serverQuote.discountAmount
    : localCouponCheck.discountAmount;
  const effectiveAppliedCode =
    serverQuote?.couponCode ||
    (appliedCouponCode && discountAmount > 0 ? appliedCouponCode : "") ||
    localCouponCheck.appliedCoupon?.code ||
    "";

  const baseDeliveryFee =
    deliveryZone === "inside_dhaka"
      ? settings.insideDhakaFee
      : settings.outsideDhakaFee;

  const isFreeDelivery =
    settings.enableFreeDelivery &&
    effectiveSubtotal >= settings.freeDeliveryThreshold;

  const deliveryCharge = serverQuote
    ? serverQuote.deliveryCharge
    : cart.length === 0
    ? 0
    : isFreeDelivery
    ? 0
    : baseDeliveryFee;
  const totalAmount = serverQuote
    ? serverQuote.totalAmount
    : Math.max(0, effectiveSubtotal - discountAmount + deliveryCharge);

  const discountedSubtotal = Math.max(0, effectiveSubtotal - discountAmount);
  const advanceAmount = Math.max(
    deliveryCharge,
    Math.round((discountedSubtotal * settings.preorderAdvancePercent) / 100)
  );

  const payableOnlineNow = serverQuote
    ? serverQuote.payableNow
    : paymentMethod === "cod"
    ? 0
    : paymentPlan === "full"
    ? totalAmount
    : advanceAmount;

  const dueOnDelivery = serverQuote
    ? serverQuote.dueAfterPayable
    : Math.max(0, totalAmount - payableOnlineNow);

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

  const handleApplyCoupon = async (codeToApply?: string) => {
    const code = toAsciiDigits(codeToApply ?? couponInput)
      .trim()
      .toUpperCase();
    if (!code) return;
    setCouponInput(code);
    setErrorMsg(null);
    setApplyingCoupon(true);

    try {
      // Validate directly against live database coupons via /api/orders/quote
      const quoteRes = await quoteOrderViaEdgeApi({
        items: cart.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          cuttingPreference: item.cuttingPreference,
        })),
        deliveryZone,
        couponCode: code,
        paymentMethod,
        paymentPlan: paymentMethod === "cod" ? "cod" : paymentPlan,
      });

      if (quoteRes.success && quoteRes.quote && quoteRes.quote.discountAmount > 0) {
        setServerQuote(quoteRes.quote);
        setAppliedCouponCode(quoteRes.quote.couponCode || code);
        showToast(
          t.errors.promoAppliedToast
            .replace("{code}", quoteRes.quote.couponCode || code)
            .replace("{amount}", formatPrice(quoteRes.quote.discountAmount, locale))
        );
        return;
      }

      if (!quoteRes.success && quoteRes.error) {
        setErrorMsg(
          localizeError(
            quoteRes.error,
            locale,
            t.errors.promoInvalid.replace("{code}", code)
          )
        );
        return;
      }

      const match = coupons.find(
        (c) => c.isActive && c.code.toUpperCase() === code
      );
      if (match && effectiveSubtotal < match.minOrderAmount) {
        setErrorMsg(
          t.errors.promoMinOrder
            .replace("{code}", code)
            .replace("{min}", formatPrice(match.minOrderAmount, locale))
            .replace("{current}", formatPrice(effectiveSubtotal, locale))
        );
      } else {
        setErrorMsg(t.errors.promoInvalid.replace("{code}", code));
      }
    } finally {
      setApplyingCoupon(false);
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

    if (paymentMethod === "cod" && codDisabled) {
      setErrorMsg(
        isBn
          ? "পচনশীল পণ্যের জন্য ক্যাশ অন ডেলিভারি প্রযোজ্য নয়। অনুগ্রহ করে বাংলা QR পেমেন্ট নির্বাচন করুন।"
          : "Cash on Delivery is unavailable for perishable items. Please complete payment via Bangla QR."
      );
      setPaymentMethod("qr_pay");
      setPaymentPlan(cartHasPreorder ? "advance" : "full");
      return;
    }

    const effectivePlan: PaymentPlan =
      paymentMethod === "cod"
        ? "cod"
        : cartHasPreorder && paymentPlan === "advance"
        ? "advance"
        : "full";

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
      couponCode: effectiveAppliedCode || undefined,
      paymentMethod,
      paymentPlan: effectivePlan,
      manualPayChannel:
        paymentMethod === "qr_pay" ? manualPayChannel : undefined,
      manualPaySender:
        paymentMethod === "qr_pay" ? sanitizeText(normalizedSender) : undefined,
      manualPayTrxId:
        paymentMethod === "qr_pay" ? sanitizeText(normalizedTrx) : undefined,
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
      const normalizedPhone = normalizeBdPhone(parsed.data.customerPhone);
      const phoneLast4 = normalizedPhone.slice(-4);

      // Reuse already-created QR order if customer is retrying after fixing TrxID/screenshot
      let createdOrder: (Order & { payableNow: number }) | null = null;
      if (
        parsed.data.paymentMethod === "qr_pay" &&
        pendingQrOrderRef.current &&
        pendingQrOrderRef.current.phoneLast4 === phoneLast4
      ) {
        createdOrder = pendingQrOrderRef.current.order;
      } else {
        const idempotencyKey = generateIdempotencyKey("ord");
        const orderPayload = {
          customerName: sanitizeText(parsed.data.customerName),
          customerPhone: normalizedPhone,
          deliveryZone: parsed.data.deliveryZone,
          customerDistrict: sanitizeText(
            parsed.data.customerDistrict ||
              (parsed.data.deliveryZone === "inside_dhaka"
                ? "Dhaka City"
                : "Outside Dhaka")
          ),
          customerAddress: sanitizeText(parsed.data.customerAddress),
          customerNote: sanitizeText(parsed.data.customerNote) || undefined,
          couponCode: effectiveAppliedCode || undefined,
          paymentMethod: parsed.data.paymentMethod,
          paymentPlan: effectivePlan,
          // For QR Pay, always attach TrxID + optional private screenshot via /api/orders/qr-proof
          // so screenshots never inflate JSON payloads past the 32 KB edge limit!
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

        // 1. Zero-Client-Trust: Create authoritative order on Server (NEVER create fake local orders!)
        const rpcRes = await createOrderViaEdgeApi(orderPayload);
        if (!rpcRes.success || !rpcRes.order) {
          setTurnstileToken("");
          setTurnstileResetTrigger((n) => n + 1);
          throw new Error(
            localizeError(rpcRes.error, locale, t.errors.genericSubmitError)
          );
        }
        createdOrder = rpcRes.order;
      }

      const payableNow = createdOrder.payableNow ?? payableOnlineNow;

      // Remember orderCode + phoneLast4 in sessionStorage so /track-order auto-loads after redirect
      rememberRecentOrderInSession(createdOrder.orderCode, phoneLast4);

      // 2. Initiate Official Merchant Gateway Session (bKash or Nagad) or complete COD / QR Pay
      if (parsed.data.paymentMethod === "bkash" && payableNow > 0) {
        setRedirectingGateway("bkash");
        try {
          const initRes = await fetch("/api/payment/bkash/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderCode: createdOrder.orderCode,
              phoneLast4,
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
              phoneLast4,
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
        // Upload compressed screenshot to private Storage (if attached) & submit TrxID via /api/orders/qr-proof
        const proofRes = await uploadQrPaymentProofViaEdgeApi({
          orderCode: createdOrder.orderCode,
          phoneLast4,
          channel: manualPayChannel,
          sender: sanitizeText(normalizedSender),
          trxId: sanitizeText(normalizedTrx),
          proofBlob,
          proofMimeType,
        });

        if (!proofRes.success) {
          pendingQrOrderRef.current = { order: createdOrder, phoneLast4 };
          throw new Error(
            localizeError(proofRes.error, locale, t.errors.genericSubmitError)
          );
        }

        pendingQrOrderRef.current = null;
        registerNewOrder({
          ...createdOrder,
          paymentStatus: "review_pending",
          manualPayChannel,
          manualPaySender: sanitizeText(normalizedSender),
          manualPayTrxId: sanitizeText(normalizedTrx),
          manualPayProofUrl: proofRes.proofPath || undefined,
        });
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
        <div className="w-16 h-16 rounded-full bg-[#ECF8F3] text-[#058E63] flex items-center justify-center mx-auto">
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
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-sm font-bold transition"
        >
          <ArrowLeft className="w-4 h-4" /> {t.empty.cta}
        </LocaleLink>
      </div>
    );
  }

  return (
    <div className="max-w-[1820px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 pb-24 lg:pb-12">
      {/* Page Title */}
      <div className="mb-8">
        <LocaleLink
          href="/shop"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#058E63] hover:underline mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {t.header.backToShop}
        </LocaleLink>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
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
          <div className="bg-white rounded-2xl border border-stone-200/85 p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#058E63] text-white text-xs flex items-center justify-center">
                  {toLocaleDigits(1, locale)}
                </span>
                {t.step1.title}
              </h2>
              <span className="text-xs font-semibold text-[#058E63]">
                {t.step1.freeOverPrefix}{" "}
                {formatPrice(settings.freeDeliveryThreshold, locale)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => handleZoneChange("inside_dhaka")}
                className={`p-4 rounded-xl border-2 text-left transition cursor-pointer flex items-center justify-between ${
                  deliveryZone === "inside_dhaka"
                    ? "border-[#058E63] bg-[#ECF8F3]/60"
                    : "border-stone-200 hover:border-emerald-300"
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
                <span className="text-lg font-extrabold text-[#058E63]">
                  {formatPrice(settings.insideDhakaFee, locale)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleZoneChange("outside_dhaka")}
                className={`p-4 rounded-xl border-2 text-left transition cursor-pointer flex items-center justify-between ${
                  deliveryZone === "outside_dhaka"
                    ? "border-[#058E63] bg-[#ECF8F3]/60"
                    : "border-stone-200 hover:border-emerald-300"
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
                <span className="text-lg font-extrabold text-[#058E63]">
                  {formatPrice(settings.outsideDhakaFee, locale)}
                </span>
              </button>
            </div>
          </div>

          {/* Step 2: Customer Name, Phone & Full Address */}
          <div className="bg-white rounded-2xl border border-stone-200/85 p-6 sm:p-7 space-y-4">
            <h2 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#058E63] text-white text-xs flex items-center justify-center">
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
                  className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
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
                  className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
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
                className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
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
                className="w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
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
                className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
              />
            </div>
          </div>

          {/* Step 3: Payment Method Selection */}
          <div className="bg-white rounded-2xl border border-stone-200/85 p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#058E63] text-white text-xs flex items-center justify-center">
                  {toLocaleDigits(3, locale)}
                </span>
                {t.step3.title}
              </h2>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECF8F3] border border-emerald-200 text-[#046245] text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-[#058E63]" />
                {paymentMethod === "cod"
                  ? t.step3.codStatusBadge
                  : t.step3.qrStatusBadge}
              </span>
            </div>

            {/* Active Payment Methods: COD & Bangla QR */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Cash on Delivery (Active Primary Method unless perishable advance required) */}
              <button
                type="button"
                disabled={codDisabled}
                onClick={() => {
                  if (codDisabled) return;
                  setPaymentMethod("cod");
                  setPaymentPlan("cod");
                }}
                className={`p-4 rounded-xl border-2 text-left transition space-y-1.5 relative overflow-hidden ${
                  codDisabled
                    ? "border-stone-200 bg-stone-50 opacity-60 cursor-not-allowed"
                    : paymentMethod === "cod"
                    ? "border-[#058E63] bg-[#ECF8F3]/60 cursor-pointer"
                    : "border-stone-200 hover:border-emerald-300 bg-white cursor-pointer"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${codDisabled ? "bg-amber-600 text-white" : "bg-[#058E63] text-white"}`}>
                    {codDisabled
                      ? isBn
                        ? "অগ্রিম আবশ্যক"
                        : "Advance Required"
                      : t.step3.codPill}
                  </span>
                  <Banknote className="w-5 h-5 text-[#058E63]" />
                </div>
                <p className="text-sm font-extrabold text-stone-900">
                  {t.step3.codTitle}
                </p>
                <p className="text-xs text-[#046245] font-semibold">
                  {codDisabled
                    ? isBn
                      ? "পচনশীল পণ্যে COD প্রযোজ্য নয়"
                      : "Unavailable for perishable items"
                    : t.step3.codHighlight}
                </p>
                <p className="text-[11px] text-stone-500">
                  {codDisabled
                    ? isBn
                      ? "তাজা মাছ/পচনশীল পণ্যের জন্য অনুগ্রহ করে বাংলা QR-এ পেমেন্ট করুন।"
                      : "Please pay via Bangla QR for fresh/perishable items in your basket."
                    : t.step3.codDesc}
                </p>
              </button>

              {/* 2. Bangla QR Scan & Pay (Active Method) */}
              <button
                type="button"
                onClick={() => {
                  setPaymentMethod("qr_pay");
                  setPaymentPlan((prev) =>
                    prev === "cod" ? (cartHasPreorder ? "advance" : "full") : prev
                  );
                }}
                className={`p-4 rounded-xl border-2 text-left transition cursor-pointer space-y-1.5 relative overflow-hidden ${
                  paymentMethod === "qr_pay"
                    ? "border-[#058E63] bg-[#ECF8F3]/60"
                    : "border-stone-200 hover:border-emerald-300 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-md bg-[#047852] text-white text-[10px] font-bold uppercase">
                    {t.step3.qrPill}
                  </span>
                  <QrCode className="w-5 h-5 text-[#058E63]" />
                </div>
                <p className="text-sm font-extrabold text-stone-900">
                  {t.step3.qrTitle}
                </p>
                <p className="text-xs text-[#046245] font-semibold">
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
              <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-stone-50 to-emerald-50/40 border-2 border-[#058E63]/30 space-y-5">
                {/* Header & Badges */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200/80 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#058E63] text-white text-[10px] font-extrabold uppercase">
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
                      {paymentPlan === "advance" && cartHasPreorder
                        ? isBn
                          ? "এখন প্রদেয় অগ্রিম"
                          : "Payable Advance Now"
                        : t.step3.qrPanel.totalBillLabel}
                    </span>
                    <span className="text-lg font-black text-[#058E63]">
                      {formatPrice(payableOnlineNow, locale)}
                    </span>
                  </div>
                </div>

                {/* Pre-Order Payment Plan Toggle (Full vs Advance) */}
                {cartHasPreorder && (
                  <div className="p-3.5 rounded-xl bg-white border border-emerald-200 space-y-2">
                    <p className="text-xs font-extrabold text-stone-800">
                      {isBn
                        ? "প্রি-অর্ডার পেমেন্ট প্ল্যান বেছে নিন"
                        : "Choose Pre-Order Payment Plan"}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPaymentPlan("advance")}
                        className={`p-3 rounded-xl border-2 text-left text-xs transition cursor-pointer ${
                          paymentPlan === "advance"
                            ? "border-[#058E63] bg-[#ECF8F3]/70"
                            : "border-stone-200 hover:border-emerald-300"
                        }`}
                      >
                        <p className="font-extrabold text-stone-900">
                          {isBn
                            ? `অগ্রিম পেমেন্ট (${toLocaleDigits(settings.preorderAdvancePercent, locale)}%)`
                            : `Advance Deposit (${settings.preorderAdvancePercent}%)`}
                        </p>
                        <p className="text-[11px] text-stone-600 mt-0.5">
                          {isBn
                            ? "বাকি টাকা ডেলিভারির সময় পরিশোধ করুন"
                            : "Pay remaining balance on delivery"}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentPlan("full")}
                        className={`p-3 rounded-xl border-2 text-left text-xs transition cursor-pointer ${
                          paymentPlan === "full"
                            ? "border-[#058E63] bg-[#ECF8F3]/70"
                            : "border-stone-200 hover:border-emerald-300"
                        }`}
                      >
                        <p className="font-extrabold text-stone-900">
                          {isBn ? "সম্পূর্ণ পেমেন্ট (১০০%)" : "Full Payment (100%)"}
                        </p>
                        <p className="text-[11px] text-stone-600 mt-0.5">
                          {isBn
                            ? "ডেলিভারির সময় কোনো বকেয়া থাকবে না"
                            : "Zero balance due at doorstep"}
                        </p>
                      </button>
                    </div>
                  </div>
                )}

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
                        <span className="w-5 h-5 rounded-full bg-[#058E63] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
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
                        <span className="w-5 h-5 rounded-full bg-[#058E63] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {toLocaleDigits(2, locale)}
                        </span>
                        <div className="leading-snug">
                          <strong>{t.step3.qrPanel.step2Title}</strong>{" "}
                          {t.step3.qrPanel.step2BodyPrefix}{" "}
                          <strong>{formatPrice(payableOnlineNow, locale)}</strong>{" "}
                          {t.step3.qrPanel.step2BodySuffix}
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-stone-200/80">
                        <span className="w-5 h-5 rounded-full bg-[#058E63] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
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
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold text-stone-800 focus:outline-none focus:border-[#058E63]"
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
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-medium focus:outline-none focus:border-[#058E63]"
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
                          className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono font-bold tracking-wider text-stone-900 focus:outline-none focus:border-[#058E63]"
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
                        {proofBlob && !isCompressingProof && (
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                            <span className="truncate max-w-[200px]">
                              {proofFileName || t.step3.qrPanel.proofAttached}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setProofBlob(null);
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
        <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-7 shadow-sm space-y-5 sticky top-24">
          <h2 className="text-lg font-extrabold text-[#0F3D2E] border-b border-stone-100 pb-3">
            {t.summary.headingPrefix} ({toLocaleDigits(cart.length, locale)}{" "}
            {t.summary.itemsWord})
          </h2>

          {/* Free Home Delivery Progress / Unlocked Nudge */}
          {settings.enableFreeDelivery && settings.freeDeliveryThreshold > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#EFF8F4] border border-emerald-200/80 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#0F3D2E]">
                  <Truck className="w-4 h-4 text-[#058E63] shrink-0" />
                  {isFreeDelivery ? (
                    <span className="font-extrabold text-[#046245]">
                      {dict.storefront.cart.freeDeliveryUnlocked}
                    </span>
                  ) : (
                    <span>
                      {dict.storefront.cart.addMorePrefix}{" "}
                      <strong className="text-[#058E63] tabular-nums">
                        {formatPrice(
                          Math.max(
                            0,
                            settings.freeDeliveryThreshold - effectiveSubtotal
                          ),
                          locale
                        )}
                      </strong>{" "}
                      {dict.storefront.cart.addMoreSuffix}{" "}
                      <strong>{dict.storefront.cart.freeHomeDelivery}</strong>
                    </span>
                  )}
                </span>
                {!isFreeDelivery && (
                  <LocaleLink
                    href="/shop"
                    className="text-[11px] font-extrabold text-[#058E63] hover:underline whitespace-nowrap shrink-0"
                  >
                    + {dict.common.nav.shopShort}
                  </LocaleLink>
                )}
              </div>
              <div className="w-full h-1.5 bg-emerald-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#058E63] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (effectiveSubtotal / settings.freeDeliveryThreshold) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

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
                    className="w-14 h-14 rounded-xl object-contain bg-[#F4F8F6] p-1 border border-stone-200/80 shrink-0"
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
          <div className="p-4 rounded-xl bg-[#F8FBF9] border border-emerald-100 space-y-2.5">
            <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-[#058E63]" />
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
                className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs font-mono uppercase focus:outline-none focus:border-[#058E63]"
              />
              <button
                type="button"
                disabled={applyingCoupon}
                onClick={() => void handleApplyCoupon()}
                className="px-4 py-2 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                {applyingCoupon ? "..." : t.summary.applyBtn}
              </button>
            </div>

            {/* Quick Clickable Available Coupons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {coupons
                .filter((c) => c.isActive)
                .map((coup) => {
                  const isApplied = effectiveAppliedCode === coup.code;
                  return (
                    <button
                      key={coup.id}
                      type="button"
                      onClick={() => void handleApplyCoupon(coup.code)}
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

            {effectiveAppliedCode && discountAmount > 0 && (
              <div className="flex items-center justify-between text-xs font-bold text-emerald-800 bg-emerald-100/80 px-3 py-1.5 rounded-xl">
                <span>
                  ✓ {t.summary.promoAppliedPrefix} {effectiveAppliedCode}{" "}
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
          <div className="space-y-2.5 pt-3 border-t border-stone-200 text-xs sm:text-sm tabular-nums">
            <div className="flex justify-between text-stone-600">
              <span>{t.summary.productsSubtotal}</span>
              <span className="font-bold text-stone-900">
                {formatPrice(effectiveSubtotal, locale)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700 font-bold">
                <span>
                  {t.summary.promoDiscount} ({effectiveAppliedCode})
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
              <span className="text-xl text-[#058E63]">
                {formatPrice(totalAmount, locale)}
              </span>
            </div>

            {paymentMethod === "qr_pay" ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1 text-xs">
                <div className="flex justify-between font-bold text-[#058E63]">
                  <span>{t.summary.qrBillLabel}</span>
                  <span>{formatPrice(payableOnlineNow, locale)}</span>
                </div>
                {dueOnDelivery > 0 && (
                  <div className="flex justify-between text-stone-700 font-semibold">
                    <span>{t.summary.dueOnDelivery}</span>
                    <span>{formatPrice(dueOnDelivery, locale)}</span>
                  </div>
                )}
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
                  <div className="flex justify-between font-bold text-[#058E63]">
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
              <TurnstileWidget
                onToken={setTurnstileToken}
                resetTrigger={turnstileResetTrigger}
              />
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
            className="w-full py-3.5 px-6 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>{t.summary.submittingBtn}</span>
              </>
            ) : (
              <span>
                {paymentMethod === "cod"
                  ? `${t.summary.confirmCodPrefix} (${formatPrice(totalAmount, locale)})`
                  : paymentMethod === "qr_pay"
                  ? `${t.summary.confirmQrPrefix} (${formatPrice(payableOnlineNow, locale)})`
                  : `${t.summary.payOnlinePrefix} ${formatPrice(payableOnlineNow, locale)} ${t.summary.payOnlineVia} ${
                      paymentMethod === "bkash"
                        ? t.step3.qrPanel.channels.bkash
                        : t.step3.qrPanel.channels.nagad
                    }`}
              </span>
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
