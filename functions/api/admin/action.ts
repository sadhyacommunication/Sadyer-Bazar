/**
 * POST /api/admin/action
 * Audited, server-enforced Admin Order & Payment Management Endpoint.
 *
 * Requires:
 *  - Valid Supabase Auth access token (`Authorization: Bearer <jwt>`)
 *  - User ID present in `public.admins`
 *
 * Dispatches to `service_role`-only SQL RPCs in `20261023120004_04_admin_ops.sql`,
 * recording `p_actor = admin.userId` in `admin_audit_log`.
 */
import { z } from "zod";
import { requireAdmin, type VerifiedAdmin } from "../../_lib/adminAuth";
import {
  dispatchCourierConsignment,
  getCourierProviderCapabilities,
} from "../../_lib/courierAdapters";
import { Config, loadConfig } from "../../_lib/env";
import { HttpError, json, readJsonBody } from "../../_lib/http";
import { getPayoutAutomationCapabilities } from "../../_lib/payoutAdapters";
import {
  deleteStorageObjects,
  KYC_PRIVATE_BUCKET,
  QC_PRIVATE_BUCKET,
  verifyUploadedImageAndHash,
} from "../../_lib/storageSigner";
import { rpc, supabaseServiceHeaders } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

function assertOwner(admin: VerifiedAdmin, message = "Owner Admin privileges required"): void {
  if ((admin.role ?? "").trim().toLowerCase() !== "owner") {
    throw new HttpError(403, "forbidden", message);
  }
}
import {
  heroSettingsInputSchema,
  heroSlideInputSchema,
} from "../../../src/lib/hero/schema";
import { preorderSettingsInputSchema } from "../../../src/lib/preorder/schema";
import {
  DEPARTMENT_SECTION_KEYS,
  sectionSlideInputSchema,
  sectionSliderSettingsInputSchema,
} from "../../../src/lib/sections/schema";

