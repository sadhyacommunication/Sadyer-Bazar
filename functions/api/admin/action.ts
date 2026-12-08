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
import { requireAdmin } from "../../_lib/adminAuth";
import { Config, loadConfig } from "../../_lib/env";
import { HttpError, json, readJsonBody } from "../../_lib/http";
import { deleteStorageObjects, KYC_PRIVATE_BUCKET } from "../../_lib/storageSigner";
import { rpc } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";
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
      headers: {
        apikey: cfg.serviceRoleKey,
        Authorization: `Bearer ${cfg.serviceRoleKey}`,
      },
    });
  } catch (err) {
    console.error("[storage cleanup] error deleting orphaned image:", err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_order_status"),
    orderId: z.string().trim().min(1).max(80),
    newStatus: z.enum(["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"]),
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
      const result = await rpc(cfg, "admin_set_order_status", {
        p_order_id: d.orderId,
        p_new_status: d.newStatus,
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "mark_order_paid": {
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
      await rpc(cfg, "admin_resolve_attempt", {
        p_attempt_id: d.attemptId,
        p_resolution: d.resolution,
        p_note: d.note,
        p_actor: admin.userId,
      });
      return json({ success: true });
    }
    case "verify_manual_qr_payment": {
      const result = await rpc(cfg, "admin_verify_manual_qr_payment", {
        p_order_id: d.orderId,
        p_action: d.verificationAction,
        p_actor: admin.userId,
        p_note: d.note || null,
      });
      return json({ success: true, result });
    }
    case "sync_resilient_order": {
      const result = await rpc(cfg, "admin_sync_resilient_order", {
        p_actor: admin.userId,
        p_order: d.order,
      });
      return json({ success: true, result });
    }
    case "hero_save_slide": {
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
      const result = await rpc(cfg, "admin_hero_reorder", {
        p_actor: admin.userId,
        p_ids: d.ids,
      });
      return json({ success: true, result });
    }
    case "hero_set_active": {
      const result = await rpc(cfg, "admin_hero_set_active", {
        p_actor: admin.userId,
        p_id: d.id,
        p_active: d.isActive,
      });
      return json({ success: true, result });
    }
    case "hero_save_settings": {
      const result = await rpc(cfg, "admin_hero_save_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
      });
      return json({ success: true, result });
    }
    case "hero_reset_defaults": {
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
      const result = await rpc(cfg, "admin_preorder_save_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
      });
      return json({ success: true, result });
    }
    case "preorder_sync_product_dates": {
      const result = await rpc(cfg, "admin_preorder_sync_product_dates", {
        p_actor: admin.userId,
        p_cutoff: d.cutoffTime,
        p_delivery: d.expectedDeliveryDate,
        p_delivery_bn: d.expectedDeliveryDateBn || null,
      });
      return json({ success: true, result });
    }
    case "preorder_reset_batch_booked": {
      const result = await rpc(cfg, "admin_preorder_reset_batch_booked", {
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "section_save_slide": {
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
      const result = await rpc(cfg, "admin_section_reorder", {
        p_actor: admin.userId,
        p_section_id: d.sectionId,
        p_ids: d.ids,
      });
      return json({ success: true, result });
    }
    case "section_set_active": {
      const result = await rpc(cfg, "admin_section_set_active", {
        p_actor: admin.userId,
        p_id: d.id,
        p_active: d.isActive,
      });
      return json({ success: true, result });
    }
    case "section_save_settings": {
      const result = await rpc(cfg, "admin_section_save_settings", {
        p_actor: admin.userId,
        p_settings: d.settings,
      });
      return json({ success: true, result });
    }
    case "section_reset_defaults": {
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
      if ((admin.role || "owner").toLowerCase() !== "owner") {
        throw new HttpError(403, "forbidden", "Owner Admin privileges required");
      }
      const result = await rpc(cfg, "admin_list_sources", {
        p_actor: admin.userId,
        p_status: d.status === "all" ? null : d.status,
      });
      return json({ success: true, result });
    }
    case "marketplace_review_source": {
      if ((admin.role || "owner").toLowerCase() !== "owner") {
        throw new HttpError(403, "forbidden", "Owner Admin privileges required");
      }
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
      if ((admin.role || "owner").toLowerCase() !== "owner") {
        throw new HttpError(403, "forbidden", "Owner Admin privileges required");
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
      const toDelete = [result?.purgedFrontPath, result?.purgedBackPath].filter(
        (p): p is string => Boolean(p && p.trim())
      );
      if (toDelete.length > 0) {
        await deleteStorageObjects(cfg, KYC_PRIVATE_BUCKET, toDelete);
      }
      return json({ success: true, result: { id: result.id, purgedAt: result.purgedAt } });
    }
    case "marketplace_get_settings": {
      if ((admin.role || "owner").toLowerCase() !== "owner") {
        throw new HttpError(403, "forbidden", "Owner Admin privileges required");
      }
      const result = await rpc(cfg, "admin_get_marketplace_settings", {
        p_actor: admin.userId,
      });
      return json({ success: true, result });
    }
    case "marketplace_update_settings": {
      if ((admin.role || "owner").toLowerCase() !== "owner") {
        throw new HttpError(403, "forbidden", "Owner Admin privileges required");
      }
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
  }
  throw new HttpError(400, "unknown_action", "Unknown action");
};
