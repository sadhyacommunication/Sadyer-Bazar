import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import {
  formatPemKey,
  getNagadDateTime,
  generateRandomString,
  encryptWithPublicKey,
  decryptWithPrivateKey,
  signWithPrivateKey,
  verifyWithPublicKey,
  encryptAes128,
  decryptAes128,
} from "../functions/api/payment/_lib/nagadCrypto";
import { onRequestGet as healthGet } from "../functions/api/health";
import { onRequestPost as createOrderPost } from "../functions/api/orders/create";
import { onRequestPost as trackOrderPost } from "../functions/api/orders/track";
import { onRequestPost as orderComplaintPost } from "../functions/api/orders/complaint";
import { onRequestPost as orderQrProofPost } from "../functions/api/orders/qr-proof";
import { onRequestPost as reviewSubmitPost } from "../functions/api/reviews/submit";
import { onRequestPost as contactSubmitPost } from "../functions/api/contact/submit";
import { onRequestPost as bkashCreatePost } from "../functions/api/payment/bkash/create";
import { onRequestPost as nagadCreatePost } from "../functions/api/payment/nagad/create";
import { onRequestPost as adminActionPost } from "../functions/api/admin/action";
import { onRequestPost as adminKycUrlPost } from "../functions/api/admin/source-kyc-url";
import { onRequestPost as adminPrivateMediaPost } from "../functions/api/admin/private-media-url";
import { onRequestPost as sourceRegisterPost } from "../functions/api/source/register";
import { onRequestPost as sourceUploadUrlPost } from "../functions/api/source/upload-url";
import { onRequestPost as sourceActionPost } from "../functions/api/source/action";
import { onRequestPost as sourceAuthGuardPost } from "../functions/api/source/auth-guard";
import { maskMobileForLog } from "../functions/_lib/roleAuth";
import { assertScopedObjectPath, detectImageMagicMime } from "../functions/_lib/storageSigner";
import { supabaseServiceHeaders } from "../functions/_lib/supabase";
import { ConfigError } from "../functions/_lib/env";
import { HttpError } from "../functions/_lib/http";
import {
  generateIdempotencyKey,
  generateSecureOrderCode,
  generateSecureRandomHex,
} from "../src/lib/security";
import { generateQrMatrix } from "../src/lib/receipt/qrGenerator";
import {
  ADMIN_PRODUCT_COLUMNS,
  PUBLIC_PRODUCT_BASE_COLUMNS,
  PUBLIC_PRODUCT_COLUMNS,
  PUBLIC_PRODUCT_VARIANT_BASE_COLUMNS,
  PUBLIC_PRODUCT_VARIANT_COLUMNS,
  stripPrivateVariantFields,
} from "../src/services/supabaseSync";

console.log("Running Edge API & Cryptographic Gateway Test Suite...");

// ---------------------------------------------------------------------------
// 1. Nagad RSA + AES Crypto & Signature Verification
// ---------------------------------------------------------------------------
{
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  // Strip headers and newlines to simulate single-line .env paste
  const rawPubBase64 = publicKey
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const rawPrivBase64 = privateKey
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  const formattedPub = formatPemKey(rawPubBase64, "PUBLIC");
  const formattedPriv = formatPemKey(rawPrivBase64, "PRIVATE");
  assert.ok(formattedPub.includes("-----BEGIN PUBLIC KEY-----\n"));
  assert.ok(formattedPriv.includes("-----BEGIN PRIVATE KEY-----\n"));

  const payload = {
    merchantId: "683002007104225",
    orderId: "SB2610ABCDEF1234",
    amount: "1450.00",
    challenge: generateRandomString(20),
  };

  const payloadStr = JSON.stringify(payload);
  const ciphertext = encryptWithPublicKey(payloadStr, rawPubBase64);
  const decrypted = JSON.parse(decryptWithPrivateKey(ciphertext, rawPrivBase64));
  assert.deepEqual(decrypted, payload, "RSA PKCS#1 v1.5 round-trip must match");

  const aesKey = generateRandomString(16);
  const aesIv = generateRandomString(16);
  const aesCipher = encryptAes128(payloadStr, aesKey, aesIv);
  assert.equal(decryptAes128(aesCipher, aesKey, aesIv), payloadStr, "AES-128-CBC round-trip must match");

  const signature = signWithPrivateKey(payloadStr, rawPrivBase64);
  assert.equal(
    verifyWithPublicKey(payloadStr, signature, rawPubBase64),
    true,
    "Authentic Nagad RSA signature must verify"
  );
  assert.equal(
    verifyWithPublicKey(
      JSON.stringify({ ...payload, amount: "1.00" }),
      signature,
      rawPubBase64
    ),
    false,
    "Tampered Nagad payload must fail RSA signature verification"
  );

  const dhakaNow = getNagadDateTime(new Date("2026-10-25T00:00:00Z"));
  assert.equal(
    dhakaNow,
    "20261025060000",
    "getNagadDateTime must format UTC+6 (Asia/Dhaka) YYYYMMDDHHmmss"
  );
  console.log("  ✓ Nagad RSA/AES encryption, PEM normalization, signature verification & Asia/Dhaka timestamp passed");
}

// Helper to build a valid-format HS256 service_role JWT for config validation
function makeServiceRoleJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  return `${header}.${payload}.sig`;
}

// ---------------------------------------------------------------------------
// 2. Order Creation Route: Turnstile Production Fail-Closed
// ---------------------------------------------------------------------------
{
  const prodEnv = {
    APP_ENV: "production",
    NEXT_PUBLIC_SITE_URL: "https://sadhyerbazar.com",
    PAYMENT_MODE: "live",
    IP_HASH_SALT: "0123456789abcdef0123456789abcdef",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
    // Intentionally omit TURNSTILE_SECRET_KEY in production to test fail-closed
  };

  const req = new Request("https://sadhyerbazar.com/api/orders/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customerName: "Tanvir Ahmed",
      customerPhone: "01713477780",
      deliveryZone: "inside_dhaka",
      customerDistrict: "Dhaka City",
      customerAddress: "House 12, Road 5, Dhanmondi, Dhaka",
      paymentMethod: "cod",
      paymentPlan: "cod",
      items: [{ productId: "prod-1", variantId: "var-1", quantity: 1 }],
      idempotencyKey: "ord_test_1234567890",
    }),
  });

  let caughtError = null;
  try {
    await createOrderPost({
      request: req,
      env: prodEnv,
      data: { requestId: "req-test-1", ipHash: "hash1" },
      next: async () => new Response(),
    });
  } catch (err) {
    caughtError = err;
  }

  assert.ok(
    caughtError instanceof ConfigError,
    "Production order creation must throw ConfigError (503 in middleware) when TURNSTILE_SECRET_KEY is missing"
  );
  console.log("  ✓ POST /api/orders/create fails closed in production when Turnstile is missing");
}

