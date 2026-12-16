/**
 * POST /api/source/auth-guard
 * Verifies the caller's Supabase Auth JWT, runs the 4-layer Pre-ATO collision guard
 * (`inspectAndPurgePreAtoCollision`), and returns authoritative role + source status
 * for post-login routing (`/admin`, `/source`, or `/become-a-source`).
 */
import { loadConfig } from "../../_lib/env";
import { HttpError, json } from "../../_lib/http";
import {
  inspectAndPurgePreAtoCollision,
  lookupAdminByUserIdOrEmail,
  requireAuthenticatedUser,
} from "../../_lib/roleAuth";
import { rpc } from "../../_lib/supabase";
import type { PagesContext } from "../../_lib/types";

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const user = await requireAuthenticatedUser(ctx.request, cfg);

  // Check if this user is an Admin first (enforce active flag fail-closed)
  const admin = await lookupAdminByUserIdOrEmail(cfg, user.userId);
  if (admin) {
    if (admin.isActive === false) {
      throw new HttpError(403, "account_deactivated", "Your staff account has been deactivated");
    }
    return json({
      success: true,
      role: "admin",
      adminRole: admin.role,
      collisionHandled: false,
    });
  }

  // Run Pre-ATO collision detection & unverified password purge for Google logins
  const collision = await inspectAndPurgePreAtoCollision(cfg, user);

  // Fetch current source application status (safe read-only RPC)
  const sourceStatus = await rpc<Record<string, unknown>>(cfg, "source_get_my_status", {
    p_user_id: user.userId,
  });

  const registered = Boolean(sourceStatus?.registered);
  return json({
    success: true,
    role: registered ? "source" : "unregistered",
    status: registered ? sourceStatus.status : null,
    source: registered ? sourceStatus : null,
    collisionHandled: collision.collisionHandled,
    collisionAction: collision.collisionAction ?? null,
  });
};
