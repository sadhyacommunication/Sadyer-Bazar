/**
 * Server-side Role Authentication & 4-Layer Pre-ATO Collision Guard for /api/source/* & /api/admin/*.
 *
 * Security Invariants:
 *  - Never trusts client-supplied user IDs or roles; always verifies the Bearer JWT via `/auth/v1/user`.
 *  - `requireOwnerAdmin` strictly requires `role === "owner"` in `public.admins` (blocks Moderators).
 *  - `inspectAndPurgePreAtoCollision` detects when Google OAuth auto-links onto an unverified
 *    email+password signup (`app_metadata.signup_method === "email_unverified"`), immediately
 *    neutralizes the unverified password, revokes other sessions, and triggers `source_handle_auth_collision`.
 *  - Masks mobile numbers before any server log (S6).
 */
import { requireAdmin, type VerifiedAdmin } from "./adminAuth";
import type { Config } from "./env";
import { HttpError } from "./http";
import { rpc, supabaseServiceHeaders } from "./supabase";

export interface VerifiedAuthUser {
  userId: string;
  email: string;
  accessToken: string;
  appMetadata: Record<string, unknown>;
  identities: Array<{ id?: string; identity_id?: string; provider?: string }>;
}

/** Masks mobile numbers in logs (e.g. 01713****80) — S6 log hygiene. */
export function maskMobileForLog(raw: string | undefined | null): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 6) return "***";
  return `${digits.slice(0, 5)}****${digits.slice(-2)}`;
}

/** Strictly enforces Owner Admin (rejects Moderators & missing roles with 403). */
export async function requireOwnerAdmin(request: Request, cfg: Config): Promise<VerifiedAdmin> {
  const admin = await requireAdmin(request, cfg);
  if ((admin.role ?? "").toLowerCase() !== "owner") {
    throw new HttpError(403, "forbidden", "Owner Admin privileges are required for this action");
  }
  return admin;
}

/** Extracts and validates a Supabase Auth Bearer JWT against `/auth/v1/user`. */
export async function requireAuthenticatedUser(
  request: Request,
  cfg: Config
): Promise<VerifiedAuthUser> {
  const authHeader = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i.exec(authHeader.trim());
  if (!match) {
    throw new HttpError(401, "unauthorized", "Please sign in to continue");
  }
  const accessToken = match[1];

  let userRes: Response;
  try {
    userRes = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: cfg.serviceRoleKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6_000),
    });
  } catch (err) {
    console.error("[roleAuth] auth/v1/user network error:", err instanceof Error ? err.message : err);
    throw new HttpError(503, "service_unavailable", "Authentication service unavailable");
  }

  if (!userRes.ok) {
    throw new HttpError(401, "unauthorized", "Your session has expired. Please sign in again.");
  }

  const user = (await userRes.json()) as {
    id?: string;
    email?: string;
    app_metadata?: Record<string, unknown>;
    identities?: Array<{ id?: string; identity_id?: string; provider?: string }>;
  };

  if (!user.id || !/^[0-9a-f-]{36}$/i.test(user.id)) {
    throw new HttpError(401, "unauthorized", "Invalid user identity");
  }

  return {
    userId: user.id,
    email: String(user.email || "").trim().toLowerCase(),
    accessToken,
    appMetadata: user.app_metadata && typeof user.app_metadata === "object" ? user.app_metadata : {},
    identities: Array.isArray(user.identities) ? user.identities : [],
  };
}

/** Checks whether a user ID or email belongs to `public.admins` (exact match, never ILIKE wildcard!). */
export async function lookupAdminByUserIdOrEmail(
  cfg: Config,
  userId?: string,
  email?: string
): Promise<{ userId: string; role: string; isActive: boolean } | null> {
  if (!userId && email) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return null;
    try {
      const hit = await rpc<{
        found?: boolean;
        userId?: string;
        role?: string;
        isActive?: boolean;
      }>(cfg, "admin_lookup_by_email", { p_email: cleanEmail });
      if (!hit?.found || !hit.userId) return null;
      return {
        userId: hit.userId,
        role: (hit.role ?? "").trim(),
        isActive: hit.isActive !== false,
      };
    } catch {
      // Graceful fallback if Migration 17f RPC is not yet deployed: use exact `eq.` filter (no ILIKE wildcards!)
      const res = await fetch(
        `${cfg.supabaseUrl}/rest/v1/admins?email=eq.${encodeURIComponent(cleanEmail)}&select=user_id,role,is_active&limit=1`,
        {
          method: "GET",
          headers: supabaseServiceHeaders(cfg.serviceRoleKey, { Accept: "application/json" }),
          signal: AbortSignal.timeout(6_000),
        }
      );
      if (!res.ok) throw new HttpError(502, "upstream_error", "Failed to verify account role");
      const rows = (await res.json()) as Array<{ user_id: string; role?: string; is_active?: boolean }>;
      if (!Array.isArray(rows) || rows.length === 0) return null;
      return {
        userId: rows[0].user_id,
        role: (rows[0].role ?? "").trim(),
        isActive: rows[0].is_active !== false,
      };
    }
  }

  if (!userId) return null;
  const res = await fetch(
    `${cfg.supabaseUrl}/rest/v1/admins?user_id=eq.${encodeURIComponent(userId)}&select=user_id,role,is_active&limit=1`,
    {
      method: "GET",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        Accept: "application/json",
      }),
      signal: AbortSignal.timeout(6_000),
    }
  );
  if (!res.ok) {
    throw new HttpError(502, "upstream_error", "Failed to verify account role");
  }
  const rows = (await res.json()) as Array<{ user_id: string; role?: string; is_active?: boolean }>;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return {
    userId: rows[0].user_id,
    role: (rows[0].role ?? "").trim(),
    isActive: rows[0].is_active !== false,
  };
}

