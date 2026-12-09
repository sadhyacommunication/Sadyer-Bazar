import { getSupabaseClient } from "@/lib/supabase/client";
import {
  generateSecureOrderCode,
  generateSecureRandomHex,
} from "@/lib/security";
import type { HeroAdminActionPayload } from "@/lib/hero/schema";
import type { PreorderAdminActionPayload } from "@/lib/preorder/schema";
import type { SectionAdminActionPayload } from "@/lib/sections/schema";
import type { PublicSourceProfile } from "@/lib/marketplace/types";
import {
  Category,
  ContactMessage,
  Coupon,
  Order,
  OrderItem,
  PaymentTransaction,
  Product,
  ProductReview,
  SiteSettings,
  HeroSlide,
  HeroSettings,
  PreorderSettings,
} from "@/types";
import {
  INITIAL_CATEGORIES,
  INITIAL_CONTACT_MESSAGES,
  INITIAL_COUPONS,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_REVIEWS,
  INITIAL_SITE_SETTINGS,
} from "./seedData";

export type SupabaseConnectionState =
  | "checking"
  | "connected_live"
  | "schema_missing"
  | "offline";

/**
 * Explicit safe columns granted to `anon` and `authenticated` by Migration 05 & 09.
 * Never use `select("*")` on `site_settings` because secret columns are revoked from API roles.
 */
export const SAFE_SITE_SETTINGS_BASE_COLUMNS =
  "id, inside_dhaka_fee, outside_dhaka_fee, free_delivery_threshold, enable_free_delivery, preorder_advance_percent, support_phone, whatsapp_number, bkash_merchant_number, bkash_account_type, nagad_number, nagad_account_type, nagad_enabled, bkash_enabled, cod_enabled, announcement_en, announcement_bn, updated_at";

export const SAFE_SITE_SETTINGS_COLUMNS =
  `${SAFE_SITE_SETTINGS_BASE_COLUMNS}, brand_name_en, brand_name_bn, slogan_en, slogan_bn, logo_url, logo_mode, favicon_url, qr_payment_enabled, qr_code_image_url, qr_merchant_name`;

/**
 * Explicit public/storefront columns on `public.products` and `public.product_variants` (Phase 0 / S2).
 * Never use `select("*")` on `products` or `product_variants` so future column-level grants excluding
 * sensitive fields (such as `source_price` in Migration 17a) cannot break live queries or leak secrets.
 */
export const PUBLIC_PRODUCT_BASE_COLUMNS: string =
  "id, category_id, category_name, category_slug, title, title_bn, slug, short_description, description, origin_source, primary_image, gallery_images, is_preorder, preorder_cutoff_at, expected_delivery_date, batch_target_qty, batch_booked_qty, unit_type, cutting_options, nutrition_highlights, seo_title, seo_description, search_keywords, is_featured, is_active, rating, review_count, variants, created_at, updated_at";

export const PUBLIC_PRODUCT_COLUMNS: string =
  `${PUBLIC_PRODUCT_BASE_COLUMNS}, short_description_bn, description_bn, origin_source_bn, expected_delivery_date_bn, cutting_options_bn, nutrition_highlights_bn, seo_title_bn, seo_description_bn`;

/**
 * Extended public product columns added by Migration 17a.
 * Strictly EXCLUDES `source_price` and `admin_review_note` (S2 guarantee).
 */
export const PUBLIC_PRODUCT_MARKETPLACE_COLUMNS: string =
  `${PUBLIC_PRODUCT_COLUMNS}, owner_type, source_id, approval_status, production_address, production_address_bn, quality_notes, quality_notes_bn, availability_type, available_from_date, product_specs`;

export const PUBLIC_PRODUCT_MARKETPLACE_17E_COLUMNS: string =
  `${PUBLIC_PRODUCT_MARKETPLACE_COLUMNS}, source_preorder_enabled, source_preorder_advance_percent`;

export const PUBLIC_SOURCE_PROFILE_COLUMNS: string =
  "id, slug, full_name, full_name_bn, business_name, business_name_bn, profile_photo_url, village, union_name, upazila, district, bio, bio_bn, approved_at";

/**
 * Browser `/admin` reads the same explicit non-secret columns via PostgREST (`authenticated`).
 * Owner-only sensitive columns (e.g. `source_price` in Phase 1 / 17a) are served strictly via
 * server-side `service_role` Edge APIs, never via direct client PostgREST queries.
 */
export const ADMIN_PRODUCT_COLUMNS: string = PUBLIC_PRODUCT_COLUMNS;

export const PUBLIC_PRODUCT_VARIANT_BASE_COLUMNS: string =
  "id, product_id, label, weight_grams, price, compare_at_price, stock_qty, is_default, created_at";

export const PUBLIC_PRODUCT_VARIANT_COLUMNS: string =
  `${PUBLIC_PRODUCT_VARIANT_BASE_COLUMNS}, label_bn`;

/**
 * Strips private/internal pricing keys (`sourcePrice`, `source_price`) before serializing
 * variants into the public `products.variants` JSONB column (or when hydrating public rows).
 */
export function stripPrivateVariantFields<T extends Record<string, unknown>>(
  variants: readonly T[]
): Array<Omit<T, "sourcePrice" | "source_price">> {
  return variants.map((variant) => {
    const clean = { ...variant };
    delete (clean as Record<string, unknown>).sourcePrice;
    delete (clean as Record<string, unknown>).source_price;
    return clean as Omit<T, "sourcePrice" | "source_price">;
  });
}

