/**
 * POST /api/source/action
 * Authenticated Source Portal Action Router with strict `pending` lockdown (Gate 1A).
 *
 * Security Invariants:
 *  - Verifies Supabase Auth JWT + runs Pre-ATO collision guard on every request.
 *  - `pending` sources can ONLY call `get_my_status`, `list_notifications`, and `mark_notifications_read`.
 *    Every other action returns `403 Forbidden` (both here and inside Postgres RPCs!).
 *  - `resubmit_application` is permitted ONLY when `status IN ('needs_info', 'rejected')`.
 *  - `update_payout_account`, `upsert_product`, `list_my_products` strictly require `status === 'approved'`.
 */
import { z } from "zod";
import { loadConfig } from "../../_lib/env";
import { HttpError, json, readJsonBody } from "../../_lib/http";
import {
  inspectAndPurgePreAtoCollision,
  lookupAdminByUserIdOrEmail,
  requireAuthenticatedUser,
} from "../../_lib/roleAuth";
import {
  assertScopedObjectPath,
  KYC_PRIVATE_BUCKET,
  PUBLIC_MEDIA_BUCKET,
  verifyUploadedImageAndHash,
} from "../../_lib/storageSigner";
import { rpc, supabaseServiceHeaders } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const MAX_NID_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const MAX_PRODUCT_IMAGE_BYTES = 3 * 1024 * 1024;

const ALLOWED_UNIT_TYPES = ["kg", "liter", "dozen", "hali", "piece", "jar", "pot", "pack"] as const;

const productVariantInputSchema = z.object({
  id: z.string().trim().max(80).optional(),
  label: z.string().trim().min(1).max(60),
  labelBn: z.string().trim().max(60).optional().default(""),
  weightGrams: z.number().int().min(1).max(100_000).default(1000),
  sourcePrice: z.number().positive().max(1_000_000),
  stockQty: z.number().int().min(0).max(100_000).default(10),
});

const sourceActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("get_my_status"),
  }),
  z.object({
    action: z.literal("list_notifications"),
    limit: z.number().int().min(1).max(100).optional().default(30),
  }),
  z.object({
    action: z.literal("mark_notifications_read"),
    ids: z.array(z.string().uuid()).max(100).optional(),
  }),
  z.object({
    action: z.literal("resubmit_application"),
    fullName: z.string().trim().min(2).max(100).optional(),
    fullNameBn: z.string().trim().max(100).optional(),
    businessName: z.string().trim().max(120).optional(),
    businessNameBn: z.string().trim().max(120).optional(),
    profilePhotoPath: z.string().trim().max(300).optional(),
    village: z.string().trim().min(2).max(100).optional(),
    unionName: z.string().trim().min(2).max(100).optional(),
    upazila: z.string().trim().min(2).max(100).optional(),
    district: z.string().trim().min(2).max(100).optional(),
    mobile: z.string().trim().min(11).max(20).optional(),
    nidFrontPath: z.string().trim().min(10).max(300).optional(),
    nidBackPath: z.string().trim().min(10).max(300).optional(),
    bio: z.string().trim().max(600).optional(),
    bioBn: z.string().trim().max(600).optional(),
  }),
  z.object({
    action: z.literal("update_payout_account"),
    channel: z.enum(["bkash", "nagad", "bank"]),
    accountNumber: z.string().trim().min(6).max(60),
    accountName: z.string().trim().max(100).optional().default(""),
    bankName: z.string().trim().max(100).optional().default(""),
    branchName: z.string().trim().max(100).optional().default(""),
  }),
  z.object({
    action: z.literal("list_pilot_categories"),
  }),
  z.object({
    action: z.literal("list_my_products"),
  }),
  z.object({
    action: z.literal("list_my_orders"),
  }),
  z.object({
    action: z.literal("get_my_earnings"),
  }),
  z.object({
    action: z.literal("get_monthly_statement"),
    year: z.number().int().min(2024).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
  }),
  z.object({
    action: z.literal("mark_self_dispatched"),
    orderItemId: z.string().trim().min(1).max(80),
    dispatchNote: z.string().trim().max(300).optional().default(""),
  }),
  z.object({
    action: z.literal("restock_product"),
    productId: z.string().trim().min(1).max(80),
    variantStocks: z.record(z.number().int().min(0).max(100_000)),
  }),
  z.object({
    action: z.literal("upsert_product"),
    productId: z.string().trim().max(80).optional(),
    categoryId: z.string().trim().min(1).max(80),
    title: z.string().trim().min(3, "Product title must be at least 3 characters").max(160),
    titleBn: z.string().trim().max(160).optional().default(""),
    shortDescription: z.string().trim().max(260).optional().default(""),
    shortDescriptionBn: z.string().trim().max(260).optional().default(""),
    description: z.string().trim().max(4000).optional().default(""),
    descriptionBn: z.string().trim().max(4000).optional().default(""),
    productionAddress: z.string().trim().max(300).optional().default(""),
    productionAddressBn: z.string().trim().max(300).optional().default(""),
    qualityNotes: z.string().trim().max(1500).optional().default(""),
    qualityNotesBn: z.string().trim().max(1500).optional().default(""),
    primaryImage: z.string().trim().min(5).max(500),
    galleryImages: z.array(z.string().trim().min(5).max(500)).max(5).optional().default([]),
    sourcePrice: z.number().positive().max(1_000_000).optional(),
    unitType: z.enum(ALLOWED_UNIT_TYPES).optional().default("kg"),
    availabilityType: z.enum(["ready_now", "coming_soon"]).optional().default("ready_now"),
    availableFromDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format").nullable().optional(),
    productSpecs: z.record(z.string().max(200)).optional().default({}),
    variants: z.array(productVariantInputSchema).min(1, "Add at least one pack/variant").max(12),
  }),
]);

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;

