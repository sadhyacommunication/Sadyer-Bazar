/**
 * Browser-side Marketplace & Source Portal API Client (Gate 1A).
 *
 * Security Invariants:
 *  - Every privileged call sends the active Supabase Auth Bearer JWT to our Edge APIs.
 *  - Zero direct browser writes to `sources`, `notifications`, `marketplace_settings`,
 *    or `source-kyc-private`.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { DEFAULT_PILOT_DISTRICTS } from "@/lib/marketplace/bdDistricts";
import type {
  ActivityLogEntry,
  AdminCollectionItem,
  AdminComplaintCounts,
  AdminComplaintRecord,
  AdminPayoutLedgerResponse,
  AdminSourceCounts,
  AdminSourceProductCounts,
  AdminSourceProductItem,
  AdminSourceRecord,
  AdminTeamMember,
  AdminUserProfile,
  CategoryMarketplaceFlag,
  CollectionHubRecord,
  CollectionStatus,
  ComplaintLiabilityParty,
  ComplaintStatus,
  CourierConsignmentRecord,
  CourierProvider,
  CourierProviderCapabilities,
  CustomerCodRiskRow,
  InAppNotification,
  MarketplaceSettingsData,
  ModeratorLogisticsOrder,
  ModeratorPreReviewProduct,
  PayoutAutomationCapabilities,
  PayoutDisbursementJobRecord,
  PayoutItemStatus,
  PilotCategoryOption,
  ProductApprovalStatus,
  ProductUnitType,
  ProfitReportResponse,
  PublicSourceProfile,
  SourceEarningsSummary,
  SourceMonthlyStatement,
  SourceOrderPrepItem,
  SourceProductItem,
  SourceStatus,
  SourceStatusResponse,
  VerificationChecklist,
} from "@/lib/marketplace/types";
import {
  mapPublicSourceProfileFromRow,
  PUBLIC_SOURCE_PROFILE_COLUMNS,
} from "@/services/supabaseSync";

/** Detects Facebook / Messenger / Instagram in-app WebView where Google OAuth is blocked. */
export function detectInAppWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /\b(FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/)\b/i.test(ua);
}

async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token ?? null;
}

async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  requireAuth = false
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number; code?: string }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (requireAuth) {
    const token = await getAccessToken();
    if (!token) {
      return { ok: false, error: "Please sign in to continue.", status: 401, code: "unauthorized" };
    }
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errObj =
        parsed.error && typeof parsed.error === "object"
          ? (parsed.error as { message?: unknown; code?: unknown })
          : null;
      const errMsg =
        (errObj && typeof errObj.message === "string" && errObj.message) ||
        (typeof parsed.error === "string" && parsed.error) ||
        (typeof parsed.message === "string" && parsed.message) ||
        `Request failed (${res.status})`;
      const errCode =
        (errObj && typeof errObj.code === "string" && errObj.code) ||
        (typeof parsed.code === "string" && parsed.code) ||
        undefined;
      return {
        ok: false,
        error: errMsg,
        status: res.status,
        code: errCode,
      };
    }
    return { ok: true, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error. Please try again.",
      status: 0,
    };
  }
}

/** Public safe read of serviceable districts (anon-readable subset of marketplace_settings). */
export async function fetchPublicServiceableDistricts(): Promise<string[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [...DEFAULT_PILOT_DISTRICTS];
  try {
    const { data, error } = await supabase
      .from("marketplace_settings")
      .select("serviceable_districts")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data || !Array.isArray((data as { serviceable_districts?: unknown }).serviceable_districts)) {
      return [...DEFAULT_PILOT_DISTRICTS];
    }
    return (data as { serviceable_districts: string[] }).serviceable_districts;
  } catch {
    return [...DEFAULT_PILOT_DISTRICTS];
  }
}

export async function signupSourceEmail(input: {
  email: string;
  password: string;
  turnstileToken?: string;
  websiteHoneypot?: string;
}) {
  return postJson<{ success: boolean; userId: string }>(
    "/api/source/register",
    { mode: "signup_email", ...input },
    false
  );
}

