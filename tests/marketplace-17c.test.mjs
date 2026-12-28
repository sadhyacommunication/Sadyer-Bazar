/**
 * tests/marketplace-17c.test.mjs
 *
 * Proving test suite for Migration 17c (S7 Money Integrity: combined complaint_window +
 * payout_hold_hours eligibility rule, COD cash-collected gate, Owner-only payout holds
 * admin_place_payout_hold / admin_release_payout_hold, Pre-ATO auth_collision_flag
 * freeze, FOR UPDATE double-payout guard, UNIQUE(channel, transaction_ref) replay guard,
 * QC reject voiding, and cross-source isolation).
 * Runs 100% locally in memory using @electric-sql/pglite.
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
    ('cat-ghee-dairy','Pure Ghee & Bogura Doi','গাওয়া ঘি ও বগুড়ার দই','ghee-and-dairy'),
    ('cat-eggs','Deshi Chicken Eggs','দেশি মুরগির ডিম','farm-fresh-eggs');
  UPDATE site_settings SET inside_dhaka_fee=70, outside_dhaka_fee=130, free_delivery_threshold=9999;
`);

const migFiles = fs
  .readdirSync(`${root}/migrations`)
  .filter((f) => f.endsWith(".sql") && f <= "20261208130019_17c_source_payouts_and_holds.sql")
  .sort();
for (const file of migFiles) {
  await db.exec(read(`migrations/${file}`));
}
check("Migrations 01-17c apply cleanly", true, `${migFiles.length} files`);

const mig17c = migFiles.find((f) => f.includes("17c_"));
await db.exec(read(`migrations/${mig17c}`));
check("Migration 17c is idempotent on re-run", true, mig17c);

async function as(role, sql, params = [], sub = null) {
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
    check(name, false, "EXPECTED FAILURE BUT SUCCEEDED");
  } catch (e) {
    const ok = !match || match.test(e.message);
    check(name, ok, e.message);
  }
}

// 1. post_migration_checks.sql must still pass 100% after 17c
const checksOut = await db.exec(read("verify/post_migration_checks.sql"));
const checkRows = checksOut.find((r) => r.fields?.some((f) => f.name === "verdict"))?.rows ?? [];
const fails = checkRows.filter((r) => r.verdict !== "PASS");
check("post_migration_checks.sql after 17c: 100% PASS", checkRows.length >= 74 && fails.length === 0, `${checkRows.length} checks, ${fails.length} fails`);
for (const f of fails) console.log("   FAIL:", f.test, "->", f.outcome);

// 2. Seed Owner, Moderator, Source A (Ghee = 48h window) & Source B (Eggs = 6h window)
const ownerUid = "11111111-1111-4111-8111-111111111111";
const modUid   = "22222222-2222-4222-8222-222222222222";
const srcAUid  = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const srcBUid  = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

await db.query(`INSERT INTO auth.users (id, email) VALUES ($1,'owner@sb.com'),($2,'mod@sb.com'),($3,'a@sb.com'),($4,'b@sb.com')`, [ownerUid, modUid, srcAUid, srcBUid]);
await db.query(`INSERT INTO public.admins (user_id, email, role) VALUES ($1,'owner@sb.com','owner'),($2,'mod@sb.com','moderator')`, [ownerUid, modUid]);

const regA = (await as("service_role", `SELECT public.source_register_application($1,'a@sb.com','Ghee Producer','','Ghee Farm','','','V1','U1','Up1','Bogura','01711100001','kyc/a/f.webp','kyc/a/b.webp',$2,$3,'','','v1.0') AS r`, [srcAUid, "1".repeat(64), "2".repeat(64)])).rows[0].r;
const regB = (await as("service_role", `SELECT public.source_register_application($1,'b@sb.com','Eggs Producer','','Eggs Farm','','','V2','U2','Up2','Pabna','01711100002','kyc/b/f.webp','kyc/b/b.webp',$2,$3,'','','v1.0') AS r`, [srcBUid, "3".repeat(64), "4".repeat(64)])).rows[0].r;

await as("service_role", `SELECT public.admin_review_source($1,$2::uuid,'approve',NULL,'','ok')`, [ownerUid, regA.id]);
await as("service_role", `SELECT public.admin_review_source($1,$2::uuid,'approve',NULL,'','ok')`, [ownerUid, regB.id]);

await as("service_role", `SELECT public.source_update_payout_account($1,'bkash','01711100001','Ghee Producer','','')`, [srcAUid]);
await as("service_role", `SELECT public.source_update_payout_account($1,'bkash','01711100002','Eggs Producer','','')`, [srcBUid]);

// S1/S7: Direct table access denied for anon & approved authenticated source
await expectFail("S7: anon DENIED SELECT on source_payouts", () => as("anon", `SELECT * FROM public.source_payouts`), /permission denied/i);
await expectFail("S7: approved source DENIED SELECT on source_payout_items", () => as("authenticated", `SELECT * FROM public.source_payout_items`, [], srcAUid), /permission denied/i);
await expectFail("S7: approved source DENIED INSERT on source_payouts", () => as("authenticated", `INSERT INTO public.source_payouts (source_id,total_amount,channel,account_number,transaction_ref,actor_id) VALUES ($1,1,'bkash','017','X',$2)`, [regA.id, srcAUid], srcAUid), /permission denied/i);

// Upload & publish Ghee (48h complaint window) & Eggs (6h complaint window); global payout_hold_hours = 24h
const pGhee = (await as("service_role", `
  SELECT public.source_upsert_product($1,NULL,'cat-ghee-dairy','Pure Ghee','খাঁটি ঘি','s','','d','','','','','','https://cdn/g.webp','[]'::jsonb,1000,'jar','ready_now',NULL,'{}'::jsonb,'[{"label":"1kg","weightGrams":1000,"sourcePrice":1000,"stockQty":10}]'::jsonb) AS r`, [srcAUid])).rows[0].r;
const vGhee = (await db.query(`SELECT id FROM public.product_variants WHERE product_id = $1`, [pGhee.id])).rows[0].id;
await as("service_role", `SELECT public.admin_publish_source_product($1,$2,'publish',1400,NULL,'ok')`, [ownerUid, pGhee.id]);

const pEggs = (await as("service_role", `
  SELECT public.source_upsert_product($1,NULL,'cat-eggs','Deshi Eggs','দেশি ডিম','s','','d','','','','','','https://cdn/e.webp','[]'::jsonb,200,'dozen','ready_now',NULL,'{}'::jsonb,'[{"label":"12 Pcs","weightGrams":700,"sourcePrice":200,"stockQty":10}]'::jsonb) AS r`, [srcBUid])).rows[0].r;
const vEggs = (await db.query(`SELECT id FROM public.product_variants WHERE product_id = $1`, [pEggs.id])).rows[0].id;
await as("service_role", `SELECT public.admin_publish_source_product($1,$2,'publish',280,NULL,'ok')`, [ownerUid, pEggs.id]);

// Place combined COD order
const ord = (await as("service_role", `
  SELECT public.create_order_server('Nabila Islam','01713477781','inside_dhaka','Dhaka','House 5 Banani Dhaka','',NULL,'cod','cod',$1::jsonb,'idem-17c-1','ip1') AS r`,
  [JSON.stringify([
    { productId: pGhee.id, variantId: vGhee, quantity: 1 },
    { productId: pEggs.id, variantId: vEggs, quantity: 2 },
  ])]
)).rows[0].r;

const spiInit = (await db.query(`SELECT spi.*, oi.product_id FROM public.source_payout_items spi JOIN public.order_items oi ON oi.id = spi.order_item_id WHERE spi.order_id = $1`, [ord.orderId])).rows;
const spiGhee = spiInit.find((r) => r.product_id === pGhee.id);
const spiEggs = spiInit.find((r) => r.product_id === pEggs.id);
check("Trigger auto-creates source_payout_items in pending_delivery with exact source amounts",
  spiGhee?.status === "pending_delivery" && Number(spiGhee.amount) === 1000
  && spiEggs?.status === "pending_delivery" && Number(spiEggs.amount) === 400
);

// Deliver & collect both items WITHOUT collecting COD cash yet
await as("service_role", `SELECT public.admin_set_order_status($1,'confirmed',$2)`, [ord.orderId, ownerUid]);
await as("service_role", `SELECT public.admin_update_item_collection($1,'collected',$2,1000,'ok',NULL)`, [spiGhee.order_item_id, ownerUid]);
await as("service_role", `SELECT public.admin_update_item_collection($1,'collected',$2,1400,'ok',NULL)`, [spiEggs.order_item_id, ownerUid]);
await as("service_role", `SELECT public.admin_set_order_status($1,'shipped',$2)`, [ord.orderId, ownerUid]);
await as("service_role", `SELECT public.admin_set_order_status($1,'delivered',$2)`, [ord.orderId, ownerUid]);

const beforeCod = (await db.query(`SELECT status FROM public.source_payout_items WHERE id = $1`, [spiGhee.id])).rows[0].status;
check("Uncollected COD remains pending_delivery even after delivery", beforeCod === "pending_delivery");

await expectFail(
  "S7: Uncollected COD cannot be paid out",
  () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXEARLY01','try')`, [ownerUid, regA.id, spiGhee.id]),
  /COD cash has not been marked collected/i
);

// Mark COD cash collected -> Ghee gets 48h window (max(48h,24h)), Eggs gets 24h window (max(6h,24h))!
await as("service_role", `SELECT public.admin_mark_cod_collected($1,$2,'Rider deposited cash')`, [ord.orderId, ownerUid]);
const winRows = (await db.query(`
  SELECT spi.id, spi.status,
         round(extract(epoch FROM (spi.eligible_at - o.delivered_at)) / 3600.0) AS wait_hours
  FROM public.source_payout_items spi
  JOIN public.orders o ON o.id = spi.order_id
  WHERE spi.order_id = $1`, [ord.orderId])).rows;
const winGhee = winRows.find((r) => r.id === spiGhee.id);
const winEggs = winRows.find((r) => r.id === spiEggs.id);
check("Combined GREATEST(complaint_window, payout_hold_hours): Ghee=48h, Eggs=24h",
  winGhee?.status === "in_complaint_window" && Number(winGhee.wait_hours) === 48
  && winEggs?.status === "in_complaint_window" && Number(winEggs.wait_hours) === 24,
  `ghee=${winGhee?.wait_hours}h, eggs=${winEggs?.wait_hours}h`
);

// Payout blocked before eligible_at elapses
await expectFail(
  "S7: Payout rejected while still inside complaint/payout hold window",
  () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXWAIT01','too early')`, [ownerUid, regA.id, spiGhee.id]),
  /hold window/i
);

// Fast-forward both timestamps in DB to simulate 49h elapsed
await db.query(`UPDATE public.source_payout_items SET eligible_at = now() - interval '1 hour', complaint_deadline_at = now() - interval '1 hour', payout_hold_until = now() - interval '1 hour' WHERE order_id = $1`, [ord.orderId]);

// S8: Moderator blocked on ALL payout & hold RPCs
await expectFail("S8: Moderator blocked on admin_list_payout_ledger", () => as("service_role", `SELECT public.admin_list_payout_ledger($1,NULL,NULL)`, [modUid]), /Owner Admin privileges required/i);
await expectFail("S8: Moderator blocked on admin_place_payout_hold", () => as("service_role", `SELECT public.admin_place_payout_hold($1,$2::uuid,'hold test')`, [modUid, spiEggs.id]), /Only Owner Admin/i);
await expectFail("S8: Moderator blocked on admin_create_source_payout", () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXMOD01','no')`, [modUid, regA.id, spiGhee.id]), /Only Owner Admin/i);

// Owner places explicit dispute_hold on Eggs -> blocks payout even though eligible_at elapsed
await as("service_role", `SELECT public.admin_place_payout_hold($1,$2::uuid,'Checking broken egg report')`, [ownerUid, spiEggs.id]);
await expectFail(
  "Owner dispute_hold blocks payout even after eligible_at elapsed",
  () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXHOLD01','blocked')`, [ownerUid, regB.id, spiEggs.id]),
  /dispute hold/i
);

// Owner releases dispute_hold -> re-evaluates to ready_for_payout
const relRes = (await as("service_role", `SELECT public.admin_release_payout_hold($1,$2::uuid,'Resolved in farmer favor') AS r`, [ownerUid, spiEggs.id])).rows[0].r;
// Ensure eligible_at remained elapsed after re-sync (re-apply elapsed delivered/cod timestamps for realistic check)
await db.query(`UPDATE public.orders SET delivered_at = now() - interval '50 hours', cod_collected_at = now() - interval '50 hours' WHERE id = $1`, [ord.orderId]);
const relRes2 = (await db.query(`SELECT status FROM public.source_payout_items WHERE id = $1`, [spiEggs.id])).rows[0].status;
check("Owner admin_release_payout_hold restores ready_for_payout eligibility", relRes.status !== "dispute_hold" && relRes2 === "ready_for_payout", `status=${relRes2}`);

// Pre-ATO auth_collision_flag freezes payouts for Source A
await db.query(`UPDATE public.sources SET auth_collision_flag = true WHERE id = $1`, [regA.id]);
await expectFail(
  "Pre-ATO auth_collision_flag freezes payouts until Owner clears flag",
  () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXCOL01','frozen')`, [ownerUid, regA.id, spiGhee.id]),
  /frozen.*Pre-ATO/i
);
await as("service_role", `SELECT public.admin_review_source($1,$2::uuid,'clear_collision_flag',NULL,'','Verified by phone')`, [ownerUid, regA.id]);

// Settle Source A payout cleanly
const paidA = (await as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRX99887766','Weekly batch') AS r`, [ownerUid, regA.id, spiGhee.id])).rows[0].r;
check("Owner settles Source A payout with TrxID & amount=1000", Number(paidA.totalAmount) === 1000 && paidA.transactionRef === "TRX99887766");

// Double-payout on same order_item_id MUST fail
await expectFail(
  "S7: Double-payout on same order_item_id REJECTED",
  () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXNEW99999','dup')`, [ownerUid, regA.id, spiGhee.id]),
  /already been paid out/i
);

// Replay of SAME (channel, transaction_ref) on Source B (even lowercase) MUST fail!
await expectFail(
  "S7: UNIQUE(channel, transaction_ref) blocks TrxID replay across sources",
  () => as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','trx99887766','replay')`, [ownerUid, regB.id, spiEggs.id]),
  /already been used/i
);

// Fresh TrxID for Source B succeeds
const paidB = (await as("service_role", `SELECT public.admin_create_source_payout($1,$2::uuid,ARRAY[$3::uuid],'bkash','TRXB2222222','Weekly batch B') AS r`, [ownerUid, regB.id, spiEggs.id])).rows[0].r;
check("Source B payout settles cleanly with unique TrxID (amount=400)", Number(paidB.totalAmount) === 400);

// QC Rejected order item automatically voids its source_payout_item
const ord2 = (await as("service_role", `
  SELECT public.create_order_server('Kamal Hossain','01713477782','inside_dhaka','Dhaka','Road 11 Uttara Dhaka','',NULL,'cod','cod',$1::jsonb,'idem-17c-2','ip2') AS r`,
  [JSON.stringify([{ productId: pEggs.id, variantId: vEggs, quantity: 1 }])]
)).rows[0].r;
const spi2 = (await db.query(`SELECT id, order_item_id FROM public.source_payout_items WHERE order_id = $1`, [ord2.orderId])).rows[0];
await as("service_role", `SELECT public.admin_update_item_collection($1,'qc_rejected',$2,NULL,'Cracked eggs at pickup',NULL)`, [spi2.order_item_id, ownerUid]);
const spi2Status = (await db.query(`SELECT status FROM public.source_payout_items WHERE id = $1`, [spi2.id])).rows[0].status;
check("QC rejection automatically voids source_payout_items row (৳0 payable)", spi2Status === "voided");

// Cross-source earnings isolation + zero PII + zero retail price
const earnA = (await as("service_role", `SELECT public.source_get_earnings_summary($1) AS r`, [srcAUid])).rows[0].r;
const earnAStr = JSON.stringify(earnA);
check("source_get_earnings_summary isolates Source A, shows totalPaid=1000, ZERO customer PII, ZERO retail price",
  Number(earnA.kpis.totalPaid) === 1000
  && earnA.payouts.length === 1
  && earnA.payouts[0].transactionRef === "TRX99887766"
  && !earnAStr.includes("TRXB2222222")
  && !earnAStr.includes("Nabila")
  && !earnAStr.includes("Banani")
  && !earnAStr.includes("1400")
);

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