// ---------------------------------------------------------------------------
// 3. Track Order Route: Input Validation (Requires SB-YYMM-XXXXX + 4 digits)
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };

  const badReq = new Request("http://localhost:3000/api/orders/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderCode: "SB-2610-ABCDEF1234",
      phoneLast4: "12", // invalid: only 2 digits
    }),
  });

  let caughtTrackErr = null;
  try {
    await trackOrderPost({
      request: badReq,
      env: devEnv,
      data: { requestId: "req-test-2", ipHash: "hash2" },
      next: async () => new Response(),
    });
  } catch (err) {
    caughtTrackErr = err;
  }

  assert.ok(caughtTrackErr instanceof HttpError);
  assert.equal(
    caughtTrackErr.status,
    422,
    "Track order must reject requests without 4-digit phoneLast4"
  );
  console.log("  ✓ POST /api/orders/track enforces Order ID + 4-digit phone suffix");
}

// ---------------------------------------------------------------------------
// 4. Admin Action Route: Rejects Unauthenticated Requests (401)
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };

  const unauthReq = new Request("http://localhost:3000/api/admin/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "set_order_status",
      orderId: "00000000-0000-0000-0000-000000000001",
      newStatus: "confirmed",
    }),
  });

  let caughtAdminErr = null;
  try {
    await adminActionPost({
      request: unauthReq,
      env: devEnv,
      data: { requestId: "req-test-3", ipHash: "hash3" },
      next: async () => new Response(),
    });
  } catch (err) {
    caughtAdminErr = err;
  }

  assert.ok(caughtAdminErr instanceof HttpError);
  assert.equal(
    caughtAdminErr.status,
    401,
    "POST /api/admin/action must throw 401 when Authorization Bearer token is missing"
  );
  console.log("  ✓ POST /api/admin/action rejects unauthenticated requests with 401");
}

// ---------------------------------------------------------------------------
// 5. Admin Hero CMS Actions: Rejects Unauthenticated Requests (401)
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };

  const heroActions = [
    "hero_save_slide",
    "hero_delete_slide",
    "hero_reorder",
    "hero_set_active",
    "hero_save_settings",
    "hero_reset_defaults",
    "preorder_save_settings",
    "preorder_sync_product_dates",
    "preorder_reset_batch_booked",
  ];

  for (const action of heroActions) {
    const unauthReq = new Request("http://localhost:3000/api/admin/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });

    let caughtErr = null;
    try {
      await adminActionPost({
        request: unauthReq,
        env: devEnv,
        data: { requestId: `req-hero-${action}`, ipHash: "hash-hero" },
        next: async () => new Response(),
      });
    } catch (err) {
      caughtErr = err;
    }

    assert.ok(caughtErr instanceof HttpError);
    assert.equal(
      caughtErr.status,
      401,
      `Action ${action} must reject without auth header`
    );
  }
  console.log("  ✓ POST /api/admin/action rejects unauthenticated hero CMS actions with 401");
}