export interface PaymentAttemptRecord {
  id: string;
  orderId: string;
  orderCode: string;
  gateway: "bkash" | "nagad";
  purpose: "initial" | "due";
  expectedAmount: number;
  gatewayOrderRef: string;
  gatewayPaymentId?: string;
  gatewayTrxId?: string;
  status:
    | "created"
    | "redirected"
    | "executing"
    | "succeeded"
    | "failed"
    | "cancelled"
    | "expired"
    | "needs_review";
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

// Row -> TypeScript Mappers
function mapSettingsFromRow(row: Record<string, unknown>): SiteSettings {
  return {
    id: 1,
    brandNameEn: String(
      row.brand_name_en ||
        row.brandNameEn ||
        INITIAL_SITE_SETTINGS.brandNameEn ||
        "Sadhyer Bazar"
    ),
    brandNameBn: String(
      row.brand_name_bn ||
        row.brandNameBn ||
        INITIAL_SITE_SETTINGS.brandNameBn ||
        "সাধ্যের বাজার"
    ),
    sloganEn: String(
      row.slogan_en ||
        row.sloganEn ||
        INITIAL_SITE_SETTINGS.sloganEn ||
        "Village Freshness in the City, at Your Home"
    ),
    sloganBn: String(
      row.slogan_bn ||
        row.sloganBn ||
        INITIAL_SITE_SETTINGS.sloganBn ||
        "গ্রামের পণ্য শহরে, আপনার ঘরে"
    ),
    logoUrl: String(row.logo_url || row.logoUrl || ""),
    logoMode:
      ((row.logo_mode || row.logoMode) as SiteSettings["logoMode"]) || "badge",
    faviconUrl: String(row.favicon_url || row.faviconUrl || ""),
    insideDhakaFee: Number(row.inside_dhaka_fee ?? 70),
    outsideDhakaFee: Number(row.outside_dhaka_fee ?? 130),
    freeDeliveryThreshold: Number(row.free_delivery_threshold ?? 3000),
    enableFreeDelivery: Boolean(row.enable_free_delivery ?? true),
    preorderAdvancePercent: Number(row.preorder_advance_percent ?? 25),
    supportPhone: String(row.support_phone || "01713477780-81"),
    whatsappNumber: String(row.whatsapp_number || "8801713477780"),
    bkashMerchantNumber: String(row.bkash_merchant_number || "01713-477780"),
    bkashAccountType:
      (row.bkash_account_type as SiteSettings["bkashAccountType"]) || "merchant",
    nagadNumber: String(row.nagad_number || "01713-477780"),
    nagadAccountType:
      (row.nagad_account_type as SiteSettings["nagadAccountType"]) || "merchant",
    nagadEnabled: false,
    announcementEn: String(
      row.announcement_en || INITIAL_SITE_SETTINGS.announcementEn
    ),
    announcementBn: String(
      row.announcement_bn || INITIAL_SITE_SETTINGS.announcementBn
    ),
    sslcommerzEnabled: false,
    bkashEnabled: false,
    codEnabled: true,
    qrPaymentEnabled:
      row.qr_payment_enabled !== undefined
        ? Boolean(row.qr_payment_enabled)
        : INITIAL_SITE_SETTINGS.qrPaymentEnabled,
    qrCodeImageUrl: String(
      row.qr_code_image_url ||
        INITIAL_SITE_SETTINGS.qrCodeImageUrl ||
        "/images/payments/sadhyer-bazar-qr.jpg"
    ),
    qrMerchantName: String(
      row.qr_merchant_name ||
        INITIAL_SITE_SETTINGS.qrMerchantName ||
        "Sadhyer Bazar"
    ),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function stripInlineBanglaParens(str: string): string {
  return str
    .replace(/\s*\([^)]*[\u0980-\u09FF][^)]*\)/g, "")
    .replace(/\bdim\s+ভুনা/gi, "egg bhuna")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function mapCategoryFromRow(row: Record<string, unknown>): Category {
  const id = String(row.id);
  const slug = String(row.slug || "");
  const seed = INITIAL_CATEGORIES.find((c) => c.id === id || c.slug === slug);

  return {
    id,
    name: stripInlineBanglaParens(String(row.name || "")),
    nameBn: String(row.name_bn || seed?.nameBn || row.name || ""),
    slug,
    description: stripInlineBanglaParens(String(row.description || "")),
    descriptionBn: String(row.description_bn || seed?.descriptionBn || ""),
    imageUrl: String(row.image_url || "/images/products/jamuna-fish.jpg"),
    badgeText: row.badge_text ? stripInlineBanglaParens(String(row.badge_text)) : seed?.badgeText,
    badgeTextBn: row.badge_text_bn
      ? String(row.badge_text_bn)
      : seed?.badgeTextBn,
    sortOrder: Number(row.sort_order ?? 0),
    isActive: row.is_active !== false,
  };
}

function mapProductFromRow(row: Record<string, unknown>): Product {
  const id = String(row.id);
  const slug = String(row.slug || "");
  const seed = INITIAL_PRODUCTS.find((p) => p.id === id || p.slug === slug);
  const seedCat = INITIAL_CATEGORIES.find(
    (c) => c.id === String(row.category_id || "") || c.slug === String(row.category_slug || "")
  );

  const rawVariants = Array.isArray(row.variants)
    ? stripPrivateVariantFields(row.variants as Array<Record<string, unknown>>) as unknown as Product["variants"]
    : [];
  const mappedVariants = rawVariants.map((v) => {
    const seedVar = seed?.variants.find((sv) => sv.id === v.id || sv.label === v.label);
    const vRec = v as unknown as Record<string, unknown>;
    return {
      ...v,
      label: stripInlineBanglaParens(String(v.label || "")),
      labelBn:
        String(vRec.labelBn || vRec.label_bn || seedVar?.labelBn || "").trim() || undefined,
    };
  });

  const rawCuttingBn = Array.isArray(row.cutting_options_bn)
    ? (row.cutting_options_bn as string[]).filter(Boolean)
    : [];
  const rawHighlightsBn = Array.isArray(row.nutrition_highlights_bn)
    ? (row.nutrition_highlights_bn as string[]).filter(Boolean)
    : [];

  return {
    id,
    categoryId: String(row.category_id || "cat-river-fish"),
    categoryName: stripInlineBanglaParens(String(row.category_name || "Jamuna River Fish")),
    categoryNameBn: seedCat?.nameBn,
    categorySlug: String(row.category_slug || "jamuna-river-fish"),
    title: stripInlineBanglaParens(String(row.title || "")),
    titleBn: String(row.title_bn || seed?.titleBn || row.title || ""),
    slug,
    shortDescription: stripInlineBanglaParens(String(row.short_description || "")),
    shortDescriptionBn:
      String(row.short_description_bn || seed?.shortDescriptionBn || "").trim() || undefined,
    description: stripInlineBanglaParens(String(row.description || "")),
    descriptionBn:
      String(row.description_bn || seed?.descriptionBn || "").trim() || undefined,
    originSource: stripInlineBanglaParens(String(row.origin_source || "")),
    originSourceBn:
      String(row.origin_source_bn || seed?.originSourceBn || "").trim() || undefined,
    primaryImage: String(row.primary_image || ""),
    galleryImages: Array.isArray(row.gallery_images)
      ? (row.gallery_images as string[])
      : [],
    isPreorder: Boolean(row.is_preorder),
    preorderCutoffAt: row.preorder_cutoff_at
      ? String(row.preorder_cutoff_at)
      : undefined,
    expectedDeliveryDate: row.expected_delivery_date
      ? stripInlineBanglaParens(String(row.expected_delivery_date))
      : undefined,
    expectedDeliveryDateBn:
      String(row.expected_delivery_date_bn || seed?.expectedDeliveryDateBn || "").trim() ||
      undefined,
    batchTargetQty: Number(row.batch_target_qty ?? 50),
    batchBookedQty: Number(row.batch_booked_qty ?? 0),
    unitType: (row.unit_type as Product["unitType"]) || "kg",
    cuttingOptions: Array.isArray(row.cutting_options)
      ? (row.cutting_options as string[]).map(stripInlineBanglaParens)
      : [],
    cuttingOptionsBn:
      rawCuttingBn.length > 0 ? rawCuttingBn : seed?.cuttingOptionsBn,
    nutritionHighlights: Array.isArray(row.nutrition_highlights)
      ? (row.nutrition_highlights as string[]).map(stripInlineBanglaParens)
      : [],
    nutritionHighlightsBn:
      rawHighlightsBn.length > 0 ? rawHighlightsBn : seed?.nutritionHighlightsBn,
    seoTitle: stripInlineBanglaParens(String(row.seo_title || row.title || "")),
    seoTitleBn: String(row.seo_title_bn || seed?.seoTitleBn || "").trim() || undefined,
    seoDescription: stripInlineBanglaParens(
      String(row.seo_description || row.short_description || "")
    ),
    seoDescriptionBn:
      String(row.seo_description_bn || seed?.seoDescriptionBn || "").trim() || undefined,
    searchKeywords: Array.isArray(row.search_keywords)
      ? (row.search_keywords as string[])
      : [],
    isFeatured: Boolean(row.is_featured ?? true),
    isActive: Boolean(row.is_active ?? true),
    rating: Number(row.rating ?? 4.95),
    reviewCount: Number(row.review_count ?? 25),
    variants: mappedVariants,
    ownerType:
      row.owner_type === "source" ? "source" : "admin",
    sourceId: row.source_id ? String(row.source_id) : undefined,
    approvalStatus: row.approval_status ? String(row.approval_status) : "published",
    productionAddress: row.production_address
      ? stripInlineBanglaParens(String(row.production_address))
      : undefined,
    productionAddressBn:
      String(row.production_address_bn || "").trim() || undefined,
    qualityNotes: row.quality_notes
      ? stripInlineBanglaParens(String(row.quality_notes))
      : undefined,
    qualityNotesBn:
      String(row.quality_notes_bn || "").trim() || undefined,
    availabilityType:
      row.availability_type === "coming_soon" ? "coming_soon" : "ready_now",
    availableFromDate: row.available_from_date
      ? String(row.available_from_date)
      : undefined,
    sourcePreorderEnabled: Boolean(row.source_preorder_enabled),
    sourcePreorderAdvancePercent:
      row.source_preorder_advance_percent != null
        ? Number(row.source_preorder_advance_percent)
        : undefined,
    productSpecs:
      row.product_specs && typeof row.product_specs === "object"
        ? (row.product_specs as Record<string, string>)
        : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapPublicSourceProfileFromRow(
  row: Record<string, unknown>
): PublicSourceProfile {
  return {
    id: String(row.id ?? ""),
    slug: String(row.slug ?? ""),
    fullName: String(row.full_name ?? ""),
    fullNameBn: String(row.full_name_bn ?? ""),
    businessName: String(row.business_name ?? ""),
    businessNameBn: String(row.business_name_bn ?? ""),
    profilePhotoUrl: String(row.profile_photo_url ?? ""),
    village: String(row.village ?? ""),
    unionName: String(row.union_name ?? ""),
    upazila: String(row.upazila ?? ""),
    district: String(row.district ?? ""),
    bio: String(row.bio ?? ""),
    bioBn: String(row.bio_bn ?? ""),
    approvedAt: row.approved_at ? String(row.approved_at) : null,
  };
}

export function mapOrderFromRow(row: Record<string, unknown>): Order {
  return {
    id: String(row.id || row.orderId || ""),
    orderCode: String(row.order_code || row.orderCode || ""),
    customerName: String(row.customer_name || row.customerName || ""),
    customerPhone: String(row.customer_phone || row.customerPhone || row.maskedPhone || ""),
    deliveryZone:
      ((row.delivery_zone || row.deliveryZone) as Order["deliveryZone"]) ||
      "inside_dhaka",
    customerDistrict: String(
      row.customer_district || row.customerDistrict || "Dhaka"
    ),
    customerAddress: String(
      row.customer_address || row.customerAddress || row.maskedAddress || ""
    ),
    customerNote: row.customer_note
      ? String(row.customer_note)
      : row.customerNote
      ? String(row.customerNote)
      : undefined,
    subtotal: Number(row.subtotal ?? 0),
    deliveryCharge: Number(row.delivery_charge ?? row.deliveryCharge ?? 0),
    discountAmount: Number(row.discount_amount ?? row.discountAmount ?? 0),
    couponCode: row.coupon_code
      ? String(row.coupon_code)
      : row.couponCode
      ? String(row.couponCode)
      : undefined,
    weightAdjustmentAmount: Number(
      row.weight_adjustment_amount ?? row.weightAdjustmentAmount ?? 0
    ),
    weightAdjustmentNote: row.weight_adjustment_note
      ? String(row.weight_adjustment_note)
      : row.weightAdjustmentNote
      ? String(row.weightAdjustmentNote)
      : undefined,
    totalAmount: Number(row.total_amount ?? row.totalAmount ?? 0),
    advancePaid: Number(row.advance_paid ?? row.advancePaid ?? 0),
    dueAmount: Number(row.due_amount ?? row.dueAmount ?? 0),
    paymentMethod:
      ((row.payment_method || row.paymentMethod) as Order["paymentMethod"]) ||
      "cod",
    paymentPlan:
      ((row.payment_plan || row.paymentPlan) as Order["paymentPlan"]) || "cod",
    paymentStatus:
      ((row.payment_status || row.paymentStatus) as Order["paymentStatus"]) ||
      "pending",
    orderStatus:
      ((row.order_status || row.orderStatus) as Order["orderStatus"]) ||
      "pending",
    hasPreorderItems: Boolean(
      row.has_preorder_items ?? row.hasPreorderItems ?? false
    ),
    transactionId: row.transaction_id
      ? String(row.transaction_id)
      : row.transactionId
      ? String(row.transactionId)
      : undefined,
    manualPayChannel: (row.manual_pay_channel ||
      row.manualPayChannel) as Order["manualPayChannel"],
    manualPaySender: row.manual_pay_sender
      ? String(row.manual_pay_sender)
      : row.manualPaySender
      ? String(row.manualPaySender)
      : undefined,
    manualPayTrxId: row.manual_pay_trx_id
      ? String(row.manual_pay_trx_id)
      : row.manualPayTrxId
      ? String(row.manualPayTrxId)
      : undefined,
    manualPayProofUrl: row.manual_pay_proof_url
      ? String(row.manual_pay_proof_url)
      : row.manualPayProofUrl
      ? String(row.manualPayProofUrl)
      : undefined,
    manualPayVerifiedAt: row.manual_pay_verified_at
      ? String(row.manual_pay_verified_at)
      : row.manualPayVerifiedAt
      ? String(row.manualPayVerifiedAt)
      : undefined,
    manualPayVerifiedBy: row.manual_pay_verified_by
      ? String(row.manual_pay_verified_by)
      : row.manualPayVerifiedBy
      ? String(row.manualPayVerifiedBy)
      : undefined,
    manualPayRejectReason: row.manual_pay_reject_reason
      ? String(row.manual_pay_reject_reason)
      : row.manualPayRejectReason
      ? String(row.manualPayRejectReason)
      : undefined,
    courierName: row.courier_name
      ? String(row.courier_name)
      : row.courierName
      ? String(row.courierName)
      : undefined,
    trackingReference: row.tracking_reference
      ? String(row.tracking_reference)
      : row.trackingReference
      ? String(row.trackingReference)
      : undefined,
    riderName: row.rider_name
      ? String(row.rider_name)
      : row.riderName
      ? String(row.riderName)
      : undefined,
    riderPhone: row.rider_phone
      ? String(row.rider_phone)
      : row.riderPhone
      ? String(row.riderPhone)
      : undefined,
    fraudRiskScore: Number(row.fraud_risk_score ?? row.fraudRiskScore ?? 0),
    isSuspicious: Boolean(row.is_suspicious ?? row.isSuspicious ?? false),
    reviewReasons: Array.isArray(row.review_reasons)
      ? (row.review_reasons as string[])
      : Array.isArray(row.reviewReasons)
      ? (row.reviewReasons as string[])
      : [],
    isPhoneVerified: Boolean(
      row.is_phone_verified ?? row.isPhoneVerified ?? false
    ),
    verificationMethod:
      ((row.verification_method ||
        row.verificationMethod) as Order["verificationMethod"]) || "unverified",
    idempotencyKey: row.idempotency_key
      ? String(row.idempotency_key)
      : undefined,
    deliveredAt:
      row.delivered_at || row.deliveredAt
        ? String(row.delivered_at || row.deliveredAt)
        : undefined,
    codCollectedAt:
      row.cod_collected_at || row.codCollectedAt
        ? String(row.cod_collected_at || row.codCollectedAt)
        : undefined,
    items: Array.isArray(row.items)
      ? (row.items as Array<Record<string, unknown>>).map((i, idx) => ({
          id: String(i.orderItemId || i.id || `item-${idx}`),
          orderId: String(i.orderId || row.id || row.orderId || ""),
          productId: String(i.productId || i.product_id || ""),
          variantId: String(i.variantId || i.variant_id || ""),
          productTitle: String(i.productTitle || i.product_title || ""),
          productTitleBn: String(i.productTitleBn || i.product_title_bn || ""),
          productImage: String(i.productImage || i.product_image || ""),
          variantLabel: String(i.variantLabel || i.variant_label || ""),
          cuttingPreference:
            i.cuttingPreference || i.cutting_preference
              ? String(i.cuttingPreference || i.cutting_preference)
              : undefined,
          isPreorder: Boolean(i.isPreorder ?? i.is_preorder ?? false),
          quantity: Number(i.quantity ?? 1),
          unitPrice: Number(i.unitPrice ?? i.unit_price ?? 0),
          lineTotal: Number(i.lineTotal ?? i.line_total ?? 0),
          complaintWindowHours:
            i.complaintWindowHours != null ? Number(i.complaintWindowHours) : undefined,
          complaintDeadlineAt:
            i.complaintDeadlineAt != null ? String(i.complaintDeadlineAt) : null,
          canComplain: i.canComplain != null ? Boolean(i.canComplain) : undefined,
        }))
      : [],
    complaints: Array.isArray(row.complaints)
      ? (row.complaints as Array<Record<string, unknown>>).map((c) => ({
          id: String(c.id || ""),
          orderItemId: String(c.orderItemId || ""),
          reason: String(c.reason || ""),
          status: String(c.status || "open") as NonNullable<Order["complaints"]>[number]["status"],
          compensationAmount: Number(c.compensationAmount ?? 0),
          createdAt: String(c.createdAt || ""),
          resolvedAt: c.resolvedAt ? String(c.resolvedAt) : null,
        }))
      : undefined,
    createdAt: String(
      row.created_at || row.createdAt || new Date().toISOString()
    ),
    updatedAt: String(
      row.updated_at || row.updatedAt || new Date().toISOString()
    ),
  };
}

function mapCouponFromRow(row: Record<string, unknown>): Coupon {
  const code = String(row.code);
  const seed = INITIAL_COUPONS.find((c) => c.code.toUpperCase() === code.toUpperCase());
  return {
    id: String(row.id),
    code,
    title: String(row.title),
    titleBn: String(row.title_bn || seed?.titleBn || "").trim() || undefined,
    discountType: (row.discount_type as Coupon["discountType"]) || "flat",
    discountValue: Number(row.discount_value ?? 0),
    minOrderAmount: Number(row.min_order_amount ?? 0),
    maxDiscountAmount:
      row.max_discount_amount !== null && row.max_discount_amount !== undefined
        ? Number(row.max_discount_amount)
        : undefined,
    isActive: Boolean(row.is_active ?? true),
    usageCount: Number(row.usage_count ?? 0),
  };
}

function mapReviewFromRow(row: Record<string, unknown>): ProductReview {
  const id = String(row.id);
  const seed = INITIAL_REVIEWS.find((r) => r.id === id);
  return {
    id,
    productId: String(row.product_id),
    orderCode: String(row.order_code),
    customerName: String(row.customer_name),
    customerNameBn: seed?.customerNameBn,
    customerDistrict: String(row.customer_district || "Dhaka"),
    customerDistrictBn: seed?.customerDistrictBn,
    rating: Number(row.rating ?? 5),
    comment: String(row.comment || ""),
    commentBn: seed?.commentBn,
    isVerifiedPurchase: Boolean(row.is_verified_purchase ?? true),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapTxFromRow(row: Record<string, unknown>): PaymentTransaction {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    orderCode: String(row.order_code),
    gateway: (row.gateway as PaymentTransaction["gateway"]) || "bkash",
    transactionId: String(row.transaction_id),
    validationId: row.validation_id ? String(row.validation_id) : undefined,
    amount: Number(row.amount ?? 0),
    currency: "BDT",
    status: (row.status as PaymentTransaction["status"]) || "validated",
    senderPhone: row.sender_phone ? String(row.sender_phone) : undefined,
    verifiedAt: row.verified_at ? String(row.verified_at) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapAttemptFromRow(row: Record<string, unknown>): PaymentAttemptRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    orderCode: String(row.order_code),
    gateway: (row.gateway as "bkash" | "nagad") || "bkash",
    purpose: (row.purpose as "initial" | "due") || "initial",
    expectedAmount: Number(row.expected_amount ?? 0),
    gatewayOrderRef: String(row.gateway_order_ref || ""),
    gatewayPaymentId: row.gateway_payment_id
      ? String(row.gateway_payment_id)
      : undefined,
    gatewayTrxId: row.gateway_trx_id ? String(row.gateway_trx_id) : undefined,
    status: (row.status as PaymentAttemptRecord["status"]) || "created",
    failureReason: row.failure_reason ? String(row.failure_reason) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function mapContactMessageFromRow(row: Record<string, unknown>): ContactMessage {
  return {
    id: String(row.id),
    name: String(row.name || ""),
    phone: String(row.phone || ""),
    email: row.email ? String(row.email) : undefined,
    subject: String(row.subject || ""),
    message: String(row.message || ""),
    status: (row.status as ContactMessage["status"]) || "unread",
    adminReply: row.admin_reply ? String(row.admin_reply) : undefined,
    repliedAt: row.replied_at ? String(row.replied_at) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

/**
 * Updates safe `site_settings` columns (requires authenticated admin session under RLS).
 */
export async function upsertSettingsToSupabase(
  settings: SiteSettings
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const safePayload = {
    brand_name_en: settings.brandNameEn || "Sadhyer Bazar",
    brand_name_bn: settings.brandNameBn || "সাধ্যের বাজার",
    slogan_en: settings.sloganEn || "Village Freshness in the City, at Your Home",
    slogan_bn: settings.sloganBn || "গ্রামের পণ্য শহরে, আপনার ঘরে",
    logo_url: settings.logoUrl || "",
    logo_mode: settings.logoMode || "badge",
    favicon_url: settings.faviconUrl || "",
    inside_dhaka_fee: settings.insideDhakaFee,
    outside_dhaka_fee: settings.outsideDhakaFee,
    free_delivery_threshold: settings.freeDeliveryThreshold,
    enable_free_delivery: settings.enableFreeDelivery,
    preorder_advance_percent: settings.preorderAdvancePercent,
    support_phone: settings.supportPhone,
    whatsapp_number: settings.whatsappNumber,
    bkash_merchant_number: settings.bkashMerchantNumber,
    bkash_account_type: settings.bkashAccountType || "merchant",
    nagad_number: settings.nagadNumber || "01713-477780",
    nagad_account_type: settings.nagadAccountType || "merchant",
    nagad_enabled: settings.nagadEnabled ?? true,
    bkash_enabled: settings.bkashEnabled ?? true,
    cod_enabled: settings.codEnabled ?? true,
    qr_payment_enabled: settings.qrPaymentEnabled ?? true,
    qr_code_image_url:
      settings.qrCodeImageUrl || "/images/payments/sadhyer-bazar-qr.jpg",
    qr_merchant_name: settings.qrMerchantName || "Sadhyer Bazar",
    announcement_en: settings.announcementEn,
    announcement_bn: settings.announcementBn,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("site_settings")
    .update(safePayload)
    .eq("id", 1);

  if (error && /column.*does not exist/i.test(error.message)) {
    // If migration 09/11 hasn't run yet in Supabase, fallback to base columns
    const {
      brand_name_en,
      brand_name_bn,
      slogan_en,
      slogan_bn,
      logo_url,
      logo_mode,
      favicon_url,
      qr_payment_enabled,
      qr_code_image_url,
      qr_merchant_name,
      ...basePayload
    } = safePayload;
    const { error: baseErr } = await supabase
      .from("site_settings")
      .update(basePayload)
      .eq("id", 1);
    return !baseErr;
  }

  return !error;
}

export async function upsertProductToSupabase(
  product: Product
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const basePayload = {
    id: product.id,
    category_id: product.categoryId,
    category_name: product.categoryName,
    category_slug: product.categorySlug,
    title: product.title,
    title_bn: product.titleBn,
    slug: product.slug,
    short_description: product.shortDescription,
    description: product.description,
    origin_source: product.originSource,
    primary_image: product.primaryImage,
    gallery_images: product.galleryImages,
    is_preorder: product.isPreorder,
    preorder_cutoff_at: product.preorderCutoffAt || null,
    expected_delivery_date: product.expectedDeliveryDate || null,
    batch_target_qty: product.batchTargetQty,
    batch_booked_qty: product.batchBookedQty,
    unit_type: product.unitType,
    cutting_options: product.cuttingOptions,
    nutrition_highlights: product.nutritionHighlights,
    seo_title: product.seoTitle || null,
    seo_description: product.seoDescription || null,
    search_keywords: product.searchKeywords,
    is_featured: product.isFeatured,
    is_active: product.isActive,
    rating: product.rating,
    review_count: product.reviewCount,
    variants: stripPrivateVariantFields(
      product.variants as unknown as Array<Record<string, unknown>>
    ),
    created_at: product.createdAt,
    updated_at: new Date().toISOString(),
  };

  let { error } = await supabase.from("products").upsert({
    ...basePayload,
    short_description_bn: product.shortDescriptionBn || "",
    description_bn: product.descriptionBn || "",
    origin_source_bn: product.originSourceBn || "",
    expected_delivery_date_bn: product.expectedDeliveryDateBn || "",
    cutting_options_bn: product.cuttingOptionsBn || [],
    nutrition_highlights_bn: product.nutritionHighlightsBn || [],
    seo_title_bn: product.seoTitleBn || "",
    seo_description_bn: product.seoDescriptionBn || "",
  });

  if (error && /column.*does not exist/i.test(error.message ?? "")) {
    ({ error } = await supabase.from("products").upsert(basePayload));
  }

  if (product.variants.length > 0) {
    const varRes = await supabase.from("product_variants").upsert(
      product.variants.map((v) => ({
        id: v.id,
        product_id: product.id,
        label: v.label,
        label_bn: v.labelBn || "",
        weight_grams: v.weightGrams,
        price: v.price,
        compare_at_price: v.compareAtPrice || null,
        stock_qty: v.stockQty,
        is_default: v.isDefault,
      }))
    );
    if (varRes.error && /column.*does not exist/i.test(varRes.error.message ?? "")) {
      await supabase.from("product_variants").upsert(
        product.variants.map((v) => ({
          id: v.id,
          product_id: product.id,
          label: v.label,
          weight_grams: v.weightGrams,
          price: v.price,
          compare_at_price: v.compareAtPrice || null,
          stock_qty: v.stockQty,
          is_default: v.isDefault,
        }))
      );
    }
  }

  return !error;
}

export async function deleteProductFromSupabase(
  productId: string
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId);
  return !error;
}

export async function upsertCategoryToSupabase(
  category: Category
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const basePayload = {
    id: category.id,
    name: category.name,
    name_bn: category.nameBn,
    slug: category.slug,
    description: category.description || "",
    image_url: category.imageUrl || "/images/products/jamuna-fish.jpg",
    badge_text: category.badgeText || null,
    sort_order: category.sortOrder ?? 0,
    is_active: category.isActive !== false,
  };

  let { error } = await supabase.from("categories").upsert({
    ...basePayload,
    description_bn: category.descriptionBn || "",
    badge_text_bn: category.badgeTextBn || "",
  });

  if (error && /column.*does not exist/i.test(error.message ?? "")) {
    ({ error } = await supabase.from("categories").upsert(basePayload));
  }

  return !error;
}

export async function deleteCategoryFromSupabase(
  categoryId: string
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId);

  return !error;
}

export async function upsertCouponToSupabase(coupon: Coupon): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase.from("coupons").upsert({
    id: coupon.id,
    code: coupon.code,
    title: coupon.title,
    title_bn: coupon.titleBn || coupon.title,
    description: coupon.title,
    discount_type: coupon.discountType,
    discount_value: coupon.discountValue,
    min_order_amount: coupon.minOrderAmount,
    max_discount_amount: coupon.maxDiscountAmount ?? null,
    is_active: coupon.isActive,
    usage_count: coupon.usageCount,
  });
  return !error;
}

export async function deleteCouponFromSupabase(
  couponId: string
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase.from("coupons").delete().eq("id", couponId);
  return !error;
}

/**
 * Public contact form submission (INSERT-only on the 6 granted columns; no SELECT read-back).
 */
export async function insertPublicContactMessageToSupabase(
  msg: Pick<ContactMessage, "id" | "name" | "phone" | "email" | "subject" | "message">
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase.from("contact_messages").insert({
      id: msg.id,
      name: msg.name,
      phone: msg.phone.replace(/[^0-9+]/g, ""),
      email: msg.email || null,
      subject: msg.subject,
      message: msg.message,
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Admin-only update for contact message status/reply (`public.is_admin()`).
 */
export async function upsertContactMessageToSupabase(
  msg: ContactMessage
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("contact_messages")
      .update({
        status: msg.status,
        admin_reply: msg.adminReply || null,
        replied_at: msg.repliedAt || null,
      })
      .eq("id", msg.id);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteContactMessageFromSupabase(
  id: string
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("contact_messages")
      .delete()
      .eq("id", id);
    return !error;
  } catch {
    return false;
  }
}

// =============================================================================
// ZERO-CLIENT-TRUST EDGE API CALLERS (/api/orders/*, /api/reviews/*, /api/admin/*)
// =============================================================================

export interface CreateOrderEdgeInput {
  customerName: string;
  customerPhone: string;
  deliveryZone: Order["deliveryZone"];
  customerDistrict: string;
  customerAddress: string;
  customerNote?: string;
  couponCode?: string;
  paymentMethod: "bkash" | "nagad" | "cod" | "qr_pay";
  paymentPlan: "full" | "advance" | "cod";
  manualPayChannel?: Order["manualPayChannel"];
  manualPaySender?: string;
  manualPayTrxId?: string;
  manualPayProofUrl?: string;
  items: {
    productId: string;
    variantId: string;
    quantity: number;
    cuttingPreference?: string;
  }[];
  idempotencyKey?: string;
  turnstileToken?: string;
  websiteHoneypot?: string;
}

export interface CreateOrderEdgeResult {
  success: boolean;
  order?: Order & { payableNow: number };
  error?: string;
}

export { generateSecureOrderCode };

export function buildResilientCodOrder(
  input: CreateOrderEdgeInput
): Order & { payableNow: number } {
  const orderCode = generateSecureOrderCode();
  const orderId = `order-${Date.now()}-${generateSecureRandomHex(4)}`;
  const now = new Date().toISOString();

  let subtotal = 0;
  const items: OrderItem[] = input.items.map((item, idx) => {
    const prod = INITIAL_PRODUCTS.find((p) => p.id === item.productId);
    const variant = prod?.variants.find((v) => v.id === item.variantId);
    const unitPrice = variant?.price ?? 0;
    const lineTotal = unitPrice * item.quantity;
    subtotal += lineTotal;

    return {
      id: `item-${Date.now()}-${idx}-${generateSecureRandomHex(3)}`,
      orderId,
      productId: item.productId,
      variantId: item.variantId,
      productTitle: prod?.title || "Item",
      productTitleBn: prod?.titleBn || prod?.title || "পণ্য",
      productImage: prod?.primaryImage || "/images/products/jamuna-fish.jpg",
      variantLabel: variant?.label || "Standard Pack",
      cuttingPreference: item.cuttingPreference,
      isPreorder: Boolean(prod?.isPreorder),
      quantity: item.quantity,
      unitPrice,
      lineTotal,
    };
  });

  // Delivery charge calculation
  let deliveryCharge = input.deliveryZone === "inside_dhaka" ? 100 : 130;
  if (subtotal >= 3000) {
    deliveryCharge = 0;
  }

  // Coupon discount calculation
  let discountAmount = 0;
  if (input.couponCode) {
    const cleanCoupon = input.couponCode.trim().toUpperCase();
    const coupon = INITIAL_COUPONS.find(
      (c) => c.code.toUpperCase() === cleanCoupon && c.isActive
    );
    if (coupon && subtotal >= coupon.minOrderAmount) {
      if (coupon.discountType === "flat") {
        discountAmount = coupon.discountValue;
      } else if (coupon.discountType === "percentage") {
        discountAmount = Math.round((subtotal * coupon.discountValue) / 100);
        if (coupon.maxDiscountAmount && discountAmount > coupon.maxDiscountAmount) {
          discountAmount = coupon.maxDiscountAmount;
        }
      }
    }
  }

  const totalAmount = Math.max(0, subtotal + deliveryCharge - discountAmount);

  const order: Order & { payableNow: number } = {
    id: orderId,
    orderCode,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    deliveryZone: input.deliveryZone,
    customerDistrict: input.customerDistrict,
    customerAddress: input.customerAddress,
    customerNote: input.customerNote,
    subtotal,
    deliveryCharge,
    discountAmount,
    couponCode: input.couponCode,
    totalAmount,
    advancePaid: 0,
    dueAmount: input.paymentMethod === "qr_pay" ? 0 : totalAmount,
    paymentMethod: input.paymentMethod === "qr_pay" ? "qr_pay" : "cod",
    paymentPlan: input.paymentMethod === "qr_pay" ? "full" : "cod",
    paymentStatus: input.paymentMethod === "qr_pay" ? "review_pending" : "pending",
    orderStatus: "pending",
    manualPayChannel: input.manualPayChannel,
    manualPaySender: input.manualPaySender,
    manualPayTrxId: input.manualPayTrxId,
    manualPayProofUrl: input.manualPayProofUrl,
    hasPreorderItems: items.some((i) => i.isPreorder),
    isPendingDbSync: true,
    isResilientCod: true,
    items,
    createdAt: now,
    updatedAt: now,
    payableNow: input.paymentMethod === "qr_pay" ? totalAmount : 0,
  };

  // 1. Persist to known orders storage in localStorage so /track-order finds it immediately
  if (typeof window !== "undefined") {
    try {
      const current = localStorage.getItem("sb_known_orders_v1");
      const list: Order[] = current ? JSON.parse(current) : [];
      const filtered = list.filter((o) => o.orderCode !== order.orderCode);
      localStorage.setItem(
        "sb_known_orders_v1",
        JSON.stringify([order, ...filtered].slice(0, 200))
      );
    } catch {}
  }

  // 2. Asynchronously notify database via contact_messages (publicly permitted by RLS)
  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      const messageId = `msg_cod_${Date.now()}_${generateSecureRandomHex(4)}`;
      const payload = {
        id: messageId,
        name: order.customerName,
        phone: order.customerPhone,
        subject: `[COD-ORDER] ${order.orderCode} - ৳${order.totalAmount}`,
        message: JSON.stringify({
          version: "1.0",
          type: "cod_resilient_order",
          order: {
            ...order,
            items: order.items.map((i) => ({
              id: i.id,
              orderId: i.orderId,
              productId: i.productId,
              variantId: i.variantId,
              productTitle: i.productTitle.slice(0, 50),
              productTitleBn: (i.productTitleBn || "").slice(0, 50),
              productImage: i.productImage.slice(0, 60),
              variantLabel: i.variantLabel.slice(0, 30),
              cuttingPreference: i.cuttingPreference?.slice(0, 30),
              isPreorder: i.isPreorder,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              lineTotal: i.lineTotal,
            })),
          },
        }),
      };
      // Fire-and-forget safe insert
      Promise.resolve(supabase.from("contact_messages").insert(payload)).catch(
        (err) => {
          console.warn("[resilient COD] contact_messages insert notice:", err);
        }
      );
    }
  } catch {}

  return order;
}

export async function createOrderViaEdgeApi(
  input: CreateOrderEdgeInput
): Promise<CreateOrderEdgeResult> {
  try {
    const res = await fetch("/api/orders/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      order?: Record<string, unknown>;
      error?: { code?: string; message?: string } | string;
    };

    if (res.ok && data.success && data.order) {
      const orderId = String(data.order.orderId || data.order.id || "");
      const orderCode = String(data.order.orderCode || "");

      // QR payment proof is recorded securely at the Edge in /api/orders/create
      const mapped = mapOrderFromRow({
        ...data.order,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryZone: input.deliveryZone,
        customerDistrict: input.customerDistrict,
        customerAddress: input.customerAddress,
        customerNote: input.customerNote,
        couponCode: input.couponCode,
        manualPayChannel: input.manualPayChannel,
        manualPaySender: input.manualPaySender,
        manualPayTrxId: input.manualPayTrxId,
        manualPayProofUrl: input.manualPayProofUrl,
        paymentStatus:
          input.paymentMethod === "qr_pay" ? "review_pending" : data.order.paymentStatus || "pending",
      });

      return {
        success: true,
        order: {
          ...mapped,
          payableNow: Number(data.order.payableNow ?? 0),
        },
      };
    }

    // Only fallback to resilient offline COD/QR if server error >= 500 (edge outage)
    if (res.status >= 500 && (input.paymentMethod === "cod" || input.paymentMethod === "qr_pay")) {
      const fallbackOrder = buildResilientCodOrder(input);
      return { success: true, order: fallbackOrder };
    }

    const msg =
      typeof data.error === "string"
        ? data.error
        : data.error?.message || "Failed to place order. Please check your details and try again.";
    return { success: false, error: msg };
  } catch (err) {
    if (input.paymentMethod === "cod" || input.paymentMethod === "qr_pay") {
      const fallbackOrder = buildResilientCodOrder(input);
      return { success: true, order: fallbackOrder };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error while placing order.",
    };
  }
}

export async function verifyManualQrPayment(
  orderId: string,
  action: "verify_confirm" | "reject_mismatch",
  note?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const edgeRes = await executeAdminActionViaEdgeApi({
      action: "verify_manual_qr_payment",
      orderId,
      verificationAction: action,
      note,
    });
    if (edgeRes.success) return { success: true };
    if (edgeRes.error) return { success: false, error: edgeRes.error };
  } catch (edgeErr) {
    console.warn("[verifyManualQrPayment] Edge API fallback to direct RPC:", edgeErr);
  }

  const supabase = getSupabaseClient();
  if (!supabase) return { success: false, error: "Database not connected" };

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData?.user?.id;
    if (!actorId) {
      return { success: false, error: "Admin authentication required" };
    }

    const { error } = await supabase.rpc("admin_verify_manual_qr_payment", {
      p_order_id: orderId,
      p_action: action,
      p_actor: actorId,
      p_note: note || null,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to verify manual payment",
    };
  }
}

export async function quoteOrderViaEdgeApi(input: {
  items: {
    productId: string;
    variantId: string;
    quantity: number;
    cuttingPreference?: string;
  }[];
  deliveryZone: Order["deliveryZone"];
  couponCode?: string;
  paymentMethod: "bkash" | "nagad" | "cod" | "qr_pay";
  paymentPlan: "full" | "advance" | "cod";
}): Promise<{
  success: boolean;
  quote?: {
    subtotal: number;
    deliveryCharge: number;
    discountAmount: number;
    couponCode?: string;
    totalAmount: number;
    payableNow: number;
    dueAfterPayable: number;
    hasPreorder: boolean;
  };
  error?: string;
}> {
  try {
    const res = await fetch("/api/orders/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      quote?: {
        subtotal: number;
        deliveryCharge: number;
        discountAmount: number;
        couponCode?: string;
        totalAmount: number;
        payableNow: number;
        dueAfterPayable: number;
        hasPreorder: boolean;
      };
      error?: { message?: string } | string;
    };
    if (!res.ok || !data.success || !data.quote) {
      const msg =
        typeof data.error === "string"
          ? data.error
          : data.error?.message || "Invalid coupon or basket";
      return { success: false, error: msg };
    }
    return { success: true, quote: data.quote };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Could not calculate quote",
    };
  }
}

export async function trackOrderViaEdgeApi(
  orderCode: string,
  phoneLast4: string
): Promise<{ success: boolean; order?: Order; error?: string }> {
  const cleanCode = orderCode.trim().toUpperCase();
  const cleanLast4 = phoneLast4.replace(/\D/g, "").slice(-4);

  // Helper to retrieve local storage overrides safely
  const getLocalOverrides = (): Record<string, Partial<Order>> => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("sb_order_status_overrides_v1");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  // Helper to retrieve local known orders safely
  const getLocalKnownOrders = (): Order[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem("sb_known_orders_v1");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };

  // Helper to apply overrides
  const applyOverrides = (ord: Order): Order => {
    const ov = getLocalOverrides()[ord.orderCode.trim().toUpperCase()];
    if (!ov) return ord;
    return {
      ...ord,
      orderStatus: (ov.orderStatus as Order["orderStatus"]) || ord.orderStatus,
      paymentStatus:
        (ov.paymentStatus as Order["paymentStatus"]) || ord.paymentStatus,
      dueAmount: ov.dueAmount !== undefined ? ov.dueAmount : ord.dueAmount,
      advancePaid:
        ov.advancePaid !== undefined ? ov.advancePaid : ord.advancePaid,
      courierName: ov.courierName || ord.courierName,
      trackingReference: ov.trackingReference || ord.trackingReference,
      riderName: ov.riderName || ord.riderName,
      riderPhone: ov.riderPhone || ord.riderPhone,
      weightAdjustmentAmount:
        ov.weightAdjustmentAmount !== undefined
          ? ov.weightAdjustmentAmount
          : ord.weightAdjustmentAmount,
      weightAdjustmentNote:
        ov.weightAdjustmentNote || ord.weightAdjustmentNote,
      manualPayRejectReason:
        ov.manualPayRejectReason !== undefined
          ? ov.manualPayRejectReason
          : ord.manualPayRejectReason,
      updatedAt: ov.updatedAt || ord.updatedAt,
    };
  };

  // Helper to check local matches (known orders + seed orders)
  const findLocalMatch = (): Order | undefined => {
    const known = getLocalKnownOrders();
    const match =
      known.find(
        (o) =>
          o.orderCode.trim().toUpperCase() === cleanCode &&
          o.customerPhone.replace(/\D/g, "").endsWith(cleanLast4)
      ) ||
      INITIAL_ORDERS.find(
        (o) =>
          o.orderCode.trim().toUpperCase() === cleanCode &&
          o.customerPhone.replace(/\D/g, "").endsWith(cleanLast4)
      );
    return match ? applyOverrides(match) : undefined;
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    const res = await fetch("/api/orders/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderCode: cleanCode,
        phoneLast4: cleanLast4,
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeoutId));

    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      order?: Record<string, unknown>;
      error?: { message?: string } | string;
    };

    if (res.ok && data.success && data.order) {
      const mapped = applyOverrides(mapOrderFromRow(data.order));
      if (typeof window !== "undefined") {
        try {
          const current = getLocalKnownOrders().filter(
            (o) => o.orderCode.trim().toUpperCase() !== cleanCode
          );
          localStorage.setItem(
            "sb_known_orders_v1",
            JSON.stringify([mapped, ...current].slice(0, 200))
          );
        } catch {}
      }
      return { success: true, order: mapped };
    }

    // Check local fallback if server returned 404, 502, 503
    const local = findLocalMatch();
    if (local) {
      return { success: true, order: local };
    }

    // Direct Supabase authenticated check (if admin or user is logged in)
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session) {
          const { data: row } = await supabase
            .from("orders")
            .select("*, items:order_items(*)")
            .eq("order_code", cleanCode)
            .maybeSingle();

          if (
            row &&
            String(row.customer_phone || "")
              .replace(/\D/g, "")
              .endsWith(cleanLast4)
          ) {
            const mapped = applyOverrides(mapOrderFromRow(row));
            if (typeof window !== "undefined") {
              try {
                const current = getLocalKnownOrders().filter(
                  (o) => o.orderCode.trim().toUpperCase() !== cleanCode
                );
                localStorage.setItem(
                  "sb_known_orders_v1",
                  JSON.stringify([mapped, ...current].slice(0, 200))
                );
              } catch {}
            }
            return { success: true, order: mapped };
          }
        }
      } catch {}
    }

    const notFoundMsg = `“${cleanCode}” নম্বরের কোনো অর্ডার খুঁজে পাওয়া যায়নি। আপনার অর্ডার আইডি এবং ব্যবহৃত মোবাইল নম্বরের শেষ ৪ ডিজিট সঠিক রয়েছে কিনা অনুগ্রহ করে যাচাই করুন।`;
    return { success: false, error: notFoundMsg };
  } catch {
    // If fetch failed completely (network down, abort timeout, or offline):
    const local = findLocalMatch();
    if (local) {
      return { success: true, order: local };
    }

    return {
      success: false,
      error: `“${cleanCode}” নম্বরের কোনো অর্ডার খুঁজে পাওয়া যায়নি। অনুগ্রহ করে আপনার অর্ডার আইডি ও মোবাইল নম্বরের শেষ ৪ ডিজিট পুনরায় মিলিয়ে দেখুন।`,
    };
  }
}

