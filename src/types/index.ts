export type DeliveryZone = "inside_dhaka" | "outside_dhaka";

export type PaymentMethod = "bkash" | "nagad" | "sslcommerz" | "cod" | "qr_pay";

export type ActiveCheckoutPaymentMethod = "cod" | "qr_pay";

export type PaymentPlan = "full" | "advance" | "cod";

export type PaymentStatus =
  | "pending"
  | "advance_paid"
  | "paid"
  | "failed"
  | "refunded"
  | "review_pending";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "awaiting_collection"
  | "collected"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "delivery_failed"
  | "returned";

export interface SiteSettings {
  id: number;
  // Brand Identity, Logo & Slogan
  brandNameEn?: string;
  brandNameBn?: string;
  sloganEn?: string;
  sloganBn?: string;
  logoUrl?: string;
  logoMode?: "custom" | "badge";
  faviconUrl?: string;
  insideDhakaFee: number;
  outsideDhakaFee: number;
  freeDeliveryThreshold: number;
  enableFreeDelivery: boolean;
  preorderAdvancePercent: number;
  supportPhone: string;
  whatsappNumber: string;
  bkashMerchantNumber: string;
  bkashAccountType: "merchant" | "personal" | "agent";
  nagadNumber: string;
  nagadAccountType: "merchant" | "personal";
  nagadEnabled: boolean;
  announcementEn: string;
  announcementBn: string;
  sslcommerzEnabled: boolean;
  sslcommerzStoreId?: string;
  sslcommerzIsLive?: boolean;
  bkashEnabled: boolean;
  bkashAppKey?: string;
  codEnabled: boolean;
  // Bangla QR Scan & Pay Configuration
  qrPaymentEnabled?: boolean;
  qrCodeImageUrl?: string;
  qrMerchantName?: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  nameBn: string;
  slug: string;
  description: string;
  descriptionBn?: string;
  imageUrl: string;
  badgeText?: string;
  badgeTextBn?: string;
  sortOrder: number;
  isActive: boolean;
  isPerishable?: boolean;
  requiresAdvancePayment?: boolean;
}

export interface ProductVariant {
  id: string;
  productId: string;
  label: string; // e.g., "500g Jar", "1kg Jar", "12 Pcs (1 Dozen)"
  labelBn?: string; // e.g., "৫০০ গ্রাম জার", "১ কেজি জার", "১২ পিস (১ ডজন)"
  weightGrams: number;
  price: number;
  compareAtPrice?: number;
  stockQty: number;
  isDefault: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryNameBn?: string;
  categorySlug: string;
  title: string;
  titleBn: string;
  slug: string;
  shortDescription: string;
  shortDescriptionBn?: string;
  description: string;
  descriptionBn?: string;
  originSource: string;
  originSourceBn?: string;
  primaryImage: string;
  galleryImages: string[];
  isPreorder: boolean;
  preorderCutoffAt?: string;
  expectedDeliveryDate?: string;
  expectedDeliveryDateBn?: string;
  batchTargetQty: number;
  batchBookedQty: number;
  unitType: "kg" | "liter" | "dozen" | "hali" | "piece" | "jar" | "pot" | "pack";
  cuttingOptions: string[]; // Canonical English keys sent to backend/admin procurement
  cuttingOptionsBn?: string[]; // Positional Bangla labels matching cuttingOptions[]
  nutritionHighlights: string[];
  nutritionHighlightsBn?: string[];
  seoTitle: string;
  seoTitleBn?: string;
  seoDescription: string;
  seoDescriptionBn?: string;
  searchKeywords: string[];
  isFeatured: boolean;
  isActive: boolean;
  rating: number;
  reviewCount: number;
  variants: ProductVariant[];
  // Safe public Source Marketplace fields (Migration 17a; NEVER includes source_price!)
  ownerType?: "admin" | "source";
  sourceId?: string;
  approvalStatus?: string;
  productionAddress?: string;
  productionAddressBn?: string;
  qualityNotes?: string;
  qualityNotesBn?: string;
  availabilityType?: "ready_now" | "coming_soon";
  availableFromDate?: string;
  sourcePreorderEnabled?: boolean;
  sourcePreorderAdvancePercent?: number;
  productSpecs?: Record<string, string>;
  createdAt: string;
}