// ---------------------------------------------------------------------------
// 6. Phase 0 (S2): Explicit Product Columns & Variant JSONB Private Field Stripping
// ---------------------------------------------------------------------------
{
  const columnLists = [
    PUBLIC_PRODUCT_BASE_COLUMNS,
    PUBLIC_PRODUCT_COLUMNS,
    ADMIN_PRODUCT_COLUMNS,
    PUBLIC_PRODUCT_VARIANT_BASE_COLUMNS,
    PUBLIC_PRODUCT_VARIANT_COLUMNS,
  ];
  for (const list of columnLists) {
    assert.ok(!list.includes("*"), "Explicit product column lists must never use '*'");
    assert.ok(!/\bsource_price\b/i.test(list), "Explicit client product column lists must never include source_price");
  }

  // Ensure fetchLiveStoreFromSupabase no longer uses .from("products").select("*")
  const syncSrc = fs.readFileSync(
    fileURLToPath(new URL("../src/services/supabaseSync.ts", import.meta.url)),
    "utf8"
  );
  assert.ok(
    !/\.from\(\s*["']products["']\s*\)\s*\.select\(\s*["']\*["']\s*\)/.test(syncSrc),
    "supabaseSync.ts must not call .from('products').select('*')"
  );

  // Verify stripPrivateVariantFields removes both camelCase and snake_case source price keys
  const inputVariants = [
    {
      id: "var-1",
      label: "1 kg",
      labelBn: "১ কেজি",
      weightGrams: 1000,
      price: 1650,
      compareAtPrice: 1800,
      stockQty: 12,
      isDefault: true,
      sourcePrice: 1250,
      source_price: 1250,
    },
  ];
  const cleaned = stripPrivateVariantFields(inputVariants);
  assert.equal(cleaned.length, 1);
  assert.equal("sourcePrice" in cleaned[0], false, "sourcePrice must be stripped from JSONB variants");
  assert.equal("source_price" in cleaned[0], false, "source_price must be stripped from JSONB variants");
  assert.equal(cleaned[0].price, 1650, "Public selling price must remain intact");
  assert.equal(cleaned[0].label, "1 kg", "Public variant label must remain intact");
  assert.equal(cleaned[0].labelBn, "১ কেজি", "Bangla variant label must remain intact");
  // Original input object must not be mutated
  assert.equal(inputVariants[0].sourcePrice, 1250, "stripPrivateVariantFields must not mutate caller input");

  console.log("  ✓ Phase 0 (S2): explicit product columns & variant JSONB sourcePrice stripping passed");
}

// ---------------------------------------------------------------------------
// 7. Phase 0 (S4): CSPRNG-Only IDs/Codes (Zero Math.random() Fallback)
// ---------------------------------------------------------------------------
{
  const orderCode = generateSecureOrderCode();
  assert.match(orderCode, /^SB-\d{4}-[2-9A-HJ-NP-Z]{12}$/, "Order code must match SB-YYMM-12 unambiguous chars (60 bits)");
  const idemp = generateIdempotencyKey("ord");
  assert.match(idemp, /^ord_[0-9a-f]{32}$/, "Idempotency key must contain 16 CSPRNG bytes (32 hex chars)");
  const hex = generateSecureRandomHex(6);
  assert.match(hex, /^[0-9a-f]{12}$/, "generateSecureRandomHex(6) must return 12 hex chars");

  // Verify no executable Math.random() calls remain in security/index.ts or supabaseSync.ts
  for (const rel of ["../src/lib/security/index.ts", "../src/services/supabaseSync.ts"]) {
    const src = fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.ok(!/\bMath\.random\s*\(/.test(codeOnly), `${rel} must not call Math.random()`);
  }

  // Verify hard failure (no silent Math.random fallback) when Web Crypto is missing
  const origCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  try {
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true, writable: true });
    assert.throws(() => generateSecureOrderCode(), /crypto\.getRandomValues/i);
    assert.throws(() => generateIdempotencyKey(), /crypto\.getRandomValues/i);
  } finally {
    if (origCrypto) Object.defineProperty(globalThis, "crypto", origCrypto);
  }

  console.log("  ✓ Phase 0 (S4): CSPRNG-only order codes & idempotency keys (zero Math.random fallback) passed");
}

// ---------------------------------------------------------------------------
// 8. Phase 0 (S4): Per-Order-Code Fail-Closed Rate Limit on POST /api/orders/track
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };

  const origFetch = globalThis.fetch;
  try {
    // 8a. Normal request: consumes orders-track-code:<ORDER_CODE> then queries track_order_server
    const calls = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        return new Response(JSON.stringify({ allowed: true, retryAfter: 600 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/rest/v1/rpc/track_order_server")) {
        return new Response(JSON.stringify({ orderCode: "SB-2610-ABCDEF1234", orderStatus: "confirmed" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const okRes = await trackOrderPost({
      request: new Request("http://localhost:3000/api/orders/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode: "sb-2610-abcdef1234", phoneLast4: "7780" }),
      }),
      env: devEnv,
      data: { requestId: "req-track-ok", ipHash: "ip-a" },
      next: async () => new Response(),
    });
    assert.equal(okRes.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body.p_bucket, "orders-track-code:SB-2610-ABCDEF1234");
    assert.equal(calls[0].body.p_max, 10);
    assert.equal(calls[0].body.p_window_seconds, 600);
    assert.equal(calls[1].body.p_order_code, "SB-2610-ABCDEF1234");

    // 8b. Rate limit exceeded (e.g. rotating IPs against same order code) -> 429 + Retry-After, DB lookup NOT called
    let trackRpcCalled = false;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        return new Response(JSON.stringify({ allowed: false, retryAfter: 420 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/rest/v1/rpc/track_order_server")) {
        trackRpcCalled = true;
      }
      return new Response("null", { status: 200 });
    };

    const limitedRes = await trackOrderPost({
      request: new Request("http://localhost:3000/api/orders/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode: "SB-2610-ABCDEF1234", phoneLast4: "9999" }),
      }),
      env: devEnv,
      data: { requestId: "req-track-limited", ipHash: "ip-b-rotated" },
      next: async () => new Response(),
    });
    assert.equal(limitedRes.status, 429, "Exceeded per-order-code limit must return 429");
    assert.equal(limitedRes.headers.get("Retry-After"), "420", "429 must include Retry-After header");
    assert.equal(trackRpcCalled, false, "track_order_server must NOT be called once per-order-code limit is hit");

    // 8c. Limiter unreachable -> fails CLOSED with 503
    globalThis.fetch = async () => {
      throw new Error("limiter db unreachable");
    };

    let failClosedErr = null;
    try {
      await trackOrderPost({
        request: new Request("http://localhost:3000/api/orders/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderCode: "SB-2610-ABCDEF1234", phoneLast4: "7780" }),
        }),
        env: devEnv,
        data: { requestId: "req-track-down", ipHash: "ip-c" },
        next: async () => new Response(),
      });
    } catch (err) {
      failClosedErr = err;
    }
    assert.ok(failClosedErr instanceof HttpError);
    assert.equal(failClosedErr.status, 503, "Per-order-code limiter outage must fail closed with 503");
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("  ✓ Phase 0 (S4): POST /api/orders/track enforces fail-closed per-order-code rate limit");
}

// ---------------------------------------------------------------------------
// 9. Gate 1A (S3/S6): Upload Magic-Byte, Path Traversal & Mobile Log Masking
// ---------------------------------------------------------------------------
{
  assert.equal(maskMobileForLog("01713477780"), "01713****80");
  assert.equal(detectImageMagicMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "image/jpeg");
  assert.equal(detectImageMagicMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), "image/png");
  assert.equal(detectImageMagicMime(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>")), null);

  const uid = "11111111-1111-4111-8111-111111111111";
  assert.equal(assertScopedObjectPath(`kyc/${uid}/front.webp`, "kyc", uid), `kyc/${uid}/front.webp`);
  assert.throws(() => assertScopedObjectPath(`kyc/22222222-2222-4222-8222-222222222222/front.webp`, "kyc", uid));
  assert.throws(() => assertScopedObjectPath(`kyc/${uid}/../evil.webp`, "kyc", uid));
  assert.throws(() => assertScopedObjectPath(`kyc/${uid}/evil.svg`, "kyc", uid));
  console.log("  ✓ Gate 1A (S3/S6): magic-byte verifier, path traversal guard & mobile masking passed");
}

// ---------------------------------------------------------------------------
// 10. Gate 1A (S3/S8): /api/admin/source-kyc-url blocks unauth (401) & Moderator (403)
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };

  // Unauth -> 401
  let err401 = null;
  try {
    await adminKycUrlPost({
      request: new Request("http://localhost:3000/api/admin/source-kyc-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId: "11111111-1111-4111-8111-111111111111" }),
      }),
      env: devEnv,
      data: { requestId: "req-kyc-401", ipHash: "ip" },
      next: async () => new Response(),
    });
  } catch (e) { err401 = e; }
  assert.ok(err401 instanceof HttpError && err401.status === 401);

  // Moderator -> 403
  const origFetch = globalThis.fetch;
  try {
    const modUid = "22222222-2222-4222-8222-222222222222";
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: modUid, email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([{ user_id: modUid, email: "mod@sadhyerbazar.com", role: "moderator" }]), { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    };

    let err403 = null;
    try {
      await adminKycUrlPost({
        request: new Request("http://localhost:3000/api/admin/source-kyc-url", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer mod-token" },
          body: JSON.stringify({ sourceId: "11111111-1111-4111-8111-111111111111" }),
        }),
        env: devEnv,
        data: { requestId: "req-kyc-403", ipHash: "ip" },
        next: async () => new Response(),
      });
    } catch (e) { err403 = e; }
    assert.ok(err403 instanceof HttpError && err403.status === 403, "Moderator must get 403 on NID vault URL");
  } finally {
    globalThis.fetch = origFetch;
  }
  console.log("  ✓ Gate 1A (S3/S8): POST /api/admin/source-kyc-url enforces Owner-only access (401/403)");
}

// ---------------------------------------------------------------------------
// 11. Gate 1A: Strict `pending` lockdown & Pre-ATO Google+Unverified Collision Purge
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };
  const srcUid = "33333333-3333-4333-8333-333333333333";

  const origFetch = globalThis.fetch;
  try {
    // 11a. Pending source: `get_my_status` allowed (200), `update_payout_account` blocked (403), `product_photo` upload blocked (403), SVG blocked (415)
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: srcUid, email: "farmer@example.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response("[]", { status: 200 });
      }
      if (url.endsWith(`/auth/v1/admin/users/${srcUid}`)) {
        return new Response(JSON.stringify({ id: srcUid, app_metadata: { signup_method: "email_unverified" }, identities: [{ provider: "email" }] }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/source_get_my_status")) {
        return new Response(JSON.stringify({ registered: true, status: "pending", fullName: "Karim" }), { status: 200 });
      }
      return new Response("null", { status: 200 });
    };

    // Pending source CAN check own status
    const stRes = await sourceActionPost({
      request: new Request("http://localhost:3000/api/source/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer src-jwt" },
        body: JSON.stringify({ action: "get_my_status" }),
      }),
      env: devEnv,
      data: { requestId: "req-src-st", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(stRes.status, 200);

    // Pending source CANNOT update payout account (403)
    let pendingErr = null;
    try {
      await sourceActionPost({
        request: new Request("http://localhost:3000/api/source/action", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer src-jwt" },
          body: JSON.stringify({ action: "update_payout_account", channel: "bkash", accountNumber: "01711223344" }),
        }),
        env: devEnv,
        data: { requestId: "req-src-pay", ipHash: "ip" },
        next: async () => new Response(),
      });
    } catch (e) { pendingErr = e; }
    assert.ok(pendingErr instanceof HttpError && pendingErr.status === 403);

    // SVG upload rejected (415) & pending product_photo upload rejected (403)
    let svgErr = null;
    try {
      await sourceUploadUrlPost({
        request: new Request("http://localhost:3000/api/source/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer src-jwt" },
          body: JSON.stringify({ purpose: "nid_front", contentType: "image/svg+xml", sizeBytes: 1024 }),
        }),
        env: devEnv,
        data: { requestId: "req-svg", ipHash: "ip" },
        next: async () => new Response(),
      });
    } catch (e) { svgErr = e; }
    assert.ok(svgErr instanceof HttpError && svgErr.status === 415);

    let prodPhotoErr = null;
    try {
      await sourceUploadUrlPost({
        request: new Request("http://localhost:3000/api/source/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer src-jwt" },
          body: JSON.stringify({ purpose: "product_photo", contentType: "image/webp", sizeBytes: 10240 }),
        }),
        env: devEnv,
        data: { requestId: "req-pp", ipHash: "ip" },
        next: async () => new Response(),
      });
    } catch (e) { prodPhotoErr = e; }
    assert.ok(prodPhotoErr instanceof HttpError && prodPhotoErr.status === 403);

    // 11b. Pre-ATO Collision Guard: Google + email_unverified triggers password rotation & source_handle_auth_collision
    let passwordRotated = false;
    let collisionRpcCalled = false;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: srcUid, email: "victim@gmail.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response("[]", { status: 200 });
      }
      if (url.endsWith(`/auth/v1/admin/users/${srcUid}`) && method === "GET") {
        return new Response(JSON.stringify({
          id: srcUid,
          app_metadata: { account_role: "source", signup_method: "email_unverified" },
          identities: [{ id: "id-em", provider: "email" }, { id: "id-gg", provider: "google" }],
        }), { status: 200 });
      }
      if (url.endsWith(`/auth/v1/admin/users/${srcUid}`) && method === "PUT") {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (typeof body.password === "string" && body.password.length >= 64 && body.app_metadata?.signup_method === "google_verified") {
          passwordRotated = true;
        }
        return new Response(JSON.stringify({ id: srcUid }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/source_handle_auth_collision")) {
        collisionRpcCalled = true;
        return new Response(JSON.stringify({ action: "purged_and_reset_draft" }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/source_get_my_status")) {
        return new Response(JSON.stringify({ registered: false }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    const guardRes = await sourceAuthGuardPost({
      request: new Request("http://localhost:3000/api/source/auth-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer google-jwt" },
        body: "{}",
      }),
      env: devEnv,
      data: { requestId: "req-guard", ipHash: "ip" },
      next: async () => new Response(),
    });
    const guardJson = await guardRes.json();
    assert.equal(guardRes.status, 200);
    assert.equal(passwordRotated, true, "Pre-ATO collision must rotate unverified password to 48-byte CSPRNG secret");
    assert.equal(collisionRpcCalled, true, "Pre-ATO collision must invoke source_handle_auth_collision");
    assert.equal(guardJson.collisionHandled, true);
  } finally {
    globalThis.fetch = origFetch;
  }
  console.log("  ✓ Gate 1A: strict pending lockdown & Pre-ATO Google+unverified collision purge passed");
}

// ---------------------------------------------------------------------------
// 12. Gate 1B (S2/S8): Source Product Lockdown, Moderator Blocking & sb_secret_ Headers
// ---------------------------------------------------------------------------
{
  // 12a. supabaseServiceHeaders compatibility with sb_secret_* vs legacy JWT
  const secretHeaders = supabaseServiceHeaders("sb_secret_test_key_123", { Accept: "application/json" });
  assert.equal(secretHeaders.apikey, "sb_secret_test_key_123");
  assert.equal("Authorization" in secretHeaders, false, "sb_secret_* must NOT be sent in Authorization: Bearer");

  const jwtKey = makeServiceRoleJwt();
  const jwtHeaders = supabaseServiceHeaders(jwtKey, { Accept: "application/json" });
  assert.equal(jwtHeaders.apikey, jwtKey);
  assert.equal(jwtHeaders.Authorization, `Bearer ${jwtKey}`);

  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: jwtKey,
  };

  const origFetch = globalThis.fetch;
  try {
    // 12b. Pending source is strictly blocked (403) on list_my_products, list_pilot_categories & upsert_product
    const pendingUid = "33333333-3333-4333-8333-333333333333";
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: pendingUid, email: "pending@example.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) return new Response("[]", { status: 200 });
      if (url.includes(`/auth/v1/admin/users/${pendingUid}`)) {
        return new Response(JSON.stringify({ id: pendingUid, app_metadata: { signup_method: "google_verified" }, identities: [{ provider: "google" }] }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/source_get_my_status")) {
        return new Response(JSON.stringify({ registered: true, id: "44444444-4444-4444-8444-444444444444", status: "pending" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    for (const body of [
      { action: "list_my_products" },
      { action: "list_pilot_categories" },
      {
        action: "upsert_product",
        categoryId: "cat-ghee-dairy",
        title: "Village Ghee",
        primaryImage: `sources/${pendingUid}/product_photo-a.webp`,
        variants: [{ label: "500g", weightGrams: 500, sourcePrice: 600, stockQty: 5 }],
      },
    ]) {
      await assert.rejects(
        () =>
          sourceActionPost({
            request: new Request("http://localhost:3000/api/source/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer pending-jwt" },
              body: JSON.stringify(body),
            }),
            env: devEnv,
            data: { requestId: "req-1b-pending", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Pending source must be rejected (403) on ${body.action}`
      );
    }

    // 12c. Moderator (non-owner) is strictly blocked (403) from viewing source_price list & publishing
    const modUid = "55555555-5555-4555-8555-555555555555";
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: modUid, email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([{ user_id: modUid, email: "mod@sadhyerbazar.com", role: "moderator" }]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    };

    for (const adminBody of [
      { action: "marketplace_list_source_products", status: "all" },
      { action: "marketplace_review_source_product", productId: "srcprod-abc", reviewAction: "publish", sellingPrice: 1200 },
    ]) {
      await assert.rejects(
        () =>
          adminActionPost({
            request: new Request("http://localhost:3000/api/admin/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
              body: JSON.stringify(adminBody),
            }),
            env: devEnv,
            data: { requestId: "req-1b-mod", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Moderator must receive 403 on ${adminBody.action}`
      );
    }
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("  ✓ Gate 1B (S2/S8): pending product lockdown, Moderator 403 pricing guard & sb_secret_ headers passed");
}

// ---------------------------------------------------------------------------
// 13. Gate 1C (S7/S8): 12-Char Tracking, QR V5 (84B), Pending & Moderator Payout Locks
// ---------------------------------------------------------------------------
{
  // 13a. QR Version 5 Level M handles 65-byte 12-char Order ID URL without truncation (37x37)
  const trackingUrl = "https://sadhyerbazar.com/en/track-order?code=SB-2612-ABCDEF234567";
  assert.ok(trackingUrl.length > 60 && trackingUrl.length <= 84);
  const qr = generateQrMatrix(trackingUrl);
  assert.equal(qr.length, 37, "QR V5 matrix must be 37x37");
  assert.equal(qr[0].length, 37);

  const jwtKey = makeServiceRoleJwt();
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: jwtKey,
  };

  const origFetch = globalThis.fetch;
  try {
    // 13b. POST /api/orders/track accepts 5-char, 10-char AND 12-char Order IDs
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        return new Response(JSON.stringify({ allowed: true, retryAfter: 600 }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/track_order_server")) {
        return new Response(JSON.stringify({ orderCode: "SB-2612-ABCDEF234567", orderStatus: "awaiting_collection" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    for (const code of ["SB-2610-8K4M2", "SB-2611-23456789AB", "SB-2612-ABCDEF234567"]) {
      const res = await trackOrderPost({
        request: new Request("http://localhost:3000/api/orders/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderCode: code, phoneLast4: "7780" }),
        }),
        env: devEnv,
        data: { requestId: "req-1c-track", ipHash: "ip" },
        next: async () => new Response(),
      });
      assert.equal(res.status, 200, `Track must accept Order ID ${code}`);
    }

    // 13c. Pending source blocked (403) on list_my_orders & get_my_earnings
    const pendingUid = "33333333-3333-4333-8333-333333333333";
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: pendingUid, email: "pending@example.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) return new Response("[]", { status: 200 });
      if (url.includes(`/auth/v1/admin/users/${pendingUid}`)) {
        return new Response(JSON.stringify({ id: pendingUid, app_metadata: { signup_method: "google_verified" }, identities: [{ provider: "google" }] }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/source_get_my_status")) {
        return new Response(JSON.stringify({ registered: true, id: "44444444-4444-4444-8444-444444444444", status: "pending" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    for (const action of ["list_my_orders", "get_my_earnings"]) {
      await assert.rejects(
        () =>
          sourceActionPost({
            request: new Request("http://localhost:3000/api/source/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer pending-jwt" },
              body: JSON.stringify({ action }),
            }),
            env: devEnv,
            data: { requestId: "req-1c-src", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Pending source must be rejected (403) on ${action}`
      );
    }

    // 13d. Moderator blocked (403) on COD cash gate, payout ledger, hold/release & create payout
    const modUid = "55555555-5555-4555-8555-555555555555";
    const sampleUuid = "66666666-6666-4666-8666-666666666666";
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: modUid, email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([{ user_id: modUid, email: "mod@sadhyerbazar.com", role: "moderator" }]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    };

    for (const body of [
      { action: "mark_cod_collected", orderId: "ord-1" },
      { action: "marketplace_list_payouts", status: "all" },
      { action: "marketplace_place_payout_hold", payoutItemId: sampleUuid, reason: "Testing hold" },
      { action: "marketplace_release_payout_hold", payoutItemId: sampleUuid },
      { action: "marketplace_create_payout", sourceId: sampleUuid, payoutItemIds: [sampleUuid], channel: "bkash", transactionRef: "TRX12345" },
    ]) {
      await assert.rejects(
        () =>
          adminActionPost({
            request: new Request("http://localhost:3000/api/admin/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
              body: JSON.stringify(body),
            }),
            env: devEnv,
            data: { requestId: "req-1c-mod", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Moderator must receive 403 on ${body.action}`
      );
    }
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("  ✓ Gate 1C (S7/S8): 12-char tracking, QR V5 (37x37), pending & Moderator payout/hold locks passed");
}

// ---------------------------------------------------------------------------
// 14. Phase 2 (S8): 3D Complaint Rate Limits, Moderator RBAC & Deactivated Staff Lock
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };
  const modUid = "77777777-7777-4777-8777-777777777777";
  const sampleUuid = "88888888-8888-4888-8888-888888888888";

  const origFetch = globalThis.fetch;
  try {
    // 14a. POST /api/orders/complaint enforces Dimension 2 (per-Order-Code) & Dimension 3 (per-Phone) fail-closed rate limits
    const buckets = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        const body = JSON.parse(String(init?.body ?? "{}"));
        buckets.push(body.p_bucket);
        if (String(body.p_bucket).startsWith("orders-complaint-phone:")) {
          return new Response(JSON.stringify({ allowed: false, retryAfter: 1800 }), { status: 200 });
        }
        return new Response(JSON.stringify({ allowed: true, retryAfter: 0 }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/customer_verify_complaint_target")) {
        return new Response(
          JSON.stringify({
            orderId: "ord-1",
            orderCode: "SB-2612-ABCDEF123456",
            orderItemId: "oi-1",
            customerPhone: "01812345678",
            complaintWindowHours: 48,
            deadlineAt: new Date(Date.now() + 3600_000).toISOString(),
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    };

    const phone429 = await orderComplaintPost({
      request: new Request("http://localhost:3000/api/orders/complaint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "submit",
          orderCode: "SB-2612-ABCDEF123456",
          phoneLast4: "5678",
          orderItemId: "oi-1",
          reason: "Leaking jar",
        }),
      }),
      env: devEnv,
      data: { requestId: "req-p2-comp", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(phone429.status, 429, "Dimension 3 per-phone complaint limit must return 429");
    assert.ok(buckets.some((b) => b.startsWith("orders-complaint-code:")), "Dimension 2 per-order-code bucket must be checked");
    assert.ok(buckets.some((b) => b.startsWith("orders-complaint-phone:")), "Dimension 3 per-phone bucket must be checked");

    // 14b. Active Moderator blocked (403) on ALL Phase 2 Owner-only endpoints + complaint photo view + order cancel
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: modUid, email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(
          JSON.stringify([{ user_id: modUid, email: "mod@sadhyerbazar.com", role: "moderator", display_name: "Field Mod", is_active: true }]),
          { status: 200 }
        );
      }
      if (url.endsWith("/rest/v1/rpc/admin_list_products_for_pre_review")) {
        return new Response(JSON.stringify({ counts: { total: 1 }, products: [{ id: "p1", title: "Ghee" }] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    for (const body of [
      { action: "set_order_status", orderId: "ord-1", newStatus: "cancelled" },
      { action: "mark_order_paid", orderId: "ord-1", amount: 500, reference: "REF12345" },
      { action: "adjust_order_weight", orderId: "ord-1", adjustment: 50, note: "scale" },
      { action: "verify_manual_qr_payment", orderId: "ord-1", verificationAction: "verify_confirm" },
      { action: "marketplace_list_complaints", status: "all" },
      { action: "marketplace_resolve_complaint", complaintId: sampleUuid, status: "dismissed" },
      { action: "marketplace_get_profit_report" },
      { action: "marketplace_get_activity_logs", source: "all" },
      { action: "marketplace_list_customers", search: "" },
      { action: "marketplace_toggle_cod_block", phone: "01812345678", block: true },
      { action: "marketplace_list_team" },
      { action: "marketplace_manage_moderator", teamAction: "deactivate", targetUserId: sampleUuid },
    ]) {
      await assert.rejects(
        () =>
          adminActionPost({
            request: new Request("http://localhost:3000/api/admin/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
              body: JSON.stringify(body),
            }),
            env: devEnv,
            data: { requestId: "req-p2-mod403", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Moderator must receive 403 on ${body.action}`
      );
    }

    // Moderator also blocked (403) on private complaint photo view
    await assert.rejects(
      () =>
        adminPrivateMediaPost({
          request: new Request("http://localhost:3000/api/admin/private-media-url", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
            body: JSON.stringify({ purpose: "complaint_view", complaintId: sampleUuid }),
          }),
          env: devEnv,
          data: { requestId: "req-p2-comp-view", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 403,
      "Moderator must receive 403 on complaint_view"
    );

    // Active Moderator ALLOWED on scoped pre-review queue
    const preRes = await adminActionPost({
      request: new Request("http://localhost:3000/api/admin/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
        body: JSON.stringify({ action: "marketplace_list_pre_review_products", status: "all" }),
      }),
      env: devEnv,
      data: { requestId: "req-p2-mod200", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(preRes.status, 200, "Active Moderator must be allowed on marketplace_list_pre_review_products");

    // 14c. Deactivated Moderator (`is_active: false`) receives 403 on ALL admin endpoints
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: modUid, email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(
          JSON.stringify([{ user_id: modUid, email: "mod@sadhyerbazar.com", role: "moderator", is_active: false }]),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    };

    await assert.rejects(
      () =>
        adminActionPost({
          request: new Request("http://localhost:3000/api/admin/action", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
            body: JSON.stringify({ action: "admin_get_my_profile" }),
          }),
          env: devEnv,
          data: { requestId: "req-p2-deact", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 403,
      "Deactivated Moderator must receive 403 immediately"
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("  ✓ Phase 2 (S8): 3D complaint rate limits, Moderator RBAC lockdown & deactivated staff guard passed");
}

// ---------------------------------------------------------------------------
// 15. Phase 3: Health Contract, Partner Adapters, Source Lockdown & Moderator RBAC
// ---------------------------------------------------------------------------
{
  const devEnv = {
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: makeServiceRoleJwt(),
  };
  const modUid = "77777777-7777-4777-8777-777777777777";
  const srcUid = "99999999-9999-4999-8999-999999999999";
  const sampleUuid = "88888888-8888-4888-8888-888888888888";

  // 15a. GET /api/health returns stable v1 capability contract with ZERO secrets
  const healthRes = await healthGet({
    request: new Request("http://localhost:3000/api/health", { method: "GET" }),
    env: devEnv,
    params: {},
    data: { requestId: "req-health" },
    next: async () => new Response(),
  });
  assert.equal(healthRes.status, 200);
  const healthBody = await healthRes.json();
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.apiVersion, "v1");
  assert.equal(healthBody.capabilities.isolatedSourcePreorders, true);
  assert.equal(healthBody.capabilities.courierProviders.steadfast, "manual_ready");
  assert.equal(healthBody.capabilities.payoutAutomation.manualLedger, "active");
  assert.ok(!JSON.stringify(healthBody).includes("service_role"), "Health payload must never leak secrets");

  const origFetch = globalThis.fetch;
  try {
    // 15b. Pending source receives 403 on get_monthly_statement and mark_self_dispatched
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: srcUid, email: "pending@example.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response("[]", { status: 200 });
      }
      if (url.includes("/rest/v1/sources")) {
        return new Response(
          JSON.stringify([{ id: sampleUuid, status: "pending", auth_collision_flag: false }]),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    };

    for (const body of [
      { action: "get_monthly_statement", year: 2026, month: 12 },
      { action: "mark_self_dispatched", orderItemId: "oi-1", dispatchNote: "sent" },
    ]) {
      await assert.rejects(
        () =>
          sourceActionPost({
            request: new Request("http://localhost:3000/api/source/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer src-jwt" },
              body: JSON.stringify(body),
            }),
            env: devEnv,
            params: {},
            data: { requestId: "req-p3-pend", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Pending source must receive 403 on ${body.action}`
      );
    }

    // 15c. Active Moderator blocked (403) on Owner-only Phase 3 actions, ALLOWED on courier consignment
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: modUid, email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(
          JSON.stringify([{ user_id: modUid, email: "mod@sadhyerbazar.com", role: "moderator", is_active: true }]),
          { status: 200 }
        );
      }
      if (url.includes("/rest/v1/orders?")) {
        return new Response(
          JSON.stringify([{
            id: "ord-1",
            order_code: "SB-2612-ABCDEF123456",
            order_status: "confirmed",
            payment_method: "cod",
            payment_status: "pending",
            customer_name: "Tariq",
            customer_phone: "01715556677",
            customer_address: "Road 12",
            customer_district: "Dhaka",
            due_amount: 900,
          }]),
          { status: 200 }
        );
      }
      if (url.includes("/rest/v1/courier_consignments?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/admin_record_courier_consignment")) {
        return new Response(
          JSON.stringify({
            id: sampleUuid,
            orderId: "ord-1",
            orderCode: "SB-2612-ABCDEF123456",
            provider: "steadfast",
            trackingCode: "SF-123456-ABCDEF",
            status: "created",
            codAmount: null,
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    };

    for (const body of [
      { action: "marketplace_toggle_source_preorder", productId: "p1", enabled: true, advancePercent: 30 },
      { action: "marketplace_upsert_collection_hub", name: "Jashore Hub", district: "Jashore" },
      { action: "marketplace_assign_source_logistics", sourceId: sampleUuid, hubId: null, selfDeliveryEnabled: true },
      { action: "marketplace_list_disbursement_jobs", limit: 20 },
    ]) {
      await assert.rejects(
        () =>
          adminActionPost({
            request: new Request("http://localhost:3000/api/admin/action", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
              body: JSON.stringify(body),
            }),
            env: devEnv,
            params: {},
            data: { requestId: "req-p3-mod403", ipHash: "ip" },
            next: async () => new Response(),
          }),
        (err) => err instanceof HttpError && err.status === 403,
        `Moderator must receive 403 on ${body.action}`
      );
    }

    const consRes = await adminActionPost({
      request: new Request("http://localhost:3000/api/admin/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
        body: JSON.stringify({
          action: "marketplace_create_consignment",
          orderId: "ord-1",
          provider: "steadfast",
        }),
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-p3-mod-cons", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(consRes.status, 200, "Active Moderator must be allowed to create courier consignments");
    const consJson = await consRes.json();
    assert.equal(consJson.result.mode, "manual_ready");
    assert.equal(consJson.result.codAmount, null);
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("  ✓ Phase 3: /api/health contract, courier adapter fallback, pending source & Moderator S8 locks passed");
}

// ---------------------------------------------------------------------------
// 16. Production Hardening Regressions (Turnstile prod lock, Pre-ATO real logout,
//     Review code limit, Private QR proof upload + Owner-only view, Contact API,
//     Admin email enumeration fix, Payment phoneLast4 guard)
// ---------------------------------------------------------------------------
{
  const prodEnv = {
    APP_ENV: "production",
    PAYMENT_MODE: "live",
    NEXT_PUBLIC_SITE_URL: "https://sadhyerbazar.com",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig",
    IP_HASH_SALT: "a".repeat(32),
    TURNSTILE_SECRET_KEY: "real-prod-turnstile-secret-value",
    TURNSTILE_BYPASS: "true", // MUST be ignored in production!
    TURNSTILE_DEV_BYPASS: "true", // MUST be ignored in production!
    BKASH_APP_KEY: "bkash-live-app-key",
    BKASH_APP_SECRET: "bkash-live-secret-key",
    BKASH_USERNAME: "bkash-live-user",
    BKASH_PASSWORD: "bkash-live-password",
    NAGAD_MERCHANT_ID: "683002007104225",
    NAGAD_PUBLIC_KEY: "dummy-pub-key",
    NAGAD_PRIVATE_KEY: "dummy-priv-key",
  };
  const devEnv = {
    ...prodEnv,
    APP_ENV: "development",
    PAYMENT_MODE: "sandbox",
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    TURNSTILE_DEV_BYPASS: "true",
  };

  // 16a. TURNSTILE_BYPASS=true MUST be refused in production!
  await assert.rejects(
    () =>
      createOrderPost({
        request: new Request("https://sadhyerbazar.com/api/orders/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customerName: "Rahim Mia",
            customerPhone: "01713477780",
            deliveryZone: "inside_dhaka",
            customerDistrict: "Dhaka",
            customerAddress: "House 12, Road 4, Niketan, Dhaka",
            paymentMethod: "cod",
            paymentPlan: "cod",
            items: [{ productId: "p1", variantId: "v1", quantity: 1 }],
          }),
        }),
        env: prodEnv,
        params: {},
        data: { requestId: "req-h1", ipHash: "ip" },
        next: async () => new Response(),
      }),
    (err) => err instanceof HttpError && err.status === 400 && err.code === "captcha_required",
    "Production must ignore TURNSTILE_BYPASS=true and require Turnstile token"
  );

  // 16b. Pre-ATO collision calls real POST /auth/v1/logout?scope=others AND fails closed if password rotation fails
  const origFetch = globalThis.fetch;
  try {
    let sawRealLogout = false;
    let sawLogoutBearer = "";
    const collisionUserJson = JSON.stringify({
      id: "11111111-1111-4111-8111-111111111111",
      email: "farmer@example.com",
      app_metadata: { signup_method: "email_unverified", providers: ["email", "google"] },
      identities: [{ provider: "email" }, { provider: "google" }],
    });
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.endsWith("/auth/v1/user")) {
        return new Response(collisionUserJson, { status: 200 });
      }
      if (url.includes("/auth/v1/admin/users/") && method === "GET") {
        return new Response(collisionUserJson, { status: 200 });
      }
      if (url.includes("/rest/v1/rpc/admin_lookup_by_email") || url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/auth/v1/admin/users/") && method === "PUT") {
        return new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 });
      }
      if (url.endsWith("/auth/v1/logout?scope=others") && method === "POST") {
        sawRealLogout = true;
        sawLogoutBearer = String((init.headers)?.Authorization || (init.headers)?.authorization || "");
        return new Response(null, { status: 204 });
      }
      if (url.endsWith("/rest/v1/rpc/source_handle_auth_collision")) {
        return new Response(JSON.stringify({ handled: true, action: "quarantined" }), { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/source_get_my_status")) {
        return new Response(JSON.stringify({ registered: false }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    const agRes = await sourceAuthGuardPost({
      request: new Request("http://localhost:3000/api/source/auth-guard", {
        method: "POST",
        headers: { Authorization: "Bearer user-google-jwt" },
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-h2", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(agRes.status, 200);
    assert.equal(sawRealLogout, true, "Pre-ATO guard must invoke real POST /auth/v1/logout?scope=others");
    assert.equal(sawLogoutBearer, "Bearer user-google-jwt", "Logout must authenticate with user's Bearer JWT");

    // 16c. Pre-ATO fails closed (502) if PUT /auth/v1/admin/users/:id fails
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.endsWith("/auth/v1/user")) {
        return new Response(collisionUserJson, { status: 200 });
      }
      if (url.includes("/auth/v1/admin/users/") && method === "GET") {
        return new Response(collisionUserJson, { status: 200 });
      }
      if (url.includes("/rest/v1/rpc/admin_lookup_by_email") || url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/auth/v1/admin/users/") && method === "PUT") {
        return new Response(JSON.stringify({ msg: "GoTrue down" }), { status: 500 });
      }
      return new Response("{}", { status: 200 });
    };
    await assert.rejects(
      () =>
        sourceAuthGuardPost({
          request: new Request("http://localhost:3000/api/source/auth-guard", {
            method: "POST",
            headers: { Authorization: "Bearer user-google-jwt" },
          }),
          env: devEnv,
          params: {},
          data: { requestId: "req-h3", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 502 && err.code === "security_guard_failed"
    );

    // 16d. POST /api/reviews/submit enforces fail-closed per-Order-Code rate limit
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        return new Response(JSON.stringify({ allowed: false, retryAfter: 180 }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };
    const revRes = await reviewSubmitPost({
      request: new Request("http://localhost:3000/api/reviews/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: "SB-2612-ABCDEF123456",
          phoneLast4: "7780",
          productId: "prod-1",
          rating: 5,
          comment: "Super fresh river fish!",
        }),
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-h4", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(revRes.status, 429);
    assert.equal(revRes.headers.get("retry-after"), "180");

    // 16e. POST /api/orders/qr-proof (prepare_upload + submit) & Owner-only qr_proof_view
    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);
    let qrSubmitCalled = false;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        return new Response(JSON.stringify({ allowed: true, retryAfter: 0 }), { status: 200 });
      }
      if (url.includes("/rest/v1/orders?")) {
        return new Response(
          JSON.stringify([{
            id: "ord_qr_1",
            order_code: "SB-2612-ABCDEF123456",
            customer_phone: "01713477780",
            payment_method: "qr_pay",
            payment_status: "pending",
            order_status: "pending",
            manual_pay_proof_url: "qr-proofs/ord_qr_1/abc123.jpg",
          }]),
          { status: 200 }
        );
      }
      if (url.includes("/storage/v1/object/upload/sign/order-qr-proofs-private/")) {
        return new Response(JSON.stringify({ url: "/object/upload/sign/order-qr-proofs-private/qr-proofs/ord_qr_1/abc123.jpg?token=tok1", token: "tok1" }), { status: 200 });
      }
      if (url.includes("/storage/v1/object/authenticated/order-qr-proofs-private/")) {
        return new Response(validJpeg, { status: 200 });
      }
      if (url.endsWith("/rest/v1/rpc/submit_manual_qr_payment_proof")) {
        qrSubmitCalled = true;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/storage/v1/object/sign/order-qr-proofs-private/")) {
        return new Response(JSON.stringify({ signedURL: "/object/sign/order-qr-proofs-private/qr-proofs/ord_qr_1/abc123.jpg?token=dl1" }), { status: 200 });
      }
      if (url.endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "22222222-2222-4222-8222-222222222222", email: "mod@sadhyerbazar.com" }), { status: 200 });
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([{ user_id: "22222222-2222-4222-8222-222222222222", email: "mod@sadhyerbazar.com", role: "moderator", is_active: true }]), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    const prepQr = await orderQrProofPost({
      request: new Request("http://localhost:3000/api/orders/qr-proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "prepare_upload",
          orderCode: "SB-2612-ABCDEF123456",
          phoneLast4: "7780",
          mimeType: "image/jpeg",
          fileSizeBytes: 50_000,
        }),
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-h5", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(prepQr.status, 200);
    const prepJson = await prepQr.json();
    assert.equal(prepJson.upload.bucket, "order-qr-proofs-private");
    assert.ok(prepJson.upload.path.startsWith("qr-proofs/ord_qr_1/"));

    const subQr = await orderQrProofPost({
      request: new Request("http://localhost:3000/api/orders/qr-proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "submit",
          orderCode: "SB-2612-ABCDEF123456",
          phoneLast4: "7780",
          channel: "bkash",
          sender: "01713477780",
          trxId: "TRX998877",
          proofPath: "qr-proofs/ord_qr_1/abc123.jpg",
        }),
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-h6", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(subQr.status, 200);
    assert.equal(qrSubmitCalled, true);

    // Moderator blocked (403) from viewing private QR payment proofs!
    await assert.rejects(
      () =>
        adminPrivateMediaPost({
          request: new Request("http://localhost:3000/api/admin/private-media-url", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer mod-jwt" },
            body: JSON.stringify({ purpose: "qr_proof_view", orderId: "ord_qr_1" }),
          }),
          env: devEnv,
          params: {},
          data: { requestId: "req-h7", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 403
    );

    // 16f. POST /api/source/register (signup_email) returns identical 409 email_exists for admin email
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/rest/v1/rpc/rate_limit_hit")) {
        return new Response(JSON.stringify({ allowed: true, retryAfter: 0 }), { status: 200 });
      }
      if (url.includes("/rest/v1/rpc/admin_lookup_by_email")) {
        return new Response(
          JSON.stringify({
            found: true,
            userId: "33333333-3333-4333-8333-333333333333",
            role: "owner",
            isActive: true,
          }),
          { status: 200 }
        );
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(JSON.stringify([{ user_id: "33333333-3333-4333-8333-333333333333", email: "owner@sadhyerbazar.com", role: "owner", is_active: true }]), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };
    await assert.rejects(
      () =>
        sourceRegisterPost({
          request: new Request("http://localhost:3000/api/source/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "signup_email",
              email: "owner@sadhyerbazar.com",
              password: "StrongPassword123!",
            }),
          }),
          env: devEnv,
          params: {},
          data: { requestId: "req-h8", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 409 && err.code === "email_exists",
      "Admin email signup must return identical 409 email_exists (no enumeration oracle)"
    );

    // 16g. POST /api/contact/submit enforces Turnstile in prod and persists valid contact messages in dev
    await assert.rejects(
      () =>
        contactSubmitPost({
          request: new Request("https://sadhyerbazar.com/api/contact/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: "Karim",
              phone: "01713477780",
              subject: "Order help",
              message: "Please check my delivery slot.",
            }),
          }),
          env: prodEnv,
          params: {},
          data: { requestId: "req-h9", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 400 && err.code === "captcha_required"
    );

    globalThis.fetch = async () => new Response("", { status: 201 });
    const contactOk = await contactSubmitPost({
      request: new Request("http://localhost:3000/api/contact/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Karim",
          phone: "01713477780",
          subject: "Order help",
          message: "Please check my delivery slot.",
        }),
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-h10", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(contactOk.status, 201);

    // 16h. bKash & Nagad create require phoneLast4 ownership verification
    await assert.rejects(
      () =>
        bkashCreatePost({
          request: new Request("http://localhost:3000/api/payment/bkash/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderCode: "SB-2612-ABCDEF123456" }),
          }),
          env: devEnv,
          params: {},
          data: { requestId: "req-h11", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 422
    );
    await assert.rejects(
      () =>
        nagadCreatePost({
          request: new Request("http://localhost:3000/api/payment/nagad/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderCode: "SB-2612-ABCDEF123456" }),
          }),
          env: devEnv,
          params: {},
          data: { requestId: "req-h12", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 422
    );

    // 16i. Server-side Admin TOTP 2FA (AAL2) enforcement: aal1 JWT rejected when verified MFA factor exists!
    const mkUserJwt = (aal) => {
      const h = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
      const p = Buffer.from(JSON.stringify({ sub: "33333333-3333-4333-8333-333333333333", aal })).toString("base64url");
      return `${h}.${p}.sig`;
    };
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "33333333-3333-4333-8333-333333333333",
            email: "owner@sadhyerbazar.com",
            factors: [{ id: "fac-1", factor_type: "totp", status: "verified" }],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/rest/v1/admins")) {
        return new Response(
          JSON.stringify([{ user_id: "33333333-3333-4333-8333-333333333333", email: "owner@sadhyerbazar.com", role: "owner", is_active: true }]),
          { status: 200 }
        );
      }
      if (url.includes("/rest/v1/orders?")) {
        return new Response(
          JSON.stringify([{ id: "ord_qr_1", manual_pay_proof_url: "qr-proofs/ord_qr_1/abc123.jpg" }]),
          { status: 200 }
        );
      }
      if (url.includes("/storage/v1/object/sign/order-qr-proofs-private/")) {
        return new Response(
          JSON.stringify({ signedURL: "/object/sign/order-qr-proofs-private/qr-proofs/ord_qr_1/abc123.jpg?token=dl2" }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    };

    await assert.rejects(
      () =>
        adminPrivateMediaPost({
          request: new Request("http://localhost:3000/api/admin/private-media-url", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${mkUserJwt("aal1")}`,
            },
            body: JSON.stringify({ purpose: "qr_proof_view", orderId: "ord_qr_1" }),
          }),
          env: devEnv,
          params: {},
          data: { requestId: "req-h13", ipHash: "ip" },
          next: async () => new Response(),
        }),
      (err) => err instanceof HttpError && err.status === 403 && err.code === "mfa_required",
      "Admin with verified TOTP factor must be rejected on aal1 password-only JWT"
    );

    const aal2Ok = await adminPrivateMediaPost({
      request: new Request("http://localhost:3000/api/admin/private-media-url", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${mkUserJwt("aal2")}`,
        },
        body: JSON.stringify({ purpose: "qr_proof_view", orderId: "ord_qr_1" }),
      }),
      env: devEnv,
      params: {},
      data: { requestId: "req-h14", ipHash: "ip" },
      next: async () => new Response(),
    });
    assert.equal(aal2Ok.status, 200);
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("  ✓ Hardening Regressions: Turnstile prod lock, real Pre-ATO logout, review/QR limits, contact API, admin 409 & phoneLast4 passed");
}

console.log("All Edge API & Cryptographic Gateway tests passed!");
