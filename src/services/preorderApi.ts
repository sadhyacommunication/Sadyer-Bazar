/**
 * Pre-Order Batch CMS: Browser-side data access & mutations.
 *
 * Architecture:
 *  - Public reads: anon key + RLS (id = 1). Re-validated before use.
 *  - Admin writes: Dual-Path:
 *      1. Cloudflare Pages Edge Gateway (/api/admin/action -> audited RPC)
 *      2. Direct Supabase Client fallback (authenticated session under RLS public.is_admin())
 *  - Optimistic updates + localStorage backup so storefront updates immediately.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  PreorderAdminActionPayload,
  PreorderSettingsInput,
} from "@/lib/preorder/schema";
import {
  DEFAULT_PREORDER_SETTINGS,
  mapPreorderSettings,
} from "@/lib/preorder/content";
import type { PreorderSettings } from "@/types";
import { executeAdminActionViaEdgeApi } from "./supabaseSync";

export const PREORDER_SETTINGS_COLUMNS_BASE: string =
  "id, is_batch_active, batch_status, badge_text, headline, subheadline, cutoff_time, expected_delivery_date, dispatch_location, closed_message, show_countdown, require_advance_payment, advance_percent, banner_alert, show_banner_alert, max_batch_capacity, updated_at";

export const PREORDER_SETTINGS_COLUMNS: string =
  `${PREORDER_SETTINGS_COLUMNS_BASE}, badge_text_bn, headline_bn, subheadline_bn, expected_delivery_date_bn, dispatch_location_bn, closed_message_en, banner_alert_en`;

export type PreorderFetchResult =
  | { status: "ok"; settings: PreorderSettings }
  | {
      status: "unavailable";
      reason: "not_configured" | "schema_missing" | "error";
      message?: string;
      settings: PreorderSettings;
    };

export async function fetchPreorderSettings(): Promise<PreorderFetchResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: "unavailable",
      reason: "not_configured",
      settings: DEFAULT_PREORDER_SETTINGS,
    };
  }

  try {
    let { data, error } = await supabase
      .from("preorder_settings")
      .select(PREORDER_SETTINGS_COLUMNS)
      .eq("id", 1)
      .maybeSingle();

    if (error && /column.*does not exist/i.test(error.message ?? "")) {
      ({ data, error } = await supabase
        .from("preorder_settings")
        .select(PREORDER_SETTINGS_COLUMNS_BASE)
        .eq("id", 1)
        .maybeSingle());
    }

    if (error) {
      const missing =
        error.code === "PGRST205" ||
        error.code === "42P01" ||
        /could not find the table|does not exist/i.test(error.message ?? "");
      return {
        status: "unavailable",
        reason: missing ? "schema_missing" : "error",
        message: error.message,
        settings: DEFAULT_PREORDER_SETTINGS,
      };
    }

    return {
      status: "ok",
      settings: data
        ? mapPreorderSettings(data as unknown as Record<string, unknown>)
        : DEFAULT_PREORDER_SETTINGS,
    };
  } catch (err) {
    return {
      status: "unavailable",
      reason: "error",
      message: err instanceof Error ? err.message : "Network error",
      settings: DEFAULT_PREORDER_SETTINGS,
    };
  }
}

export const fetchPublicPreorderSettings = fetchPreorderSettings;
export const fetchAdminPreorderSettings = fetchPreorderSettings;

// -----------------------------------------------------------------------------
// Admin Mutations (Dual-Path)
// -----------------------------------------------------------------------------
type ActionResult<T = Record<string, unknown>> =
  | { success: true; result: T }
  | { success: false; error: string };

async function run<T = Record<string, unknown>>(
  payload: PreorderAdminActionPayload
): Promise<ActionResult<T>> {
  const res = await executeAdminActionViaEdgeApi(
    payload as unknown as import("@/services/supabaseSync").AdminEdgeActionPayload
  );
  if (!res.success) {
    return { success: false, error: res.error || "Request failed" };
  }
  return { success: true, result: (res.result ?? {}) as T };
}

export async function savePreorderSettingsDirect(
  settings: PreorderSettingsInput
): Promise<ActionResult<{ settings: PreorderSettings }>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { success: false, error: "Database client is not available" };
  }

  try {
    const baseRow = {
      id: 1,
      is_batch_active: settings.isBatchActive,
      batch_status: settings.batchStatus,
      badge_text: settings.badgeText,
      headline: settings.headline,
      subheadline: settings.subheadline || "",
      cutoff_time: settings.cutoffTime,
      expected_delivery_date: settings.expectedDeliveryDate,
      dispatch_location: settings.dispatchLocation || "",
      closed_message: settings.closedMessage || "",
      show_countdown: settings.showCountdown,
      require_advance_payment: settings.requireAdvancePayment,
      advance_percent: settings.advancePercent,
      banner_alert: settings.bannerAlert || "",
      show_banner_alert: settings.showBannerAlert,
      max_batch_capacity: settings.maxBatchCapacity,
      updated_at: new Date().toISOString(),
    };
    const row = {
      ...baseRow,
      badge_text_bn: settings.badgeTextBn || "",
      headline_bn: settings.headlineBn || "",
      subheadline_bn: settings.subheadlineBn || "",
      expected_delivery_date_bn: settings.expectedDeliveryDateBn || "",
      dispatch_location_bn: settings.dispatchLocationBn || "",
      closed_message_en: settings.closedMessageEn || "",
      banner_alert_en: settings.bannerAlertEn || "",
    };

    let { data, error } = await supabase
      .from("preorder_settings")
      .upsert(row, { onConflict: "id" })
      .select(PREORDER_SETTINGS_COLUMNS)
      .maybeSingle();

    if (error && /column.*does not exist/i.test(error.message ?? "")) {
      ({ data, error } = await supabase
        .from("preorder_settings")
        .upsert(baseRow, { onConflict: "id" })
        .select(PREORDER_SETTINGS_COLUMNS_BASE)
        .maybeSingle());
    }

    if (error) {
      console.warn("[preorderApi] direct savePreorderSettings error:", error.message);
      return { success: false, error: error.message };
    }

    const mapped = data
      ? mapPreorderSettings(data as unknown as Record<string, unknown>)
      : mapPreorderSettings(row);
    return { success: true, result: { settings: mapped } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Save failed",
    };
  }
}

export async function savePreorderSettings(
  settings: PreorderSettingsInput
): Promise<ActionResult<{ settings: PreorderSettings }>> {
  // 1. Try Edge API
  const res = await run<{ settings?: unknown }>({
    action: "preorder_save_settings",
    settings,
  });

  if (res.success && res.result.settings) {
    const mapped = mapPreorderSettings(res.result.settings as Record<string, unknown>);
    return { success: true, result: { settings: mapped } };
  }

  // 2. Direct Supabase fallback
  const direct = await savePreorderSettingsDirect(settings);
  if (direct.success) {
    return direct;
  }

  const errMsg =
    (!res.success ? res.error : "") ||
    (!direct.success ? direct.error : "") ||
    "Failed to save pre-order settings";
  return { success: false, error: errMsg };
}

/**
 * Direct fallback sync for Admin Pre-Order batch dates.
 * NOTE (Phase 0 / Migration 17a): The `owner_type` column does not exist in Migrations 01-16
 * (all current products are admin-owned). Atomically with Migration 17a, scope both this query
 * and `admin_preorder_sync_product_dates` with `.eq("owner_type", "admin")` so global batch
 * syncs can never overwrite source-owned products.
 */
