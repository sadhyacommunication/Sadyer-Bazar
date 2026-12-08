import { Coupon, Product, SiteSettings } from "@/types";
import { CreateOrderInput } from "@/lib/validations/schemas";

/**
 * Fills a byte buffer strictly using Web Crypto CSPRNG (`crypto.getRandomValues`).
 * Never falls back to non-cryptographic `Math.random()`.
 */
function secureRandomBytes(length: number): Uint8Array {
  if (typeof globalThis.crypto === "undefined" || typeof globalThis.crypto.getRandomValues !== "function") {
    throw new Error("Cryptographically secure random generator (crypto.getRandomValues) is unavailable.");
  }
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Generates a lowercase hex token backed strictly by `crypto.getRandomValues`.
 */
export function generateSecureRandomHex(byteLength = 6): string {
  const bytes = secureRandomBytes(byteLength);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Generates a cryptographically non-guessable, human-readable Order ID.
 * Format: SB-YYMM-XXXXXXXXXXXX (12 random chars, 32^12 = 2^60 combinations)
 * Excludes ambiguous characters like 0/O and 1/I.
 * Alphabet length 32 divides 256 evenly => zero modulo bias.
 */
export function generateSecureOrderCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const randomBytes = secureRandomBytes(12);

  let code = "";
  for (let i = 0; i < 12; i++) {
    code += alphabet[randomBytes[i] % alphabet.length];
  }

  return `SB-${yy}${mm}-${code}`;
}

/**
 * Sanitizes user input strings to prevent stored XSS or HTML injection.
 */
export function sanitizeText(input: string | undefined): string {
  if (!input) return "";
  return input
    .replace(/[<>]/g, "")
    .replace(/javascript:/gi, "")
    .replace(/on\w+=/gi, "")
    .trim();
}

/**
 * Normalizes Bangladeshi mobile numbers to standard 11-digit format (01XXXXXXXXX).
 * Automatically converts Bangla digits (০-৯) to ASCII digits first.
 */
export function normalizeBdPhone(phone: string): string {
  const ascii = phone.replace(/[০-৯]/g, (ch) =>
    String("০১২৩৪৫৬৭৮৯".indexOf(ch))
  );
  const digits = ascii.replace(/\D/g, "");
  if (digits.startsWith("8801") && digits.length === 13) {
    return digits.slice(2);
  }
  return digits;
}

/**
 * Masks phone number for public order tracking (e.g. 01713-****80) to prevent PII harvesting.
 */
export function maskPhoneNumber(phone: string): string {
  const clean = normalizeBdPhone(phone);
  if (clean.length < 11) return "01***-****" + clean.slice(-2);
  return `${clean.slice(0, 5)}-****${clean.slice(-2)}`;
}

/**
 * Masks street address for public tracking unless verified.
 */
export function maskAddress(address: string, district: string): string {
  const words = address.split(" ");
  if (words.length <= 2) {
    return `***, ${district}`;
  }
  return `${words[0]} ***, ${district}`;
}

/**
 * Client-side burst guard to prevent accidental rapid double clicks before hitting edge rate limiter.
 */
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  identifier: string,
  maxRequests: number = 10,
  windowMs: number = 60_000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(identifier);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(identifier, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (entry.count >= maxRequests) {
    return { allowed: false, remaining: 0 };
  }

  entry.count += 1;
  return { allowed: true, remaining: maxRequests - entry.count };
}

/**
 * Coupon preview calculator (authoritative calculation is enforced in Postgres `_sb_quote_order`).
 */
export function calculateCouponDiscount(
  subtotal: number,
  rawCode: string | undefined,
  coupons: Coupon[]
): { discountAmount: number; appliedCoupon?: Coupon } {
  if (!rawCode || !rawCode.trim()) {
    return { discountAmount: 0 };
  }
  const normalized = rawCode.trim().toUpperCase();
  const coupon = coupons.find(
    (c) => c.isActive && c.code.toUpperCase() === normalized
  );
  if (!coupon || subtotal < coupon.minOrderAmount) {
    return { discountAmount: 0 };
  }

  let discountAmount = 0;
  if (coupon.discountType === "flat") {
    discountAmount = coupon.discountValue;
  } else {
    discountAmount = Math.round((subtotal * coupon.discountValue) / 100);
    if (coupon.maxDiscountAmount && discountAmount > coupon.maxDiscountAmount) {
      discountAmount = coupon.maxDiscountAmount;
    }
  }

  return {
    discountAmount: Math.min(subtotal, discountAmount),
    appliedCoupon: coupon,
  };
}

/**
 * Preview pricing helper (authoritative pricing is enforced in Postgres `create_order_server`).
 */
export function calculateVerifiedOrderPricing(
  input: CreateOrderInput,
  catalog: Product[],
  settings: SiteSettings,
  coupons: Coupon[] = []
) {
  let subtotal = 0;
  let hasPreorderItems = false;

  const verifiedItems = input.items.map((reqItem) => {
    const product = catalog.find(
      (p) => p.id === reqItem.productId && p.isActive
    );
    if (!product) {
      throw new Error(`Product not found or inactive: ${reqItem.productId}`);
    }

    const variant = product.variants.find((v) => v.id === reqItem.variantId);
    if (!variant) {
      throw new Error(`Product variant not found for ${product.title}`);
    }

    const unitPrice = Number(variant.price);
    const lineTotal = unitPrice * reqItem.quantity;
    subtotal += lineTotal;

    if (product.isPreorder) {
      hasPreorderItems = true;
    }

    return {
      productId: product.id,
      variantId: variant.id,
      productTitle: product.title,
      productTitleBn: product.titleBn,
      productImage: product.primaryImage,
      variantLabel: variant.label,
      cuttingPreference: sanitizeText(reqItem.cuttingPreference),
      isPreorder: product.isPreorder,
      quantity: reqItem.quantity,
      unitPrice,
      lineTotal,
    };
  });

  const { discountAmount, appliedCoupon } = calculateCouponDiscount(
    subtotal,
    input.couponCode,
    coupons
  );

  const baseDeliveryFee =
    input.deliveryZone === "inside_dhaka"
      ? Number(settings.insideDhakaFee)
      : Number(settings.outsideDhakaFee);

  const qualifiesForFreeDelivery =
    settings.enableFreeDelivery &&
    subtotal >= Number(settings.freeDeliveryThreshold);

  const deliveryCharge = qualifiesForFreeDelivery ? 0 : baseDeliveryFee;
  const totalAmount = Math.max(0, subtotal - discountAmount + deliveryCharge);

  let payableNow = 0;
  if (input.paymentMethod === "cod" || input.paymentPlan === "cod") {
    payableNow = 0;
  } else if (input.paymentPlan === "full") {
    payableNow = totalAmount;
  } else if (input.paymentPlan === "advance") {
    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const percentAdvance = Math.round(
      (discountedSubtotal * Number(settings.preorderAdvancePercent)) / 100
    );
    payableNow = Math.min(totalAmount, Math.max(deliveryCharge, percentAdvance));
  }

  return {
    verifiedItems,
    subtotal,
    deliveryCharge,
    discountAmount,
    couponCode: appliedCoupon?.code,
    totalAmount,
    payableNow,
    hasPreorderItems,
  };
}

/**
 * Checks if the browser device is currently locked out from admin sign-in attempts.
 */
export function checkAdminLockout(): {
  locked: boolean;
  lockRemainingSeconds: number;
} {
  if (typeof window === "undefined") {
    return { locked: false, lockRemainingSeconds: 0 };
  }
  try {
    const raw = localStorage.getItem("sb_admin_lockout");
    if (!raw) return { locked: false, lockRemainingSeconds: 0 };
    const { lockUntil } = JSON.parse(raw);
    const now = Date.now();
    if (lockUntil && now < lockUntil) {
      return {
        locked: true,
        lockRemainingSeconds: Math.ceil((lockUntil - now) / 1000),
      };
    }
    return { locked: false, lockRemainingSeconds: 0 };
  } catch {
    return { locked: false, lockRemainingSeconds: 0 };
  }
}

/**
 * Records admin login attempt and enforces exponential backoff (3 fails -> 60s, 5 fails -> 15 min).
 */
export function recordAdminLoginAttempt(isSuccess: boolean): {
  locked: boolean;
  lockRemainingSeconds: number;
  attempts: number;
} {
  if (typeof window === "undefined") {
    return { locked: false, lockRemainingSeconds: 0, attempts: 0 };
  }
  try {
    if (isSuccess) {
      localStorage.removeItem("sb_admin_lockout");
      return { locked: false, lockRemainingSeconds: 0, attempts: 0 };
    }
    const raw = localStorage.getItem("sb_admin_lockout");
    let attempts = 1;
    if (raw) {
      const parsed = JSON.parse(raw);
      attempts = (parsed.attempts || 0) + 1;
    }

    let lockUntil = 0;
    let lockRemainingSeconds = 0;

    if (attempts >= 5) {
      lockUntil = Date.now() + 15 * 60 * 1000;
      lockRemainingSeconds = 15 * 60;
    } else if (attempts >= 3) {
      lockUntil = Date.now() + 60 * 1000;
      lockRemainingSeconds = 60;
    }

    localStorage.setItem(
      "sb_admin_lockout",
      JSON.stringify({ attempts, lockUntil })
    );

    return {
      locked: lockUntil > Date.now(),
      lockRemainingSeconds,
      attempts,
    };
  } catch {
    return { locked: false, lockRemainingSeconds: 0, attempts: 1 };
  }
}

/**
 * Validates time-to-submit to defeat headless auto-filling bots (min 2.0s human threshold).
 */
export function validateSubmissionVelocity(
  renderedAt: number,
  minSeconds = 2.0
): { valid: boolean; reason?: string } {
  const elapsed = (Date.now() - renderedAt) / 1000;
  if (elapsed < minSeconds) {
    return {
      valid: false,
      reason: "Automated submission detected (time-to-submit too fast).",
    };
  }
  return { valid: true };
}

/**
 * Generates a unique, non-colliding idempotency key for order submission.
 */
export function generateIdempotencyKey(prefix = "idemp"): string {
  return `${prefix}_${generateSecureRandomHex(16)}`;
}

/**
 * ANTI-FRAUD RISK ENGINE (Preview helper; authoritative scoring is in Postgres `create_order_server`).
 */
export function evaluateFraudRisk(input: {
  customerPhone: string;
  deliveryZone: "inside_dhaka" | "outside_dhaka";
  customerDistrict: string;
  paymentMethod: "bkash" | "nagad" | "sslcommerz" | "cod";
  totalAmount: number;
  recentOrdersForPhone?: number;
}): {
  fraudRiskScore: number;
  isSuspicious: boolean;
  reviewReasons: string[];
} {
  let score = 0;
  const reasons: string[] = [];

  if (input.paymentMethod === "cod" && input.totalAmount > 5000) {
    score += 35;
    reasons.push(
      `High value COD order (৳${input.totalAmount.toLocaleString()} > ৳5,000)`
    );
  }

  if (input.recentOrdersForPhone && input.recentOrdersForPhone >= 2) {
    score += 30;
    reasons.push(
      `${input.recentOrdersForPhone} recent orders detected from phone in last 3 hours`
    );
  }

  if (
    input.deliveryZone === "inside_dhaka" &&
    !/dhaka|ঢাকা/i.test(input.customerDistrict)
  ) {
    score += 25;
    reasons.push(
      `Inside Dhaka zone selected for non-Dhaka district: ${input.customerDistrict}`
    );
  }

  return {
    fraudRiskScore: score,
    isSuspicious: score >= 35,
    reviewReasons: reasons,
  };
}
