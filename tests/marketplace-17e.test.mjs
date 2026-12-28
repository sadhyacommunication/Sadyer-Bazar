/**
 * tests/marketplace-17e.test.mjs
 *
 * Proving test suite for Migration 17e (Phase 3 — Expansion & Scale).
 * Runs 100% locally in memory using @electric-sql/pglite (zero production contact).
 *
 * Proves:
 *   1. Migrations 01-17e apply cleanly & Migration 17e is idempotent on re-run.
 *   2. ALL shipped post_migration_checks.sql attack tests PASS after 17e.
 *   3. Direct table RLS lockdown on collection_hubs, courier_consignments,
 *      payout_disbursement_jobs for anon, approved Source, and Moderator.
 *   4. Isolated Source Pre-Orders (§2.8):
 *      - Coming-soon source product blocked from checkout when source_preorder_enabled=false.
 *      - Owner toggles source_preorder_enabled=true (advance=30%), is_preorder stays false.
 *      - admin_preorder_sync_product_dates NEVER overwrites source product harvest dates.
 *      - Checkout succeeds with hasPreorder=true & 30% advance calculation.
 *      - anon can read source_preorder_enabled while source_price remains 42501 denied.
 *   5. public_source_trust_stats view exposes avg_rating, review_count, verified_deliveries
 *      to anon with zero private PII, and hides suspended sources.
 *   6. source_get_monthly_statement returns accurate monthly KPIs, items & payouts with
 *      ZERO customer PII and ZERO retail selling price.
 *   7. Regional Collection Hubs & Source Self-Delivery:
 *      - Moderator blocked on hub upsert & source logistics assignment, allowed hub list.
 *      - source_mark_self_dispatched blocked until Owner enables self_delivery_enabled,
 *        then succeeds & notifies Admin.
 *   8. Courier Consignments & Payout Disbursement Jobs:
 *      - Moderator can record/list consignments with codAmount masked (S8!), Owner sees codAmount.
 *      - Moderator blocked on disbursement jobs; Owner records & lists jobs cleanly.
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

async function asRole(role, sql, params = [], sub = null) {
  await db.exec("BEGIN");
  try {
    await db.exec(`SET LOCAL ROLE ${role}`);
    if (sub) {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role, sub }),
      ]);
    }
    const r = await db.query(sql, params);
    await db.exec("COMMIT");
    return r;
  } catch (e) {
    await db.exec("ROLLBACK");
    throw e;
  }
}

async function expectFail(name, fn, match) {
  try {
    await fn();
    check(name, false, "UNEXPECTED SUCCESS");
  } catch (e) {
    const ok = !match || match.test(e.message);
    check(name, ok, e.message);
  }
}

// 1. Setup PGlite environment + ALL migrations 01-17e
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
    ('cat-ghee','Ghee & Dairy','ঘি ও দুগ্ধজাত','ghee-and-dairy'),
    ('cat-jaggery','Date Palm Jaggery','খেজুরের গুড়','date-palm-jaggery'),
    ('cat-fish','Jamuna River Fish','যমুনা নদীর মাছ','jamuna-river-fish');
  INSERT INTO products (id,category_id,category_name,category_slug,title,title_bn,slug,short_description,description,origin_source,primary_image,is_preorder,expected_delivery_date,unit_type,is_active)
  VALUES ('prod-admin-pre','cat-fish','Jamuna River Fish','jamuna-river-fish','Admin Batch Fish','রুই','admin-batch-fish','Fresh fish','Batch fish','Jamuna','/f.jpg',true,'Old Admin Date','kg',true);
  INSERT INTO product_variants (id,product_id,label,weight_grams,price,stock_qty,is_default)
  VALUES ('var-admin-pre','prod-admin-pre','1kg',1000,700,25,true);
  UPDATE public.site_settings SET inside_dhaka_fee = 70, outside_dhaka_fee = 130, free_delivery_threshold = 9999, preorder_advance_percent = 25;
`);

const migDir = `${root}/migrations`;
const migs = fs
  .readdirSync(migDir)
  .filter((f) => f.endsWith(".sql") && f <= "20261209120021_17e_phase3_expansion_scale.sql")
  .sort();
for (const m of migs) await db.exec(read(`migrations/${m}`));
await db.exec(`UPDATE public.site_settings SET qr_payment_enabled = true;`);

const m17e = migs.find((m) => m.includes("17e_"));
check("Migration 17e file found", Boolean(m17e), m17e ?? "missing");
await db.exec(read(`migrations/${m17e}`));
check("Migration 17e applies cleanly & is idempotent on re-run", true, `${migs.length} migrations`);

// 2. post_migration_checks.sql MUST pass 100% after 17e
const checks = await db.exec(read("verify/post_migration_checks.sql"));
const grid = checks.find((r) => r.fields?.[0]?.name === "test")?.rows ?? [];
const failedChecks = grid.filter((r) => r.verdict !== "PASS");
check(`post_migration_checks.sql after 17e (${grid.length} checks)`, failedChecks.length === 0,
  failedChecks.length ? JSON.stringify(failedChecks) : `${grid.length}/${grid.length} PASS`);

// 3. Seed Owner, Moderator, Approved Source, Pending Source
const ownerId = "11111111-1111-4111-8111-111111111111";
const modId   = "22222222-2222-4222-8222-222222222222";
const srcUid  = "33333333-3333-4333-8333-333333333333";
const pendUid = "44444444-4444-4444-8444-444444444444";

await db.query(
  `INSERT INTO auth.users (id, email) VALUES ($1,'owner@sb.com'),($2,'mod@sb.com'),($3,'farmer@sb.com'),($4,'pending@sb.com')`,
  [ownerId, modId, srcUid, pendUid]
);
await db.query(
  `INSERT INTO public.admins (user_id, email, role, display_name) VALUES ($1,'owner@sb.com','owner','Founder'),($2,'mod@sb.com','moderator','Ops Mod')`,
  [ownerId, modId]
);

const reg = await rpc("source_register_application", [
  srcUid, "farmer@sb.com", "Karim Molla", "করিম মোল্লা", "Jashore Gur Farm", "যশোর গুড় খামার", "",
  "Chaugachha", "Narayanpur", "Chaugachha", "Jashore", "01711002233",
  `kyc/${srcUid}/f.webp`, `kyc/${srcUid}/b.webp`, "a".repeat(64), "b".repeat(64), "Pure palm jaggery", "", "v1.0"
]);
await rpc("admin_review_source", [ownerId, reg.id, "approve", null, "", "Verified"]);
await rpc("source_update_payout_account", [srcUid, "bkash", "01711002233", "Karim Molla", "", ""]);

await rpc("source_register_application", [
  pendUid, "pending@sb.com", "Pending Farmer", "", "New Farm", "", "",
  "V1", "U1", "Up1", "Bogura", "01799002233",
  `kyc/${pendUid}/f.webp`, `kyc/${pendUid}/b.webp`, "c".repeat(64), "d".repeat(64), "", "", "v1.0"
]);

// 4. Direct table lockdown on ALL new Phase 3 tables
for (const tbl of ["collection_hubs", "courier_consignments", "payout_disbursement_jobs"]) {
  await expectFail(`S1: anon DENIED SELECT on ${tbl}`, () => asRole("anon", `SELECT * FROM public.${tbl}`), /permission denied/i);
  await expectFail(`S1: approved Source DENIED SELECT on ${tbl}`, () => asRole("authenticated", `SELECT * FROM public.${tbl}`, [], srcUid), /permission denied/i);
  await expectFail(`S8: Moderator DENIED direct SELECT on ${tbl}`, () => asRole("authenticated", `SELECT * FROM public.${tbl}`, [], modId), /permission denied/i);
}

// 5. Isolated Source Pre-Orders (§2.8)
const gurProd = await rpc("source_upsert_product", [
  srcUid, null, "cat-jaggery", "Winter Patali Gur", "শীতের পাটালি গুড়",
  "Fresh harvest patali", "", "Handmade palm jaggery", "", "Jashore", "", "No sugar added", "",
  "https://cdn.example/gur.webp", JSON.stringify(["https://cdn.example/gur.webp"]),
  400, "kg", "coming_soon", "2027-01-15", JSON.stringify({}),
  JSON.stringify([{ id: "var-gur-1", label: "1kg", labelBn: "১ কেজি", weightGrams: 1000, sourcePrice: 400, stockQty: 20 }])
]);
await rpc("admin_publish_source_product", [ownerId, gurProd.id, "publish", 550, JSON.stringify({ "var-gur-1": 550 }), "Published coming soon"]);

// Coming soon blocked when source_preorder_enabled = false
await expectFail(
  "Coming-soon source item blocked from checkout while source_preorder_enabled=false",
  () => rpc("quote_order_server", [
    JSON.stringify([{ productId: gurProd.id, variantId: "var-gur-1", quantity: 2 }]),
    "inside_dhaka", null, "qr_pay", "advance"
  ]),
  /coming soon/i
);

// Moderator cannot toggle source pre-orders
await expectFail(
  "S8: Moderator blocked from admin_toggle_source_preorder",
  () => rpc("admin_toggle_source_preorder", [modId, gurProd.id, true, 30]),
  /Owner Admin/i
);

// Owner enables isolated source pre-order with 30% advance
const toggleRes = await rpc("admin_toggle_source_preorder", [ownerId, gurProd.id, true, 30]);
check("Owner enables isolated source pre-order (30% advance)", toggleRes.sourcePreorderEnabled === true && toggleRes.sourcePreorderAdvancePercent === 30);

// Verify products.is_preorder stays FALSE & anon can read source_preorder_enabled (while source_price stays denied)
const anonProd = (await asRole("anon", `SELECT id, is_preorder, source_preorder_enabled, source_preorder_advance_percent FROM public.products WHERE id = $1`, [gurProd.id])).rows[0];
check("Source product keeps is_preorder=false & anon reads source_preorder_enabled",
  anonProd?.is_preorder === false && anonProd?.source_preorder_enabled === true && Number(anonProd?.source_preorder_advance_percent) === 30
);
await expectFail("S2: anon still DENIED products.source_price after 17e column grants", () => asRole("anon", `SELECT source_price FROM public.products`), /permission denied/i);

// Admin global Pre-Orders CMS sync MUST NOT touch source product harvest dates!
await rpc("admin_preorder_sync_product_dates", [ownerId, "2026-12-25T18:00:00Z", "Next Friday (Admin Batch)", "আগামী শুক্রবার"]);
const afterSync = (await db.query(`SELECT id, expected_delivery_date, available_from_date::text FROM public.products WHERE id IN ('prod-admin-pre', $1)`, [gurProd.id])).rows;
const adminRow = afterSync.find((r) => r.id === "prod-admin-pre");
const srcRow = afterSync.find((r) => r.id === gurProd.id);
check("§2.8 Isolation: Admin Pre-Order sync updates admin product ONLY, source harvest date untouched",
  adminRow?.expected_delivery_date === "Next Friday (Admin Batch)" && srcRow?.available_from_date === "2027-01-15" && !srcRow?.expected_delivery_date
);

// Quote & place advance pre-order on isolated source coming-soon product (subtotal 1100, 30% = 330)
const quote = await rpc("quote_order_server", [
  JSON.stringify([{ productId: gurProd.id, variantId: "var-gur-1", quantity: 2 }]),
  "inside_dhaka", null, "qr_pay", "advance"
]);
check("Isolated Source Pre-Order quote sets hasPreorder=true & computes 30% advance (330 BDT)",
  quote.hasPreorder === true && Number(quote.subtotal) === 1100 && Number(quote.payableNow) === 330,
  `payableNow=${quote.payableNow}`
);

const ord = await rpc("create_order_server", [
  "Tariq Hasan", "01715556677", "inside_dhaka", "Dhaka", "Road 12 Dhanmondi Dhaka", "", null,
  "cod", "cod", JSON.stringify([{ productId: gurProd.id, variantId: "var-gur-1", quantity: 2 }]),
  "idem-17e-1", "ip-17e"
]);
check("Isolated Source Pre-Order creates order cleanly", Boolean(ord.orderId && ord.orderCode));

const oiRow = (await db.query(`SELECT id FROM public.order_items WHERE order_id = $1`, [ord.orderId])).rows[0];

// 6. Regional Collection Hubs & Source Self-Delivery
await expectFail("S8: Moderator blocked on admin_upsert_collection_hub", () => rpc("admin_upsert_collection_hub", [modId, null, "Jashore Hub", "", "Jashore", "Sadar", "Station Rd", "Rafiq", "01700001111", true]), /Owner Admin/i);

const hub = await rpc("admin_upsert_collection_hub", [ownerId, null, "Jashore Central Hub", "যশোর সেন্ট্রাল হাব", "Jashore", "Sadar", "Station Road, Jashore", "Rafiqul Islam", "01700001111", true]);
check("Owner creates Regional Collection Hub", Boolean(hub.id) && hub.district === "Jashore");

const modHubs = await rpc("admin_list_collection_hubs", [modId]);
check("Moderator can view Collection Hubs directory", modHubs.hubs.length === 1);

// Self-delivery blocked until Owner enables it
await expectFail(
  "Source self-delivery blocked before Owner enables self_delivery_enabled",
  () => rpc("source_mark_self_dispatched", [srcUid, oiRow.id, "Sent by local van"]),
  /not enabled/i
);

await expectFail("S8: Moderator blocked on admin_assign_source_logistics", () => rpc("admin_assign_source_logistics", [modId, reg.id, hub.id, true]), /Owner Admin/i);

const assignRes = await rpc("admin_assign_source_logistics", [ownerId, reg.id, hub.id, true]);
check("Owner assigns Collection Hub + enables Source Self-Delivery",
  assignRes.collectionHubId === hub.id && assignRes.selfDeliveryEnabled === true
);

const srcStatus = await rpc("source_get_my_status", [srcUid]);
check("source_get_my_status exposes assigned Collection Hub & selfDeliveryEnabled",
  srcStatus.selfDeliveryEnabled === true && srcStatus.collectionHub?.name === "Jashore Central Hub"
);

const dispatchRes = await rpc("source_mark_self_dispatched", [srcUid, oiRow.id, "Handed to Steadfast Jashore dropoff #SD99"]);
check("Approved self-delivery source marks item dispatched",
  dispatchRes.dispatchMode === "source_self_delivery" && dispatchRes.sourceDispatchNote.includes("SD99")
);

const srcOrders = await rpc("source_list_my_orders", [srcUid]);
const srcOrdersStr = JSON.stringify(srcOrders);
const srcOrder0 = srcOrders.orders[0] ?? {};
const srcOrderKeys = Object.keys(srcOrder0);
const srcOrderVals = Object.values(srcOrder0);
check("source_list_my_orders shows dispatchMode with ZERO customer PII & ZERO selling price",
  srcOrder0.dispatchMode === "source_self_delivery" &&
  !srcOrdersStr.includes("Tariq Hasan") &&
  !srcOrdersStr.includes("01715556677") &&
  !srcOrderKeys.some((k) => /^(customer|unitPrice|lineTotal|selling)/i.test(k)) &&
  !srcOrderVals.some((v) => Number(v) === 550 || Number(v) === 1100)
);

// 7. Courier Partner Consignments (S8: Moderator can dispatch, COD masked!)
const modCons = await rpc("admin_record_courier_consignment", [
  modId, ord.orderId, "steadfast", "SF-9001", "TRK-SF-9001", "created", JSON.stringify({ mock: true })
]);
check("Moderator creates courier consignment & codAmount is NULL (S8 zero-financials)",
  modCons.provider === "steadfast" && modCons.trackingCode === "TRK-SF-9001" && modCons.codAmount === null
);

const ownerConsList = await rpc("admin_list_courier_consignments", [ownerId, 20]);
const modConsList = await rpc("admin_list_courier_consignments", [modId, 20]);
check("Owner sees codAmount on consignments while Moderator sees null",
  Number(ownerConsList.consignments[0]?.codAmount) === 1170 && modConsList.consignments[0]?.codAmount === null
);

const ordSynced = (await db.query(`SELECT courier_name, tracking_reference FROM public.orders WHERE id = $1`, [ord.orderId])).rows[0];
check("Consignment syncs orders.courier_name & tracking_reference",
  ordSynced?.courier_name === "Steadfast Courier" && ordSynced?.tracking_reference === "TRK-SF-9001"
);

// 8. Complete delivery + verified review -> Test public_source_trust_stats + Monthly Statement + Payout Disbursement Job
await rpc("admin_set_order_status", [ord.orderId, "confirmed", ownerId]);
await rpc("admin_update_item_collection", [oiRow.id, "collected", modId, 2000, "Fresh patali verified", null]);
await rpc("admin_set_order_status", [ord.orderId, "shipped", modId]);
await rpc("admin_set_order_status", [ord.orderId, "delivered", ownerId]);
await rpc("admin_mark_cod_collected", [ord.orderId, ownerId, "COD received"]);

// Insert two verified customer reviews on the source's product
await db.query(`
  INSERT INTO public.product_reviews (id, product_id, order_code, customer_name, customer_district, rating, comment, is_verified_purchase)
  VALUES ('rev-1', $1, $2, 'Tariq H.', 'Dhaka', 5, 'Amazing pure jaggery!', true),
         ('rev-2', $1, 'SB-202612-DEMO12', 'Sadia R.', 'Dhaka', 4, 'Very aromatic', true)
`, [gurProd.id, ord.orderCode]);

const trustRow = (await asRole("anon", `SELECT * FROM public.public_source_trust_stats WHERE source_id = $1::uuid`, [reg.id])).rows[0];
check("public_source_trust_stats readable by anon with exact avg_rating=4.50, review_count=2, verified_deliveries=1",
  Number(trustRow?.avg_rating) === 4.5 && Number(trustRow?.review_count) === 2 && Number(trustRow?.verified_deliveries) === 1,
  JSON.stringify(trustRow)
);
const trustCols = Object.keys(trustRow ?? {});
check("public_source_trust_stats exposes ZERO private PII columns",
  trustCols.every((c) => ["source_id", "slug", "avg_rating", "review_count", "verified_deliveries"].includes(c))
);

// Fast-forward eligibility & create payout + disbursement job
const spi = (await db.query(`SELECT id FROM public.source_payout_items WHERE order_item_id = $1`, [oiRow.id])).rows[0];
await db.query(`UPDATE public.source_payout_items SET eligible_at = now() - interval '1 hour' WHERE id = $1`, [spi.id]);
const payout = await rpc("admin_create_source_payout", [ownerId, reg.id, [spi.id], "bkash", "BKASH17E99", "Monthly settlement"]);

await expectFail("S8: Moderator blocked on admin_record_disbursement_job", () => rpc("admin_record_disbursement_job", [modId, payout.payoutId, "bkash_b2c", "submitted", "B2C-1", ""]), /Owner Admin/i);
await expectFail("S8: Moderator blocked on admin_list_disbursement_jobs", () => rpc("admin_list_disbursement_jobs", [modId, 20]), /Owner Admin/i);

const job = await rpc("admin_record_disbursement_job", [ownerId, payout.payoutId, "manual", "succeeded", "BKASH17E99", ""]);
const jobsList = await rpc("admin_list_disbursement_jobs", [ownerId, 20]);
check("Owner records & lists payout disbursement job",
  job.status === "succeeded" && jobsList.jobs.length === 1 && Number(jobsList.jobs[0].amount) === 800
);

// 9. Source Monthly Statement (Dhaka month, ZERO customer PII, ZERO retail price!)
await expectFail("Pending source blocked from source_get_monthly_statement", () => rpc("source_get_monthly_statement", [pendUid, null, null]), /approved or suspended/i);

const stmt = await rpc("source_get_monthly_statement", [srcUid, null, null]);
const stmtStr = JSON.stringify(stmt);
check("source_get_monthly_statement returns accurate summary (1 order, 2 units, 800 earned, 800 paid)",
  stmt.summary.totalOrders === 1 &&
  stmt.summary.totalUnits === 2 &&
  Number(stmt.summary.totalEarned) === 800 &&
  Number(stmt.summary.totalPaidInMonth) === 800 &&
  stmt.payouts.length === 1 &&
  stmt.items.length === 1
);
const stmtItemKeys = Object.keys(stmt.items[0] ?? {});
const stmtItemValues = Object.values(stmt.items[0] ?? {});
check("source_get_monthly_statement contains ZERO customer PII & ZERO retail selling price",
  !stmtStr.includes("Tariq Hasan") &&
  !stmtStr.includes("01715556677") &&
  !stmtStr.includes("Dhanmondi") &&
  !stmtItemKeys.some((k) => /^(customer|phone|address|selling|unitPrice|lineTotal)/i.test(k)) &&
  !stmtItemValues.some((v) => Number(v) === 550 || Number(v) === 1100)
);

// Suspending source hides it from public_source_trust_stats while preserving historical statement access
await rpc("admin_review_source", [ownerId, reg.id, "suspend", null, "Audit check", ""]);
const trustAfterSuspend = (await asRole("anon", `SELECT * FROM public.public_source_trust_stats WHERE source_id = $1::uuid`, [reg.id])).rows;
const stmtAfterSuspend = await rpc("source_get_monthly_statement", [srcUid, null, null]);
check("Suspended source hidden from public_source_trust_stats yet still retains historical statement access",
  trustAfterSuspend.length === 0 && Number(stmtAfterSuspend.summary.totalPaidInMonth) === 800
);

console.log(`\n========================================\n17e Phase 3 Summary: ${pass} passed, ${fail} failed\n========================================`);
await db.close();
process.exit(fail > 0 ? 1 : 0);
