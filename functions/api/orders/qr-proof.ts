/**
 * POST /api/orders/qr-proof
 * Signed Private Upload & Submission for Bangla QR / Manual Payment Proofs (P0-2).
 *
 * Security Invariants:
 *  - Replaces oversized base64 screenshots in `POST /api/orders/create` (which exceeded 32 KB limit).
 *  - Requires matching `(orderCode, phoneLast4)` for a `qr_pay` order in `pending`/`failed` payment status.
 *  - Enforces fail-closed per-IP (`orders-qr-proof`) AND per-Order-Code (`ORDER_QR_PROOF_CODE_RULE`) rate limits.
 *  - Issues single-use signed upload URL into private `order-qr-proofs-private` bucket scoped strictly to
 *    `qr-proofs/<orderId>/<uuid>.<ext>`.
 *  - Independently verifies magic bytes (JPEG/PNG/WebP) and <= 5 MB size server-side before calling
 *    `submit_manual_qr_payment_proof`.
 */
import { z } from "zod";
import { loadConfig } from "../../_lib/env";
import { errorResponse, HttpError, json, readJsonBody } from "../../_lib/http";
import { consume, ORDER_QR_PROOF_CODE_RULE } from "../../_lib/ratelimit";
import {
  ALLOWED_IMAGE_MIMES,
  assertScopedObjectPath,
  createSignedUploadUrl,
  extensionForMime,
  QR_PROOFS_PRIVATE_BUCKET,
  verifyUploadedImageAndHash,
} from "../../_lib/storageSigner";
import { rpc, supabaseServiceHeaders } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const MAX_QR_PROOF_BYTES = 5 * 1024 * 1024;

const orderCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^SB-\d{4}-[A-Z0-9]{5,12}$/, "Invalid Order ID format");

const phoneLast4Schema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "Please enter the last 4 digits of your mobile number");

const qrProofSchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("prepare_upload"),
    orderCode: orderCodeSchema,
    phoneLast4: phoneLast4Schema,
    mimeType: z.string().trim().min(5).max(40),
    fileSizeBytes: z.number().int().positive().max(MAX_QR_PROOF_BYTES),
  }),
  z.object({
    step: z.literal("submit"),
    orderCode: orderCodeSchema,
    phoneLast4: phoneLast4Schema,
    channel: z.enum(["bkash", "nagad", "card_bank", "upay", "other"]).default("other"),
    sender: z.string().trim().min(2, "Please provide the sender mobile/account").max(60),
    trxId: z.string().trim().min(4, "Please provide a valid Transaction ID").max(60),
    proofPath: z.string().trim().max(300).nullable().optional(),
  }),
]);

interface OrderLookupRow {
  id: string;
  order_code: string;
  customer_phone: string;
  payment_method: string;
  payment_status: string;
  order_status: string;
}

async function verifyOwnedPendingQrOrder(
  cfg: ReturnType<typeof loadConfig>,
  orderCode: string,
  phoneLast4: string
): Promise<OrderLookupRow> {
  const res = await fetch(
    `${cfg.supabaseUrl}/rest/v1/orders?order_code=eq.${encodeURIComponent(orderCode)}&select=id,order_code,customer_phone,payment_method,payment_status,order_status&limit=1`,
    {
      method: "GET",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
      signal: AbortSignal.timeout(8_000),
    }
  );
  if (!res.ok) {
    throw new HttpError(502, "upstream_error", "Could not verify order details");
  }
  const rows = (await res.json()) as OrderLookupRow[];
  const order = Array.isArray(rows) ? rows[0] : null;
  if (!order) {
    throw new HttpError(
      404,
      "order_not_found",
      "No matching order found for that Order ID and mobile number"
    );
  }

  const digits = String(order.customer_phone ?? "").replace(/\D/g, "");
  if (digits.length < 4 || digits.slice(-4) !== phoneLast4) {
    throw new HttpError(
      404,
      "order_not_found",
      "No matching order found for that Order ID and mobile number"
    );
  }

  if (order.payment_method !== "qr_pay") {
    throw new HttpError(400, "invalid_payment_method", "This order does not use Bangla QR payment");
  }
  if (["cancelled", "delivered", "returned", "delivery_failed"].includes(order.order_status)) {
    throw new HttpError(400, "order_closed", "Payment proof cannot be submitted for a closed order");
  }
  if (order.payment_status !== "pending" && order.payment_status !== "failed") {
    throw new HttpError(
      409,
      "proof_already_submitted",
      "Payment proof has already been submitted or verified for this order"
    );
  }

  return order;
}

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const raw = await readJsonBody(ctx.request);
  const parsed = qrProofSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(
      422,
      "validation_failed",
      parsed.error.issues[0]?.message ?? "Invalid QR payment proof request"
    );
  }

  const d = parsed.data;
  const codeLimit = await consume(cfg, ORDER_QR_PROOF_CODE_RULE, d.orderCode);
  if (!codeLimit.allowed) {
    if (codeLimit.unavailable) {
      throw new HttpError(503, "service_unavailable", "Service temporarily unavailable");
    }
    return errorResponse(
      429,
      "rate_limited",
      "Too many payment proof attempts for this order. Please wait and try again.",
      { "Retry-After": String(codeLimit.retryAfter) }
    );
  }

  const order = await verifyOwnedPendingQrOrder(cfg, d.orderCode, d.phoneLast4);

  if (d.step === "prepare_upload") {
    const mime = d.mimeType.toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      throw new HttpError(415, "unsupported_media_type", "Only JPG, PNG, or WebP screenshots are allowed");
    }
    const ext = extensionForMime(mime);
    if (!ext) {
      throw new HttpError(415, "unsupported_media_type", "Unsupported image type");
    }

    const fileId = crypto.randomUUID().replace(/-/g, "");
    const objectPath = `qr-proofs/${order.id}/${fileId}.${ext}`;
    const signed = await createSignedUploadUrl(cfg, QR_PROOFS_PRIVATE_BUCKET, objectPath);
    return json({
      success: true,
      upload: {
        bucket: QR_PROOFS_PRIVATE_BUCKET,
        path: signed.path,
        signedUrl: signed.signedUrl,
        token: signed.token,
        maxBytes: MAX_QR_PROOF_BYTES,
      },
    });
  }

  // step === "submit"
  let verifiedProofPath: string | null = null;
  if (d.proofPath && d.proofPath.trim()) {
    verifiedProofPath = assertScopedObjectPath(d.proofPath, "qr-proofs", order.id);
    await verifyUploadedImageAndHash(
      cfg,
      QR_PROOFS_PRIVATE_BUCKET,
      verifiedProofPath,
      MAX_QR_PROOF_BYTES
    );
  }

  const result = await rpc<Record<string, unknown>>(cfg, "submit_manual_qr_payment_proof", {
    p_order_id: order.id,
    p_order_code: order.order_code,
    p_channel: d.channel,
    p_sender: d.sender,
    p_trx_id: d.trxId,
    p_proof_url: verifiedProofPath,
  });

  return json({
    success: true,
    result,
    proofPath: verifiedProofPath,
  });
};