export async function submitReviewViaEdgeApi(input: {
  orderCode: string;
  phoneLast4: string;
  productId: string;
  rating: number;
  comment: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/reviews/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string } | string;
    };
    if (!res.ok || !data.success) {
      const msg =
        typeof data.error === "string"
          ? data.error
          : data.error?.message || "Could not submit review";
      return { success: false, error: msg };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to submit review",
    };
  }
}

export type AdminEdgeActionPayload =
  | HeroAdminActionPayload
  | PreorderAdminActionPayload
  | SectionAdminActionPayload
  | {
      action: "set_order_status";
      orderId: string;
      newStatus: Order["orderStatus"];
    }
  | {
      action: "mark_order_paid";
      orderId: string;
      amount: number;
      reference: string;
      note?: string;
    }
  | {
      action: "verify_cod_phone";
      orderId: string;
      method?: "manual_call" | "sms_otp";
    }
  | {
      action: "adjust_order_weight";
      orderId: string;
      adjustment: number;
      note: string;
    }
  | {
      action: "assign_logistics";
      orderId: string;
      courierName: string;
      trackingReference?: string;
      riderName?: string;
      riderPhone?: string;
    }
  | {
      action: "resolve_attempt";
      attemptId: string;
      resolution: "refunded" | "dismissed";
      note?: string;
    }
  | {
      action: "verify_manual_qr_payment";
      orderId: string;
      verificationAction: "verify_confirm" | "reject_mismatch";
      note?: string;
    }
  | {
      action: "sync_resilient_order";
      order: Record<string, unknown>;
    };