function randomUnrecoverablePassword(): string {
  const bytes = new Uint8Array(48);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Layer 2 Pre-ATO Active Collision Guard (§2.4):
 * Fetches the authoritative user record from GoTrue Admin API. If a Google identity linked onto
 * a pre-existing `email_unverified` account, immediately rotates the password to an unrecoverable
 * 48-byte CSPRNG secret, attempts to unlink the unverified email identity, revokes other sessions,
 * updates `app_metadata.signup_method = "google_verified"`, and calls `source_handle_auth_collision`.
 */
export async function inspectAndPurgePreAtoCollision(
  cfg: Config,
  user: VerifiedAuthUser
): Promise<{ collisionHandled: boolean; collisionAction?: string }> {
  let adminUserRes: Response;
  try {
    adminUserRes = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.userId)}`, {
      method: "GET",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        Accept: "application/json",
      }),
      signal: AbortSignal.timeout(6_000),
    });
  } catch (err) {
    console.error("[roleAuth] admin user fetch error:", err instanceof Error ? err.message : err);
    throw new HttpError(503, "service_unavailable", "Security verification service unavailable");
  }

  if (!adminUserRes.ok) {
    throw new HttpError(502, "upstream_error", "Could not inspect authentication provenance");
  }

  const fullUser = (await adminUserRes.json()) as {
    id: string;
    app_metadata?: Record<string, unknown>;
    identities?: Array<{ id?: string; identity_id?: string; provider?: string }>;
  };

  const meta = fullUser.app_metadata && typeof fullUser.app_metadata === "object" ? fullUser.app_metadata : {};
  const identities = Array.isArray(fullUser.identities) ? fullUser.identities : [];
  const hasGoogle = identities.some((i) => i.provider === "google");
  const signupMethod = String(meta.signup_method ?? "");

  // Case A: Pre-ATO Collision Detected (Google linked onto an unverified email+password signup)
  if (hasGoogle && signupMethod === "email_unverified") {
    // 1. Rotate password to unrecoverable CSPRNG secret & stamp google_verified (MUST fail closed!)
    const putRes = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.userId)}`, {
      method: "PUT",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({
        password: randomUnrecoverablePassword(),
        app_metadata: {
          ...meta,
          account_role: "source",
          signup_method: "google_verified",
          pre_ato_purged_at: new Date().toISOString(),
        },
      }),
      signal: AbortSignal.timeout(6_000),
    });
    if (!putRes.ok) {
      console.error("[roleAuth] Pre-ATO password rotation failed:", putRes.status);
      throw new HttpError(502, "security_guard_failed", "Security verification failed. Please retry signing in.");
    }

    // 2. Best-effort unlink of the unverified `email` identity if GoTrue supports admin unlink
    const emailIdent = identities.find((i) => i.provider === "email");
    const identId = emailIdent?.identity_id || emailIdent?.id;
    if (identId) {
      try {
        await fetch(
          `${cfg.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.userId)}/identities/${encodeURIComponent(identId)}`,
          {
            method: "DELETE",
            headers: supabaseServiceHeaders(cfg.serviceRoleKey),
            signal: AbortSignal.timeout(5_000),
          }
        );
      } catch {
        // Password rotation already neutralized password login
      }
    }

    // 3. Revoke all other active sessions via the real GoTrue `/auth/v1/logout?scope=others` endpoint
    if (user.accessToken) {
      try {
        const logoutRes = await fetch(`${cfg.supabaseUrl}/auth/v1/logout?scope=others`, {
          method: "POST",
          headers: {
            apikey: cfg.serviceRoleKey,
            Authorization: `Bearer ${user.accessToken}`,
          },
          signal: AbortSignal.timeout(5_000),
        });
        if (!logoutRes.ok) {
          console.warn("[roleAuth] Pre-ATO session revocation returned:", logoutRes.status);
        }
      } catch (err) {
        console.warn("[roleAuth] Pre-ATO session revocation error:", err instanceof Error ? err.message : err);
      }
    }

    // 4. Reset unapproved squatter draft OR lock approved source payouts & alert Owner
    const collisionRes = await rpc<{ action: string }>(cfg, "source_handle_auth_collision", {
      p_user_id: user.userId,
      p_detail: { providers: identities.map((i) => i.provider), previousMethod: signupMethod },
    });

    return { collisionHandled: true, collisionAction: collisionRes?.action };
  }

  // Case B: Fresh Google OAuth sign-in — stamp immutable `google_verified` provenance
  if (hasGoogle && signupMethod !== "google_verified") {
    try {
      await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.userId)}`, {
        method: "PUT",
        headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({
          app_metadata: {
            ...meta,
            account_role: meta.account_role ?? "source",
            signup_method: "google_verified",
          },
        }),
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      // Non-fatal; will retry on next authenticated call
    }
  }

  return { collisionHandled: false };
}
