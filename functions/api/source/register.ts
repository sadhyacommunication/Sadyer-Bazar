/**
 * POST /api/source/register
 * Hardened two-mode Source Registration endpoint (Gate 1A):
 *   1. `mode: "signup_email"` — Creates an email+password Supabase Auth account strictly via
 *      Admin API (`email_confirm: true` so rural farmers aren't blocked by inbox links, stamped
 *      with immutable `app_metadata: { account_role: "source", signup_method: "email_unverified" }`).
 *      Enforces Turnstile + blocks any email listed in `public.admins` or already registered!
 *   2. `mode: "submit_application"` — Requires authenticated Bearer JWT (from Google OAuth OR
 *      `signup_email`), verifies Turnstile, independently downloads uploaded NID front/back files
 *      from `source-kyc-private` to validate magic bytes (JPG/PNG/WebP), size (<= 5 MB), and
 *      server-computed SHA-256 hashes (never trusting client hashes or storing NID numbers!),
 *      and inserts a `status = 'pending'` application via `source_register_application`.
 */
import { z } from "zod";
import { loadConfig } from "../../_lib/env";
import { getClientIp, HttpError, json, readJsonBody } from "../../_lib/http";
import { consume, type RateRule } from "../../_lib/ratelimit";
import {
  inspectAndPurgePreAtoCollision,
  lookupAdminByUserIdOrEmail,
  maskMobileForLog,
  requireAuthenticatedUser,
} from "../../_lib/roleAuth";
import {
  assertScopedObjectPath,
  KYC_PRIVATE_BUCKET,
  PUBLIC_MEDIA_BUCKET,
  verifyUploadedImageAndHash,
} from "../../_lib/storageSigner";
import { rpc, supabaseServiceHeaders } from "../../_lib/supabase";
import { verifyTurnstile } from "../../_lib/turnstile";
import type { PagesContext } from "../../_lib/types";

const MAX_NID_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;

const SIGNUP_IP_RULE: RateRule = {
  id: "source-signup-email",
  test: /^\/api\/source\/register\/?$/,
  limit: 3,
  windowSec: 3600,
  failClosed: true,
};

const SUBMIT_IP_RULE: RateRule = {
  id: "source-submit-app",
  test: /^\/api\/source\/register\/?$/,
  limit: 3,
  windowSec: 3600,
  failClosed: true,
};

const registerSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("signup_email"),
    email: z.string().trim().email("Please enter a valid email address").max(180),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    turnstileToken: z.string().max(2048).optional(),
    websiteHoneypot: z.string().max(100).optional(),
  }),
  z.object({
    mode: z.literal("submit_application"),
    fullName: z.string().trim().min(2).max(100),
    fullNameBn: z.string().trim().max(100).optional().default(""),
    businessName: z.string().trim().max(120).optional().default(""),
    businessNameBn: z.string().trim().max(120).optional().default(""),
    profilePhotoPath: z.string().trim().max(300).optional().default(""),
    village: z.string().trim().min(2).max(100),
    unionName: z.string().trim().min(2).max(100),
    upazila: z.string().trim().min(2).max(100),
    district: z.string().trim().min(2).max(100),
    mobile: z.string().trim().min(11).max(20),
    nidFrontPath: z.string().trim().min(10).max(300),
    nidBackPath: z.string().trim().min(10).max(300),
    bio: z.string().trim().max(600).optional().default(""),
    bioBn: z.string().trim().max(600).optional().default(""),
    acceptedTerms: z.literal(true, {
      errorMap: () => ({ message: "You must accept the Source Terms and NID verification consent" }),
    }),
    termsVersion: z.string().trim().max(20).optional().default("v1.0"),
    turnstileToken: z.string().max(2048).optional(),
    websiteHoneypot: z.string().max(100).optional(),
  }),
]);

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const raw = await readJsonBody(ctx.request);
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, "validation_failed", parsed.error.issues[0]?.message ?? "Invalid registration details");
  }

  const data = parsed.data;
  if (data.websiteHoneypot && data.websiteHoneypot.trim().length > 0) {
    throw new HttpError(400, "bot_detected", "Invalid submission");
  }

  const clientIp = getClientIp(ctx.request);
  await verifyTurnstile(cfg, ctx.env, data.turnstileToken, clientIp);

  const ipHash = typeof ctx.data.ipHash === "string" && ctx.data.ipHash ? ctx.data.ipHash : "unknown";

  // -------------------------------------------------------------------------
  // MODE 1: Email + Password Account Creation (Fallback for FB/Messenger WebViews)
  // -------------------------------------------------------------------------
  if (data.mode === "signup_email") {
    const rl = await consume(cfg, SIGNUP_IP_RULE, ipHash);
    if (!rl.allowed) {
      if (rl.unavailable) throw new HttpError(503, "service_unavailable", "Service temporarily unavailable");
      throw new HttpError(429, "rate_limited", "Too many registration attempts. Please try again in an hour.");
    }

    const cleanEmail = data.email.toLowerCase();

    // Layer 4 Pre-ATO: Reject any email listed in public.admins with identical 409 response
    // to eliminate admin-email enumeration oracle.
    const existingAdmin = await lookupAdminByUserIdOrEmail(cfg, undefined, cleanEmail);
    if (existingAdmin) {
      throw new HttpError(409, "email_exists", "An account with this email already exists. Please sign in instead.");
    }

    // Create user via Supabase Admin API with immutable `email_unverified` provenance
    let createRes: Response;
    try {
      createRes = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users`, {
        method: "POST",
        headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({
          email: cleanEmail,
          password: data.password,
          email_confirm: true,
          app_metadata: {
            account_role: "source",
            signup_method: "email_unverified",
            email_verified_by_owner: false,
          },
        }),
        signal: AbortSignal.timeout(8_000),
      });
    } catch (err) {
      console.error("[source/register] auth admin user create network error:", err instanceof Error ? err.message : err);
      throw new HttpError(503, "service_unavailable", "Authentication service unavailable");
    }

    if (!createRes.ok) {
      const errBody = (await createRes.json().catch(() => ({}))) as { msg?: string; message?: string; error_code?: string };
      const msg = String(errBody.msg || errBody.message || "");
      // Layer 3 Pre-ATO: Never overwrite an existing Google or email account
      if (createRes.status === 422 || /already.*registered|exists|email_exists/i.test(msg + (errBody.error_code ?? ""))) {
        throw new HttpError(409, "email_exists", "An account with this email already exists. Please sign in instead.");
      }
      console.error("[source/register] GoTrue create user failed:", createRes.status, msg.slice(0, 150));
      throw new HttpError(400, "signup_failed", "Could not create account. Please try again.");
    }

    const created = (await createRes.json()) as { id?: string };
    return json({ success: true, userId: created.id, nextStep: "sign_in_and_submit" }, 201);
  }

  // -------------------------------------------------------------------------
  // MODE 2: Submit Source Application (Authenticated via Google OR signup_email)
  // -------------------------------------------------------------------------
  const rl = await consume(cfg, SUBMIT_IP_RULE, ipHash);
  if (!rl.allowed) {
    if (rl.unavailable) throw new HttpError(503, "service_unavailable", "Service temporarily unavailable");
    throw new HttpError(429, "rate_limited", "Too many application submissions. Please try again later.");
  }

  const user = await requireAuthenticatedUser(ctx.request, cfg);

  // Layer 4 Pre-ATO: Block admin accounts
  const isAdmin = await lookupAdminByUserIdOrEmail(cfg, user.userId, user.email);
  if (isAdmin) {
    throw new HttpError(403, "forbidden", "Admin accounts cannot register as a marketplace source");
  }

  // Layer 2 Pre-ATO: Run collision guard on Google sign-in
  await inspectAndPurgePreAtoCollision(cfg, user);

  // Validate storage path ownership (prevents IDOR attachment of another user's uploads!)
  const frontPath = assertScopedObjectPath(data.nidFrontPath, "kyc", user.userId);
  const backPath = assertScopedObjectPath(data.nidBackPath, "kyc", user.userId);

  // Verify genuine image magic bytes + size + compute authoritative server-side SHA-256 hashes
  const [frontCheck, backCheck] = await Promise.all([
    verifyUploadedImageAndHash(cfg, KYC_PRIVATE_BUCKET, frontPath, MAX_NID_BYTES),
    verifyUploadedImageAndHash(cfg, KYC_PRIVATE_BUCKET, backPath, MAX_NID_BYTES),
  ]);

  let profilePhotoUrl = "";
  if (data.profilePhotoPath) {
    const avatarPath = assertScopedObjectPath(data.profilePhotoPath, "sources", user.userId);
    await verifyUploadedImageAndHash(cfg, PUBLIC_MEDIA_BUCKET, avatarPath, MAX_AVATAR_BYTES);
    profilePhotoUrl = `${cfg.supabaseUrl}/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/${avatarPath}`;
  }

  const result = await rpc<Record<string, unknown>>(cfg, "source_register_application", {
    p_user_id: user.userId,
    p_email: user.email,
    p_full_name: data.fullName,
    p_full_name_bn: data.fullNameBn,
    p_business_name: data.businessName,
    p_business_name_bn: data.businessNameBn,
    p_profile_photo_url: profilePhotoUrl,
    p_village: data.village,
    p_union_name: data.unionName,
    p_upazila: data.upazila,
    p_district: data.district,
    p_mobile: data.mobile,
    p_nid_front_path: frontPath,
    p_nid_back_path: backPath,
    p_nid_front_sha256: frontCheck.sha256,
    p_nid_back_sha256: backCheck.sha256,
    p_bio: data.bio,
    p_bio_bn: data.bioBn,
    p_terms_version: data.termsVersion,
  });

  console.info(
    `[source/register] submitted request=${ctx.data.requestId} user=${user.userId} mobile=${maskMobileForLog(data.mobile)} district=${data.district}`
  );

  return json({ success: true, application: result }, 201);
};