export async function uploadSourceImage(
  purpose: "profile_photo" | "nid_front" | "nid_back" | "product_photo",
  blob: Blob,
  contentType: string
): Promise<{ ok: true; path: string; publicUrl: string | null } | { ok: false; error: string }> {
  const signRes = await postJson<{
    success: boolean;
    bucket: string;
    path: string;
    signedUrl: string;
    token: string;
    publicUrl: string | null;
  }>(
    "/api/source/upload-url",
    { purpose, contentType, sizeBytes: blob.size },
    true
  );

  if (!signRes.ok) {
    return { ok: false, error: signRes.error };
  }

  try {
    const putRes = await fetch(signRes.data.signedUrl, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "x-upsert": "false",
      },
      body: blob,
    });
    if (!putRes.ok) {
      return { ok: false, error: `Secure upload failed (${putRes.status}). Please retry.` };
    }
    return { ok: true, path: signRes.data.path, publicUrl: signRes.data.publicUrl };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Upload failed" };
  }
}

export async function submitSourceApplication(input: {
  fullName: string;
  fullNameBn?: string;
  businessName?: string;
  businessNameBn?: string;
  profilePhotoPath?: string;
  village: string;
  unionName: string;
  upazila: string;
  district: string;
  mobile: string;
  nidFrontPath: string;
  nidBackPath: string;
  bio?: string;
  bioBn?: string;
  acceptedTerms: true;
  termsVersion?: string;
  turnstileToken?: string;
  websiteHoneypot?: string;
}) {
  return postJson<{ success: boolean; application: Record<string, unknown> }>(
    "/api/source/register",
    { mode: "submit_application", ...input },
    true
  );
}

export async function runSourceAuthGuard() {
  return postJson<{
    success: boolean;
    role: "admin" | "source" | "unregistered";
    adminRole?: string;
    status?: SourceStatus | null;
    source?: SourceStatusResponse | null;
    collisionHandled: boolean;
    collisionAction?: string | null;
  }>("/api/source/auth-guard", {}, true);
}

export async function fetchMySourceStatus() {
  return postJson<{ success: boolean; result: SourceStatusResponse }>(
    "/api/source/action",
    { action: "get_my_status" },
    true
  );
}

export async function fetchMySourceNotifications(limit = 30) {
  return postJson<{
    success: boolean;
    result: { notifications: InAppNotification[]; unreadCount: number };
  }>("/api/source/action", { action: "list_notifications", limit }, true);
}

export async function markMySourceNotificationsRead(ids?: string[]) {
  return postJson<{ success: boolean; result: { markedRead: number } }>(
    "/api/source/action",
    { action: "mark_notifications_read", ...(ids ? { ids } : {}) },
    true
  );
}

export async function resubmitSourceApplication(input: {
  fullName?: string;
  fullNameBn?: string;
  businessName?: string;
  businessNameBn?: string;
  profilePhotoPath?: string;
  village?: string;
  unionName?: string;
  upazila?: string;
  district?: string;
  mobile?: string;
  nidFrontPath?: string;
  nidBackPath?: string;
  bio?: string;
  bioBn?: string;
}) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/source/action",
    { action: "resubmit_application", ...input },
    true
  );
}

export async function updateSourcePayoutAccount(input: {
  channel: "bkash" | "nagad" | "bank";
  accountNumber: string;
  accountName?: string;
  bankName?: string;
  branchName?: string;
}) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/source/action",
    { action: "update_payout_account", ...input },
    true
  );
}

// ---------------------------------------------------------------------------
// Owner Admin Marketplace API Helpers (/api/admin/action & /api/admin/source-kyc-url)
// ---------------------------------------------------------------------------

export async function adminListSources(status: SourceStatus | "all" = "all") {
  return postJson<{
    success: boolean;
    result: { sources: AdminSourceRecord[]; counts: AdminSourceCounts };
  }>("/api/admin/action", { action: "marketplace_list_sources", status }, true);
}

