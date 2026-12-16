/**
 * POST /api/contact/submit
 * Bot-protected, rate-limited public contact form intake.
 *
 * Security Invariants:
 *  - Enforces per-IP fail-closed rate limit (`contact-submit`: 5 / hour in middleware).
 *  - Enforces Cloudflare Turnstile verification in production (prevents anon spam flooding).
 *  - Enforces hidden honeypot check (`websiteHoneypot` must be empty).
 *  - Persists to `public.contact_messages` via `service_role` REST without returning DB rows.
 */
import { z } from "zod";
import { loadConfig } from "../../_lib/env";
import { getClientIp, HttpError, json, readJsonBody } from "../../_lib/http";
import { supabaseServiceHeaders } from "../../_lib/supabase";
import { verifyTurnstile } from "../../_lib/turnstile";
import type { PagesContext } from "../../_lib/types";

const contactSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  phone: z
    .string()
    .trim()
    .regex(
      /^(?:\+?88)?(01[3-9]\d{8})$/,
      "Please enter a valid 11-digit Bangladeshi mobile number"
    ),
  email: z.string().trim().email("Invalid email address").max(160).optional().or(z.literal("")),
  subject: z.string().trim().min(2, "Subject is required").max(150),
  message: z.string().trim().min(5, "Message must be at least 5 characters").max(2000),
  turnstileToken: z.string().trim().max(2048).optional().nullable(),
  websiteHoneypot: z.string().max(0, "Bot detected").optional().default(""),
});

export const onRequestPost = async (ctx: PagesContext): Promise<Response> => {
  const cfg = loadConfig(ctx.env, ctx.request.url);
  const raw = await readJsonBody(ctx.request);
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(
      422,
      "validation_failed",
      parsed.error.issues[0]?.message ?? "Please check your message details"
    );
  }

  const d = parsed.data;
  await verifyTurnstile(cfg, ctx.env, d.turnstileToken, getClientIp(ctx.request));

  const id = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const normalizedPhone = d.phone.replace(/\D/g, "").replace(/^88/, "");

  let res: Response;
  try {
    res = await fetch(`${cfg.supabaseUrl}/rest/v1/contact_messages`, {
      method: "POST",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      }),
      body: JSON.stringify({
        id,
        name: d.name,
        phone: normalizedPhone,
        email: d.email ? d.email : null,
        subject: d.subject,
        message: d.message,
      }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    console.error("[contact/submit] network error:", err instanceof Error ? err.message : err);
    throw new HttpError(503, "service_unavailable", "Service temporarily unavailable");
  }

  if (!res.ok) {
    console.error("[contact/submit] insert failed:", res.status);
    throw new HttpError(502, "upstream_error", "Could not deliver your message. Please try again.");
  }

  return json({ success: true, id }, 201);
};
