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
  AdminSourceCounts,
  AdminSourceRecord,
  CategoryMarketplaceFlag,
  InAppNotification,
  MarketplaceSettingsData,
  SourceStatus,
  SourceStatusResponse,
  VerificationChecklist,
} from "@/lib/marketplace/types";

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