export async function adminReviewSource(input: {
  sourceId: string;
  reviewAction:
    | "approve"
    | "reject"
    | "needs_info"
    | "suspend"
    | "reinstate"
    | "save_checklist"
    | "clear_collision_flag";
  checklist?: VerificationChecklist;
  reason?: string;
  adminNote?: string;
}) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "marketplace_review_source", ...input },
    true
  );
}

export async function adminFetchSourceKycUrls(sourceId: string) {
  return postJson<{
    success: boolean;
    sourceId: string;
    frontUrl: string | null;
    backUrl: string | null;
    expiresInSeconds: number;
  }>("/api/admin/source-kyc-url", { sourceId }, true);
}

export async function adminPurgeSourceNid(sourceId: string, reason?: string) {
  return postJson<{ success: boolean; result: { id: string; purgedAt: string } }>(
    "/api/admin/action",
    { action: "marketplace_purge_source_nid", sourceId, reason },
    true
  );
}

export async function adminGetMarketplaceSettings() {
  return postJson<{
    success: boolean;
    result: {
      settings: MarketplaceSettingsData;
      categories: CategoryMarketplaceFlag[];
    };
  }>("/api/admin/action", { action: "marketplace_get_settings" }, true);
}

export async function adminUpdateMarketplaceSettings(input: {
  settings: Partial<MarketplaceSettingsData>;
  categoryFlags: Array<{
    id: string;
    sourceSubmissionsEnabled?: boolean;
    complaintWindowHours?: number;
    isPerishable?: boolean;
    requiresAdvancePayment?: boolean;
    defaultMarginType?: "percent" | "flat";
    defaultMarginValue?: number;
  }>;
}) {
  return postJson<{
    success: boolean;
    result: {
      settings: MarketplaceSettingsData;
      categories: CategoryMarketplaceFlag[];
    };
  }>("/api/admin/action", { action: "marketplace_update_settings", ...input }, true);
}

export async function adminListNotifications(limit = 30) {
  return postJson<{
    success: boolean;
    result: { notifications: InAppNotification[]; unreadCount: number };
  }>("/api/admin/action", { action: "admin_list_notifications", limit }, true);
}

export async function adminMarkNotificationsRead(ids?: string[]) {
  return postJson<{ success: boolean; result: { markedRead: number } }>(
    "/api/admin/action",
    { action: "admin_mark_notifications_read", ...(ids ? { ids } : {}) },
    true
  );
}

// ---------------------------------------------------------------------------
// Gate 1B: Source Product Management, Owner Pricing Review & Public Profiles
// ---------------------------------------------------------------------------

export async function fetchSourcePilotCategories() {
  return postJson<{
    success: boolean;
    result: { categories: PilotCategoryOption[] };
  }>("/api/source/action", { action: "list_pilot_categories" }, true);
}

export async function fetchMySourceProducts() {
  return postJson<{
    success: boolean;
    result: { products: SourceProductItem[]; hideSellingPrice: boolean };
  }>("/api/source/action", { action: "list_my_products" }, true);
}

export async function upsertMySourceProduct(input: {
  productId?: string;
  categoryId: string;
  title: string;
  titleBn?: string;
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
  sourcePrice?: number;
  unitType: ProductUnitType;
  availabilityType: "ready_now" | "coming_soon";
  availableFromDate?: string | null;
  productSpecs?: Record<string, string>;
  variants: Array<{
    id?: string;
    label: string;
    labelBn?: string;
    weightGrams: number;
    sourcePrice: number;
    stockQty: number;
  }>;
}) {
  return postJson<{
    success: boolean;
    result: { id: string; slug: string; approvalStatus: string; isActive: boolean };
  }>("/api/source/action", { action: "upsert_product", ...input }, true);
}

export async function adminListSourceProducts(
  status: ProductApprovalStatus | "all" = "all"
) {
  return postJson<{
    success: boolean;
    result: {
      products: AdminSourceProductItem[];
      counts: AdminSourceProductCounts;
    };
  }>("/api/admin/action", { action: "marketplace_list_source_products", status }, true);
}

