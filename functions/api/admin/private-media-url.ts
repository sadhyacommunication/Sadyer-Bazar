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
} from "../../_lib/storageSigner";
import { rpc } from "../../_lib/supabase";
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