export interface Coupon {
  id: string;
  code: string; // e.g. "SADHYER100", "JAMUNA10"
  title: string;
  titleBn?: string;
  discountType: "flat" | "percentage";
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number;
  isActive: boolean;
  usageCount: number;
}

export interface ProductReview {
  id: string;
  productId: string;
  orderCode: string;
  customerName: string;
  customerNameBn?: string;
  customerDistrict: string;
  customerDistrictBn?: string;
  rating: number;
  comment: string;
  commentBn?: string;
  isVerifiedPurchase: boolean;
  createdAt: string;
}

export interface CartItem {
  cartItemId: string; // composite of productId + variantId + cuttingPreference
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  titleBn: string;
  image: string;
  variantLabel: string;
  variantLabelBn?: string;
  cuttingPreference?: string;
  cuttingPreferenceBn?: string;
  unitPrice: number;
  compareAtPrice?: number;
  quantity: number;
  isPreorder: boolean;
  expectedDeliveryDate?: string;
  expectedDeliveryDateBn?: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  variantId: string;
  productTitle: string;
  productTitleBn: string;
  productImage: string;
  variantLabel: string;
  variantLabelBn?: string;
  cuttingPreference?: string;
  isPreorder: boolean;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  complaintWindowHours?: number;
  complaintDeadlineAt?: string | null;
  canComplain?: boolean;
}