export async function adminReviewSourceProduct(input: {
  productId: string;
  reviewAction: "publish" | "request_revision" | "reject" | "hide" | "unhide";
  sellingPrice?: number;
  variantPrices?: Record<string, number>;
  note?: string;
}) {
  return postJson<{
    success: boolean;
    result: { id: string; approvalStatus: string; isActive: boolean };
  }>("/api/admin/action", { action: "marketplace_review_source_product", ...input }, true);
}

/** Public-safe lookup of all approved village sources (`public.public_source_profiles` + trust stats). */
export async function fetchPublicSourceProfiles(): Promise<PublicSourceProfile[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  try {
    const [profRes, trustRes] = await Promise.all([
      supabase
        .from("public_source_profiles")
        .select(PUBLIC_SOURCE_PROFILE_COLUMNS)
        .order("approved_at", { ascending: false }),
      supabase
        .from("public_source_trust_stats")
        .select("source_id, avg_rating, review_count, verified_deliveries"),
    ]);
    if (profRes.error || !Array.isArray(profRes.data)) return [];
    const trustMap = new Map<
      string,
      { avgRating: number; reviewCount: number; verifiedDeliveries: number }
    >();
    if (!trustRes.error && Array.isArray(trustRes.data)) {
      for (const row of trustRes.data as Array<Record<string, unknown>>) {
        const sid = String(row.source_id ?? "");
        if (!sid) continue;
        trustMap.set(sid, {
          avgRating: Number(row.avg_rating ?? 0),
          reviewCount: Number(row.review_count ?? 0),
          verifiedDeliveries: Number(row.verified_deliveries ?? 0),
        });
      }
    }
    return profRes.data.map((r) => {
      const base = mapPublicSourceProfileFromRow(r as unknown as Record<string, unknown>);
      const trust = trustMap.get(base.id);
      return trust ? { ...base, ...trust } : base;
    });
  } catch {
    return [];
  }
}

/** Public-safe single approved source lookup by slug (returns null if pending/suspended/missing). */
export async function fetchPublicSourceProfileBySlug(
  slug: string
): Promise<PublicSourceProfile | null> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const [profRes, trustRes] = await Promise.all([
      supabase
        .from("public_source_profiles")
        .select(PUBLIC_SOURCE_PROFILE_COLUMNS)
        .eq("slug", clean)
        .maybeSingle(),
      supabase
        .from("public_source_trust_stats")
        .select("source_id, avg_rating, review_count, verified_deliveries")
        .eq("slug", clean)
        .maybeSingle(),
    ]);
    if (profRes.error || !profRes.data) return null;
    const base = mapPublicSourceProfileFromRow(
      profRes.data as unknown as Record<string, unknown>
    );
    if (!trustRes.error && trustRes.data) {
      const t = trustRes.data as Record<string, unknown>;
      return {
        ...base,
        avgRating: Number(t.avg_rating ?? 0),
        reviewCount: Number(t.review_count ?? 0),
        verifiedDeliveries: Number(t.verified_deliveries ?? 0),
      };
    }
    return base;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Gate 1C: Source Orders & Earnings, Admin COD Gate, Collection & Payouts
// ---------------------------------------------------------------------------

export async function fetchMySourceOrders() {
  return postJson<{
    success: boolean;
    result: { orders: SourceOrderPrepItem[] };
  }>("/api/source/action", { action: "list_my_orders" }, true);
}

export async function fetchMySourceEarnings() {
  return postJson<{
    success: boolean;
    result: SourceEarningsSummary;
  }>("/api/source/action", { action: "get_my_earnings" }, true);
}

export async function adminMarkCodCollected(orderId: string, note = "") {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "mark_cod_collected", orderId, note },
    true
  );
}

export async function adminUpdateItemCollection(input: {
  orderItemId: string;
  collectionStatus: Exclude<CollectionStatus, "not_applicable">;
  actualWeightGrams?: number;
  qcNote?: string;
  qcPhotoPath?: string | null;
}) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "update_item_collection", ...input },
    true
  );
}

export async function adminGetCollectionList(orderId?: string) {
  return postJson<{
    success: boolean;
    result: { items: AdminCollectionItem[] };
  }>(
    "/api/admin/action",
    { action: "marketplace_get_collection_list", ...(orderId ? { orderId } : {}) },
    true
  );
}

