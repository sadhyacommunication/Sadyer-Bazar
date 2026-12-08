/**
 * POST /api/admin/source-kyc-url
 * Private NID Vault Access Endpoint (S3).
 *
 * Security Invariants:
 *  - Strictly Owner Admin ONLY (`requireOwnerAdmin` -> Moderators & Sources get 403).
 *  - Every invocation writes an immutable `source.nid_viewed` entry in `admin_audit_log`
 *    via `admin_get_source_nid_paths`.
 *  - Generates expiring 60-second signed URLs from the private `source-kyc-private` bucket.
 *  - Zero caching (`Cache-Control: no-store` enforced by `_middleware.ts`).
 */
import { z } from "zod";
import { loadConfig } from "../../_lib/env";
import { HttpError, json, readJsonBody } from "../../_lib/http";
import { requireOwnerAdmin } from "../../_lib/roleAuth";
import { createSignedDownloadUrl, KYC_PRIVATE_BUCKET } from "../../_lib/storageSigner";
import { rpc } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

const kycUrlSchema = z.object({
  sourceId: z.string().uuid("Valid sourceId is required"),
});

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const admin = await requireOwnerAdmin(ctx.request, cfg);

  const raw = await readJsonBody(ctx.request);
  const parsed = kycUrlSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, "validation_failed", parsed.error.issues[0]?.message ?? "Invalid source ID");
  }

  const paths = await rpc<{ sourceId: string; frontPath?: string | null; backPath?: string | null }>(
    cfg,
    "admin_get_source_nid_paths",
    {
      p_actor: admin.userId,
      p_source_id: parsed.data.sourceId,
      p_ip_hash: ctx.data.ipHash ?? "",
    }
  );

  const [frontUrl, backUrl] = await Promise.all([
    paths.frontPath ? createSignedDownloadUrl(cfg, KYC_PRIVATE_BUCKET, paths.frontPath, 60) : Promise.resolve(null),
    paths.backPath ? createSignedDownloadUrl(cfg, KYC_PRIVATE_BUCKET, paths.backPath, 60) : Promise.resolve(null),
  ]);

  return json({
    success: true,
    sourceId: paths.sourceId,
    frontUrl,
    backUrl,
    expiresInSeconds: 60,
  });
};
