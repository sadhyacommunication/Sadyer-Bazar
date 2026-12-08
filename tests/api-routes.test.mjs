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
import { onRequestPost as createOrderPost } from "../functions/api/orders/create";
import { onRequestPost as trackOrderPost } from "../functions/api/orders/track";
import { onRequestPost as adminActionPost } from "../functions/api/admin/action";
import { ConfigError } from "../functions/_lib/env";
import { HttpError } from "../functions/_lib/http";
import {
  generateIdempotencyKey,
  generateSecureOrderCode,
  generateSecureRandomHex,
} from "../src/lib/security";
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
  assert.match(orderCode, /^SB-\d{4}-[2-9A-HJ-NP-Z]{10}$/, "Order code must match SB-YYMM-10 unambiguous chars");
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

console.log("All Edge API & Cryptographic Gateway tests passed!");