export async function adminListPayoutLedger(
  status: PayoutItemStatus | "all" = "all",
  sourceId?: string
) {
  return postJson<{
    success: boolean;
    result: AdminPayoutLedgerResponse;
  }>(
    "/api/admin/action",
    { action: "marketplace_list_payouts", status, ...(sourceId ? { sourceId } : {}) },
    true
  );
}

export async function adminPlacePayoutHold(payoutItemId: string, reason: string) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "marketplace_place_payout_hold", payoutItemId, reason },
    true
  );
}

export async function adminReleasePayoutHold(payoutItemId: string, note = "") {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "marketplace_release_payout_hold", payoutItemId, note },
    true
  );
}

export async function adminCreateSourcePayout(input: {
  sourceId: string;
  payoutItemIds: string[];
  channel: "bkash" | "nagad" | "bank";
  transactionRef: string;
  note?: string;
}) {
  return postJson<{
    success: boolean;
    result: {
      payoutId: string;
      totalAmount: number;
      channel: string;
      accountNumber: string;
      transactionRef: string;
      itemCount: number;
      paidAt: string;
    };
  }>("/api/admin/action", { action: "marketplace_create_payout", ...input }, true);
}

// ---------------------------------------------------------------------------
// Phase 2: Quick Restock, Complaints, Moderator RBAC, Reports, Logs, COD & Team
// ---------------------------------------------------------------------------

export async function restockMySourceProduct(
  productId: string,
  variantStocks: Record<string, number>
) {
  return postJson<{
    success: boolean;
    result: { id: string; approvalStatus: string; totalStock: number; updatedVariants: number };
  }>("/api/source/action", { action: "restock_product", productId, variantStocks }, true);
}

export async function submitCustomerComplaint(input: {
  orderCode: string;
  phoneLast4: string;
  orderItemId: string;
  reason: string;
  description?: string;
  photoBlob?: Blob;
  photoMimeType?: string;
}): Promise<
  | { ok: true; data: { success: boolean; complaint: Record<string, unknown> } }
  | { ok: false; error: string; status: number; code?: string }
> {
  let photoPath: string | null = null;
  if (input.photoBlob && input.photoMimeType) {
    const prep = await postJson<{
      success: boolean;
      upload: { path: string; signedUrl: string };
    }>(
      "/api/orders/complaint",
      {
        step: "prepare_upload",
        orderCode: input.orderCode,
        phoneLast4: input.phoneLast4,
        orderItemId: input.orderItemId,
        mimeType: input.photoMimeType,
        fileSizeBytes: input.photoBlob.size,
      },
      false
    );
    if (!prep.ok) return prep;

    const putRes = await fetch(prep.data.upload.signedUrl, {
      method: "PUT",
      headers: { "Content-Type": input.photoMimeType },
      body: input.photoBlob,
    });
    if (!putRes.ok) {
      return {
        ok: false,
        error: "Could not upload evidence photo. Please try again.",
        status: putRes.status,
      };
    }
    photoPath = prep.data.upload.path;
  }

  return postJson<{ success: boolean; complaint: Record<string, unknown> }>(
    "/api/orders/complaint",
    {
      step: "submit",
      orderCode: input.orderCode,
      phoneLast4: input.phoneLast4,
      orderItemId: input.orderItemId,
      reason: input.reason,
      description: input.description || "",
      photoPath,
    },
    false
  );
}

export async function adminGetMyProfile() {
  return postJson<{ success: boolean; result: AdminUserProfile }>(
    "/api/admin/action",
    { action: "admin_get_my_profile" },
    true
  );
}

export async function adminListPreReviewProducts(
  status: "all" | "pending_review" | "content_approved" | "revision_requested" | "published" = "all"
) {
  return postJson<{
    success: boolean;
    result: {
      counts: {
        total: number;
        pendingReview: number;
        contentApproved: number;
        revisionRequested: number;
        published: number;
      };
      products: ModeratorPreReviewProduct[];
    };
  }>("/api/admin/action", { action: "marketplace_list_pre_review_products", status }, true);
}

