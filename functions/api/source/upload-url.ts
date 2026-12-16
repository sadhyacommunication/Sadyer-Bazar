/**
 * POST /api/source/upload-url
 * Issues a single-use, user-UUID-scoped signed upload URL for Source avatars, NID KYC photos,
 * or (for approved sources) product photos.
 *
 * Security Invariants:
 *  - Requires valid Supabase Auth Bearer JWT (zero anonymous uploads).
 *  - Enforces strict MIME allow-list (image/jpeg, image/png, image/webp ONLY — rejects SVG/HTML/PDF).
 *  - Enforces strict byte size caps (3 MB avatar/product, 5 MB NID).
 *  - Restricts `product_photo` strictly to `status === 'approved'` sources (`pending` -> 403!).
 *  - Forces server-generated UUID filenames scoped strictly inside `<prefix>/<userId>/<uuid>.<ext>`.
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
  ALLOWED_IMAGE_MIMES,
  createSignedUploadUrl,
  extensionForMime,
  KYC_PRIVATE_BUCKET,
  PUBLIC_MEDIA_BUCKET,
} from "../../_lib/storageSigner";
import { rpc } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const MAX_AVATAR_OR_PRODUCT_BYTES = 3 * 1024 * 1024;
const MAX_NID_BYTES = 5 * 1024 * 1024;

const uploadUrlSchema = z.object({
  purpose: z.enum(["profile_photo", "nid_front", "nid_back", "product_photo"]),
  contentType: z.string().trim().toLowerCase(),
  sizeBytes: z.number().int().positive(),
});

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const raw = await readJsonBody(ctx.request);
  const parsed = uploadUrlSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, "validation_failed", parsed.error.issues[0]?.message ?? "Invalid upload request");
  }

  const { purpose, contentType, sizeBytes } = parsed.data;
  if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
    throw new HttpError(415, "unsupported_media_type", "Only JPG, PNG, and WebP images are permitted");
  }
  const ext = extensionForMime(contentType);
  if (!ext) {
    throw new HttpError(415, "unsupported_media_type", "Unsupported image format");
  }

  const maxBytes = purpose === "nid_front" || purpose === "nid_back" ? MAX_NID_BYTES : MAX_AVATAR_OR_PRODUCT_BYTES;
  if (sizeBytes > maxBytes) {
    throw new HttpError(
      413,
      "file_too_large",
      `Image exceeds maximum size (${Math.round(maxBytes / (1024 * 1024))} MB limit)`
    );
  }

  const user = await requireAuthenticatedUser(ctx.request, cfg);
  const isAdmin = await lookupAdminByUserIdOrEmail(cfg, user.userId);
  if (isAdmin) {
    throw new HttpError(403, "forbidden", "Admin accounts cannot use source upload endpoints");
  }
  await inspectAndPurgePreAtoCollision(cfg, user);

  // Enforce strict `pending` lockdown: product photo uploads require approved status!
  const myStatus = await rpc<Record<string, unknown>>(cfg, "source_get_my_status", {
    p_user_id: user.userId,
  });
  const currentStatus = myStatus?.registered ? String(myStatus.status) : null;

  if (purpose === "product_photo") {
    if (currentStatus !== "approved") {
      throw new HttpError(403, "source_not_approved", "Only approved sources can upload product photos");
    }
  } else if (purpose === "nid_front" || purpose === "nid_back") {
    // Allow NID upload only during initial registration (not registered yet) or resubmission (needs_info / rejected)
    if (currentStatus !== null && currentStatus !== "needs_info" && currentStatus !== "rejected") {
      throw new HttpError(403, "nid_upload_locked", "NID uploads are locked while your application is pending or approved");
    }
  } else if (purpose === "profile_photo") {
    // Block pending/suspended sources from minting public storage uploads
    if (currentStatus === "pending" || currentStatus === "suspended") {
      throw new HttpError(
        403,
        "upload_locked",
        "Profile photo uploads are unavailable while your account is pending review or suspended"
      );
    }
  }

  const fileId = crypto.randomUUID();
  const bucket = purpose === "nid_front" || purpose === "nid_back" ? KYC_PRIVATE_BUCKET : PUBLIC_MEDIA_BUCKET;
  const folder = purpose === "nid_front" || purpose === "nid_back" ? "kyc" : "sources";
  const objectPath = `${folder}/${user.userId}/${purpose}-${fileId}.${ext}`;

  const signed = await createSignedUploadUrl(cfg, bucket, objectPath);
  const publicUrl =
    bucket === PUBLIC_MEDIA_BUCKET
      ? `${cfg.supabaseUrl}/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/${objectPath}`
      : null;

  return json({
    success: true,
    bucket,
    path: signed.path,
    signedUrl: signed.signedUrl,
    token: signed.token,
    publicUrl,
  });
};