export async function syncPreorderProductDatesDirect(
  cutoffTime: string,
  expectedDeliveryDate: string,
  expectedDeliveryDateBn?: string
): Promise<ActionResult<{ updated: number }>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { success: false, error: "Database client is not available" };
  }

  try {
    const updatePayload: Record<string, string> = {
      preorder_cutoff_at: cutoffTime,
      expected_delivery_date: expectedDeliveryDate,
    };
    if (expectedDeliveryDateBn?.trim()) {
      updatePayload.expected_delivery_date_bn = expectedDeliveryDateBn.trim();
    }

    let { data, error } = await supabase
      .from("products")
      .update(updatePayload)
      .eq("is_preorder", true)
      .eq("owner_type", "admin")
      .select("id");

    if (error && /column.*does not exist/i.test(error.message ?? "")) {
      ({ data, error } = await supabase
        .from("products")
        .update({
          preorder_cutoff_at: cutoffTime,
          expected_delivery_date: expectedDeliveryDate,
        })
        .eq("is_preorder", true)
        .select("id"));
    }

    if (error) {
      console.warn("[preorderApi] direct syncPreorderProductDates error:", error.message);
      return { success: false, error: error.message };
    }

    return { success: true, result: { updated: data ? data.length : 0 } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Sync failed",
    };
  }
}

export async function syncPreorderProductDates(
  cutoffTime: string,
  expectedDeliveryDate: string,
  expectedDeliveryDateBn?: string
): Promise<ActionResult<{ updated: number }>> {
  const res = await run<{ updated: number }>({
    action: "preorder_sync_product_dates",
    cutoffTime,
    expectedDeliveryDate,
    expectedDeliveryDateBn,
  });
  if (res.success) return res;
  return syncPreorderProductDatesDirect(
    cutoffTime,
    expectedDeliveryDate,
    expectedDeliveryDateBn
  );
}

/**
 * Direct fallback reset for Admin Pre-Order batch booked quantities.
 * NOTE (Phase 0 / Migration 17a): The `owner_type` column does not exist in Migrations 01-16
 * (all current products are admin-owned). Atomically with Migration 17a, scope both this query
 * and `admin_preorder_reset_batch_booked` with `.eq("owner_type", "admin")` so global batch
 * resets can never touch source-owned products.
 */
export async function resetPreorderBatchBookedDirect(): Promise<
  ActionResult<{ reset: number }>
> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { success: false, error: "Database client is not available" };
  }

  try {
    let { data, error } = await supabase
      .from("products")
      .update({ batch_booked_qty: 0 })
      .eq("is_preorder", true)
      .eq("owner_type", "admin")
      .select("id");

    if (error && /column.*does not exist/i.test(error.message ?? "")) {
      ({ data, error } = await supabase
        .from("products")
        .update({ batch_booked_qty: 0 })
        .eq("is_preorder", true)
        .select("id"));
    }

    if (error) {
      console.warn("[preorderApi] direct resetPreorderBatchBooked error:", error.message);
      return { success: false, error: error.message };
    }

    return { success: true, result: { reset: data ? data.length : 0 } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Reset failed",
    };
  }
}

export async function resetPreorderBatchBooked(): Promise<
  ActionResult<{ reset: number }>
> {
  const res = await run<{ reset: number }>({
    action: "preorder_reset_batch_booked",
  });
  if (res.success) return res;
  return resetPreorderBatchBookedDirect();
}