export async function adminPreReviewProduct(input: {
  productId: string;
  reviewAction: "approve_content" | "request_revision";
  note?: string;
}) {
  return postJson<{ success: boolean; result: { id: string; approvalStatus: string } }>(
    "/api/admin/action",
    { action: "marketplace_pre_review_product", ...input },
    true
  );
}

export async function adminListLogisticsOrders(status = "all") {
  return postJson<{
    success: boolean;
    result: { orders: ModeratorLogisticsOrder[] };
  }>("/api/admin/action", { action: "marketplace_list_logistics_orders", status }, true);
}

export async function adminUploadQcPhoto(
  orderId: string,
  blob: Blob,
  mimeType: string
): Promise<
  | { ok: true; data: { path: string } }
  | { ok: false; error: string; status: number; code?: string }
> {
  const prep = await postJson<{
    success: boolean;
    upload: { path: string; signedUrl: string };
  }>(
    "/api/admin/private-media-url",
    {
      purpose: "qc_upload",
      orderId,
      mimeType,
      fileSizeBytes: blob.size,
    },
    true
  );
  if (!prep.ok) return prep;

  const putRes = await fetch(prep.data.upload.signedUrl, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: blob,
  });
  if (!putRes.ok) {
    return {
      ok: false,
      error: "Could not upload QC photo to private storage.",
      status: putRes.status,
    };
  }
  return { ok: true, data: { path: prep.data.upload.path } };
}

export async function adminFetchQcPhotoUrl(orderItemId: string) {
  return postJson<{ success: boolean; url: string; expiresInSeconds: number }>(
    "/api/admin/private-media-url",
    { purpose: "qc_view", orderItemId },
    true
  );
}

export async function adminFetchComplaintPhotoUrl(complaintId: string) {
  return postJson<{ success: boolean; url: string; expiresInSeconds: number }>(
    "/api/admin/private-media-url",
    { purpose: "complaint_view", complaintId },
    true
  );
}

export async function adminFetchQrProofUrl(orderId: string) {
  return postJson<{ success: boolean; url: string; expiresInSeconds: number }>(
    "/api/admin/private-media-url",
    { purpose: "qr_proof_view", orderId },
    true
  );
}

export async function adminListComplaints(status: ComplaintStatus | "all" = "all") {
  return postJson<{
    success: boolean;
    result: { counts: AdminComplaintCounts; complaints: AdminComplaintRecord[] };
  }>("/api/admin/action", { action: "marketplace_list_complaints", status }, true);
}

export async function adminResolveComplaint(input: {
  complaintId: string;
  status: Exclude<ComplaintStatus, "open">;
  compensationAmount?: number;
  liabilityParty?: ComplaintLiabilityParty | null;
  adminNote?: string;
  payoutAction?: "none" | "place_hold" | "release_hold";
}) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "marketplace_resolve_complaint", ...input },
    true
  );
}

export async function adminGetProfitReport(fromDate?: string | null, toDate?: string | null) {
  return postJson<{ success: boolean; result: ProfitReportResponse }>(
    "/api/admin/action",
    {
      action: "marketplace_get_profit_report",
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
    },
    true
  );
}

export async function adminGetActivityLogs(
  source: "all" | "audit" | "transition" | "security" = "all",
  limit = 80
) {
  return postJson<{ success: boolean; result: { logs: ActivityLogEntry[] } }>(
    "/api/admin/action",
    { action: "marketplace_get_activity_logs", source, limit },
    true
  );
}

export async function adminListCustomersCodRisk(search = "") {
  return postJson<{ success: boolean; result: { customers: CustomerCodRiskRow[] } }>(
    "/api/admin/action",
    { action: "marketplace_list_customers", search },
    true
  );
}

export async function adminToggleCodBlock(phone: string, block: boolean, reason = "") {
  return postJson<{ success: boolean; result: { phone: string; isCodBlocked: boolean } }>(
    "/api/admin/action",
    { action: "marketplace_toggle_cod_block", phone, block, reason },
    true
  );
}

export async function adminListTeam() {
  return postJson<{ success: boolean; result: { members: AdminTeamMember[] } }>(
    "/api/admin/action",
    { action: "marketplace_list_team" },
    true
  );
}