export interface TrackedOrderComplaint {
  id: string;
  orderItemId: string;
  reason: string;
  status: "open" | "under_review" | "resolved_refund" | "resolved_partial" | "dismissed";
  compensationAmount: number;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface Order {
  id: string;
  orderCode: string; // e.g. "SB-2610-9X4K2"
  customerName: string;
  customerPhone: string;
  deliveryZone: DeliveryZone;
  customerDistrict: string;
  customerAddress: string;
  customerNote?: string;
  subtotal: number;
  deliveryCharge: number;
  discountAmount: number;
  couponCode?: string;
  weightAdjustmentAmount?: number; // + or - BDT adjustment after weighing fish/meat on scale
  weightAdjustmentNote?: string;
  totalAmount: number;
  advancePaid: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  paymentPlan: PaymentPlan;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  hasPreorderItems: boolean;
  transactionId?: string;
  // Manual Bangla QR Payment & Anti-Hacker Verification Details
  manualPayChannel?: "bkash" | "nagad" | "card_bank" | "upay" | "other";
  manualPaySender?: string;
  manualPayTrxId?: string;
  manualPayProofUrl?: string;
  manualPayVerifiedAt?: string;
  manualPayVerifiedBy?: string;
  manualPayRejectReason?: string;
  courierName?: string;
  trackingReference?: string;
  riderName?: string;
  riderPhone?: string;
  // Security & Anti-Fraud Engine
  fraudRiskScore?: number;
  isSuspicious?: boolean;
  reviewReasons?: string[];
  isPhoneVerified?: boolean;
  verificationMethod?: "manual_call" | "sms_otp" | "payment_gateway" | "unverified";
  idempotencyKey?: string;
  deliveredAt?: string;
  codCollectedAt?: string;
  isPendingDbSync?: boolean;
  isResilientCod?: boolean;
  items: OrderItem[];
  complaints?: TrackedOrderComplaint[];
  createdAt: string;
  updatedAt: string;
}

export interface ProcessedWebhookEvent {
  id: string;
  gateway: "bkash" | "nagad" | "sslcommerz";
  transactionId: string;
  orderCode: string;
  amount: number;
  currency: "BDT";
  payload?: Record<string, unknown>;
  processedAt: string;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  orderCode: string;
  gateway: "bkash" | "nagad" | "sslcommerz" | "manual_verify";
  transactionId: string;
  validationId?: string;
  amount: number;
  currency: "BDT";
  status: "initiated" | "validated" | "failed";
  senderPhone?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface ProcurementSummaryItem {
  productId: string;
  productTitle: string;
  productTitleBn: string;
  productImage: string;
  variantLabel: string;
  cuttingPreference?: string;
  isPreorder: boolean;
  totalQuantity: number;
  orderCount: number;
}

export type ContactMessageStatus = "unread" | "read" | "replied" | "archived";

export interface ContactMessage {
  id: string;
  name: string;
  phone: string;
  email?: string;
  subject: string;
  message: string;
  status: ContactMessageStatus;
  adminReply?: string;
  repliedAt?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Hero banner CMS (see supabase/migrations/*_06_hero_cms.sql, src/lib/hero/*)
// ---------------------------------------------------------------------------
import type { HeroIconKey, HeroImagePosition } from "@/lib/hero/schema";
export type { HeroIconKey, HeroImagePosition };

export interface HeroSlide {
  id: string;
  sortOrder: number;
  isActive: boolean;
  imageUrl: string;
  imageUrlEn?: string;
  imageAlt: string;
  imageAltEn?: string;
  imagePosition: HeroImagePosition;
  badgeText: string;
  badgeTextEn?: string;
  badgeIcon: HeroIconKey;
  title: string;
  titleEn?: string;
  subtitle: string;
  subtitleEn?: string;
  ctaText: string;
  ctaTextEn?: string;
  ctaLink: string;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt?: string;
}

export interface HeroTrustItem {
  icon: HeroIconKey;
  title: string;
  /** May contain {insideDhakaFee} / {outsideDhakaFee}; filled from live delivery settings. */
  subtitle: string;
}

export interface HeroSettings {
  showHeadline: boolean;
  headline: string;
  headlineEn?: string;
  subheadline: string;
  subheadlineEn?: string;
  showGuarantee: boolean;
  guaranteeText: string;
  guaranteeTextEn?: string;
  showCounter: boolean;
  autoplay: boolean;
  autoplaySeconds: number;
  showTrustItems: boolean;
  trustItems: HeroTrustItem[];
  trustItemsEn?: HeroTrustItem[];
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Pre-order batch & schedule CMS (see supabase/migrations/*_07_preorder_settings.sql)
// ---------------------------------------------------------------------------
import type {
  PreorderBatchStatus,
  PreorderSettingsInput,
} from "@/lib/preorder/schema";
export type { PreorderBatchStatus, PreorderSettingsInput };

export interface PreorderSettings {
  id: number;
  isBatchActive: boolean;
  batchStatus: PreorderBatchStatus;
  badgeText: string;
  badgeTextBn?: string;
  headline: string;
  headlineBn?: string;
  subheadline: string;
  subheadlineBn?: string;
  cutoffTime: string;
  expectedDeliveryDate: string;
  expectedDeliveryDateBn?: string;
  dispatchLocation: string;
  dispatchLocationBn?: string;
  closedMessage: string;
  closedMessageEn?: string;
  showCountdown: boolean;
  requireAdvancePayment: boolean;
  advancePercent: number;
  bannerAlert: string;
  bannerAlertEn?: string;
  showBannerAlert: boolean;
  maxBatchCapacity: number;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Homepage Section Sliders CMS (see supabase/migrations/*_12_section_sliders_cms.sql)
// ---------------------------------------------------------------------------
import type {
  DepartmentSectionKey,
  SectionBannerLayout,
  SectionSlideInput,
  SectionSliderSettingsInput,
} from "@/lib/sections/schema";
import type {
  SectionSlide,
  SectionSliderSettings,
  DepartmentMeta,
} from "@/lib/sections/content";

export type {
  DepartmentSectionKey,
  SectionBannerLayout,
  SectionSlideInput,
  SectionSliderSettingsInput,
  SectionSlide,
  SectionSliderSettings,
  DepartmentMeta,
};


