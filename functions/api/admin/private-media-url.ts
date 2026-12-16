/**
 * POST /api/admin/private-media-url
 * Secure signed upload & 60-second download URLs for private operational buckets:
 *  - `qc_upload` & `qc_view` (`order-qc-private`): Active Owner Admin OR Active Moderator
 *  - `complaint_view` (`order-complaints-private`): STRICTLY Owner Admin ONLY (403 for Moderators!)
 */
import { z } from "zod";
import { requireAdmin } from "../../_lib/adminAuth";
import { loadConfig } from "../../_lib/env";
import { HttpError, json, readJsonBody } from "../../_lib/http";
import {
  ALLOWED_IMAGE_MIMES,
  COMPLAINTS_PRIVATE_BUCKET,
  createSignedDownloadUrl,
  createSignedUploadUrl,
  extensionForMime,
  QC_PRIVATE_BUCKET,
  QR_PROOFS_PRIVATE_BUCKET,
} from "../../_lib/storageSigner";
import { rpc, supabaseServiceHeaders } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const MAX_QC_PHOTO_BYTES = 5 * 1024 * 1024;

const bodySchema = z.discriminatedUnion("purpose", [
  z.object({
    purpose: z.literal("qc_upload"),
    orderId: z.string().trim().min(1).max(100),
    mimeType: z.string().trim().min(5).max(40),
    fileSizeBytes: z.number().int().positive().max(MAX_QC_PHOTO_BYTES),
  }),
  z.object({
    purpose: z.literal("qc_view"),
    orderItemId: z.string().trim().min(1).max(120),
  }),
  z.object({
    purpose: z.literal("complaint_view"),
    complaintId: z.string().uuid(),
  }),
  z.object({
    purpose: z.literal("qr_proof_view"),
    orderId: z.string().trim().min(1).max(120),
  }),
]);

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const admin = await requireAdmin(ctx.request, cfg);

  const raw = await readJsonBody(ctx.request);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(
      422,
      "validation_failed",
      parsed.error.issues[0]?.message ?? "Invalid media request"
    );
  }

  const d = parsed.data;

  if (d.purpose === "qc_upload") {
    const mime = d.mimeType.toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      throw new HttpError(400, "invalid_mime", "Only JPG, PNG, or WebP images are permitted");
    }
    const ext = extensionForMime(mime);
    if (!ext) throw new HttpError(400, "invalid_mime", "Unsupported image type");

    const safeOrderId = d.orderId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeOrderId) {
      throw new HttpError(400, "invalid_order_id", "Invalid order identifier");
    }
    const fileId = crypto.randomUUID().replace(/-/g, "");
    const objectPath = `qc/${safeOrderId}/${fileId}.${ext}`;
    const signed = await createSignedUploadUrl(cfg, QC_PRIVATE_BUCKET, objectPath);
    return json(
      {
        success: true,
        upload: {
          bucket: QC_PRIVATE_BUCKET,
          path: signed.path,
          signedUrl: signed.signedUrl,
          token: signed.token,
          maxBytes: MAX_QC_PHOTO_BYTES,
        },
      },
      200,
      { "Cache-Control": "no-store" }
    );
  }

  if (d.purpose === "qc_view") {
    const res = await rpc<{ orderItemId: string; qcPhotoPath: string }>(
      cfg,
      "admin_get_qc_photo_path",
      {
        p_actor: admin.userId,
        p_order_item_id: d.orderItemId,
      }
    );
    const url = await createSignedDownloadUrl(cfg, QC_PRIVATE_BUCKET, res.qcPhotoPath, 60);
    return json(
      { success: true, url, expiresInSeconds: 60 },
      200,
      { "Cache-Control": "no-store" }
    );
  }

  if (d.purpose === "qr_proof_view") {
    if ((admin.role ?? "").trim().toLowerCase() !== "owner") {
      throw new HttpError(
        403,
        "forbidden",
        "Owner Admin privileges are required to view manual QR payment proofs"
      );
    }

    const ordRes = await fetch(
      `${cfg.supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(d.orderId)}&select=id,order_code,manual_pay_proof_url&limit=1`,
      {
        method: "GET",
        headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!ordRes.ok) {
      throw new HttpError(502, "upstream_error", "Could not look up order payment proof");
    }
    const rows = (await ordRes.json()) as Array<{
      id?: string;
      order_code?: string;
      manual_pay_proof_url?: string | null;
    }>;
    const ord = Array.isArray(rows) ? rows[0] : null;
    const rawProof = (ord?.manual_pay_proof_url ?? "").trim();
    if (!ord || !rawProof) {
      throw new HttpError(404, "not_found", "No QR payment proof screenshot found for this order");
    }

    if (rawProof.startsWith("qr-proofs/")) {
      if (rawProof.includes("..") || rawProof.includes("\\") || !/^qr-proofs\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(rawProof)) {
        throw new HttpError(400, "invalid_storage_path", "Invalid stored QR proof path");
      }
      const url = await createSignedDownloadUrl(cfg, QR_PROOFS_PRIVATE_BUCKET, rawProof, 60);
      return json(
        { success: true, url, expiresInSeconds: 60 },
        200,
        { "Cache-Control": "no-store" }
      );
    }

    if (/^https:\/\//i.test(rawProof)) {
      return json(
        { success: true, url: rawProof, expiresInSeconds: 60 },
        200,
        { "Cache-Control": "no-store" }
      );
    }

    throw new HttpError(400, "unsupported_proof_format", "Unsupported payment proof format");
  }

  // purpose === "complaint_view" -> STRICTLY OWNER-ONLY (S8!)
  if ((admin.role ?? "").trim().toLowerCase() !== "owner") {
    throw new HttpError(
      403,
      "forbidden",
      "Owner Admin privileges are required to view customer complaint evidence"
    );
  }

  const res = await rpc<{ complaintId: string; photoPath: string }>(
    cfg,
    "admin_get_complaint_photo_path",
    {
      p_actor: admin.userId,
      p_complaint_id: d.complaintId,
      p_ip_hash: ctx.data.ipHash ?? "",
    }
  );

  const url = await createSignedDownloadUrl(
    cfg,
    COMPLAINTS_PRIVATE_BUCKET,
    res.photoPath,
    60
  );
  return json(
    { success: true, url, expiresInSeconds: 60 },
    200,
    { "Cache-Control": "no-store" }
  );
};
