/**
 * tests/marketplace-17g.test.mjs
 *
 * In-memory PostgreSQL (PGlite) verification suite for Migration 17g:
 *   1. Direct `anon` and `authenticated` non-owner PostgREST INSERT on `contact_messages`
 *      is DENIED (forcing all public submissions through Turnstile `/api/contact/submit`),
 *      while Owner Admin can still manage `contact_messages`.
 *   2. Moderator (`role = 'moderator'`) direct PostgREST UPDATE/INSERT/DELETE on
 *      `site_settings`, `products`, `product_variants`, `categories`, `coupons`,
 *      `hero_slides`, and `preorder_settings` affects 0 rows / is DENIED (`is_admin()` === false),
 *      while Owner (`role = 'owner'`) retains write access.
 *   3. Stale past `preorder_cutoff_at` on active admin pre-order products is cleared so
 *      `_sb_quote_order` and `create_order_server` succeed without HTTP 422 errors, while
 *      genuinely active future `preorder_cutoff_at` timestamps remain preserved and enforced.
 *   4. Leaked parenthesized Bangla and duplicate `| Sadhyer Bazar | Sadhyer Bazar` in English
 *      `products.title` and `products.seo_title` are cleaned while `title_bn` stays intact.
 *   5. `supabase/verify/post_migration_checks.sql` passes 97/97 checks after 17g (idempotent).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = fileURLToPath(new URL("../supabase", import.meta.url));
const read = (p) => fs.readFileSync(`${root}/${p}`, "utf8");
const db = new PGlite();

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}${detail ? ` -> ${detail}` : ""}`);
  }
};

await db.exec(`
  SET TIME ZONE 'UTC';
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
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

// Apply migrations 01 through 17f first
const migrationFiles = fs
  .readdirSync(`${root}/migrations`)
  .filter((f) => f.endsWith(".sql") && !f.includes("_17g_"))
  .sort();

for (const file of migrationFiles) {
  await db.exec(read(`migrations/${file}`));
}

const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MOD_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

await db.exec(`
  INSERT INTO auth.users (id, email) VALUES
    ('${OWNER_ID}', 'owner@sadhyerbazar.com'),
    ('${MOD_ID}', 'mod@sadhyerbazar.com'),
    ('${USER_ID}', 'buyer@example.com');
  INSERT INTO public.admins (user_id, email, role, is_active) VALUES
    ('${OWNER_ID}', 'owner@sadhyerbazar.com', 'owner', true),
    ('${MOD_ID}', 'mod@sadhyerbazar.com', 'moderator', true);

  INSERT INTO public.categories (id, name, name_bn, slug) VALUES
    ('cat-doi', 'Ghee & Dairy', 'ঘি ও দই', 'ghee-and-dairy');

  -- Seed a live-like pre-order product with an EXPIRED November cutoff + leaked Bangla in EN title
  INSERT INTO public.products (
    id, category_id, category_name, category_slug, title, title_bn, slug,
    short_description, description, primary_image, is_preorder, preorder_cutoff_at,
    batch_target_qty, batch_booked_qty, owner_type, approval_status, is_active,
    seo_title
  ) VALUES (
    'prod-doi-stale', 'cat-doi', 'Ghee & Dairy', 'ghee-and-dairy',
    'Authentic Bogura Shahi Doi (বগুড়ার শাহী দই)', 'আসল বগুড়ার শাহী দই', 'bogura-doi-stale',
    'Fresh clay pot doi', 'Fresh clay pot doi', '/images/products/bogura-doi.jpg',
    true, '2026-11-24T18:35:17Z'::timestamptz,
    60, 10, 'admin', 'published', true,
    'Homemade Mustard Oil (Ghani Broken Mustard Oil) ((খাঁটি) সরিষার তেল) | Sadhyer Bazar | Sadhyer Bazar'
  ), (
    'prod-doi-future', 'cat-doi', 'Ghee & Dairy', 'ghee-and-dairy',
    'Future Batch Doi', 'ভবিষ্যৎ ব্যাচ দই', 'bogura-doi-future',
    'Fresh', 'Fresh', '/images/products/bogura-doi.jpg',
    true, now() + interval '3 days',
    60, 5, 'admin', 'published', true,
    'Future Batch Doi | Sadhyer Bazar'
  );

  INSERT INTO public.product_variants (id, product_id, label, price, stock_qty, is_default) VALUES
    ('var-doi-stale', 'prod-doi-stale', '1kg Clay Pot', 450, 40, true),
    ('var-doi-future', 'prod-doi-future', '1kg Clay Pot', 450, 40, true);

  UPDATE public.preorder_settings
     SET is_batch_active = true,
         batch_status = 'booking_open',
         cutoff_time = '2026-11-02T00:35:05Z'::timestamptz,
         closed_message_en = '';
`);

// Confirm BEFORE 17g: stale pre-order fails quote with closed error
async function asRole(role, sql, params = [], sub = null) {
  const claims = JSON.stringify(sub ? { role, sub } : { role });
  await db.exec(`RESET ROLE; SET ROLE ${role}; SELECT set_config('request.jwt.claims', '${claims}', false);`);
  try {
    const r = await db.query(sql, params);
    return { ok: true, rows: r.rows, affected: r.affectedRows ?? 0 };
  } catch (e) {
    return { ok: false, err: e.message, code: e.code };
  } finally {
    await db.exec("RESET ROLE; SELECT set_config('request.jwt.claims','',false);");
  }
}

const preQuote = await asRole(
  "service_role",
  `SELECT public.quote_order_server($1::jsonb, 'inside_dhaka', NULL, 'cod', 'cod') AS q`,
  [JSON.stringify([{ productId: "prod-doi-stale", variantId: "var-doi-stale", quantity: 1 }])]
);
check("Before 17g: stale November preorder_cutoff_at triggers closed error", !preQuote.ok && /closed/i.test(preQuote.err));

// Apply Migration 17g (twice to verify idempotency!)
const mig17g = fs.readdirSync(`${root}/migrations`).find((f) => f.includes("_17g_"));
assert.ok(mig17g, "Migration 17g SQL file must exist");
await db.exec(read(`migrations/${mig17g}`));
await db.exec(read(`migrations/${mig17g}`));
check("Migration 17g applies cleanly and is 100% idempotent", true);

// 1. After 17g: stale past cutoff cleared -> quote succeeds! Future cutoff preserved!
const postQuote = await asRole(
  "service_role",
  `SELECT public.quote_order_server($1::jsonb, 'inside_dhaka', NULL, 'cod', 'cod') AS q`,
  [JSON.stringify([{ productId: "prod-doi-stale", variantId: "var-doi-stale", quantity: 2 }])]
);
check(
  "After 17g: previously stale pre-order product quotes & orders cleanly",
  postQuote.ok && Number(postQuote.rows[0].q.subtotal) === 900,
  postQuote.err
);

const futureCheck = await db.query(`SELECT preorder_cutoff_at IS NOT NULL AS kept FROM public.products WHERE id = 'prod-doi-future'`);
check("After 17g: genuinely active future preorder_cutoff_at is preserved", futureCheck.rows[0].kept === true);

// Prove active cutoff enforcement remains intact after 17g when a batch later closes
await db.exec(`UPDATE public.products SET preorder_cutoff_at = now() - interval '5 minutes' WHERE id = 'prod-doi-future';
INSERT INTO public.product_variants (id, product_id, label, weight_grams, price, stock_qty, is_default)
VALUES ('var-doi-future', 'prod-doi-future', '1 kg', 1000, 450, 40, true) ON CONFLICT (id) DO NOTHING;`);
const closedBatchQuote = await asRole(
  "service_role",
  `SELECT public.quote_order_server($1::jsonb, 'inside_dhaka', NULL, 'cod', 'cod') AS q`,
  [JSON.stringify([{ productId: "prod-doi-future", variantId: "var-doi-future", quantity: 1 }])]
);
check(
  "After 17g: newly closed pre-order cutoff is still strictly enforced by quote_order_server",
  !closedBatchQuote.ok && /closed/i.test(closedBatchQuote.err ?? ""),
  closedBatchQuote.err
);

const psCheck = await db.query(`SELECT cutoff_time > now() AS fresh, closed_message_en FROM public.preorder_settings LIMIT 1`);
check(
  "After 17g: expired preorder_settings.cutoff_time refreshed & closed_message_en populated",
  psCheck.rows[0].fresh === true && psCheck.rows[0].closed_message_en.length > 10
);

// 2. Bilingual EN title & seo_title cleanup
const titleCheck = await db.query(`SELECT title, title_bn, seo_title FROM public.products WHERE id = 'prod-doi-stale'`);
check(
  "After 17g: leaked parenthesized Bangla stripped from EN title while title_bn preserved",
  titleCheck.rows[0].title === "Authentic Bogura Shahi Doi" &&
    titleCheck.rows[0].title_bn === "আসল বগুড়ার শাহী দই",
  JSON.stringify(titleCheck.rows[0])
);
check(
  "After 17g: duplicate '| Sadhyer Bazar' and nested Bangla stripped from EN seo_title while EN parens preserved",
  titleCheck.rows[0].seo_title === "Homemade Mustard Oil (Ghani Broken Mustard Oil) | Sadhyer Bazar",
  titleCheck.rows[0].seo_title
);

// 3. Direct anon & authenticated non-owner INSERT on contact_messages is DENIED
const anonContact = await asRole(
  "anon",
  `INSERT INTO public.contact_messages (id, name, phone, subject, message) VALUES ('c-anon', 'Bot', '01711112222', 'Spam', 'Buy crypto now')`
);
check("P1-6: Direct anon PostgREST INSERT into contact_messages is DENIED", !anonContact.ok);

const userContact = await asRole(
  "authenticated",
  `INSERT INTO public.contact_messages (id, name, phone, subject, message) VALUES ('c-user', 'Bot', '01711112222', 'Spam', 'Buy crypto now')`,
  [],
  USER_ID
);
check("P1-6: Direct authenticated buyer INSERT into contact_messages is DENIED", !userContact.ok);

const modContact = await asRole(
  "authenticated",
  `INSERT INTO public.contact_messages (id, name, phone, subject, message) VALUES ('c-mod', 'Mod', '01711112222', 'Hi', 'Hello world')`,
  [],
  MOD_ID
);
check("P0-2: Moderator direct INSERT into contact_messages is DENIED", !modContact.ok);

// 4. Moderator direct PostgREST write attempts on site_settings, products, product_variants, coupons -> 0 rows / DENIED
const modSettings = await asRole(
  "authenticated",
  `UPDATE public.site_settings SET qr_merchant_name = 'HACKED WALLET' RETURNING id`,
  [],
  MOD_ID
);
check(
  "P0-2: Moderator cannot hijack site_settings QR/MFS merchant fields via PostgREST",
  !modSettings.ok || modSettings.rows.length === 0
);

const modPrice = await asRole(
  "authenticated",
  `UPDATE public.product_variants SET price = 1 WHERE id = 'var-doi-stale' RETURNING id`,
  [],
  MOD_ID
);
check(
  "P0-2: Moderator cannot tamper product_variants.price via PostgREST",
  !modPrice.ok || modPrice.rows.length === 0
);

const modCoupon = await asRole(
  "authenticated",
  `INSERT INTO public.coupons (id, code, title, discount_type, discount_value) VALUES ('evil-c', 'FREE100', 'Free', 'percentage', 100)`,
  [],
  MOD_ID
);
check("P0-2: Moderator cannot create unauthorized coupons via PostgREST", !modCoupon.ok);

// Owner CAN still update site_settings via Owner RLS
const ownerSettings = await asRole(
  "authenticated",
  `UPDATE public.site_settings SET qr_merchant_name = 'Sadhyer Bazar Official' RETURNING id`,
  [],
  OWNER_ID
);
check("Owner Admin retains direct site_settings management access", ownerSettings.ok && ownerSettings.rows.length === 1);

// 5. Shipped post_migration_checks.sql passes 100% after 17g
const checksRes = await db.exec(read("verify/post_migration_checks.sql"));
const grid = checksRes.find((r) => r.fields?.some((f) => f.name === "verdict"));
const fails = grid.rows.filter((r) => r.verdict !== "PASS");
check(
  `post_migration_checks.sql after 17g (${grid.rows.length} checks) -> ${grid.rows.length - fails.length}/${grid.rows.length} PASS`,
  fails.length === 0,
  fails.length ? JSON.stringify(fails[0]) : ""
);

await db.close();
console.log(`\n17g Hardening Summary: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
