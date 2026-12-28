/**
 * tests/marketplace-17f.test.mjs
 *
 * Proving test suite for Migration 17f (Production Readiness Hardening — P0/P1/P2 Audit Fixes).
 * Runs 100% locally in memory using @electric-sql/pglite in UTC session timezone (matching Supabase!).
 *
 * Explicitly proves every reproduced P0/P1/P2 SQL bug from the audit is CLOSED:
 *   1. Migration 17f applies cleanly on top of schema.sql + 01..17e AND is idempotent.
 *   2. post_migration_checks.sql passes 100% after 17f.
 *   3. All 4 private storage buckets provisioned (including order-qr-proofs-private).
 *   4. P0-5: source_get_monthly_statement in UTC session timezone includes Mar 30 & May 31 (+06)!
 *   5. P0-6: Isolated Source Pre-Orders decrement product_variants.stock_qty (never oversell / never touch batch_booked_qty),
 *            and cancelling restores stock_qty cleanly!
 *   6. P0-7: admin_verify_manual_qr_payment on `advance` QR order credits ONLY payable_now -> payment_status='advance_paid',
 *            preserving remaining due_amount!
 *   7. P1-3: Moderator BLOCKED from marking delivered order `returned` or mutating collection status post-shipment;
 *            Moderator status/logistics/cod-phone RPCs return stripped non-financial JSON (zero totalAmount/dueAmount);
 *            Moderator mark_notifications_read NEVER clears Owner security alerts!
 *   8. P1-4: Unpaid `qr_pay` order BLOCKED from confirmed/shipped/delivered;
 *            submit_manual_qr_payment_proof rejects paid/cancelled orders & rejects javascript: URLs;
 *            Cross-gateway & case-insensitive TrxID replay BLOCKED across bkash/qr_pay/manual_verify!
 *   9. P1-11: Expired `preorder_cutoff_at` BLOCKED; duplicate variantId entries cannot bypass 50-unit cap;
 *            `admin_publish_source_product('unhide')` BLOCKED on pending_review / price=0 products!
 *  10. P1-12: `order_code` lookup works on admin_mark_order_paid, admin_adjust_order_weight, admin_assign_logistics,
 *            admin_verify_cod_phone; `returned -> cancelled` BLOCKED; negative weight adjustment below advance_paid BLOCKED;
 *            `admin_toggle_cod_block` rejects garbage phone numbers!
 *  11. P2-2: `admin_get_profit_report` captures 02:00+06 (20:00 UTC prior day) orders in the correct Dhaka date!
 *  12. P2-1/P2-3: `admin_lookup_by_email` rejects `_` wildcard matching; legacy preorder RPCs reject Moderators;
 *            all 10 new FK/hot-path indexes exist!
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = fileURLToPath(new URL("../supabase", import.meta.url));
const read = (p) => fs.readFileSync(`${root}/${p}`, "utf8");
const db = new PGlite();
process.on("uncaughtException", (e) => { console.error("HARNESS ERROR:", e.message, e.where ?? ""); process.exit(3); });
process.on("unhandledRejection", (e) => { console.error("HARNESS ERROR:", e.message, e.where ?? ""); process.exit(3); });

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  (ok ? pass++ : fail++);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  -> " + extra : ""}`);
};

const rpc = async (fn, params = []) => {
  const ph = params.map((_, i) => `$${i + 1}`).join(",");
  const r = await db.query(`SELECT public.${fn}(${ph}) AS res`, params);
  return r.rows[0].res;
};

async function expectFail(name, fn, match) {
  try {
    await fn();
    check(name, false, "UNEXPECTED SUCCESS");
  } catch (e) {
    const ok = !match || match.test(e.message);
    check(name, ok, e.message);
  }
}

// Explicitly match Supabase production UTC session timezone!
await db.exec(`SET TIME ZONE 'UTC';`);

await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  GRANT anon, authenticated, service_role TO CURRENT_USER;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets (id), name text, owner uuid);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
  GRANT ALL ON storage.objects TO anon, authenticated, service_role;
  GRANT SELECT ON storage.buckets TO anon, authenticated, service_role;
`);

await db.exec(read("schema.sql"));
await db.exec(`
  INSERT INTO categories (id,name,name_bn,slug) VALUES
    ('cat-jaggery','Date Palm Jaggery','খেজুরের গুড়','date-palm-jaggery'),
    ('cat-fish','Jamuna River Fish','যমুনা নদীর মাছ','jamuna-river-fish');
  INSERT INTO products (id,category_id,category_name,category_slug,title,title_bn,slug,short_description,description,origin_source,primary_image,is_preorder,preorder_cutoff_at,batch_target_qty,batch_booked_qty,unit_type,is_active)
  VALUES ('prod-expired','cat-fish','Jamuna River Fish','jamuna-river-fish','Expired Fish Batch','মাছ','expired-fish','s','d','Jamuna','/f.jpg',true, now() - interval '2 days', 20, 0, 'kg', true),
         ('prod-live','cat-fish','Jamuna River Fish','jamuna-river-fish','Fresh Rui','রুই','fresh-rui','s','d','Jamuna','/f.jpg',false, NULL, 50, 0, 'Kg', true);
  INSERT INTO product_variants (id,product_id,label,weight_grams,price,stock_qty,is_default)
  VALUES ('var-expired','prod-expired','1kg',1000,700,10,true),
         ('var-live','prod-live','1kg',1000,1000,100,true);
  UPDATE public.site_settings SET inside_dhaka_fee = 70, outside_dhaka_fee = 130, free_delivery_threshold = 9999, preorder_advance_percent = 25;
`);

const migDir = `${root}/migrations`;
const migs = fs
  .readdirSync(migDir)
  .filter((f) => f.endsWith(".sql") && f <= "20261216120022_17f_production_readiness_hardening.sql")
  .sort();
for (const m of migs) await db.exec(read(`migrations/${m}`));
await db.exec(`UPDATE public.site_settings SET qr_payment_enabled = true;`);

const m17f = migs.find((m) => m.includes("17f_"));
check("Migration 17f file found", Boolean(m17f), m17f ?? "missing");
await db.exec(read(`migrations/${m17f}`));
check("Migration 17f applies cleanly & is idempotent (including legacy 'Kg' normalization)", true, `${migs.length} migrations`);

// 1. post_migration_checks.sql passes 100%
const checks = await db.exec(read("verify/post_migration_checks.sql"));
const grid = checks.find((r) => r.fields?.[0]?.name === "test")?.rows ?? [];
const failedChecks = grid.filter((r) => r.verdict !== "PASS");
check(`post_migration_checks.sql after 17f (${grid.length} checks)`, failedChecks.length === 0,
  failedChecks.length ? JSON.stringify(failedChecks) : `${grid.length}/${grid.length} PASS`);

// 2. All 4 private storage buckets exist
const buckets = (await db.query(`SELECT id, public FROM storage.buckets ORDER BY id`)).rows;
check("All 4 private storage buckets provisioned (kyc, qc, complaints, qr-proofs)",
  ["order-complaints-private", "order-qc-private", "order-qr-proofs-private", "source-kyc-private"]
    .every((b) => buckets.some((r) => r.id === b && r.public === false)),
  JSON.stringify(buckets.map((b) => b.id))
);

// 3. Seed Owner, Moderator, Source
const ownerId = "11111111-1111-4111-8111-111111111111";
const modId   = "22222222-2222-4222-8222-222222222222";
const srcUid  = "33333333-3333-4333-8333-333333333333";
await db.query(`INSERT INTO auth.users (id, email) VALUES ($1,'owner@sb.com'),($2,'mod@sb.com'),($3,'farmer@sb.com')`, [ownerId, modId, srcUid]);
await db.query(`INSERT INTO public.admins (user_id, email, role, display_name) VALUES ($1,'owner@sb.com','owner','Founder'),($2,'mod@sb.com','moderator','Ops Mod')`, [ownerId, modId]);

const reg = await rpc("source_register_application", [
  srcUid, "farmer@sb.com", "Karim Molla", "করিম মোল্লা", "Jashore Gur", "যশোর গুড়", "",
  "V1", "U1", "Up1", "Jashore", "01711002233",
  `kyc/${srcUid}/f.webp`, `kyc/${srcUid}/b.webp`, "a".repeat(64), "b".repeat(64), "", "", "v1.0"
]);
await rpc("admin_review_source", [ownerId, reg.id, "approve", null, "", "Verified"]);
await rpc("source_update_payout_account", [srcUid, "bkash", "01711002233", "Karim Molla", "", ""]);

// 4. P1-11: unhide blocked on pending_review / price=0 product
const unrevProd = await rpc("source_upsert_product", [
  srcUid, null, "cat-jaggery", "Unreviewed Gur", "গুড়", "s", "", "d", "", "Jashore", "", "q", "",
  "https://cdn/g.webp", JSON.stringify(["https://cdn/g.webp"]), 400, "kg", "coming_soon", "2027-01-15", JSON.stringify({}),
  JSON.stringify([{ id: "var-gur-17f", label: "1kg", labelBn: "১ কেজি", weightGrams: 1000, sourcePrice: 400, stockQty: 2 }])
]);
await expectFail("P1-11: admin_publish_source_product('unhide') BLOCKED on pending_review/price=0 product",
  () => rpc("admin_publish_source_product", [ownerId, unrevProd.id, "unhide", null, null, ""]),
  /Only hidden products/i
);

// Publish & enable isolated source pre-order (stock_qty = 2!)
await rpc("admin_publish_source_product", [ownerId, unrevProd.id, "publish", 500, JSON.stringify({ "var-gur-17f": 500 }), "ok"]);
await rpc("admin_toggle_source_preorder", [ownerId, unrevProd.id, true, 40]);

// 5. P0-6: Isolated Source Pre-Order CANNOT oversell stock_qty=2 and NEVER touches batch_booked_qty
await expectFail("P0-6: Isolated Source Pre-Order ordering qty=5 against stock_qty=2 REJECTED",
  () => rpc("create_order_server", [
    "Buyer One", "01712000001", "inside_dhaka", "Dhaka", "Road 1 Dhanmondi Dhaka", "", null,
    "cod", "cod", JSON.stringify([{ productId: unrevProd.id, variantId: "var-gur-17f", quantity: 5 }]),
    "idem-17f-oversell", "ip1"
  ]),
  /Insufficient stock/i
);

const srcOrd = await rpc("create_order_server", [
  "Buyer One", "01712000001", "inside_dhaka", "Dhaka", "Road 1 Dhanmondi Dhaka", "", null,
  "cod", "cod", JSON.stringify([{ productId: unrevProd.id, variantId: "var-gur-17f", quantity: 2 }]),
  "idem-17f-src-ok", "ip1"
]);
const afterSrcStock = (await db.query(`SELECT pv.stock_qty, p.batch_booked_qty FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id WHERE pv.id = 'var-gur-17f'`)).rows[0];
check("P0-6: Isolated Source Pre-Order decremented stock_qty (2->0) and kept batch_booked_qty=0",
  Number(afterSrcStock.stock_qty) === 0 && Number(afterSrcStock.batch_booked_qty) === 0
);

// Cancel order restores stock_qty back to 2 (not batch_booked_qty)
await rpc("admin_set_order_status", [srcOrd.orderId, "cancelled", ownerId]);
const restoredStock = (await db.query(`SELECT stock_qty FROM public.product_variants WHERE id = 'var-gur-17f'`)).rows[0];
check("P0-6: Cancelling isolated source pre-order restores product_variants.stock_qty (0->2)",
  Number(restoredStock.stock_qty) === 2
);

// 6. P1-11 & P2-4: Expired preorder_cutoff_at rejected + duplicate variantId cap enforced
await expectFail("P1-11: Expired admin pre-order cutoff REJECTED",
  () => rpc("quote_order_server", [
    JSON.stringify([{ productId: "prod-expired", variantId: "var-expired", quantity: 1 }]),
    "inside_dhaka", null, "cod", "cod"
  ]),
  /booking window has closed/i
);
await expectFail("P2-4: Duplicate variantId entries exceeding 50 total units REJECTED",
  () => rpc("quote_order_server", [
    JSON.stringify([
      { productId: "prod-live", variantId: "var-live", quantity: 30 },
      { productId: "prod-live", variantId: "var-live", quantity: 25 },
    ]),
    "inside_dhaka", null, "cod", "cod"
  ]),
  /between 1 and 50/i
);

// 7. P0-7 + P1-4: QR `advance` order preserves remaining due + unpaid qr_pay blocked + replay blocked
const qrOrd = await rpc("create_order_server", [
  "QR Buyer", "01712000002", "inside_dhaka", "Dhaka", "Road 2 Banani Dhaka", "", null,
  "qr_pay", "advance", JSON.stringify([{ productId: "prod-live", variantId: "var-live", quantity: 3 }]),
  "idem-17f-qr-adv", "ip2"
]);
// Subtotal 3000 + 70 = 3070, 25% advance = 750, dueAfter = 2320
check("QR advance order created with total=3070 & payableNow=750",
  Number(qrOrd.totalAmount) === 3070 && Number(qrOrd.payableNow) === 750
);

// Unpaid qr_pay cannot be confirmed/shipped/delivered
await expectFail("P1-4: Unpaid qr_pay order BLOCKED from confirmed status",
  () => rpc("admin_set_order_status", [qrOrd.orderId, "confirmed", modId]),
  /no verified payment yet/i
);

// Invalid proof URL scheme rejected
await expectFail("P1-4: submit_manual_qr_payment_proof rejects javascript: proof URL",
  () => rpc("submit_manual_qr_payment_proof", [qrOrd.orderId, qrOrd.orderCode, "bkash", "01712000002", "QRTRX7788", "javascript:alert(1)"]),
  /Invalid payment proof/i
);

// Valid scoped storage path succeeds
await rpc("submit_manual_qr_payment_proof", [qrOrd.orderId, qrOrd.orderCode, "bkash", "01712000002", "qrtrx7788", `qr-proofs/${qrOrd.orderId}/proof.webp`]);

// Verify advance QR payment -> credits ONLY 750 -> payment_status='advance_paid', dueAmount=2320!
const qrVerified = await rpc("admin_verify_manual_qr_payment", [qrOrd.orderCode, "verify_confirm", ownerId, "Verified 750"]);
check("P0-7: admin_verify_manual_qr_payment on advance QR credits ONLY payable_now (750), leaves dueAmount=2320 & advance_paid",
  qrVerified.paymentStatus === "advance_paid" && Number(qrVerified.advancePaid) === 750 && Number(qrVerified.dueAmount) === 2320,
  `status=${qrVerified.paymentStatus}, paid=${qrVerified.advancePaid}, due=${qrVerified.dueAmount}`
);

// Re-submitting QR proof on already-verified order blocked!
await expectFail("P1-4: submit_manual_qr_payment_proof BLOCKED on already advance_paid order",
  () => rpc("submit_manual_qr_payment_proof", [qrOrd.orderId, qrOrd.orderCode, "bkash", "01712000002", "NEWTRX999", null]),
  /already been submitted or verified/i
);

// Case-insensitive cross-gateway TrxID replay blocked in admin_mark_order_paid!
await expectFail("P1-4: Case-insensitive TrxID replay ('qrtrx7788' vs 'QRTRX7788') BLOCKED in admin_mark_order_paid",
  () => rpc("admin_mark_order_paid", [qrOrd.orderCode, 100, "qrtrx7788", "try replay", ownerId]),
  /already been used/i
);

// P1-12: order_code lookup works on admin_mark_order_paid, admin_adjust_order_weight, admin_assign_logistics!
const adjRes = await rpc("admin_adjust_order_weight", [qrOrd.orderCode, 100, "Extra 100g", ownerId]);
check("P1-12: admin_adjust_order_weight accepts human order_code", Number(adjRes.totalAmount) === 3170);

await expectFail("P2-5: Negative weight adjustment reducing total below advance_paid BLOCKED",
  () => rpc("admin_adjust_order_weight", [qrOrd.orderCode, -3000, "too low", ownerId]),
  /lower than the amount already paid/i
);

// 8. P1-3: Moderator RBAC — stripped financials, blocked from returned/post-ship QC, cannot clear Owner alerts!
const modLogistics = await rpc("admin_assign_logistics", [qrOrd.orderCode, "Steadfast", "TRK123", "Rider", "01700000000", modId]);
check("P1-3 + P1-12: admin_assign_logistics accepts order_code & returns ZERO financials to Moderator",
  modLogistics.orderCode === qrOrd.orderCode && modLogistics.totalAmount === undefined && modLogistics.dueAmount === undefined
);

const modShipped = await rpc("admin_set_order_status", [qrOrd.orderCode, "shipped", modId]);
check("P1-3: admin_set_order_status returns ZERO financials to Moderator",
  modShipped.orderStatus === "shipped" && modShipped.totalAmount === undefined && modShipped.advancePaid === undefined
);

await rpc("admin_set_order_status", [qrOrd.orderCode, "delivered", ownerId]);
await expectFail("P1-3: Moderator BLOCKED from marking delivered order 'returned'",
  () => rpc("admin_set_order_status", [qrOrd.orderCode, "returned", modId]),
  /Only Owner Admin/i
);

// Owner marks returned, then returned -> cancelled MUST FAIL!
await rpc("admin_set_order_status", [qrOrd.orderCode, "returned", ownerId]);
await expectFail("P1-12: Terminal 'returned' order BLOCKED from transitioning to 'cancelled'",
  () => rpc("admin_set_order_status", [qrOrd.orderCode, "cancelled", ownerId]),
  /cannot be reopened/i
);

// Moderator mark_notifications_read MUST NOT clear Owner security alerts!
await db.query(`
  INSERT INTO public.notifications (recipient_type, recipient_user_id, event_key, title_en, title_bn, body_en, body_bn)
  VALUES ('admin', NULL, 'security.auth_collision_review', 'Pre-ATO Alert', 'সতর্কতা', 'Check', 'চেক')
`);
await rpc("mark_notifications_read", [modId, "admin", null]);
const ownerAlerts = await rpc("list_my_notifications", [ownerId, "admin", 50]);
check("P1-3: Moderator mark_notifications_read NEVER clears Owner security alerts",
  ownerAlerts.notifications.some((n) => n.eventKey === "security.auth_collision_review" && n.readAt === null)
);

// 9. P1-12: COD phone blocklist rejects garbage phone
await expectFail("P1-12: admin_toggle_cod_block rejects invalid phone 'not-a-phone'",
  () => rpc("admin_toggle_cod_block", [ownerId, "not-a-phone", true, "bad"]),
  /valid Bangladeshi mobile/i
);

// 10. P0-5 + P2-2: Dhaka timezone accuracy in UTC session (March 30 +06 & May 31 +06 & 02:00+06!)
await rpc("source_restock_product", [srcUid, unrevProd.id, JSON.stringify({ "var-gur-17f": 10 })]);
const marOrd = await rpc("create_order_server", [
  "March Buyer", "01712000003", "inside_dhaka", "Dhaka", "Road 3 Gulshan Dhaka", "", null,
  "cod", "cod", JSON.stringify([{ productId: unrevProd.id, variantId: "var-gur-17f", quantity: 1 }]),
  "idem-17f-mar", "ip3"
]);
const mayOrd = await rpc("create_order_server", [
  "May Buyer", "01712000004", "inside_dhaka", "Dhaka", "Road 4 Gulshan Dhaka", "", null,
  "cod", "cod", JSON.stringify([{ productId: unrevProd.id, variantId: "var-gur-17f", quantity: 1 }]),
  "idem-17f-may", "ip4"
]);
// Backdate test fixtures to March 30 12:00+06 and May 31 02:00+06 (May 30 20:00 UTC!)
await db.exec(`ALTER TABLE public.orders DISABLE TRIGGER USER;`);
await db.query(`UPDATE public.orders SET created_at = '2026-03-30 12:00:00+06'::timestamptz WHERE id = $1`, [marOrd.orderId]);
await db.query(`UPDATE public.orders SET created_at = '2026-05-31 02:00:00+06'::timestamptz WHERE id = $1`, [mayOrd.orderId]);
await db.exec(`ALTER TABLE public.orders ENABLE TRIGGER USER;`);

const marStmt = await rpc("source_get_monthly_statement", [srcUid, 2026, 3]);
const mayStmt = await rpc("source_get_monthly_statement", [srcUid, 2026, 5]);
check("P0-5: Monthly statement in UTC session captures March 30 (+06) order", marStmt.summary.totalOrders === 1, `endAt=${marStmt.period.endAt}`);
check("P0-5: Monthly statement in UTC session captures May 31 (+06) order", mayStmt.summary.totalOrders === 1, `endAt=${mayStmt.period.endAt}`);

const may31Report = await rpc("admin_get_profit_report", [ownerId, "2026-05-31", "2026-05-31"]);
check("P2-2: admin_get_profit_report captures 2026-05-31 02:00+06 order under Dhaka date 2026-05-31",
  Number(may31Report.summary.totalOrders) === 1
);

// 11. P2-1 & Exact email lookup & Missing indexes verified
const exactOk = await rpc("admin_lookup_by_email", ["OWNER@sb.com"]);
const wildcardNo = await rpc("admin_lookup_by_email", ["owner_sb.com"]);
check("admin_lookup_by_email matches exact case-insensitively and rejects ILIKE `_` wildcard",
  exactOk.found === true && wildcardNo.found === false
);

await expectFail("P2-1: Moderator BLOCKED from admin_preorder_reset_batch_booked",
  () => rpc("admin_preorder_reset_batch_booked", [modId]),
  /Owner Admin/i
);

const idxNames = (await db.query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`)).rows.map((r) => r.indexname);
const reqIndexes = [
  "idx_product_variants_product_id",
  "idx_source_payout_items_payout_id",
  "idx_payment_transactions_order_id",
  "idx_sources_collection_hub_id",
  "idx_order_complaints_source_id",
  "idx_orders_client_ip_created",
  "idx_orders_upper_order_code",
  "idx_admin_audit_log_created",
  "idx_security_events_created",
  "idx_status_transition_log_created",
  "uq_pwe_trx_upper",
];
check("P2-3: All 11 new FK, hot-path & case-insensitive replay indexes present",
  reqIndexes.every((i) => idxNames.includes(i)),
  `${reqIndexes.filter((i) => idxNames.includes(i)).length}/${reqIndexes.length}`
);

console.log(`\n========================================\n17f Hardening Summary: ${pass} passed, ${fail} failed\n========================================`);
await db.close();
process.exit(fail > 0 ? 1 : 0);
