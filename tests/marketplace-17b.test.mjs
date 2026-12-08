/**
 * tests/marketplace-17b.test.mjs
 *
 * Proving test suite for Migration 17b (Multi-source price snapshots, 12-char CSPRNG
 * Order IDs, extended 10-status lifecycle, COD cash-collected gate, COD blocklist,
 * coming_soon blocking, S2 order_items column lock, and live rollback drill).
 * Runs 100% locally in memory using @electric-sql/pglite.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = fileURLToPath(new URL("../supabase", import.meta.url));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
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
    ('cat-river-fish','Jamuna River Fish','যমুনা নদীর মাছ','jamuna-river-fish'),
    ('cat-ghee-dairy','Pure Ghee & Bogura Doi','গাওয়া ঘি ও বগুড়ার দই','ghee-and-dairy'),
    ('cat-eggs','Deshi Chicken Eggs','দেশি মুরগির ডিম','farm-fresh-eggs');
  INSERT INTO products (id,category_id,title,title_bn,slug,short_description,description,primary_image,is_preorder,batch_target_qty,batch_booked_qty,cutting_options)
   VALUES ('p-fish','cat-river-fish','Rui','রুই','rui','s','d','/i.png',false,50,0,'["Whole","Curry Cut"]');
  INSERT INTO product_variants (id,product_id,label,price,stock_qty) VALUES ('v-fish-1','p-fish','1kg',500,20);
  UPDATE site_settings SET inside_dhaka_fee=70, outside_dhaka_fee=130, free_delivery_threshold=5000;
`);

const migFiles = fs
  .readdirSync(`${root}/migrations`)
  .filter((f) => f.endsWith(".sql") && f <= "20261208130018_17b_orders_snapshots_and_collection.sql")
  .sort();
for (const file of migFiles) {
  await db.exec(read(`migrations/${file}`));
}
await db.exec(`UPDATE site_settings SET qr_payment_enabled=true;`);
check("Migrations 01-17b apply cleanly", true, `${migFiles.length} files`);

const mig17b = migFiles.find((f) => f.includes("17b_"));
await db.exec(read(`migrations/${mig17b}`));
check("Migration 17b is idempotent on re-run", true, mig17b);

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

// 1. Shipped post_migration_checks.sql must pass 100%
const checksOut = await db.exec(read("verify/post_migration_checks.sql"));
const checkRows = checksOut.find((r) => r.fields?.some((f) => f.name === "verdict"))?.rows ?? [];
const fails = checkRows.filter((r) => r.verdict !== "PASS");
check("post_migration_checks.sql after 17b: 100% PASS", checkRows.length >= 74 && fails.length === 0, `${checkRows.length} checks, ${fails.length} fails`);
for (const f of fails) console.log("   FAIL:", f.test, "->", f.outcome);

// 2. Seed Owner Admin, Moderator, Source A (Ghee), Source B (Eggs)
const ownerUid = "11111111-1111-4111-8111-111111111111";
const modUid   = "22222222-2222-4222-8222-222222222222";
const srcAUid  = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const srcBUid  = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

await db.query(`INSERT INTO auth.users (id, email) VALUES ($1,'owner@sb.com'),($2,'mod@sb.com'),($3,'a@sb.com'),($4,'b@sb.com')`, [ownerUid, modUid, srcAUid, srcBUid]);
await db.query(`INSERT INTO public.admins (user_id, email, role) VALUES ($1,'owner@sb.com','owner'),($2,'mod@sb.com','moderator')`, [ownerUid, modUid]);

const regA = (await as("service_role", `SELECT public.source_register_application($1,'a@sb.com','Karim Ghee','','Karim Dairy','','','Shibganj','Shibganj','Shibganj','Bogura','01711000001','kyc/a/f.webp','kyc/a/b.webp',$2,$3,'','','v1.0') AS r`, [srcAUid, "a".repeat(64), "b".repeat(64)])).rows[0].r;
const regB = (await as("service_role", `SELECT public.source_register_application($1,'b@sb.com','Rahima Eggs','','Rahima Farm','','','Bera','Bera','Bera','Pabna','01711000002','kyc/b/f.webp','kyc/b/b.webp',$2,$3,'','','v1.0') AS r`, [srcBUid, "c".repeat(64), "d".repeat(64)])).rows[0].r;

await as("service_role", `SELECT public.admin_review_source($1,$2::uuid,'approve',NULL,'','ok')`, [ownerUid, regA.id]);
await as("service_role", `SELECT public.admin_review_source($1,$2::uuid,'approve',NULL,'','ok')`, [ownerUid, regB.id]);

// Upload & publish Source A Ghee (sourcePrice 1200 -> sellingPrice 1600) & Source B Eggs (sourcePrice 180 -> sellingPrice 240)
const prodGhee = (await as("service_role", `
  SELECT public.source_upsert_product(
    $1, NULL, 'cat-ghee-dairy', 'Pabna Pure Ghee', 'খাঁটি ঘি', 'Pure', '', 'Desc', '', '', '', '', '',
    'https://cdn.example/ghee.webp', '[]'::jsonb, 1200, 'jar', 'ready_now', NULL, '{}'::jsonb,
    '[{"label":"1kg Jar","weightGrams":1000,"sourcePrice":1200,"stockQty":10}]'::jsonb
  ) AS r`, [srcAUid])).rows[0].r;
const gheeVarId = (await db.query(`SELECT id FROM public.product_variants WHERE product_id = $1`, [prodGhee.id])).rows[0].id;
await as("service_role", `SELECT public.admin_publish_source_product($1,$2,'publish',1600,NULL,'ok')`, [ownerUid, prodGhee.id]);

const prodEggs = (await as("service_role", `
  SELECT public.source_upsert_product(
    $1, NULL, 'cat-eggs', 'Deshi Farm Eggs', 'দেশি ডিম', 'Fresh', '', 'Desc', '', '', '', '', '',
    'https://cdn.example/eggs.webp', '[]'::jsonb, 180, 'dozen', 'ready_now', NULL, '{}'::jsonb,
    '[{"label":"12 Pcs","weightGrams":700,"sourcePrice":180,"stockQty":25}]'::jsonb
  ) AS r`, [srcBUid])).rows[0].r;
const eggsVarId = (await db.query(`SELECT id FROM public.product_variants WHERE product_id = $1`, [prodEggs.id])).rows[0].id;
await as("service_role", `SELECT public.admin_publish_source_product($1,$2,'publish',240,NULL,'ok')`, [ownerUid, prodEggs.id]);

// Also upload & publish a Coming Soon product (must be blocked when coming_soon_order_mode = 'disabled')
const prodSoon = (await as("service_role", `
  SELECT public.source_upsert_product(
    $1, NULL, 'cat-date-palm-jaggery', 'Winter Patali Gur', 'পাটালি গুড়', 'Soon', '', 'Desc', '', '', '', '', '',
    'https://cdn.example/gur.webp', '[]'::jsonb, 400, 'kg', 'coming_soon', '2026-12-25'::date, '{}'::jsonb,
    '[{"label":"1kg","weightGrams":1000,"sourcePrice":400,"stockQty":15}]'::jsonb
  ) AS r`, [srcAUid])).rows[0].r;
const soonVarId = (await db.query(`SELECT id FROM public.product_variants WHERE product_id = $1`, [prodSoon.id])).rows[0].id;
await as("service_role", `SELECT public.admin_publish_source_product($1,$2,'publish',580,NULL,'ok')`, [ownerUid, prodSoon.id]);

// 3. Test quote_order_server strips private _source* keys & blocks coming_soon
const quoteOut = (await as("service_role", `
  SELECT public.quote_order_server($1::jsonb, 'inside_dhaka', NULL, 'cod', 'cod') AS r`,
  [JSON.stringify([
    { productId: prodGhee.id, variantId: gheeVarId, quantity: 2 },
    { productId: prodEggs.id, variantId: eggsVarId, quantity: 1 },
    { productId: "p-fish", variantId: "v-fish-1", quantity: 1 },
  ])]
)).rows[0].r;
const quoteStr = JSON.stringify(quoteOut);
check("S2: quote_order_server exposes ZERO sourcePrice/_internalItems", !quoteStr.includes("sourceUnitPrice") && !quoteStr.includes("_internalItems") && Number(quoteOut.subtotal) === 1600 * 2 + 240 + 500, `subtotal=${quoteOut.subtotal}`);

await expectFail(
  "coming_soon product blocked when coming_soon_order_mode = disabled",
  () => as("service_role", `SELECT public.quote_order_server($1::jsonb, 'inside_dhaka', NULL, 'cod', 'cod')`,
    [JSON.stringify([{ productId: prodSoon.id, variantId: soonVarId, quantity: 1 }])]),
  /coming soon/i
);

// 4. Create multi-source + admin-own single cart order
const orderRes = (await as("service_role", `
  SELECT public.create_order_server(
    'Tanvir Ahmed', '01713477780', 'inside_dhaka', 'Dhaka', 'House 12 Road 5 Dhanmondi', '',
    NULL, 'cod', 'cod', $1::jsonb, 'idem-multi-src-1', 'iphash-1'
  ) AS r`,
  [JSON.stringify([
    { productId: prodGhee.id, variantId: gheeVarId, quantity: 2 },
    { productId: prodEggs.id, variantId: eggsVarId, quantity: 1 },
    { productId: "p-fish", variantId: "v-fish-1", quantity: 1 },
  ])]
)).rows[0].r;

check("New Order ID is 12-char CSPRNG format (60 bits)", /^SB-\d{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/.test(orderRes.orderCode), orderRes.orderCode);
check("Public orders.items JSONB contains ZERO sourcePrice", !JSON.stringify(orderRes.items).includes("sourceUnitPrice"));

// Verify frozen order_items snapshots
const oiRows = (await db.query(`SELECT id, product_id, owner_type, source_id, source_unit_price, source_line_total, unit_price, collection_status FROM public.order_items WHERE order_id = $1`, [orderRes.orderId])).rows;
const oiGhee = oiRows.find((r) => r.product_id === prodGhee.id);
const oiEggs = oiRows.find((r) => r.product_id === prodEggs.id);
const oiFish = oiRows.find((r) => r.product_id === "p-fish");
check("Multi-source cart snapshots frozen source_unit_price & collection_status",
  oiGhee?.owner_type === "source" && Number(oiGhee.source_unit_price) === 1200 && Number(oiGhee.source_line_total) === 2400 && oiGhee.collection_status === "pending_collection"
  && oiEggs?.owner_type === "source" && Number(oiEggs.source_unit_price) === 180 && oiEggs.collection_status === "pending_collection"
  && oiFish?.owner_type === "admin" && Number(oiFish.source_unit_price) === 0 && oiFish.collection_status === "not_applicable",
  `ghee=1200x2, eggs=180x1, fish=admin`
);

// Mutate Source A's catalog price AFTER ordering -> historical order snapshot MUST remain frozen at 1200!
await db.query(`UPDATE public.product_variants SET source_price = 1450 WHERE id = $1`, [gheeVarId]);
const afterPriceEdit = (await db.query(`SELECT source_unit_price, source_line_total FROM public.order_items WHERE id = $1`, [oiGhee.id])).rows[0];
check("Order-time source_unit_price snapshot is IMMUTABLE after later price edits", Number(afterPriceEdit.source_unit_price) === 1200 && Number(afterPriceEdit.source_line_total) === 2400);

// Verify safe zero-PII source_list_my_orders & S2 column-level order_items lock
const srcAOrders = (await as("service_role", `SELECT public.source_list_my_orders($1) AS r`, [srcAUid])).rows[0].r;
const srcAOrdersStr = JSON.stringify(srcAOrders);
check("source_list_my_orders returns ONLY Source A items, ZERO customer PII, ZERO retail price",
  srcAOrders.orders.length === 1
  && Number(srcAOrders.orders[0].sourceLineTotal) === 2400
  && !srcAOrdersStr.includes("Tanvir")
  && !srcAOrdersStr.includes("01713477780")
  && !srcAOrdersStr.includes("Dhanmondi")
  && !srcAOrdersStr.includes("1600")
);

await expectFail(
  "S2: authenticated cannot SELECT source_unit_price from order_items (42501)",
  () => as("authenticated", `SELECT source_unit_price FROM public.order_items`, [], ownerUid),
  /permission denied/i
);

// Verify in-app notification sent to Source A contains ZERO customer PII & ZERO retail price
const srcANotifs = (await as("service_role", `SELECT public.list_my_notifications($1, 'source', 10) AS r`, [srcAUid])).rows[0].r;
const newOrderNotif = srcANotifs.notifications.find((n) => n.eventKey === "order.source_new_order");
check("Source received zero-PII, zero-retail-price in-app order notification",
  Boolean(newOrderNotif)
  && !JSON.stringify(newOrderNotif).includes("Tanvir")
  && !JSON.stringify(newOrderNotif).includes("1600")
  && JSON.stringify(newOrderNotif).includes("2400")
);

// 5. Legacy 5-char & 10-char + new 12-char order tracking compatibility
await db.query(`
  INSERT INTO public.orders (id, order_code, customer_name, customer_phone, delivery_zone, customer_district, customer_address, subtotal, delivery_charge, total_amount, due_amount, payment_method, payment_plan, payment_status, order_status, items)
  VALUES
    ('ord-leg5',  'SB-2610-8K4M2',      'Old Five', '01711111111', 'inside_dhaka', 'Dhaka', 'Road 1 Dhaka', 500, 70, 570, 570, 'cod', 'cod', 'pending', 'confirmed', '[]'::jsonb),
    ('ord-leg10', 'SB-2611-23456789AB', 'Old Ten',  '01722222222', 'inside_dhaka', 'Dhaka', 'Road 2 Dhaka', 500, 70, 570, 570, 'cod', 'cod', 'pending', 'confirmed', '[]'::jsonb)
`);
const t5  = (await as("service_role", `SELECT public.track_order_server('SB-2610-8K4M2','1111') AS r`)).rows[0].r;
const t10 = (await as("service_role", `SELECT public.track_order_server('SB-2611-23456789AB','2222') AS r`)).rows[0].r;
const t12 = (await as("service_role", `SELECT public.track_order_server($1,'7780') AS r`, [orderRes.orderCode])).rows[0].r;
check("track_order_server supports legacy 5-char, 10-char AND new 12-char order codes", Boolean(t5?.orderCode) && Boolean(t10?.orderCode) && t12?.orderCode === orderRes.orderCode);

// 6. COD blocked phones enforcement
await db.query(`INSERT INTO public.cod_blocked_phones (phone_normalized, reason, failed_delivery_count) VALUES ('01999999999', 'Repeat COD refusal', 3)`);
await expectFail(
  "COD blocked phone rejected on COD checkout",
  () => as("service_role", `SELECT public.create_order_server('Bad Buyer','01999999999','inside_dhaka','Dhaka','Road 99 Mirpur Dhaka','',NULL,'cod','cod',$1::jsonb,'idem-blk-1','ip2')`,
    [JSON.stringify([{ productId: "p-fish", variantId: "v-fish-1", quantity: 1 }])]),
  /Cash on Delivery is unavailable/i
);
const qrOk = (await as("service_role", `SELECT public.create_order_server('Prepaid Buyer','01999999999','inside_dhaka','Dhaka','Road 99 Mirpur Dhaka','',NULL,'qr_pay','full',$1::jsonb,'idem-blk-2','ip2') AS r`,
  [JSON.stringify([{ productId: "p-fish", variantId: "v-fish-1", quantity: 1 }])])).rows[0].r;
check("COD blocked phone still permitted to place prepaid (qr_pay) order", Boolean(qrOk?.orderCode));

// 7. Extended status transitions + item collection + COD cash-collected gate
await as("service_role", `SELECT public.admin_set_order_status($1,'confirmed',$2)`, [orderRes.orderId, ownerUid]);
await as("service_role", `SELECT public.admin_set_order_status($1,'awaiting_collection',$2)`, [orderRes.orderId, ownerUid]);
await as("service_role", `SELECT public.admin_update_item_collection($1,'collected',$2,2000,'Good batch',NULL)`, [oiGhee.id, ownerUid]);
await as("service_role", `SELECT public.admin_update_item_collection($1,'source_failed',$2,NULL,'Farmer out of eggs',NULL)`, [oiEggs.id, ownerUid]);

const srcBStrikes = (await db.query(`SELECT failed_fulfillment_count FROM public.sources WHERE id = $1`, [regB.id])).rows[0].failed_fulfillment_count;
check("Marking item source_failed increments source failed_fulfillment_count", Number(srcBStrikes) === 1);

await as("service_role", `SELECT public.admin_set_order_status($1,'collected',$2)`, [orderRes.orderId, ownerUid]);
await as("service_role", `SELECT public.admin_set_order_status($1,'shipped',$2)`, [orderRes.orderId, ownerUid]);
const delivRes = (await as("service_role", `SELECT public.admin_set_order_status($1,'delivered',$2) AS r`, [orderRes.orderId, ownerUid])).rows[0].r;
check("Transition to delivered stamps delivered_at automatically", Boolean(delivRes.deliveredAt));

await expectFail(
  "Moderator cannot call admin_mark_cod_collected (Owner-only)",
  () => as("service_role", `SELECT public.admin_mark_cod_collected($1,$2,'test')`, [orderRes.orderId, modUid]),
  /Owner Admin privileges required/i
);
const codRes = (await as("service_role", `SELECT public.admin_mark_cod_collected($1,$2,'Cash received from rider') AS r`, [orderRes.orderId, ownerUid])).rows[0].r;
check("Owner admin_mark_cod_collected stamps cod_collected_at & settles payment_status=paid", Boolean(codRes.codCollectedAt) && codRes.paymentStatus === "paid");

// 8. REHEARSED LIVE ROLLBACK DRILL (docs/rollback/orders_status_check_rollback.sql)
await db.query(`
  INSERT INTO public.orders (id, order_code, customer_name, customer_phone, delivery_zone, customer_district, customer_address, subtotal, delivery_charge, total_amount, due_amount, payment_method, payment_plan, payment_status, order_status, items)
  VALUES
    ('ord-rb-1', 'SB-2612-ROLLBACK0001', 'RB One',   '01710000001', 'inside_dhaka', 'Dhaka', 'Road 1 Dhaka', 500, 70, 570, 570, 'cod', 'cod', 'pending', 'awaiting_collection', '[]'::jsonb),
    ('ord-rb-2', 'SB-2612-ROLLBACK0002', 'RB Two',   '01710000002', 'inside_dhaka', 'Dhaka', 'Road 2 Dhaka', 500, 70, 570, 570, 'cod', 'cod', 'pending', 'collected',           '[]'::jsonb),
    ('ord-rb-3', 'SB-2612-ROLLBACK0003', 'RB Three', '01710000003', 'inside_dhaka', 'Dhaka', 'Road 3 Dhaka', 500, 70, 570, 570, 'cod', 'cod', 'pending', 'delivery_failed',     '[]'::jsonb),
    ('ord-rb-4', 'SB-2612-ROLLBACK0004', 'RB Four',  '01710000004', 'inside_dhaka', 'Dhaka', 'Road 4 Dhaka', 500, 70, 570, 570, 'cod', 'cod', 'pending', 'returned',            '[]'::jsonb)
`);

const rollbackSql = fs.readFileSync(`${repoRoot}/docs/rollback/orders_status_check_rollback.sql`, "utf8");
await db.exec(rollbackSql);

const archivedCnt = Number((await db.query(`SELECT count(*) AS c FROM public.orders_status_rollback_archive`)).rows[0].c);
const remainingExt = Number((await db.query(`SELECT count(*) AS c FROM public.orders WHERE order_status NOT IN ('pending','confirmed','processing','shipped','delivered','cancelled')`)).rows[0].c);
const remapped = (await db.query(`SELECT id, order_status FROM public.orders WHERE id IN ('ord-rb-1','ord-rb-2','ord-rb-3','ord-rb-4') ORDER BY id`)).rows;
check("ROLLBACK DRILL: docs/rollback/orders_status_check_rollback.sql archives & remaps all 4 extended statuses cleanly",
  archivedCnt === 4
  && remainingExt === 0
  && remapped[0].order_status === "processing"
  && remapped[1].order_status === "processing"
  && remapped[2].order_status === "cancelled"
  && remapped[3].order_status === "cancelled",
  `archived=${archivedCnt}, remaining_extended=${remainingExt}`
);

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
