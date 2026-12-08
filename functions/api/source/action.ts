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
import { rpc } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const MAX_NID_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;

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
]);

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

  // Strict `pending` / unapproved lockdown for ALL operational actions
  if (currentStatus !== "approved") {
    throw new HttpError(
      403,
      "source_not_approved",
      "Your source account is under review or inactive. Operational actions require approval."
    );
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