export async function adminManageModerator(input: {
  teamAction: "upsert_moderator" | "deactivate" | "reactivate";
  targetUserId?: string | null;
  email?: string | null;
  displayName?: string;
}) {
  return postJson<{ success: boolean; result: Record<string, unknown> }>(
    "/api/admin/action",
    { action: "marketplace_manage_moderator", ...input },
    true
  );
}

// ---------------------------------------------------------------------------
// Phase 3: Monthly Statements, Self-Delivery, Hubs, Couriers & Source Pre-Orders
// ---------------------------------------------------------------------------

export async function fetchSourceMonthlyStatement(year?: number, month?: number) {
  return postJson<{
    success: boolean;
    result: SourceMonthlyStatement;
  }>(
    "/api/source/action",
    {
      action: "get_monthly_statement",
      ...(year ? { year } : {}),
      ...(month ? { month } : {}),
    },
    true
  );
}

export async function sourceMarkSelfDispatched(
  orderItemId: string,
  dispatchNote = ""
) {
  return postJson<{
    success: boolean;
    result: {
      orderItemId: string;
      orderCode: string;
      dispatchMode: "source_self_delivery";
      sourceDispatchNote: string;
      sourceDispatchedAt: string;
    };
  }>(
    "/api/source/action",
    { action: "mark_self_dispatched", orderItemId, dispatchNote },
    true
  );
}

export async function adminToggleSourcePreorder(input: {
  productId: string;
  enabled: boolean;
  advancePercent?: number | null;
}) {
  return postJson<{
    success: boolean;
    result: {
      productId: string;
      sourcePreorderEnabled: boolean;
      sourcePreorderAdvancePercent: number | null;
    };
  }>(
    "/api/admin/action",
    { action: "marketplace_toggle_source_preorder", ...input },
    true
  );
}

export async function adminListCollectionHubs() {
  return postJson<{
    success: boolean;
    result: { hubs: CollectionHubRecord[] };
  }>("/api/admin/action", { action: "marketplace_list_collection_hubs" }, true);
}

export async function adminUpsertCollectionHub(input: {
  hubId?: string | null;
  name: string;
  nameBn?: string;
  district: string;
  upazila?: string;
  address?: string;
  managerName?: string;
  managerPhone?: string;
  isActive?: boolean;
}) {
  return postJson<{
    success: boolean;
    result: CollectionHubRecord;
  }>(
    "/api/admin/action",
    { action: "marketplace_upsert_collection_hub", ...input },
    true
  );
}

export async function adminAssignSourceLogistics(input: {
  sourceId: string;
  hubId: string | null;
  selfDeliveryEnabled: boolean;
}) {
  return postJson<{
    success: boolean;
    result: {
      sourceId: string;
      collectionHubId: string | null;
      collectionHubName: string | null;
      selfDeliveryEnabled: boolean;
    };
  }>(
    "/api/admin/action",
    { action: "marketplace_assign_source_logistics", ...input },
    true
  );
}

export async function adminCreateCourierConsignment(input: {
  orderId: string;
  provider: CourierProvider;
  manualTrackingCode?: string;
  note?: string;
}) {
  return postJson<{
    success: boolean;
    result: CourierConsignmentRecord;
  }>(
    "/api/admin/action",
    { action: "marketplace_create_consignment", ...input },
    true
  );
}

export async function adminListCourierConsignments(limit = 60) {
  return postJson<{
    success: boolean;
    result: {
      consignments: CourierConsignmentRecord[];
      providerCapabilities: CourierProviderCapabilities;
    };
  }>(
    "/api/admin/action",
    { action: "marketplace_list_consignments", limit },
    true
  );
}

export async function adminListDisbursementJobs(limit = 60) {
  return postJson<{
    success: boolean;
    result: {
      jobs: PayoutDisbursementJobRecord[];
      capabilities: PayoutAutomationCapabilities;
    };
  }>(
    "/api/admin/action",
    { action: "marketplace_list_disbursement_jobs", limit },
    true
  );
}