async function cleanupStorageUrl(cfg: Config, publicUrl: string): Promise<void> {
  try {
    const bucketMarker = "/storage/v1/object/public/site-media/";
    const idx = publicUrl.indexOf(bucketMarker);
    if (idx === -1) return;
    const objectPath = publicUrl.slice(idx + bucketMarker.length);
    if (!objectPath || objectPath.includes("..")) return;

    await fetch(`${cfg.supabaseUrl}/storage/v1/object/site-media/${objectPath}`, {
      method: "DELETE",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey),
    });
  } catch (err) {
    console.error("[storage cleanup] error deleting orphaned image:", err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_order_status"),
    orderId: z.string().trim().min(1).max(80),
    newStatus: z.enum([
      "pending",
      "confirmed",
      "awaiting_collection",
      "collected",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
      "delivery_failed",
      "returned",
    ]),
  }),
  z.object({
    action: z.literal("mark_order_paid"),
    orderId: z.string().trim().min(1).max(80),
    amount: z.number().positive().max(1_000_000),
    reference: z.string().trim().min(4).max(64),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("verify_cod_phone"),
    orderId: z.string().trim().min(1).max(80),
    method: z.enum(["manual_call", "sms_otp"]).default("manual_call"),
  }),
  z.object({
    action: z.literal("adjust_order_weight"),
    orderId: z.string().trim().min(1).max(80),
    adjustment: z.number().min(-5000).max(5000),
    note: z.string().trim().min(2).max(300),
  }),
  z.object({
    action: z.literal("assign_logistics"),
    orderId: z.string().trim().min(1).max(80),
    courierName: z.string().trim().min(2).max(80),
    trackingReference: z.string().trim().max(80).optional().default(""),
    riderName: z.string().trim().max(80).optional().default(""),
    riderPhone: z.string().trim().max(25).optional().default(""),
  }),
  z.object({
    action: z.literal("resolve_attempt"),
    attemptId: z.string().uuid(),
    resolution: z.enum(["refunded", "dismissed"]),
    note: z.string().trim().max(200).optional().default(""),
  }),
  z.object({
    action: z.literal("verify_manual_qr_payment"),
    orderId: z.string().trim().min(1).max(80),
    verificationAction: z.enum(["verify_confirm", "reject_mismatch"]),
    note: z.string().trim().max(300).optional().default(""),
  }),
  z.object({
    action: z.literal("sync_resilient_order"),
    order: z.record(z.unknown()),
  }),
  z.object({
    action: z.literal("hero_save_slide"),
    slide: heroSlideInputSchema,
  }),
  z.object({
    action: z.literal("hero_delete_slide"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("hero_reorder"),
    ids: z.array(z.string().uuid()).min(1).max(20),
  }),
  z.object({
    action: z.literal("hero_set_active"),
    id: z.string().uuid(),
    isActive: z.boolean(),
  }),
  z.object({
    action: z.literal("hero_save_settings"),
    settings: heroSettingsInputSchema,
  }),
  z.object({
    action: z.literal("hero_reset_defaults"),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("preorder_save_settings"),
    settings: preorderSettingsInputSchema,
  }),
  z.object({
    action: z.literal("preorder_sync_product_dates"),
    cutoffTime: z.string().min(1),
    expectedDeliveryDate: z.string().trim().min(1).max(120),
    expectedDeliveryDateBn: z.string().trim().max(140).optional().default(""),
  }),
  z.object({
    action: z.literal("preorder_reset_batch_booked"),
  }),
  z.object({
    action: z.literal("section_save_slide"),
    slide: sectionSlideInputSchema,
  }),
  z.object({
    action: z.literal("section_delete_slide"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("section_reorder"),
    sectionId: z.enum(DEPARTMENT_SECTION_KEYS),
    ids: z.array(z.string().uuid()).min(1).max(20),
  }),
  z.object({
    action: z.literal("section_set_active"),
    id: z.string().uuid(),
    isActive: z.boolean(),
  }),
  z.object({
    action: z.literal("section_save_settings"),
    settings: sectionSliderSettingsInputSchema,
  }),
  z.object({
    action: z.literal("section_reset_defaults"),
    targetSection: z.enum(DEPARTMENT_SECTION_KEYS).optional(),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("marketplace_list_sources"),
    status: z.enum(["all", "pending", "needs_info", "approved", "rejected", "suspended"]).optional().default("all"),
  }),
  z.object({
    action: z.literal("marketplace_review_source"),
    sourceId: z.string().uuid(),
    reviewAction: z.enum(["approve", "reject", "needs_info", "suspend", "reinstate", "save_checklist", "clear_collision_flag"]),
    checklist: z.record(z.unknown()).optional(),
    reason: z.string().trim().max(600).optional().default(""),
    adminNote: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("marketplace_purge_source_nid"),
    sourceId: z.string().uuid(),
    reason: z.string().trim().max(300).optional().default("Post-verification KYC purge"),
  }),
  z.object({
    action: z.literal("marketplace_get_settings"),
  }),
  z.object({
    action: z.literal("marketplace_update_settings"),
    settings: z.record(z.unknown()).optional().default({}),
    categoryFlags: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(80),
          sourceSubmissionsEnabled: z.boolean().optional(),
          complaintWindowHours: z.number().int().min(1).max(336).optional(),
          isPerishable: z.boolean().optional(),
          requiresAdvancePayment: z.boolean().optional(),
          defaultMarginType: z.enum(["percent", "flat"]).optional(),
          defaultMarginValue: z.number().min(0).max(100_000).optional(),
        })
      )
      .max(50)
      .optional()
      .default([]),
  }),
  z.object({
    action: z.literal("admin_list_notifications"),
    limit: z.number().int().min(1).max(100).optional().default(30),
  }),
  z.object({
    action: z.literal("admin_mark_notifications_read"),
    ids: z.array(z.string().uuid()).max(100).optional(),
  }),
  z.object({
    action: z.literal("admin_get_my_profile"),
  }),
  z.object({
    action: z.literal("marketplace_list_source_products"),
    status: z
      .enum([
        "all",
        "pending_review",
        "content_approved",
        "published",
        "revision_requested",
        "rejected",
        "hidden",
        "out_of_stock",
      ])
      .optional()
      .default("all"),
  }),
  z.object({
    action: z.literal("marketplace_list_pre_review_products"),
    status: z
      .enum(["all", "pending_review", "content_approved", "revision_requested", "published"])
      .optional()
      .default("all"),
  }),
  z.object({
    action: z.literal("marketplace_pre_review_product"),
    productId: z.string().trim().min(1).max(80),
    reviewAction: z.enum(["approve_content", "request_revision"]),
    note: z.string().trim().max(600).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_list_logistics_orders"),
    status: z.string().trim().max(40).optional().default("all"),
  }),
  z.object({
    action: z.literal("marketplace_review_source_product"),
    productId: z.string().trim().min(1).max(80),
    reviewAction: z.enum(["publish", "request_revision", "reject", "hide", "unhide"]),
    sellingPrice: z.number().positive().max(1_000_000).optional(),
    variantPrices: z.record(z.number().positive().max(1_000_000)).optional(),
    note: z.string().trim().max(600).optional().default(""),
  }),
  z.object({
    action: z.literal("mark_cod_collected"),
    orderId: z.string().trim().min(1).max(80),
    note: z.string().trim().max(300).optional().default(""),
  }),
  z.object({
    action: z.literal("update_item_collection"),
    orderItemId: z.string().trim().min(1).max(80),
    collectionStatus: z.enum(["pending_collection", "collected", "qc_rejected", "source_failed"]),
    actualWeightGrams: z.number().int().positive().max(200_000).optional(),
    qcNote: z.string().trim().max(500).optional().default(""),
    qcPhotoPath: z.string().trim().max(300).nullable().optional(),
  }),
  z.object({
    action: z.literal("marketplace_get_collection_list"),
    orderId: z.string().trim().max(80).optional(),
  }),
  z.object({
    action: z.literal("marketplace_list_payouts"),
    status: z
      .enum(["all", "pending_delivery", "in_complaint_window", "dispute_hold", "ready_for_payout", "paid_to_source", "voided"])
      .optional()
      .default("all"),
    sourceId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("marketplace_place_payout_hold"),
    payoutItemId: z.string().uuid(),
    reason: z.string().trim().min(4).max(500),
  }),
  z.object({
    action: z.literal("marketplace_release_payout_hold"),
    payoutItemId: z.string().uuid(),
    note: z.string().trim().max(400).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_create_payout"),
    sourceId: z.string().uuid(),
    payoutItemIds: z.array(z.string().uuid()).min(1).max(200),
    channel: z.enum(["bkash", "nagad", "bank"]),
    transactionRef: z.string().trim().min(4).max(80),
    note: z.string().trim().max(500).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_list_complaints"),
    status: z
      .enum(["all", "open", "under_review", "resolved_refund", "resolved_partial", "dismissed"])
      .optional()
      .default("all"),
  }),
  z.object({
    action: z.literal("marketplace_resolve_complaint"),
    complaintId: z.string().uuid(),
    status: z.enum(["under_review", "resolved_refund", "resolved_partial", "dismissed"]),
    compensationAmount: z.number().min(0).max(1_000_000).optional().default(0),
    liabilityParty: z.enum(["sadhyer_bazar", "source", "shared"]).nullable().optional(),
    adminNote: z.string().trim().max(1000).optional().default(""),
    payoutAction: z.enum(["none", "place_hold", "release_hold"]).optional().default("none"),
  }),
  z.object({
    action: z.literal("marketplace_get_profit_report"),
    fromDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    toDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
  z.object({
    action: z.literal("marketplace_get_activity_logs"),
    source: z.enum(["all", "audit", "transition", "security"]).optional().default("all"),
    limit: z.number().int().min(1).max(250).optional().default(80),
  }),
  z.object({
    action: z.literal("marketplace_list_customers"),
    search: z.string().trim().max(100).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_toggle_cod_block"),
    phone: z.string().trim().min(10).max(20),
    block: z.boolean(),
    reason: z.string().trim().max(300).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_list_team"),
  }),
  z.object({
    action: z.literal("marketplace_manage_moderator"),
    teamAction: z.enum(["upsert_moderator", "deactivate", "reactivate"]),
    targetUserId: z.string().uuid().nullable().optional(),
    email: z.string().trim().email().max(180).nullable().optional(),
    displayName: z.string().trim().max(100).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_toggle_source_preorder"),
    productId: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    advancePercent: z.number().int().min(10).max(100).nullable().optional(),
  }),
  z.object({
    action: z.literal("marketplace_list_collection_hubs"),
  }),
  z.object({
    action: z.literal("marketplace_upsert_collection_hub"),
    hubId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(120),
    nameBn: z.string().trim().max(120).optional().default(""),
    district: z.string().trim().min(2).max(80),
    upazila: z.string().trim().max(80).optional().default(""),
    address: z.string().trim().max(300).optional().default(""),
    managerName: z.string().trim().max(100).optional().default(""),
    managerPhone: z.string().trim().max(30).optional().default(""),
    isActive: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.literal("marketplace_assign_source_logistics"),
    sourceId: z.string().uuid(),
    hubId: z.string().uuid().nullable().optional(),
    selfDeliveryEnabled: z.boolean().optional().default(false),
  }),
  z.object({
    action: z.literal("marketplace_create_consignment"),
    orderId: z.string().trim().min(1).max(80),
    provider: z.enum(["steadfast", "pathao", "redx", "manual"]),
    manualTrackingCode: z.string().trim().max(100).optional().default(""),
    note: z.string().trim().max(240).optional().default(""),
  }),
  z.object({
    action: z.literal("marketplace_list_consignments"),
    limit: z.number().int().min(1).max(200).optional().default(60),
  }),
  z.object({
    action: z.literal("marketplace_list_disbursement_jobs"),
    limit: z.number().int().min(1).max(200).optional().default(60),
  }),
]);

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const admin = await requireAdmin(ctx.request, cfg);

  const raw = await readJsonBody(ctx.request);
  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, "validation_failed", parsed.error.issues[0]?.message ?? "Invalid admin action payload");
  }

  const d = parsed.data;
  switch (d.action) {
    case "set_order_status": {
      if (d.newStatus === "cancelled") {
        assertOwner(admin, "Only Owner Admin can cancel customer orders");
      }
      const result = await rpc(cfg, "admin_set_order_status", {
        p_order_id: d.orderId,
        p_new_status: d.newStatus,
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "mark_order_paid": {
      assertOwner(admin, "Owner Admin privileges required to mark payments received");
      const result = await rpc(cfg, "admin_mark_order_paid", {
        p_order_id: d.orderId,
        p_amount: d.amount,
        p_reference: d.reference,
        p_note: d.note || null,
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "verify_cod_phone": {
      const result = await rpc(cfg, "admin_verify_cod_phone", {
        p_order_id: d.orderId,
        p_method: d.method,
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "adjust_order_weight": {
      assertOwner(admin, "Owner Admin privileges required to adjust order billing");
      const result = await rpc(cfg, "admin_adjust_order_weight", {
        p_order_id: d.orderId,
        p_adjustment: d.adjustment,
        p_note: d.note,
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "assign_logistics": {
      const result = await rpc(cfg, "admin_assign_logistics", {
        p_order_id: d.orderId,
        p_courier: d.courierName,
        p_tracking_ref: d.trackingReference,
        p_rider_name: d.riderName,
        p_rider_phone: d.riderPhone,
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "resolve_attempt": {
      assertOwner(admin, "Owner Admin privileges required to resolve payment attempts");
      await rpc(cfg, "admin_resolve_attempt", {
        p_attempt_id: d.attemptId,
        p_resolution: d.resolution,
        p_note: d.note,
        p_actor: admin.userId,
      });
      return json({ success: true });
    }
    case "verify_manual_qr_payment": {
      assertOwner(admin, "Owner Admin privileges required to verify QR payments");
      const result = await rpc(cfg, "admin_verify_manual_qr_payment", {
        p_order_id: d.orderId,
        p_action: d.verificationAction,
        p_actor: admin.userId,
        p_note: d.note || null,
      });
      return json({ success: true, result });
    }
    case "sync_resilient_order": {
      assertOwner(admin, "Owner Admin privileges required to sync resilient orders");
      const result = await rpc(cfg, "admin_sync_resilient_order", {
        p_actor: admin.userId,
        p_order: d.order,
      });
      return json({ success: true, result });
    }
    case "hero_save_slide": {
      assertOwner(admin, "Owner Admin privileges required for CMS edits");
      const result = await rpc<{ slide: unknown; orphanedImageUrl?: string | null }>(
        cfg,
        "admin_hero_save_slide",
        {
          p_actor: admin.userId,
          p_slide: d.slide,
        }
      );
      if (result?.orphanedImageUrl && ctx.waitUntil) {
        ctx.waitUntil(cleanupStorageUrl(cfg, result.orphanedImageUrl));
      }
      return json({ success: true, result });
    }
    case "hero_delete_slide": {
      assertOwner(admin, "Owner Admin privileges required for CMS edits");
      const result = await rpc<{ deleted: boolean; orphanedImageUrl?: string | null }>(
        cfg,
        "admin_hero_delete_slide",
        {
          p_actor: admin.userId,
          p_id: d.id,
        }
      );
      if (result?.orphanedImageUrl && ctx.waitUntil) {
        ctx.waitUntil(cleanupStorageUrl(cfg, result.orphanedImageUrl));
      }
      return json({ success: true, result });
    }
    case "hero_reorder": {
      assertOwner(admin, "Owner Admin privileges required for CMS edits");
      const result = await rpc(cfg, "admin_hero_reorder", {
        p_actor: admin.userId,
        p_ids: d.ids,
      });
      return json({ success: true, result });
    }
    case "hero_set_active": {
      assertOwner(admin, "Owner Admin privileges required for CMS edits");
      const result = await rpc(cfg, "admin_hero_set_active", {
        p_actor: admin.userId,
        p_id: d.id,
        p_active: d.isActive,
      });
      return json({ success: true, result });
    }
    case "hero_save_settings": {
      assertOwner(admin, "Owner Admin privileges required for CMS edits");
      const result = await rpc(cfg, "admin_hero_save_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
      });
      return json({ success: true, result });
    }
    case "hero_reset_defaults": {
      assertOwner(admin, "Owner Admin privileges required for CMS edits");
      const result = await rpc<{ reset: boolean; orphanedImageUrls?: string[] }>(
        cfg,
        "admin_hero_reset_defaults",
        {
          p_actor: admin.userId,
        }
      );
      if (Array.isArray(result?.orphanedImageUrls) && ctx.waitUntil) {
        for (const url of result.orphanedImageUrls) {
          ctx.waitUntil(cleanupStorageUrl(cfg, url));
        }
      }
      return json({ success: true, result });
    }
    case "preorder_save_settings": {
      assertOwner(admin, "Owner Admin privileges required for Pre-Order CMS");
      const result = await rpc(cfg, "admin_preorder_save_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
      });
      return json({ success: true, result });
    }
    case "preorder_sync_product_dates": {
      assertOwner(admin, "Owner Admin privileges required for Pre-Order CMS");
      const result = await rpc(cfg, "admin_preorder_sync_product_dates", {
        p_actor: admin.userId,
        p_cutoff: d.cutoffTime,
        p_delivery: d.expectedDeliveryDate,
        p_delivery_bn: d.expectedDeliveryDateBn || null,
      });
      return json({ success: true, result });
    }
    case "preorder_reset_batch_booked": {
      assertOwner(admin, "Owner Admin privileges required for Pre-Order CMS");
      const result = await rpc(cfg, "admin_preorder_reset_batch_booked", {
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "section_save_slide": {
      assertOwner(admin, "Owner Admin privileges required for Section CMS");
      const result = await rpc<{ slide: unknown; orphanedImageUrl?: string | null }>(
        cfg,
        "admin_section_save_slide",
        {
          p_actor: admin.userId,
          p_slide: d.slide,
        }
      );
      if (result?.orphanedImageUrl && ctx.waitUntil) {
        ctx.waitUntil(cleanupStorageUrl(cfg, result.orphanedImageUrl));
      }
      return json({ success: true, result });
    }
    case "section_delete_slide": {
      assertOwner(admin, "Owner Admin privileges required for Section CMS");
      const result = await rpc<{ deleted: boolean; orphanedImageUrl?: string | null }>(
        cfg,
        "admin_section_delete_slide",
        {
          p_actor: admin.userId,
          p_id: d.id,
        }
      );
      if (result?.orphanedImageUrl && ctx.waitUntil) {
        ctx.waitUntil(cleanupStorageUrl(cfg, result.orphanedImageUrl));
      }
      return json({ success: true, result });
    }
    case "section_reorder": {
      assertOwner(admin, "Owner Admin privileges required for Section CMS");
      const result = await rpc(cfg, "admin_section_reorder", {
        p_actor: admin.userId,
        p_section_id: d.sectionId,
        p_ids: d.ids,
      });
      return json({ success: true, result });
    }
    case "section_set_active": {
      assertOwner(admin, "Owner Admin privileges required for Section CMS");
      const result = await rpc(cfg, "admin_section_set_active", {
        p_actor: admin.userId,
        p_id: d.id,
        p_active: d.isActive,
      });
      return json({ success: true, result });
    }
    case "section_save_settings": {
      assertOwner(admin, "Owner Admin privileges required for Section CMS");
      const result = await rpc(cfg, "admin_section_save_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
      });
      return json({ success: true, result });
    }
    case "section_reset_defaults": {
      assertOwner(admin, "Owner Admin privileges required for Section CMS");
      const result = await rpc<{ reset: boolean; orphanedImageUrls?: string[] }>(
        cfg,
        "admin_section_reset_defaults",
        {
          p_actor: admin.userId,
          p_section_id: d.targetSection || null,
        }
      );
      if (Array.isArray(result?.orphanedImageUrls) && ctx.waitUntil) {
        for (const url of result.orphanedImageUrls) {
          ctx.waitUntil(cleanupStorageUrl(cfg, url));
        }
      }
      return json({ success: true, result });
    }
    case "marketplace_list_sources": {
      assertOwner(admin, "Owner Admin privileges required");
      const result = await rpc(cfg, "admin_list_sources", {
        p_actor: admin.userId,
        p_status: d.status === "all" ? null : d.status,
      });
      return json({ success: true, result });
    }
    case "marketplace_review_source": {
      assertOwner(admin, "Owner Admin privileges required");
      const result = await rpc(cfg, "admin_review_source", {
        p_actor: admin.userId,
        p_source_id: d.sourceId,
        p_action: d.reviewAction,
        p_checklist: d.checklist ?? null,
        p_reason: d.reason,
        p_admin_note: d.adminNote ?? null,
      });
      return json({ success: true, result });
    }
    case "marketplace_purge_source_nid": {
      assertOwner(admin, "Owner Admin privileges required");
      // Fetch NID storage paths BEFORE clearing DB columns so failed Storage DELETE
      // never orphans sensitive NID files in `source-kyc-private`.
      const srcRes = await fetch(
        `${cfg.supabaseUrl}/rest/v1/sources?id=eq.${encodeURIComponent(d.sourceId)}&select=id,nid_front_path,nid_back_path&limit=1`,
        {
          method: "GET",
          headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (!srcRes.ok) {
        throw new HttpError(502, "upstream_error", "Could not inspect source KYC paths before purge");
      }
      const srcRows = (await srcRes.json()) as Array<{
        id?: string;
        nid_front_path?: string | null;
        nid_back_path?: string | null;
      }>;
      const src = Array.isArray(srcRows) ? srcRows[0] : null;
      if (!src) {
        throw new HttpError(404, "not_found", "Source not found");
      }

      const toDelete = [src.nid_front_path, src.nid_back_path].filter(
        (p): p is string => Boolean(p && p.trim())
      );
      if (toDelete.length > 0) {
        const deleted = await deleteStorageObjects(cfg, KYC_PRIVATE_BUCKET, toDelete);
        if (!deleted) {
          throw new HttpError(
            502,
            "storage_delete_failed",
            "Could not delete NID images from Storage; database references were preserved so no files are orphaned"
          );
        }
      }

      const result = await rpc<{
        id: string;
        purgedFrontPath?: string | null;
        purgedBackPath?: string | null;
        purgedAt: string;
      }>(cfg, "admin_purge_source_nid", {
        p_actor: admin.userId,
        p_source_id: d.sourceId,
        p_reason: d.reason,
      });
      return json({ success: true, result: { id: result.id, purgedAt: result.purgedAt } });
    }
    case "marketplace_get_settings": {
      assertOwner(admin, "Owner Admin privileges required");
      const result = await rpc(cfg, "admin_get_marketplace_settings", {
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "marketplace_update_settings": {
      assertOwner(admin, "Owner Admin privileges required");
      const result = await rpc(cfg, "admin_update_marketplace_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
        p_category_flags: d.categoryFlags,
      });
      return json({ success: true, result });
    }
    case "admin_list_notifications": {
      const result = await rpc(cfg, "list_my_notifications", {
        p_actor: admin.userId,
        p_recipient_type: "admin",
        p_limit: d.limit,
      });
      return json({ success: true, result });
    }
    case "admin_mark_notifications_read": {
      const result = await rpc(cfg, "mark_notifications_read", {
        p_actor: admin.userId,
        p_recipient_type: "admin",
        p_ids: d.ids ?? null,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_source_products": {
      // Strictly Owner-only (S2 & S8: Moderators must NEVER see `source_price`)
      assertOwner(admin, "Owner Admin privileges required");

      const prodBaseCols = [
        "id",
        "slug",
        "category_id",
        "category_name",
        "category_slug",
        "title",
        "title_bn",
        "short_description",
        "short_description_bn",
        "description",
        "description_bn",
        "primary_image",
        "gallery_images",
        "unit_type",
        "is_active",
        "owner_type",
        "source_id",
        "approval_status",
        "source_price",
        "production_address",
        "production_address_bn",
        "quality_notes",
        "quality_notes_bn",
        "availability_type",
        "available_from_date",
        "product_specs",
        "admin_review_note",
        "submitted_at",
        "approved_at",
        "created_at",
        "updated_at",
      ];
      const prodColsWith17e = [
        ...prodBaseCols,
        "source_preorder_enabled",
        "source_preorder_advance_percent",
      ].join(",");

      let prodRes = await fetch(
        `${cfg.supabaseUrl}/rest/v1/products?owner_type=eq.source&select=${prodColsWith17e}&order=submitted_at.desc.nullslast,updated_at.desc`,
        {
          method: "GET",
          headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (!prodRes.ok) {
        prodRes = await fetch(
          `${cfg.supabaseUrl}/rest/v1/products?owner_type=eq.source&select=${prodBaseCols.join(",")}&order=submitted_at.desc.nullslast,updated_at.desc`,
          {
            method: "GET",
            headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
            signal: AbortSignal.timeout(8_000),
          }
        );
      }
      if (!prodRes.ok) {
        throw new HttpError(502, "upstream_error", "Could not load source products");
      }
      const allRows = (await prodRes.json()) as Array<Record<string, unknown>>;
      const rows = Array.isArray(allRows) ? allRows : [];

      const counts = {
        total: rows.length,
        pendingReview: rows.filter((r) => r.approval_status === "pending_review").length,
        contentApproved: rows.filter((r) => r.approval_status === "content_approved").length,
        published: rows.filter((r) => r.approval_status === "published").length,
        revisionRequested: rows.filter((r) => r.approval_status === "revision_requested").length,
        rejected: rows.filter((r) => r.approval_status === "rejected").length,
        hidden: rows.filter((r) => r.approval_status === "hidden").length,
      };

      const filtered =
        d.status === "all" ? rows : rows.filter((r) => r.approval_status === d.status);

      const productIds = filtered.map((r) => String(r.id)).filter(Boolean);
      const sourceIds = [...new Set(filtered.map((r) => String(r.source_id || "")).filter(Boolean))];

      const variantsByProd = new Map<string, Array<Record<string, unknown>>>();
      const sourcesById = new Map<string, Record<string, unknown>>();

      if (productIds.length > 0) {
        const inList = productIds.map((id) => `"${id.replace(/"/g, "")}"`).join(",");
        const varRes = await fetch(
          `${cfg.supabaseUrl}/rest/v1/product_variants?product_id=in.(${encodeURIComponent(inList)})&select=id,product_id,label,label_bn,weight_grams,price,compare_at_price,source_price,stock_qty,is_default&order=is_default.desc,id.asc`,
          {
            method: "GET",
            headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
            signal: AbortSignal.timeout(8_000),
          }
        );
        if (varRes.ok) {
          const vRows = (await varRes.json()) as Array<Record<string, unknown>>;
          for (const v of Array.isArray(vRows) ? vRows : []) {
            const pid = String(v.product_id);
            const list = variantsByProd.get(pid) ?? [];
            list.push({
              id: String(v.id),
              label: String(v.label ?? ""),
              labelBn: String(v.label_bn ?? ""),
              weightGrams: Number(v.weight_grams ?? 1000),
              sourcePrice: Number(v.source_price ?? 0),
              sellingPrice: Number(v.price ?? 0),
              compareAtPrice: v.compare_at_price != null ? Number(v.compare_at_price) : null,
              stockQty: Number(v.stock_qty ?? 0),
              isDefault: Boolean(v.is_default),
            });
            variantsByProd.set(pid, list);
          }
        }
      }

      if (sourceIds.length > 0) {
        const inList = sourceIds.join(",");
        const srcRes = await fetch(
          `${cfg.supabaseUrl}/rest/v1/sources?id=in.(${encodeURIComponent(inList)})&select=id,slug,status,full_name,full_name_bn,business_name,business_name_bn,village,union_name,upazila,district,mobile_normalized,profile_photo_url`,
          {
            method: "GET",
            headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
            signal: AbortSignal.timeout(8_000),
          }
        );
        if (srcRes.ok) {
          const sRows = (await srcRes.json()) as Array<Record<string, unknown>>;
          for (const s of Array.isArray(sRows) ? sRows : []) {
            sourcesById.set(String(s.id), {
              id: String(s.id),
              slug: String(s.slug ?? ""),
              status: String(s.status ?? ""),
              fullName: String(s.full_name ?? ""),
              fullNameBn: String(s.full_name_bn ?? ""),
              businessName: String(s.business_name ?? ""),
              businessNameBn: String(s.business_name_bn ?? ""),
              village: String(s.village ?? ""),
              unionName: String(s.union_name ?? ""),
              upazila: String(s.upazila ?? ""),
              district: String(s.district ?? ""),
              mobile: String(s.mobile_normalized ?? ""),
              profilePhotoUrl: String(s.profile_photo_url ?? ""),
            });
          }
        }
      }

      const products = filtered.map((r) => ({
        id: String(r.id),
        slug: String(r.slug ?? ""),
        categoryId: String(r.category_id ?? ""),
        categoryName: String(r.category_name ?? ""),
        categorySlug: String(r.category_slug ?? ""),
        title: String(r.title ?? ""),
        titleBn: String(r.title_bn ?? ""),
        shortDescription: String(r.short_description ?? ""),
        shortDescriptionBn: String(r.short_description_bn ?? ""),
        description: String(r.description ?? ""),
        descriptionBn: String(r.description_bn ?? ""),
        primaryImage: String(r.primary_image ?? ""),
        galleryImages: Array.isArray(r.gallery_images) ? r.gallery_images : [],
        unitType: String(r.unit_type ?? "kg"),
        isActive: Boolean(r.is_active),
        approvalStatus: String(r.approval_status ?? "pending_review"),
        sourcePrice: Number(r.source_price ?? 0),
        productionAddress: String(r.production_address ?? ""),
        productionAddressBn: String(r.production_address_bn ?? ""),
        qualityNotes: String(r.quality_notes ?? ""),
        qualityNotesBn: String(r.quality_notes_bn ?? ""),
        availabilityType: String(r.availability_type ?? "ready_now"),
        availableFromDate: r.available_from_date ? String(r.available_from_date) : null,
        sourcePreorderEnabled: Boolean(r.source_preorder_enabled),
        sourcePreorderAdvancePercent:
          r.source_preorder_advance_percent != null
            ? Number(r.source_preorder_advance_percent)
            : null,
        productSpecs: r.product_specs && typeof r.product_specs === "object" ? r.product_specs : {},
        adminReviewNote: String(r.admin_review_note ?? ""),
        submittedAt: r.submitted_at ? String(r.submitted_at) : null,
        approvedAt: r.approved_at ? String(r.approved_at) : null,
        updatedAt: String(r.updated_at ?? ""),
        variants: variantsByProd.get(String(r.id)) ?? [],
        source: sourcesById.get(String(r.source_id ?? "")) ?? null,
      }));

      return json({ success: true, result: { products, counts } });
    }
    case "marketplace_review_source_product": {
      // Strictly Owner-only (S8: Moderators NEVER set selling price or publish!)
      assertOwner(admin, "Only Owner Admin can set selling prices and publish source products");
      const result = await rpc(cfg, "admin_publish_source_product", {
        p_actor: admin.userId,
        p_product_id: d.productId,
        p_action: d.reviewAction,
        p_selling_price: d.sellingPrice ?? null,
        p_variant_prices: d.variantPrices ?? null,
        p_note: d.note,
      });
      return json({ success: true, result });
    }
    case "mark_cod_collected": {
      assertOwner(admin, "Owner Admin privileges required to mark COD cash collected");
      const result = await rpc(cfg, "admin_mark_cod_collected", {
        p_order_id: d.orderId,
        p_actor: admin.userId,
        p_note: d.note,
      });
      return json({ success: true, result });
    }
    case "update_item_collection": {
      let verifiedQcPath: string | null = null;
      if (d.qcPhotoPath && d.qcPhotoPath.trim()) {
        const clean = d.qcPhotoPath.trim().replace(/^\/+/, "");
        if (
          !clean.startsWith("qc/") ||
          clean.includes("..") ||
          clean.includes("\\") ||
          !/^qc\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(clean)
        ) {
          throw new HttpError(400, "invalid_storage_path", "Invalid QC photo path");
        }
        await verifyUploadedImageAndHash(cfg, QC_PRIVATE_BUCKET, clean, 5 * 1024 * 1024);
        verifiedQcPath = clean;
      }
      const result = await rpc(cfg, "admin_update_item_collection", {
        p_order_item_id: d.orderItemId,
        p_status: d.collectionStatus,
        p_actor: admin.userId,
        p_actual_weight_grams: d.actualWeightGrams ?? null,
        p_qc_note: d.qcNote,
        p_qc_photo_path: verifiedQcPath,
      });
      return json({ success: true, result });
    }
    case "admin_get_my_profile": {
      return json({
        success: true,
        result: {
          userId: admin.userId,
          email: admin.email,
          role: (admin.role ?? "").trim().toLowerCase() || "moderator",
          displayName: admin.displayName || "",
          isActive: admin.isActive !== false,
        },
      });
    }
    case "marketplace_list_pre_review_products": {
      const result = await rpc(cfg, "admin_list_products_for_pre_review", {
        p_actor: admin.userId,
        p_status: d.status === "all" ? null : d.status,
      });
      return json({ success: true, result });
    }
    case "marketplace_pre_review_product": {
      const result = await rpc(cfg, "admin_pre_review_product", {
        p_actor: admin.userId,
        p_product_id: d.productId,
        p_action: d.reviewAction,
        p_note: d.note,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_logistics_orders": {
      const result = await rpc(cfg, "admin_list_orders_for_logistics", {
        p_actor: admin.userId,
        p_status: d.status === "all" ? null : d.status,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_complaints": {
      assertOwner(admin, "Owner Admin privileges required to view customer complaints");
      const result = await rpc(cfg, "admin_list_complaints", {
        p_actor: admin.userId,
        p_status: d.status === "all" ? null : d.status,
      });
      return json({ success: true, result });
    }
    case "marketplace_resolve_complaint": {
      assertOwner(admin, "Owner Admin privileges required to resolve customer complaints");
      const result = await rpc(cfg, "admin_resolve_complaint", {
        p_actor: admin.userId,
        p_complaint_id: d.complaintId,
        p_status: d.status,
        p_compensation_amount: d.compensationAmount,
        p_liability_party: d.liabilityParty ?? null,
        p_admin_note: d.adminNote,
        p_payout_action: d.payoutAction,
      });
      return json({ success: true, result });
    }
    case "marketplace_get_profit_report": {
      assertOwner(admin, "Owner Admin privileges required to view profit reports");
      const result = await rpc(cfg, "admin_get_profit_report", {
        p_actor: admin.userId,
        p_from_date: d.fromDate ?? null,
        p_to_date: d.toDate ?? null,
      });
      return json({ success: true, result });
    }
    case "marketplace_get_activity_logs": {
      assertOwner(admin, "Owner Admin privileges required to view activity logs");
      const result = await rpc(cfg, "admin_get_activity_logs", {
        p_actor: admin.userId,
        p_source: d.source,
        p_limit: d.limit,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_customers": {
      assertOwner(admin, "Owner Admin privileges required to view customer COD risk list");
      const result = await rpc(cfg, "admin_list_customers_cod_risk", {
        p_actor: admin.userId,
        p_search: d.search,
      });
      return json({ success: true, result });
    }
    case "marketplace_toggle_cod_block": {
      assertOwner(admin, "Owner Admin privileges required to manage COD blocklist");
      const result = await rpc(cfg, "admin_toggle_cod_block", {
        p_actor: admin.userId,
        p_phone: d.phone,
        p_block: d.block,
        p_reason: d.reason,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_team": {
      assertOwner(admin, "Owner Admin privileges required to view team roster");
      const result = await rpc(cfg, "admin_list_team", {
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "marketplace_manage_moderator": {
      assertOwner(admin, "Owner Admin privileges required to manage team moderators");
      const result = await rpc(cfg, "admin_manage_moderator", {
        p_actor: admin.userId,
        p_action: d.teamAction,
        p_target_user_id: d.targetUserId ?? null,
        p_email: d.email ?? null,
        p_display_name: d.displayName,
      });
      return json({ success: true, result });
    }
    case "marketplace_get_collection_list": {
      const result = await rpc(cfg, "admin_get_collection_list", {
        p_actor: admin.userId,
        p_order_id: d.orderId ?? null,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_payouts": {
      assertOwner(admin, "Owner Admin privileges required to view payout ledger");
      const result = await rpc(cfg, "admin_list_payout_ledger", {
        p_actor: admin.userId,
        p_status: d.status === "all" ? null : d.status,
        p_source_id: d.sourceId ?? null,
      });
      return json({ success: true, result });
    }
    case "marketplace_place_payout_hold": {
      assertOwner(admin, "Only Owner Admin can place a payout hold");
      const result = await rpc(cfg, "admin_place_payout_hold", {
        p_actor: admin.userId,
        p_payout_item_id: d.payoutItemId,
        p_reason: d.reason,
      });
      return json({ success: true, result });
    }
    case "marketplace_release_payout_hold": {
      assertOwner(admin, "Only Owner Admin can release a payout hold");
      const result = await rpc(cfg, "admin_release_payout_hold", {
        p_actor: admin.userId,
        p_payout_item_id: d.payoutItemId,
        p_note: d.note,
      });
      return json({ success: true, result });
    }
    case "marketplace_create_payout": {
      assertOwner(admin, "Only Owner Admin can record source payouts");
      const result = await rpc(cfg, "admin_create_source_payout", {
        p_actor: admin.userId,
        p_source_id: d.sourceId,
        p_payout_item_ids: d.payoutItemIds,
        p_channel: d.channel,
        p_transaction_ref: d.transactionRef,
        p_note: d.note,
      });
      return json({ success: true, result });
    }
    case "marketplace_toggle_source_preorder": {
      assertOwner(admin, "Owner Admin privileges required to toggle source pre-orders");
      const result = await rpc(cfg, "admin_toggle_source_preorder", {
        p_actor: admin.userId,
        p_product_id: d.productId,
        p_enabled: d.enabled,
        p_advance_percent: d.advancePercent ?? null,
      });
      return json({ success: true, result });
    }
    case "marketplace_list_collection_hubs": {
      const result = await rpc(cfg, "admin_list_collection_hubs", {
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "marketplace_upsert_collection_hub": {
      assertOwner(admin, "Owner Admin privileges required to manage collection hubs");
      const result = await rpc(cfg, "admin_upsert_collection_hub", {
        p_actor: admin.userId,
        p_hub_id: d.hubId ?? null,
        p_name: d.name,
        p_name_bn: d.nameBn,
        p_district: d.district,
        p_upazila: d.upazila,
        p_address: d.address,
        p_manager_name: d.managerName,
        p_manager_phone: d.managerPhone,
        p_is_active: d.isActive,
      });
      return json({ success: true, result });
    }
    case "marketplace_assign_source_logistics": {
      assertOwner(admin, "Owner Admin privileges required to update source logistics");
      const result = await rpc(cfg, "admin_assign_source_logistics", {
        p_actor: admin.userId,
        p_source_id: d.sourceId,
        p_hub_id: d.hubId ?? null,
        p_self_delivery_enabled: d.selfDeliveryEnabled,
      });
      return json({ success: true, result });
    }
    case "marketplace_create_consignment": {
      const ordRes = await fetch(
        `${cfg.supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(d.orderId)}&select=id,order_code,order_status,payment_method,payment_status,customer_name,customer_phone,customer_address,customer_district,due_amount`,
        {
          method: "GET",
          headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (!ordRes.ok) {
        throw new HttpError(502, "upstream_error", "Could not look up order for consignment");
      }
      const ordRows = (await ordRes.json()) as Array<Record<string, unknown>>;
      const ord = Array.isArray(ordRows) ? ordRows[0] : null;
      if (!ord) {
        throw new HttpError(404, "not_found", "Order not found");
      }
      const orderStatus = String(ord.order_status ?? "");
      if (["cancelled", "returned", "delivered", "delivery_failed"].includes(orderStatus)) {
        throw new HttpError(
          400,
          "invalid_state",
          `Cannot dispatch courier consignment for an order in '${orderStatus}' status`
        );
      }
      const payMethod = String(ord.payment_method ?? "");
      const payStatus = String(ord.payment_status ?? "");
      if (payMethod !== "cod" && !["paid", "partial"].includes(payStatus)) {
        throw new HttpError(
          400,
          "payment_required",
          "Online or QR payment must be verified before dispatching a courier consignment"
        );
      }

      // Idempotency guard: prevent double-booking live external courier parcels!
      const existingConsRes = await fetch(
        `${cfg.supabaseUrl}/rest/v1/courier_consignments?order_id=eq.${encodeURIComponent(d.orderId)}&status=not.in.(failed,cancelled)&select=id,provider,tracking_code,status&limit=1`,
        {
          method: "GET",
          headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
          signal: AbortSignal.timeout(6_000),
        }
      );
      if (existingConsRes.ok) {
        const existingRows = (await existingConsRes.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(existingRows) && existingRows.length > 0) {
          throw new HttpError(
            409,
            "duplicate_consignment",
            `An active ${String(existingRows[0].provider ?? "")} consignment (${String(existingRows[0].tracking_code ?? "")}) already exists for this order`
          );
        }
      }

      const dispatch = await dispatchCourierConsignment(
        ctx.env,
        {
          orderId: String(ord.id),
          orderCode: String(ord.order_code ?? ""),
          customerName: String(ord.customer_name ?? ""),
          customerPhone: String(ord.customer_phone ?? ""),
          customerAddress: String(ord.customer_address ?? ""),
          customerDistrict: String(ord.customer_district ?? ""),
          codAmount: Math.max(0, Number(ord.due_amount ?? 0)),
          note: d.note,
        },
        d.provider,
        d.manualTrackingCode
      );

      const recorded = await rpc<Record<string, unknown>>(cfg, "admin_record_courier_consignment", {
        p_actor: admin.userId,
        p_order_id: d.orderId,
        p_provider: dispatch.provider,
        p_consignment_id: dispatch.consignmentId,
        p_tracking_code: dispatch.trackingCode,
        p_status: dispatch.status,
        p_raw_response: dispatch.rawResponse,
      });

      return json({
        success: true,
        result: {
          ...recorded,
          mode: dispatch.mode,
        },
      });
    }
    case "marketplace_list_consignments": {
      const data = await rpc<Record<string, unknown>>(cfg, "admin_list_courier_consignments", {
        p_actor: admin.userId,
        p_limit: d.limit,
      });
      return json({
        success: true,
        result: {
          ...data,
          providerCapabilities: getCourierProviderCapabilities(ctx.env),
        },
      });
    }
    case "marketplace_list_disbursement_jobs": {
      assertOwner(admin, "Owner Admin privileges required to view payout disbursement jobs");
      const data = await rpc<Record<string, unknown>>(cfg, "admin_list_disbursement_jobs", {
        p_actor: admin.userId,
        p_limit: d.limit,
      });
      return json({
        success: true,
        result: {
          ...data,
          capabilities: getPayoutAutomationCapabilities(ctx.env),
        },
      });
    }
  }
  throw new HttpError(400, "unknown_action", "Unknown action");
};
