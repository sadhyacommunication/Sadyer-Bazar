/**
 * POST /api/orders/complaint
 * Post-delivery customer quality complaint intake with 3D fail-closed rate limits (Phase 2).
 *
 * Security & Business Invariants:
 *  - 3D Fail-Closed Rate Limits:
 *      1. Per-IP (enforced by middleware via `orders-complaint` rule)
 *      2. Per-Order-Code (`ORDER_COMPLAINT_CODE_RULE`)
 *      3. Per-Customer-Phone (`ORDER_COMPLAINT_PHONE_RULE`, salted SHA-256)
 *  - Verifies Order ID + mobile last-4 + delivered status + per-category `complaint_window_hours`.
 *  - Optional evidence photo uploads into private `order-complaints-private` bucket via scoped
 *    signed upload URL, followed by server-side magic-byte & size verification before submission.
 *  - Creates an Owner Admin review task ONLY — NEVER auto-holds source payouts!
 */
import { z } from "zod";
import { loadConfig } from "../../_lib/env";
import { errorResponse, HttpError, json, readJsonBody } from "../../_lib/http";
import {
  consume,
  ORDER_COMPLAINT_CODE_RULE,
  ORDER_COMPLAINT_PHONE_RULE,
} from "../../_lib/ratelimit";
import {
  ALLOWED_IMAGE_MIMES,
  assertScopedObjectPath,
  COMPLAINTS_PRIVATE_BUCKET,
  createSignedUploadUrl,
  extensionForMime,
  sha256Hex,
  verifyUploadedImageAndHash,
} from "../../_lib/storageSigner";
import { rpc } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const MAX_COMPLAINT_PHOTO_BYTES = 5 * 1024 * 1024;

const orderCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^SB-\d{4}-[A-Z0-9]{5,12}$/, "Invalid Order ID format");

const phoneLast4Schema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "Please enter the last 4 digits of your mobile number");

const complaintSchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("prepare_upload"),
    orderCode: orderCodeSchema,
    phoneLast4: phoneLast4Schema,
    orderItemId: z.string().trim().min(1).max(120),
    mimeType: z.string().trim().min(5).max(40),
    fileSizeBytes: z.number().int().positive().max(MAX_COMPLAINT_PHOTO_BYTES),
  }),
  z.object({
    step: z.literal("submit"),
    orderCode: orderCodeSchema,
    phoneLast4: phoneLast4Schema,
    orderItemId: z.string().trim().min(1).max(120),
    reason: z.string().trim().min(3, "Please describe the quality issue").max(160),
    description: z.string().trim().max(1500).optional().default(""),
    photoPath: z.string().trim().max(300).nullable().optional(),
  }),
]);

async function enforceOrderAndPhoneLimits(
  cfg: ReturnType<typeof loadConfig>,
  orderCode: string,
  phone: string
): Promise<Response | null> {
  const phoneDigest = await sha256Hex(
    new TextEncoder().encode(`${cfg.ipHashSalt}:${phone}`)
  );
  const phoneLimit = await consume(
    cfg,
    ORDER_COMPLAINT_PHONE_RULE,
    phoneDigest.slice(0, 32)
  );
  if (!phoneLimit.allowed) {
    if (phoneLimit.unavailable) {
      throw new HttpError(503, "service_unavailable", "Service temporarily unavailable");
    }
    return errorResponse(
      429,
      "rate_limited",
      "Too many quality reports from this mobile number. Please contact our support hotline.",
      { "Retry-After": String(phoneLimit.retryAfter) }
    );
  }
  void orderCode;
  return null;
}

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const raw = await readJsonBody(ctx.request);
  const parsed = complaintSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(
      422,
      "validation_failed",
      parsed.error.issues[0]?.message ?? "Invalid complaint request"
    );
  }

  const d = parsed.data;

  // Dimension 2 fail-closed rate limit: per Order Code
  const codeLimit = await consume(cfg, ORDER_COMPLAINT_CODE_RULE, d.orderCode);
  if (!codeLimit.allowed) {
    if (codeLimit.unavailable) {
      throw new HttpError(503, "service_unavailable", "Service temporarily unavailable");
    }
    return errorResponse(
      429,
      "rate_limited",
      "Too many quality report attempts for this order. Please try again later.",
      { "Retry-After": String(codeLimit.retryAfter) }
    );
  }

  // Verify order ownership + delivered + within category complaint window
  const target = await rpc<{
    orderId: string;
    orderCode: string;
    orderItemId: string;
    customerPhone: string;
    complaintWindowHours: number;
    deadlineAt: string;
  }>(cfg, "customer_verify_complaint_target", {
    p_order_code: d.orderCode,
    p_phone_last4: d.phoneLast4,
    p_order_item_id: d.orderItemId,
  });

  // Dimension 3 fail-closed rate limit: per normalized Customer Phone
  const phoneBlocked = await enforceOrderAndPhoneLimits(
    cfg,
    d.orderCode,
    target.customerPhone
  );
  if (phoneBlocked) return phoneBlocked;

  if (d.step === "prepare_upload") {
    const mime = d.mimeType.toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      throw new HttpError(400, "invalid_mime", "Only JPG, PNG, or WebP photos are allowed");
    }
    const ext = extensionForMime(mime);
    if (!ext) {
      throw new HttpError(400, "invalid_mime", "Unsupported image type");
    }

    const fileId = crypto.randomUUID().replace(/-/g, "");
    const objectPath = `complaints/${target.orderId}/${fileId}.${ext}`;
    const signed = await createSignedUploadUrl(cfg, COMPLAINTS_PRIVATE_BUCKET, objectPath);
    return json({
      success: true,
      upload: {
        bucket: COMPLAINTS_PRIVATE_BUCKET,
        path: signed.path,
        signedUrl: signed.signedUrl,
        token: signed.token,
        maxBytes: MAX_COMPLAINT_PHOTO_BYTES,
      },
    });
  }

  // step === "submit"
  let verifiedPhotoPath: string | null = null;
  if (d.photoPath && d.photoPath.trim()) {
    verifiedPhotoPath = assertScopedObjectPath(
      d.photoPath,
      "complaints",
      target.orderId
    );
    await verifyUploadedImageAndHash(
      cfg,
      COMPLAINTS_PRIVATE_BUCKET,
      verifiedPhotoPath,
      MAX_COMPLAINT_PHOTO_BYTES
    );
  }

  const complaint = await rpc<Record<string, unknown>>(cfg, "customer_submit_complaint", {
    p_order_code: d.orderCode,
    p_phone_last4: d.phoneLast4,
    p_order_item_id: d.orderItemId,
    p_reason: d.reason,
    p_description: d.description,
    p_photo_path: verifiedPhotoPath,
  });

  return json({ success: true, complaint }, 201);
};