/**
 * Resolves and validates a source-owned product image reference.
 * Accepts either:
 *  - a freshly uploaded scoped storage path (`sources/<userId>/...`)
 *  - an already-saved public URL strictly scoped to this user's own `sources/<userId>/` prefix
 * In BOTH cases, enforces image extension allow-list AND verifies magic bytes + size server-side.
 */
async function resolveOwnedProductImageUrl(
  cfg: ReturnType<typeof loadConfig>,
  userId: string,
  rawRef: string
): Promise<string> {
  const ref = rawRef.trim();
  const ownedPrefix = `${cfg.supabaseUrl}/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/sources/${userId}/`;
  let scopedPath: string;
  if (ref.startsWith(ownedPrefix)) {
    const rest = ref.slice(ownedPrefix.length);
    if (!rest || rest.includes("..") || rest.includes("\\") || !/^[a-z0-9._/-]+$/i.test(rest)) {
      throw new HttpError(400, "invalid_image_path", "Invalid product image URL");
    }
    scopedPath = assertScopedObjectPath(`sources/${userId}/${rest}`, "sources", userId);
  } else {
    scopedPath = assertScopedObjectPath(ref, "sources", userId);
  }

  if (!ALLOWED_IMAGE_EXT_RE.test(scopedPath)) {
    throw new HttpError(415, "unsupported_media_type", "Product images must be JPG, PNG, or WebP files");
  }
  await verifyUploadedImageAndHash(cfg, PUBLIC_MEDIA_BUCKET, scopedPath, MAX_PRODUCT_IMAGE_BYTES);
  return `${cfg.supabaseUrl}/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/${scopedPath}`;
}

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const raw = await readJsonBody(ctx.request);
  const parsed = sourceActionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, "validation_failed", parsed.error.issues[0]?.message ?? "Invalid source action");
  }

  const user = await requireAuthenticatedUser(ctx.request, cfg);
  const isAdmin = await lookupAdminByUserIdOrEmail(cfg, user.userId);
  if (isAdmin) {
    throw new HttpError(403, "forbidden", "Admin accounts should use /admin");
  }

  await inspectAndPurgePreAtoCollision(cfg, user);
  const payload = parsed.data;

  // Always check authoritative status in Postgres
  const statusObj = await rpc<Record<string, unknown>>(cfg, "source_get_my_status", {
    p_user_id: user.userId,
  });

  if (payload.action === "get_my_status") {
    return json({ success: true, result: statusObj });
  }

  if (!statusObj?.registered) {
    throw new HttpError(403, "source_not_registered", "Please complete your source application first");
  }

  const currentStatus = String(statusObj.status ?? "");

  if (payload.action === "list_notifications") {
    const res = await rpc<Record<string, unknown>>(cfg, "list_my_notifications", {
      p_actor: user.userId,
      p_recipient_type: "source",
      p_limit: payload.limit,
    });
    return json({ success: true, result: res });
  }

  if (payload.action === "mark_notifications_read") {
    const res = await rpc<Record<string, unknown>>(cfg, "mark_notifications_read", {
      p_actor: user.userId,
      p_recipient_type: "source",
      p_ids: payload.ids ?? null,
    });
    return json({ success: true, result: res });
  }

  if (payload.action === "resubmit_application") {
    if (currentStatus !== "needs_info" && currentStatus !== "rejected") {
      throw new HttpError(
        403,
        "resubmit_not_allowed",
        "Resubmission is only allowed when more information is requested or an application was rejected"
      );
    }

    let frontPath: string | null = null;
    let backPath: string | null = null;
    let frontHash: string | null = null;
    let backHash: string | null = null;
    let profilePhotoUrl: string | null = null;

    if (payload.nidFrontPath) {
      frontPath = assertScopedObjectPath(payload.nidFrontPath, "kyc", user.userId);
      const check = await verifyUploadedImageAndHash(cfg, KYC_PRIVATE_BUCKET, frontPath, MAX_NID_BYTES);
      frontHash = check.sha256;
    }
    if (payload.nidBackPath) {
      backPath = assertScopedObjectPath(payload.nidBackPath, "kyc", user.userId);
      const check = await verifyUploadedImageAndHash(cfg, KYC_PRIVATE_BUCKET, backPath, MAX_NID_BYTES);
      backHash = check.sha256;
    }
    if (payload.profilePhotoPath) {
      const avatarPath = assertScopedObjectPath(payload.profilePhotoPath, "sources", user.userId);
      await verifyUploadedImageAndHash(cfg, PUBLIC_MEDIA_BUCKET, avatarPath, MAX_AVATAR_BYTES);
      profilePhotoUrl = `${cfg.supabaseUrl}/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/${avatarPath}`;
    }

    const res = await rpc<Record<string, unknown>>(cfg, "source_resubmit_application", {
      p_user_id: user.userId,
      p_full_name: payload.fullName ?? null,
      p_full_name_bn: payload.fullNameBn ?? null,
      p_business_name: payload.businessName ?? null,
      p_business_name_bn: payload.businessNameBn ?? null,
      p_profile_photo_url: profilePhotoUrl,
      p_village: payload.village ?? null,
      p_union_name: payload.unionName ?? null,
      p_upazila: payload.upazila ?? null,
      p_district: payload.district ?? null,
      p_mobile: payload.mobile ?? null,
      p_nid_front_path: frontPath,
      p_nid_back_path: backPath,
      p_nid_front_sha256: frontHash,
      p_nid_back_sha256: backHash,
      p_bio: payload.bio ?? null,
      p_bio_bn: payload.bioBn ?? null,
    });
    return json({ success: true, result: res });
  }

  // Suspended sources may still read their own historical products (read-only),
  // while `pending` / `needs_info` / `rejected` remain strictly locked out (403).
  if (payload.action === "list_my_products") {
    if (currentStatus !== "approved" && currentStatus !== "suspended") {
      throw new HttpError(
        403,
        "source_not_approved",
        "Your source account is under review or inactive. Operational actions require approval."
      );
    }
    const baseRes = await rpc<{
      products: Array<Record<string, unknown>>;
      hideSellingPrice: boolean;
    }>(cfg, "source_list_my_products", {
      p_user_id: user.userId,
    });

    // Enrich with safe edit fields strictly scoped to this source's own products (never retail price!)
    const sourceId = String(statusObj.id ?? "");
    const products = Array.isArray(baseRes?.products) ? baseRes.products : [];
    if (sourceId && products.length > 0) {
      const detailRes = await fetch(
        `${cfg.supabaseUrl}/rest/v1/products?owner_type=eq.source&source_id=eq.${encodeURIComponent(sourceId)}&select=id,short_description,short_description_bn,description,description_bn,gallery_images,production_address,production_address_bn,quality_notes,quality_notes_bn,product_specs`,
        {
          method: "GET",
          headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
          signal: AbortSignal.timeout(6_000),
        }
      );
      if (detailRes.ok) {
        const rows = (await detailRes.json()) as Array<Record<string, unknown>>;
        const byId = new Map(rows.map((r) => [String(r.id), r]));
        for (const p of products) {
          const d = byId.get(String(p.id));
          if (d) {
            p.shortDescription = String(d.short_description ?? "");
            p.shortDescriptionBn = String(d.short_description_bn ?? "");
            p.description = String(d.description ?? "");
            p.descriptionBn = String(d.description_bn ?? "");
            p.galleryImages = Array.isArray(d.gallery_images) ? d.gallery_images : [];
            p.productionAddress = String(d.production_address ?? "");
            p.productionAddressBn = String(d.production_address_bn ?? "");
            p.qualityNotes = String(d.quality_notes ?? "");
            p.qualityNotesBn = String(d.quality_notes_bn ?? "");
            p.productSpecs = d.product_specs && typeof d.product_specs === "object" ? d.product_specs : {};
          }
        }
      }
    }

    return json({
      success: true,
      result: {
        products,
        hideSellingPrice: baseRes?.hideSellingPrice ?? true,
      },
    });
  }

  if (payload.action === "list_my_orders") {
    if (currentStatus !== "approved" && currentStatus !== "suspended") {
      throw new HttpError(
        403,
        "source_not_approved",
        "Your source account is under review or inactive. Operational actions require approval."
      );
    }
    const res = await rpc<Record<string, unknown>>(cfg, "source_list_my_orders", {
      p_user_id: user.userId,
    });
    return json({ success: true, result: res });
  }

  if (payload.action === "get_my_earnings") {
    if (currentStatus !== "approved" && currentStatus !== "suspended") {
      throw new HttpError(
        403,
        "source_not_approved",
        "Your source account is under review or inactive. Operational actions require approval."
      );
    }
    const res = await rpc<Record<string, unknown>>(cfg, "source_get_earnings_summary", {
      p_user_id: user.userId,
    });
    return json({ success: true, result: res });
  }

  if (payload.action === "get_monthly_statement") {
    if (currentStatus !== "approved" && currentStatus !== "suspended") {
      throw new HttpError(
        403,
        "source_not_approved",
        "Your source account is under review or inactive. Operational actions require approval."
      );
    }
    const res = await rpc<Record<string, unknown>>(cfg, "source_get_monthly_statement", {
      p_user_id: user.userId,
      p_year: payload.year ?? null,
      p_month: payload.month ?? null,
    });
    return json({ success: true, result: res });
  }

  // Strict `pending` / unapproved / suspended lockdown for ALL write & pilot-submission actions
  if (currentStatus !== "approved") {
    throw new HttpError(
      403,
      "source_not_approved",
      "Your source account is under review or inactive. Operational actions require approval."
    );
  }

  if (payload.action === "list_pilot_categories") {
    const catRes = await fetch(
      `${cfg.supabaseUrl}/rest/v1/categories?is_active=eq.true&source_submissions_enabled=eq.true&select=id,name,name_bn,slug,complaint_window_hours&order=sort_order.asc,name.asc`,
      {
        method: "GET",
        headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
        signal: AbortSignal.timeout(6_000),
      }
    );
    if (!catRes.ok) {
      throw new HttpError(502, "upstream_error", "Could not load enabled pilot categories");
    }
    const rows = (await catRes.json()) as Array<Record<string, unknown>>;
    const categories = (Array.isArray(rows) ? rows : []).map((c) => ({
      id: String(c.id),
      name: String(c.name ?? ""),
      nameBn: String(c.name_bn ?? c.name ?? ""),
      slug: String(c.slug ?? ""),
      complaintWindowHours: Number(c.complaint_window_hours ?? 24),
    }));
    return json({ success: true, result: { categories } });
  }

  if (payload.action === "upsert_product") {
    if (payload.availabilityType === "coming_soon" && !payload.availableFromDate) {
      throw new HttpError(422, "validation_failed", "Available-from date is required for Coming Soon products");
    }

    const primaryUrl = await resolveOwnedProductImageUrl(cfg, user.userId, payload.primaryImage);
    const galleryUrls: string[] = [primaryUrl];
    for (const imgRef of payload.galleryImages) {
      const resolved = await resolveOwnedProductImageUrl(cfg, user.userId, imgRef);
      if (!galleryUrls.includes(resolved)) galleryUrls.push(resolved);
    }

    const primarySourcePrice = payload.sourcePrice ?? payload.variants[0].sourcePrice;
    const res = await rpc<Record<string, unknown>>(cfg, "source_upsert_product", {
      p_user_id: user.userId,
      p_product_id: payload.productId || null,
      p_category_id: payload.categoryId,
      p_title: payload.title,
      p_title_bn: payload.titleBn,
      p_short_description: payload.shortDescription,
      p_short_description_bn: payload.shortDescriptionBn,
      p_description: payload.description,
      p_description_bn: payload.descriptionBn,
      p_production_address: payload.productionAddress,
      p_production_address_bn: payload.productionAddressBn,
      p_quality_notes: payload.qualityNotes,
      p_quality_notes_bn: payload.qualityNotesBn,
      p_primary_image: primaryUrl,
      p_gallery_images: galleryUrls,
      p_source_price: primarySourcePrice,
      p_unit_type: payload.unitType,
      p_availability_type: payload.availabilityType,
      p_available_from_date:
        payload.availabilityType === "coming_soon" ? payload.availableFromDate ?? null : null,
      p_product_specs: payload.productSpecs,
      p_variants: payload.variants.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        label: v.label,
        labelBn: v.labelBn || v.label,
        weightGrams: v.weightGrams,
        sourcePrice: v.sourcePrice,
        stockQty: v.stockQty,
      })),
    });

    return json({ success: true, result: res });
  }

  if (payload.action === "restock_product") {
    if (Object.keys(payload.variantStocks).length === 0) {
      throw new HttpError(422, "validation_failed", "Provide at least one variant stock quantity");
    }
    const res = await rpc<Record<string, unknown>>(cfg, "source_restock_product", {
      p_user_id: user.userId,
      p_product_id: payload.productId,
      p_variant_stocks: payload.variantStocks,
    });
    return json({ success: true, result: res });
  }

  if (payload.action === "mark_self_dispatched") {
    const res = await rpc<Record<string, unknown>>(cfg, "source_mark_self_dispatched", {
      p_user_id: user.userId,
      p_order_item_id: payload.orderItemId,
      p_dispatch_note: payload.dispatchNote,
    });
    return json({ success: true, result: res });
  }

  if (payload.action === "update_payout_account") {
    const res = await rpc<Record<string, unknown>>(cfg, "source_update_payout_account", {
      p_user_id: user.userId,
      p_channel: payload.channel,
      p_account_number: payload.accountNumber,
      p_account_name: payload.accountName,
      p_bank_name: payload.bankName,
      p_branch_name: payload.branchName,
    });
    return json({ success: true, result: res });
  }

  throw new HttpError(400, "unsupported_action", "Unsupported source action");
};