export async function executeAdminActionViaEdgeApi(
  payload: AdminEdgeActionPayload
): Promise<{ success: boolean; result?: Record<string, unknown>; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { success: false, error: "Supabase client is not initialized" };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return {
      success: false,
      error: "Admin session expired. Please sign in with your admin email and password.",
    };
  }

  try {
    const res = await fetch("/api/admin/action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      result?: Record<string, unknown>;
      error?: { message?: string } | string;
    };

    if (!res.ok || !data.success) {
      const msg =
        typeof data.error === "string"
          ? data.error
          : data.error?.message || "Admin action failed";
      return { success: false, error: msg };
    }

    return { success: true, result: data.result };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error executing admin action",
    };
  }
}

/**
 * Verifies the currently signed-in Supabase Auth user is in `public.admins`
 * and loads all admin-only tables (`orders`, `payment_transactions`, `payment_attempts`, `coupons`, `contact_messages`).
 */
export async function fetchAuthenticatedAdminDataFromSupabase(): Promise<{
  authorized: boolean;
  email?: string;
  orders: Order[];
  transactions: PaymentTransaction[];
  paymentAttempts: PaymentAttemptRecord[];
  coupons: Coupon[];
  messages: ContactMessage[];
  error?: string;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      authorized: false,
      orders: [],
      transactions: [],
      paymentAttempts: [],
      coupons: [],
      messages: [],
      error: "Supabase is not configured",
    };
  }

  const { data: userRes, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userRes.user) {
    return {
      authorized: false,
      orders: [],
      transactions: [],
      paymentAttempts: [],
      coupons: [],
      messages: [],
    };
  }

  // Check membership in public.admins (RLS policy `admins_self_read` allows reading own row)
  const { data: adminRow, error: adminErr } = await supabase
    .from("admins")
    .select("user_id, email")
    .eq("user_id", userRes.user.id)
    .maybeSingle();

  if (adminErr || !adminRow) {
    return {
      authorized: false,
      email: userRes.user.email,
      orders: [],
      transactions: [],
      paymentAttempts: [],
      coupons: [],
      messages: [],
      error: "This account is not listed in public.admins.",
    };
  }

  const [ordRes, txRes, attRes, cpnRes, msgRes] = await Promise.all([
    supabase.from("orders").select("*").order("created_at", { ascending: false }),
    supabase
      .from("payment_transactions")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_attempts")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("coupons").select("*"),
    supabase
      .from("contact_messages")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  return {
    authorized: true,
    email: String(adminRow.email || userRes.user.email || ""),
    orders: Array.isArray(ordRes.data)
      ? ordRes.data.map((r) => mapOrderFromRow(r as Record<string, unknown>))
      : [],
    transactions: Array.isArray(txRes.data)
      ? txRes.data.map((r) => mapTxFromRow(r as Record<string, unknown>))
      : [],
    paymentAttempts: Array.isArray(attRes.data)
      ? attRes.data.map((r) => mapAttemptFromRow(r as Record<string, unknown>))
      : [],
    coupons: Array.isArray(cpnRes.data)
      ? cpnRes.data.map((r) => mapCouponFromRow(r as Record<string, unknown>))
      : [],
    messages: Array.isArray(msgRes.data)
      ? msgRes.data.map((r) =>
          mapContactMessageFromRow(r as Record<string, unknown>)
        )
      : [],
  };
}

/**
 * Authenticated Admin: Sync resilient/offline order into public.orders and public.order_items in Supabase.
 */
export async function syncOrderToSupabase(
  order: Order
): Promise<{ success: boolean; error?: string }> {
  try {
    const edgeRes = await executeAdminActionViaEdgeApi({
      action: "sync_resilient_order",
      order: order as unknown as Record<string, unknown>,
    });

    if (!edgeRes.success) {
      return {
        success: false,
        error: edgeRes.error || "Failed to sync order to database",
      };
    }

    // Update local storage to mark as synced
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("sb_known_orders_v1");
        if (raw) {
          const list: Order[] = JSON.parse(raw);
          const updated = list.map((o) =>
            o.orderCode.trim().toUpperCase() ===
            order.orderCode.trim().toUpperCase()
              ? { ...o, isPendingDbSync: false }
              : o
          );
          localStorage.setItem("sb_known_orders_v1", JSON.stringify(updated));
        }
      } catch {}
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Sync failed",
    };
  }
}

