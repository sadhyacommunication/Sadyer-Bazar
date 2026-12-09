export type SourceStatus =
  | "pending"
  | "needs_info"
  | "approved"
  | "rejected"
  | "suspended";

export interface VerificationChecklist {
  nid_clear_name_match: boolean;
  face_photo_match: boolean;
  address_checked: boolean;
  phone_call_verified: boolean;
  field_visit_notes: string;
}

export interface AssignedCollectionHub {
  id: string;
  name: string;
  nameBn: string;
  district: string;
  upazila: string;
  address: string;
  managerName: string;
  managerPhone: string;
}

export interface SourceStatusResponse {
  registered: boolean;
  id?: string;
  slug?: string;
  status?: SourceStatus;
  fullName?: string;
  fullNameBn?: string;
  businessName?: string;
  businessNameBn?: string;
  profilePhotoUrl?: string;
  village?: string;
  unionName?: string;
  upazila?: string;
  district?: string;
  bio?: string;
  bioBn?: string;
  mobile?: string;
  email?: string;
  isServiceableDistrict?: boolean;
  rejectionReason?: string;
  nidUploaded?: boolean;
  nidPurged?: boolean;
  payoutChannel?: "bkash" | "nagad" | "bank" | null;
  payoutAccountNumber?: string;
  payoutAccountName?: string;
  payoutBankName?: string;
  payoutBranchName?: string;
  payoutAccountUpdatedAt?: string | null;
  authCollisionFlag?: boolean;
  selfDeliveryEnabled?: boolean;
  collectionHubId?: string | null;
  collectionHub?: AssignedCollectionHub | null;
  unreadNotifications?: number;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminSourceRecord {
  id: string;
  userId: string;
  slug: string;
  status: SourceStatus;
  fullName: string;
  fullNameBn: string;
  businessName: string;
  businessNameBn: string;
  profilePhotoUrl: string;
  village: string;
  unionName: string;
  upazila: string;
  district: string;
  isServiceableDistrict: boolean;
  bio: string;
  bioBn: string;
  mobile: string;
  email: string;
  hasNidFiles: boolean;
  nidPurgedAt: string | null;
  payoutChannel: "bkash" | "nagad" | "bank" | null;
  payoutAccountNumber: string;
  payoutAccountName: string;
  payoutBankName: string;
  payoutBranchName: string;
  payoutAccountUpdatedAt: string | null;
  verificationChecklist: VerificationChecklist;
  adminNote: string;
  rejectionReason: string;
  failedFulfillmentCount: number;
  authCollisionFlag: boolean;
  collectionHubId?: string | null;
  collectionHubName?: string | null;
  collectionHubDistrict?: string | null;
  selfDeliveryEnabled?: boolean;
  termsAcceptedAt: string;
  termsVersion: string;
  reviewedAt: string | null;
  approvedAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSourceCounts {
  total: number;
  pending: number;
  needsInfo: number;
  approved: number;
  rejected: number;
  suspended: number;
}

export interface MarketplaceSettingsData {
  comingSoonOrderMode: "disabled" | "preorder";
  payoutHoldHours: number;
  hideSellingPriceFromSource: boolean;
  serviceableDistricts: string[];
  defaultCollectionCost: number;
  defaultPackagingCost: number;
  updatedAt?: string;
}

export interface CategoryMarketplaceFlag {
  id: string;
  name: string;
  nameBn: string;
  slug: string;
  isActive: boolean;
  sourceSubmissionsEnabled: boolean;
  complaintWindowHours: number;
  isPerishable?: boolean;
  requiresAdvancePayment?: boolean;
  defaultMarginType?: "percent" | "flat";
  defaultMarginValue?: number;
}

export interface InAppNotification {
  id: string;
  eventKey: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  actionUrl: string;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export type ProductApprovalStatus =
  | "pending_review"
  | "content_approved"
  | "published"
  | "revision_requested"
  | "rejected"
  | "hidden"
  | "out_of_stock";

export type ProductUnitType =
  | "kg"
  | "liter"
  | "dozen"
  | "hali"
  | "piece"
  | "jar"
  | "pot"
  | "pack";

/** Public-safe view (`public.public_source_profiles`, approved sources ONLY — ZERO private fields!). */
export interface PublicSourceProfile {
  id: string;
  slug: string;
  fullName: string;
  fullNameBn: string;
  businessName: string;
  businessNameBn: string;
  profilePhotoUrl: string;
  village: string;
  unionName: string;
  upazila: string;
  district: string;
  bio: string;
  bioBn: string;
  approvedAt: string | null;
  avgRating?: number;
  reviewCount?: number;
  verifiedDeliveries?: number;
}

export interface PilotCategoryOption {
  id: string;
  name: string;
  nameBn: string;
  slug: string;
  complaintWindowHours: number;
}

export interface SourceProductVariant {
  id: string;
  label: string;
  labelBn: string;
  weightGrams: number;
  sourcePrice: number;
  sellingPrice?: number;
  stockQty: number;
  isDefault: boolean;
}

export interface SourceProductItem {
  id: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  title: string;
  titleBn: string;
  shortDescription?: string;
  shortDescriptionBn?: string;
  description?: string;
  descriptionBn?: string;
  productionAddress?: string;
  productionAddressBn?: string;
  qualityNotes?: string;
  qualityNotesBn?: string;
  primaryImage: string;
  galleryImages?: string[];
  approvalStatus: ProductApprovalStatus;
  isActive: boolean;
  sourcePrice: number;
  unitType: ProductUnitType;
  availabilityType: "ready_now" | "coming_soon";
  availableFromDate: string | null;
  productSpecs?: Record<string, string>;
  adminReviewNote: string;
  variants: SourceProductVariant[];
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
}

export interface AdminSourceProductVariant {
  id: string;
  label: string;
  labelBn: string;
  weightGrams: number;
  sourcePrice: number;
  sellingPrice: number;
  compareAtPrice: number | null;
  stockQty: number;
  isDefault: boolean;
}

export interface AdminSourceProductItem {
  id: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  title: string;
  titleBn: string;
  shortDescription: string;
  shortDescriptionBn: string;
  description: string;
  descriptionBn: string;
  primaryImage: string;
  galleryImages: string[];
  unitType: ProductUnitType;
  isActive: boolean;
  approvalStatus: ProductApprovalStatus;
  sourcePrice: number;
  productionAddress: string;
  productionAddressBn: string;
  qualityNotes: string;
  qualityNotesBn: string;
  availabilityType: "ready_now" | "coming_soon";
  availableFromDate: string | null;
  sourcePreorderEnabled?: boolean;
  sourcePreorderAdvancePercent?: number | null;
  productSpecs: Record<string, string>;
  adminReviewNote: string;
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
  variants: AdminSourceProductVariant[];
  source: {
    id: string;
    slug: string;
    status: SourceStatus;
    fullName: string;
    fullNameBn: string;
    businessName: string;
    businessNameBn: string;
    village: string;
    unionName: string;
    upazila: string;
    district: string;
    mobile: string;
    profilePhotoUrl: string;
  } | null;
}

export interface AdminSourceProductCounts {
  total: number;
  pendingReview: number;
  contentApproved?: number;
  published: number;
  revisionRequested: number;
  rejected: number;
  hidden: number;
}

export type CollectionStatus =
  | "not_applicable"
  | "pending_collection"
  | "collected"
  | "qc_rejected"
  | "source_failed";

export type PayoutItemStatus =
  | "pending_delivery"
  | "in_complaint_window"
  | "dispute_hold"
  | "ready_for_payout"
  | "paid_to_source"
  | "voided";

/** Safe Source Order Prep Queue item (ZERO customer PII, ZERO retail price). */
export interface SourceOrderPrepItem {
  orderItemId: string;
  orderCode: string;
  orderStatus: string;
  createdAt: string;
  deliveredAt: string | null;
  productId: string;
  productTitle: string;
  productTitleBn: string;
  productImage: string;
  variantLabel: string;
  quantity: number;
  sourceUnitPrice: number;
  sourceLineTotal: number;
  collectionStatus: CollectionStatus;
  collectedAt: string | null;
  qcNote: string;
  estimatedPickupWindow: string;
  dispatchMode?: "hub_pickup" | "source_self_delivery";
  sourceDispatchNote?: string;
  sourceDispatchedAt?: string | null;
}

export interface SourceEarningsSummary {
  kpis: {
    pendingDelivery: number;
    inWindow: number;
    onHold: number;
    readyForPayout: number;
    totalPaid: number;
  };
  items: Array<{
    id: string;
    orderCode: string;
    orderStatus: string;
    productTitle: string;
    productTitleBn: string;
    variantLabel: string;
    quantity: number;
    amount: number;
    status: PayoutItemStatus;
    eligibleAt: string | null;
    holdReason: string;
    payoutId: string | null;
    createdAt: string;
  }>;
  payouts: Array<{
    id: string;
    totalAmount: number;
    channel: "bkash" | "nagad" | "bank";
    accountNumber: string;
    transactionRef: string;
    paidAt: string;
    note: string;
    itemCount: number;
  }>;
}

export interface AdminCollectionItem {
  id: string;
  orderId: string;
  orderCode: string;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  codCollectedAt: string | null;
  deliveredAt: string | null;
  orderCreatedAt: string;
  productId: string;
  productTitle: string;
  variantLabel: string;
  quantity: number;
  collectionStatus: CollectionStatus;
  collectedAt: string | null;
  qcNote: string;
  hasQcPhoto?: boolean;
  actualWeightGrams: number | null;
  sourceUnitPrice?: number;
  sourceLineTotal?: number;
  sellingUnitPrice?: number;
  sellingLineTotal?: number;
  source: {
    id: string;
    fullName: string;
    businessName: string;
    village: string;
    unionName: string;
    upazila: string;
    district: string;
    mobile: string;
  };
}

export interface AdminPayoutLedgerItem {
  id: string;
  orderItemId: string;
  orderId: string;
  orderCode: string;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  deliveredAt: string | null;
  codCollectedAt: string | null;
  productTitle: string;
  variantLabel: string;
  quantity: number;
  collectionStatus: CollectionStatus;
  amount: number;
  status: PayoutItemStatus;
  complaintDeadlineAt: string | null;
  payoutHoldUntil: string | null;
  eligibleAt: string | null;
  payoutId: string | null;
  holdReason: string;
  holdPlacedAt: string | null;
  createdAt: string;
  source: {
    id: string;
    fullName: string;
    businessName: string;
    district: string;
    mobile: string;
    status: SourceStatus;
    payoutChannel: "bkash" | "nagad" | "bank" | null;
    payoutAccountNumber: string;
    payoutAccountName: string;
    payoutBankName: string;
    payoutBranchName: string;
    payoutAccountUpdatedAt: string | null;
    authCollisionFlag: boolean;
  };
}

export interface AdminPayoutBatchRecord {
  id: string;
  sourceId: string;
  sourceName: string;
  sourceBusinessName: string;
  sourceDistrict: string;
  totalAmount: number;
  channel: "bkash" | "nagad" | "bank";
  accountNumber: string;
  accountName: string;
  transactionRef: string;
  paidAt: string;
  note: string;
  itemCount: number;
}

export interface AdminPayoutLedgerResponse {
  kpis: {
    pendingDeliveryAmount: number;
    pendingDeliveryCount: number;
    inWindowAmount: number;
    inWindowCount: number;
    disputeHoldAmount: number;
    disputeHoldCount: number;
    readyForPayoutAmount: number;
    readyForPayoutCount: number;
    paidTotalAmount: number;
    paidCount: number;
  };
  items: AdminPayoutLedgerItem[];
  payouts: AdminPayoutBatchRecord[];
}

// ---------------------------------------------------------------------------
// Phase 2: Moderator RBAC, Complaints, Profit Reports, Logs, COD Risk & Team
// ---------------------------------------------------------------------------

export interface AdminUserProfile {
  userId: string;
  email: string;
  role: "owner" | "moderator";
  displayName: string;
  isActive: boolean;
}

/** Moderator Content Pre-Review Product (STRICTLY ZERO sourcePrice / sellingPrice!). */
export interface ModeratorPreReviewProduct {
  id: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  title: string;
  titleBn: string;
  shortDescription: string;
  shortDescriptionBn: string;
  description: string;
  descriptionBn: string;
  primaryImage: string;
  galleryImages: string[];
  unitType: ProductUnitType;
  approvalStatus: ProductApprovalStatus;
  productionAddress: string;
  productionAddressBn: string;
  qualityNotes: string;
  qualityNotesBn: string;
  availabilityType: "ready_now" | "coming_soon";
  availableFromDate: string | null;
  sourcePreorderEnabled?: boolean;
  sourcePreorderAdvancePercent?: number | null;
  productSpecs: Record<string, string>;
  adminReviewNote: string;
  submittedAt: string | null;
  updatedAt: string;
  variants: Array<{
    id: string;
    label: string;
    labelBn: string;
    weightGrams: number;
    stockQty: number;
    isDefault: boolean;
  }>;
  source: {
    id: string;
    fullName: string;
    businessName: string;
    village: string;
    upazila: string;
    district: string;
    status: SourceStatus;
  } | null;
}

export interface ModeratorLogisticsOrder {
  id: string;
  orderCode: string;
  orderStatus: string;
  deliveryZone: string;
  customerName: string;
  customerPhone: string;
  customerDistrict: string;
  customerAddress: string;
  courierName: string | null;
  trackingReference: string | null;
  riderName: string | null;
  riderPhone: string | null;
  deliveredAt: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    productTitle: string;
    variantLabel: string;
    quantity: number;
    ownerType: string;
    collectionStatus: CollectionStatus;
  }>;
}

export type ComplaintStatus =
  | "open"
  | "under_review"
  | "resolved_refund"
  | "resolved_partial"
  | "dismissed";

export type ComplaintLiabilityParty = "sadhyer_bazar" | "source" | "shared";

export interface AdminComplaintCounts {
  total: number;
  open: number;
  underReview: number;
  resolved: number;
  dismissed: number;
}

export interface AdminComplaintRecord {
  id: string;
  orderId: string;
  orderCode: string;
  orderItemId: string;
  customerName: string;
  customerPhone: string;
  deliveredAt: string | null;
  productTitle: string;
  variantLabel: string;
  quantity: number;
  sellingLineTotal: number;
  sourceLineTotal: number;
  ownerType: "admin" | "source";
  source: {
    id: string;
    fullName: string;
    businessName: string;
    district: string;
    mobile: string;
  } | null;
  payoutItemId: string | null;
  payoutStatus: PayoutItemStatus | null;
  payoutAmount: number | null;
  reason: string;
  description: string;
  hasPhoto: boolean;
  status: ComplaintStatus;
  compensationAmount: number;
  liabilityParty: ComplaintLiabilityParty | null;
  adminNote: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface ProfitReportResponse {
  fromDate: string;
  toDate: string;
  summary: {
    totalOrders: number;
    deliveredOrders: number;
    grossSales: number;
    totalBilled: number;
    discounts: number;
    deliveryCollected: number;
    sourceItemRevenue: number;
    adminItemRevenue: number;
    sourcePayables: number;
    operatingCosts: number;
    compensationRefunds: number;
    grossMargin: number;
    trueNetProfit: number;
  };
  byProduct: Array<{
    productId: string;
    productTitle: string;
    ownerType: string;
    unitsSold: number;
    revenue: number;
    sourceCost: number;
    grossMargin: number;
  }>;
  bySource: Array<{
    sourceId: string;
    sourceName: string;
    district: string;
    itemsSold: number;
    retailRevenue: number;
    sourcePayable: number;
    grossMargin: number;
  }>;
  daily: Array<{
    day: string;
    orders: number;
    totalBilled: number;
    sourcePayables: number;
    operatingCosts: number;
    netEstimate: number;
  }>;
}

export interface ActivityLogEntry {
  id: string;
  logType: "audit" | "transition" | "security";
  severity: string;
  eventKey: string;
  targetId: string;
  actorLabel: string;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CustomerCodRiskRow {
  phone: string;
  customerName: string;
  district: string;
  totalOrders: number;
  deliveredOrders: number;
  refusedOrFailedOrders: number;
  totalSpent: number;
  lastOrderAt: string;
  isCodBlocked: boolean;
  blockReason: string;
  blockedAt: string | null;
}

export interface AdminTeamMember {
  userId: string;
  email: string;
  role: "owner" | "moderator";
  displayName: string;
  isActive: boolean;
  createdAt: string;
}

export interface SourceMonthlyStatement {
  period: {
    year: number;
    month: number;
    label: string;
    startAt: string;
    endAt: string;
  };
  source: {
    id: string;
    fullName: string;
    fullNameBn: string;
    businessName: string;
    businessNameBn: string;
    district: string;
    payoutChannel: "bkash" | "nagad" | "bank" | null;
    payoutAccountNumber: string;
    payoutAccountName: string;
  };
  summary: {
    totalOrders: number;
    totalUnits: number;
    totalEarned: number;
    totalPaidInMonth: number;
    readyForPayout: number;
    inWindow: number;
    onHold: number;
    pendingDelivery: number;
    voidedAmount: number;
  };
  items: Array<{
    payoutItemId: string;
    orderCode: string;
    createdAt: string;
    deliveredAt: string | null;
    orderStatus: string;
    productTitle: string;
    productTitleBn: string;
    variantLabel: string;
    quantity: number;
    sourceUnitPrice: number;
    amount: number;
    status: PayoutItemStatus;
    effectiveStatus: PayoutItemStatus;
    eligibleAt: string | null;
    holdReason: string;
    payoutTrxRef: string | null;
    paidAt: string | null;
  }>;
  payouts: Array<{
    id: string;
    paidAt: string;
    channel: "bkash" | "nagad" | "bank";
    accountNumber: string;
    accountName: string;
    transactionRef: string;
    totalAmount: number;
    note: string;
    itemCount: number;
  }>;
}

export interface CollectionHubRecord {
  id: string;
  name: string;
  nameBn: string;
  district: string;
  upazila: string;
  address: string;
  managerName: string;
  managerPhone: string;
  isActive: boolean;
  assignedSourceCount: number;
  createdAt: string;
  updatedAt: string;
}

export type CourierProvider = "steadfast" | "pathao" | "redx" | "manual";

export interface CourierProviderCapabilities {
  steadfast: "live" | "manual_ready";
  pathao: "live" | "manual_ready";
  redx: "live" | "manual_ready";
  manual: "ready";
}

export interface CourierConsignmentRecord {
  id: string;
  orderId: string;
  orderCode: string;
  provider: CourierProvider;
  consignmentId: string;
  trackingCode: string;
  status: string;
  codAmount: number | null;
  recipientDistrict: string;
  createdAt: string;
  mode?: "live" | "manual_ready";
}

export interface PayoutDisbursementJobRecord {
  id: string;
  payoutId: string | null;
  sourceId: string;
  sourceName: string;
  provider: "bkash_b2c" | "nagad_disburse" | "manual";
  amount: number;
  accountNumber: string;
  status: "queued" | "submitted" | "succeeded" | "failed";
  externalRef: string;
  errorMessage: string;
  createdAt: string;
}

export interface PayoutAutomationCapabilities {
  bkashB2c: "live" | "manual_mode";
  nagadDisburse: "live" | "manual_mode";
  manualLedger: "active";
}