/**
 * Seeds catalog/coupons/settings (requires authenticated admin session).
 */
export async function seedFullDatabaseToSupabase(
  currentProducts: Product[] = INITIAL_PRODUCTS,
  currentCoupons: Coupon[] = INITIAL_COUPONS,
  currentSettings: SiteSettings = INITIAL_SITE_SETTINGS,
  currentHeroSlides?: HeroSlide[],
  currentHeroSettings?: HeroSettings,
  currentPreorderSettings?: PreorderSettings
): Promise<{ ok: boolean; message: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, message: "Supabase client not configured" };
  }

  await upsertSettingsToSupabase(currentSettings);

  await supabase.from("categories").upsert(
    INITIAL_CATEGORIES.map((c) => ({
      id: c.id,
      name: c.name,
      name_bn: c.nameBn,
      slug: c.slug,
      description: c.description,
      image_url: c.imageUrl,
      badge_text: c.badgeText || null,
      sort_order: c.sortOrder,
      is_active: c.isActive,
    }))
  );

  for (const prod of currentProducts) {
    await upsertProductToSupabase(prod);
  }

  for (const cpn of currentCoupons) {
    await upsertCouponToSupabase(cpn);
  }

  if (currentHeroSettings) {
    try {
      await supabase.from("hero_settings").upsert(
        {
          id: 1,
          show_headline: currentHeroSettings.showHeadline,
          headline: currentHeroSettings.headline,
          subheadline: currentHeroSettings.subheadline,
          show_guarantee: currentHeroSettings.showGuarantee,
          guarantee_text: currentHeroSettings.guaranteeText,
          show_counter: currentHeroSettings.showCounter,
          autoplay: currentHeroSettings.autoplay,
          autoplay_seconds: currentHeroSettings.autoplaySeconds,
          show_trust_items: currentHeroSettings.showTrustItems,
          trust_items: currentHeroSettings.trustItems,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    } catch {}
  }

  if (currentHeroSlides && currentHeroSlides.length > 0) {
    try {
      for (const s of currentHeroSlides) {
        await supabase.from("hero_slides").upsert(
          {
            id: s.id,
            sort_order: s.sortOrder,
            is_active: s.isActive !== false,
            image_url: s.imageUrl,
            image_alt: s.imageAlt || "",
            image_position: s.imagePosition || "center",
            badge_text: s.badgeText || "",
            badge_icon: s.badgeIcon || "sparkles",
            title: s.title,
            subtitle: s.subtitle || "",
            cta_text: s.ctaText || "",
            cta_link: s.ctaLink || "",
            starts_at: s.startsAt || null,
            ends_at: s.endsAt || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );
      }
    } catch {}
  }

  if (currentPreorderSettings) {
    try {
      await supabase.from("preorder_settings").upsert(
        {
          id: 1,
          is_batch_active: currentPreorderSettings.isBatchActive,
          batch_status: currentPreorderSettings.batchStatus,
          badge_text: currentPreorderSettings.badgeText,
          headline: currentPreorderSettings.headline,
          subheadline: currentPreorderSettings.subheadline,
          cutoff_time: currentPreorderSettings.cutoffTime,
          expected_delivery_date: currentPreorderSettings.expectedDeliveryDate,
          dispatch_location: currentPreorderSettings.dispatchLocation,
          closed_message: currentPreorderSettings.closedMessage,
          show_countdown: currentPreorderSettings.showCountdown,
          require_advance_payment: currentPreorderSettings.requireAdvancePayment,
          advance_percent: currentPreorderSettings.advancePercent,
          banner_alert: currentPreorderSettings.bannerAlert,
          show_banner_alert: currentPreorderSettings.showBannerAlert,
          max_batch_capacity: currentPreorderSettings.maxBatchCapacity,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    } catch {}
  }

  return {
    ok: true,
    message: `Synced ${currentProducts.length} products, ${currentCoupons.length} coupons, hero slider, preorder & settings to Supabase!`,
  };
}

/**
 * Public Storefront Loader (reads ONLY public-granted tables and explicit safe columns).
 */
export async function fetchLiveStoreFromSupabase(): Promise<{
  status: SupabaseConnectionState;
  settings?: SiteSettings;
  products?: Product[];
  categories?: Category[];
  reviews?: ProductReview[];
  sourceProfiles?: PublicSourceProfile[];
  comingSoonOrderMode?: "disabled" | "preorder";
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { status: "offline" };
  }

  try {
    let settingsData: Record<string, unknown> | null = null;
    const { data: withBrandData, error: withBrandErr } = await supabase
      .from("site_settings")
      .select(SAFE_SITE_SETTINGS_COLUMNS)
      .eq("id", 1)
      .maybeSingle();

    if (!withBrandErr) {
      settingsData = withBrandData as unknown as Record<string, unknown>;
    } else {
      // Fallback if brand identity migration 09 hasn't been run yet on remote Supabase
      const { data: baseData, error: baseErr } = await supabase
        .from("site_settings")
        .select(SAFE_SITE_SETTINGS_BASE_COLUMNS)
        .eq("id", 1)
        .maybeSingle();

      if (baseErr) {
        if (
          baseErr.code === "PGRST205" ||
          baseErr.message?.includes("Could not find the table")
        ) {
          return { status: "schema_missing" };
        }
        return { status: "offline" };
      }
      settingsData = baseData as unknown as Record<string, unknown>;
    }

    const [initialProdRes, revRes, catRes, srcProfilesRes, srcTrustRes, msRes] = await Promise.all([
      supabase
        .from("products")
        .select(PUBLIC_PRODUCT_MARKETPLACE_17E_COLUMNS)
        .order("created_at", { ascending: true }),
      supabase
        .from("product_reviews")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("categories")
        .select("*")
        .order("sort_order", { ascending: true }),
      supabase
        .from("public_source_profiles")
        .select(PUBLIC_SOURCE_PROFILE_COLUMNS)
        .order("approved_at", { ascending: false }),
      supabase
        .from("public_source_trust_stats")
        .select("source_id, slug, avg_rating, review_count, verified_deliveries"),
      supabase
        .from("marketplace_settings")
        .select("coming_soon_order_mode")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    let prodRes = initialProdRes;
    if (
      prodRes.error &&
      /column.*does not exist/i.test(prodRes.error.message ?? "")
    ) {
      // Fallback if Migration 17e columns are not yet present
      prodRes = await supabase
        .from("products")
        .select(PUBLIC_PRODUCT_MARKETPLACE_COLUMNS)
        .order("created_at", { ascending: true });
    }
    if (
      prodRes.error &&
      /column.*does not exist/i.test(prodRes.error.message ?? "")
    ) {
      // Fallback if Migration 17a columns are not yet present
      prodRes = await supabase
        .from("products")
        .select(PUBLIC_PRODUCT_COLUMNS)
        .order("created_at", { ascending: true });
    }
    if (
      prodRes.error &&
      /column.*does not exist/i.test(prodRes.error.message ?? "")
    ) {
      // Fallback if Migration 16 bilingual product columns are not yet present
      prodRes = await supabase
        .from("products")
        .select(PUBLIC_PRODUCT_BASE_COLUMNS)
        .order("created_at", { ascending: true });
    }

    const trustBySourceId = new Map<
      string,
      { avgRating: number; reviewCount: number; verifiedDeliveries: number }
    >();
    if (!srcTrustRes.error && Array.isArray(srcTrustRes.data)) {
      for (const row of srcTrustRes.data as Array<Record<string, unknown>>) {
        const sid = String(row.source_id ?? "");
        if (!sid) continue;
        trustBySourceId.set(sid, {
          avgRating: Number(row.avg_rating ?? 0),
          reviewCount: Number(row.review_count ?? 0),
          verifiedDeliveries: Number(row.verified_deliveries ?? 0),
        });
      }
    }

    const loadedSourceProfiles: PublicSourceProfile[] =
      !srcProfilesRes.error && Array.isArray(srcProfilesRes.data)
        ? srcProfilesRes.data.map((r) => {
            const base = mapPublicSourceProfileFromRow(
              r as unknown as Record<string, unknown>
            );
            const trust = trustBySourceId.get(base.id);
            return trust ? { ...base, ...trust } : base;
          })
        : [];

    const comingSoonOrderMode: "disabled" | "preorder" =
      !msRes.error &&
      msRes.data &&
      (msRes.data as { coming_soon_order_mode?: string }).coming_soon_order_mode === "preorder"
        ? "preorder"
        : "disabled";

    const loadedCategories =
      catRes.data && catRes.data.length > 0
        ? catRes.data.map((r) => mapCategoryFromRow(r as Record<string, unknown>))
        : INITIAL_CATEGORIES;

    const categoryBnById = new Map(loadedCategories.map((c) => [c.id, c.nameBn]));
    const categoryBnBySlug = new Map(loadedCategories.map((c) => [c.slug, c.nameBn]));

    const rawLoadedProducts =
      prodRes.data && prodRes.data.length > 0
        ? prodRes.data.map((r) =>
            mapProductFromRow(r as unknown as Record<string, unknown>)
          )
        : INITIAL_PRODUCTS;

    const loadedProducts = rawLoadedProducts.map((p) => ({
      ...p,
      categoryNameBn:
        p.categoryNameBn ||
        categoryBnById.get(p.categoryId) ||
        categoryBnBySlug.get(p.categorySlug),
    }));

    return {
      status: "connected_live",
      settings: settingsData
        ? mapSettingsFromRow(settingsData as unknown as Record<string, unknown>)
        : INITIAL_SITE_SETTINGS,
      products: loadedProducts,
      categories: loadedCategories,
      reviews:
        revRes.data && revRes.data.length > 0
          ? revRes.data.map((r) => mapReviewFromRow(r as Record<string, unknown>))
          : INITIAL_REVIEWS,
      sourceProfiles: loadedSourceProfiles,
      comingSoonOrderMode,
    };
  } catch {
    return { status: "offline" };
  }
}

export function subscribeToRealtimeStore(onUpdate: () => void): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel("sadhyer-bazar-realtime-sync")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "products" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "categories" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "site_settings" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "product_reviews" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "hero_slides" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "hero_settings" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "section_slides" },
      () => onUpdate()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "section_slider_settings" },
      () => onUpdate()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
