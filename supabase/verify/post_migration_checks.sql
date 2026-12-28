-- =============================================================================
-- POST-MIGRATION ATTACK TESTS (100% safe & Supabase SQL Editor compatible)
-- Run in Supabase SQL Editor AFTER migrations 01-17f. Returns one grid: test | outcome | verdict.
-- Zero temp tables (immune to 42P01 under autocommit / poolers), zero trailing ROLLBACK
-- (so Supabase Studio always renders the full result table), and every probe executes inside
-- an isolated subtransaction rolled back via sentinel SQLSTATE 'P0099' (zero writes persisted).
-- Every row must say PASS. Any FAIL sorts to the very top of the result grid.
-- =============================================================================

CREATE OR REPLACE FUNCTION pg_temp._sb_post_migration_checks()
RETURNS TABLE(test text, outcome text, verdict text)
LANGUAGE plpgsql
AS $$
DECLARE
  t       record;
  v_out   text;
  v_state text;
  v_rows  bigint;
  v_ok    boolean;
BEGIN
  -- 1. Core RLS & column-privilege attack probes (01-16) --------------------------------------
  FOR t IN
    SELECT * FROM (VALUES
      -- name,                                         role,            sql,                                                                                     expectation
      ('anon  UPDATE orders.payment_status',           'anon',          'UPDATE public.orders SET payment_status = ''paid''',                                      'deny'),
      ('anon  UPDATE orders.total_amount',             'anon',          'UPDATE public.orders SET total_amount = 0',                                               'deny'),
      ('anon  UPDATE orders.order_status',             'anon',          'UPDATE public.orders SET order_status = ''delivered''',                                   'deny'),
      ('anon  INSERT orders',                          'anon',          'INSERT INTO public.orders (id) VALUES (''x'')',                                           'deny'),
      ('anon  DELETE orders',                          'anon',          'DELETE FROM public.orders',                                                               'deny'),
      ('anon  SELECT orders',                          'anon',          'SELECT * FROM public.orders',                                                             'deny'),
      ('anon  SELECT order_items',                     'anon',          'SELECT * FROM public.order_items',                                                        'deny'),
      ('anon  INSERT payment_transactions',            'anon',          'INSERT INTO public.payment_transactions (id) VALUES (''x'')',                             'deny'),
      ('anon  SELECT payment_transactions',            'anon',          'SELECT * FROM public.payment_transactions',                                               'deny'),
      ('anon  INSERT payment_attempts',                'anon',          'INSERT INTO public.payment_attempts (order_id) VALUES (''x'')',                           'deny'),
      ('anon  INSERT processed_webhook_events',        'anon',          'INSERT INTO public.processed_webhook_events (gateway) VALUES (''bkash'')',                'deny'),
      ('anon  SELECT payment_gateway_tokens',          'anon',          'SELECT * FROM public.payment_gateway_tokens',                                             'deny'),
      ('anon  SELECT coupons (code enumeration)',      'anon',          'SELECT * FROM public.coupons',                                                            'deny'),
      ('anon  SELECT site_settings.bkash_app_key',     'anon',          'SELECT bkash_app_key FROM public.site_settings',                                          'deny'),
      ('anon  SELECT admins',                          'anon',          'SELECT * FROM public.admins',                                                             'deny'),
      ('anon  UPDATE products (price tamper)',         'anon',          'UPDATE public.products SET title = ''x''',                                                'deny'),
      ('anon  UPDATE product_variants.price',          'anon',          'UPDATE public.product_variants SET price = 1',                                            'deny'),
      ('anon  INSERT product_reviews (fake review)',   'anon',          'INSERT INTO public.product_reviews (id) VALUES (''x'')',                                  'deny'),
      ('anon  contact_messages: spoof status=replied', 'anon',          'INSERT INTO public.contact_messages (id,name,phone,subject,message,status) VALUES (''t'',''Test User'',''01712345678'',''hi'',''hello world'',''replied'')', 'deny'),
      ('anon  POSITIVE: read safe site_settings',      'anon',          'SELECT inside_dhaka_fee FROM public.site_settings',                                       'allow'),
      ('anon  POSITIVE: read active products',         'anon',          'SELECT id FROM public.products WHERE is_active LIMIT 1',                                  'allow'),
      ('anon  contact form direct insert policy',      'anon',          'INSERT INTO public.contact_messages (id,name,phone,subject,message) VALUES (''t-attack-test'',''Test User'',''01712345678'',''hi'',''hello world'')',
        CASE WHEN EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'contact_messages' AND policyname = 'contact_public_insert')
                  AND has_any_column_privilege('anon', 'public.contact_messages', 'INSERT')
             THEN 'allow' ELSE 'deny' END),
      ('authN non-admin SELECT orders',                'authenticated', 'SELECT * FROM public.orders',                                                             'zero'),
      ('authN non-admin UPDATE orders',                'authenticated', 'UPDATE public.orders SET payment_status = ''paid''',                                      'deny'),
      ('authN non-admin SELECT payment_attempts',      'authenticated', 'SELECT * FROM public.payment_attempts',                                                   'zero'),
      ('authN non-admin SELECT coupons',               'authenticated', 'SELECT * FROM public.coupons',                                                            'zero'),
      ('authN non-admin UPDATE products',              'authenticated', 'UPDATE public.products SET title = ''hack''',                                             'zero'),
      ('authN non-admin INSERT coupons',               'authenticated', 'INSERT INTO public.coupons (id,code,title,discount_type,discount_value) VALUES (''x'',''X'',''x'',''flat'',1)', 'deny'),
      ('authN non-admin INSERT admins (self-promote)', 'authenticated', 'INSERT INTO public.admins (user_id) VALUES (gen_random_uuid())',                          'deny'),
      ('authN non-admin SELECT bkash_app_key',         'authenticated', 'SELECT bkash_app_key FROM public.site_settings',                                          'deny'),
      ('anon  UPDATE hero_slides (deface homepage)',   'anon',          'UPDATE public.hero_slides SET title = ''hacked''',                                        'deny'),
      ('anon  INSERT hero_slides',                     'anon',          'INSERT INTO public.hero_slides (image_url, title) VALUES (''/images/x.jpg'', ''x'')',     'deny'),
      ('anon  DELETE hero_slides',                     'anon',          'DELETE FROM public.hero_slides',                                                          'deny'),
      ('anon  UPDATE hero_settings',                   'anon',          'UPDATE public.hero_settings SET headline = ''hacked''',                                   'deny'),
      ('authN non-admin UPDATE hero_slides',           'authenticated', 'UPDATE public.hero_slides SET title = ''hacked''',                                        'zero'),
      ('authN non-admin DELETE hero_slides',           'authenticated', 'DELETE FROM public.hero_slides',                                                          'zero'),
      ('anon  POSITIVE: read visible hero slides',     'anon',          'SELECT id FROM public.hero_slides LIMIT 1',                                               'allow'),
      ('anon  POSITIVE: read hero settings',           'anon',          'SELECT headline FROM public.hero_settings',                                               'allow'),
      ('anon  UPDATE preorder_settings',               'anon',          'UPDATE public.preorder_settings SET headline = ''hacked''',                               'deny'),
      ('authN non-admin UPDATE preorder_settings',     'authenticated', 'UPDATE public.preorder_settings SET headline = ''hacked''',                               'zero'),
      ('anon  POSITIVE: read preorder settings',       'anon',          'SELECT headline FROM public.preorder_settings',                                           'allow')
    ) AS x(name, role, stmt, expect)
  LOOP
    v_out := NULL; v_state := NULL; v_rows := NULL;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', t.role);
      PERFORM set_config('request.jwt.claims',
        CASE t.role WHEN 'anon' THEN '{"role":"anon"}'
                    ELSE '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}' END, true);
      EXECUTE t.stmt;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      -- Always roll back this subtransaction so zero rows are mutated and caller role/GUCs are restored automatically.
      RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = v_rows::text;
    EXCEPTION
      WHEN SQLSTATE 'P0099' THEN
        v_out := format('ALLOWED (%s rows)', SQLERRM);
      WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
        v_out := format('DENIED (%s)', v_state);
    END;

    v_ok := CASE t.expect
              WHEN 'deny'  THEN v_out LIKE 'DENIED%'
              WHEN 'zero'  THEN v_out = 'ALLOWED (0 rows)'
              WHEN 'allow' THEN v_out LIKE 'ALLOWED%'
              ELSE false END;

    test := t.name;
    outcome := v_out;
    verdict := CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END;
    RETURN NEXT;
  END LOOP;

  -- 2. Structural checks (independent of function signatures) ---------------------------------
  RETURN QUERY
  SELECT ('function callable by API role: ' || p.oid::regprocedure::text)::text,
         ('EXECUTE granted to ' || string_agg(r.rolname, ',' ORDER BY r.rolname))::text,
         (CASE WHEN p.proname IN ('is_admin', 'sb_hero_valid_image', 'sb_hero_valid_link')
                    AND string_agg(r.rolname, ',' ORDER BY r.rolname) = 'authenticated'
               THEN 'PASS' ELSE 'FAIL' END)::text
  FROM pg_proc p
  CROSS JOIN pg_roles r
  WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
    AND r.rolname IN ('anon', 'authenticated')
    AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
  GROUP BY p.oid, p.proname;

  RETURN QUERY
  SELECT 'no function is callable by anon/authenticated (except is_admin and pure check validators)'::text,
         'none exposed'::text,
         'PASS'::text
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_proc p CROSS JOIN pg_roles r
    WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
      AND p.proname NOT IN ('is_admin', 'sb_hero_valid_image', 'sb_hero_valid_link')
      AND r.rolname IN ('anon', 'authenticated')
      AND has_function_privilege(r.oid, p.oid, 'EXECUTE'));

  RETURN QUERY
  SELECT 'legacy RPCs removed'::text,
         coalesce(string_agg(proname, ',' ORDER BY proname), 'none present')::text,
         (CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END)::text
  FROM pg_proc
  WHERE pronamespace = 'public'::regnamespace
    AND proname IN ('get_admin_orders', 'get_admin_messages', 'get_order_by_code',
                    'get_order_items_by_order_id', 'verify_and_record_payment', 'create_secure_order');

  RETURN QUERY
  SELECT ('write-guard trigger on ' || c.relname)::text,
         (CASE WHEN g.tgname IS NULL THEN 'MISSING' ELSE 'present' END)::text,
         (CASE WHEN g.tgname IS NULL THEN 'FAIL' ELSE 'PASS' END)::text
  FROM pg_class c
  LEFT JOIN pg_trigger g ON g.tgrelid = c.oid AND g.tgname = 'trg_forbid_api_writes' AND NOT g.tgisinternal
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relname IN ('orders', 'order_items', 'payment_transactions', 'payment_attempts', 'processed_webhook_events');

  RETURN QUERY
  SELECT ('RLS enabled on ' || c.relname)::text,
         (CASE WHEN c.relrowsecurity THEN 'enabled' ELSE 'DISABLED' END)::text,
         (CASE WHEN c.relrowsecurity THEN 'PASS' ELSE 'FAIL' END)::text
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r';

  RETURN QUERY
  SELECT 'replay guard: unique (gateway, transaction_id) on processed_webhook_events'::text,
         (CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'uq_pwe_gateway_trx') THEN 'present' ELSE 'MISSING' END)::text,
         (CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'uq_pwe_gateway_trx') THEN 'PASS' ELSE 'FAIL' END)::text;

  -- 3. Conditional Marketplace 17a-17f Isolation Checks (auto-enabled once 17a is applied) ----
  IF to_regclass('public.sources') IS NOT NULL THEN
    FOR t IN
      SELECT * FROM (VALUES
        ('anon  SELECT sources',                  'anon',          'SELECT * FROM public.sources',                  'deny'),
        ('anon  SELECT products.source_price',    'anon',          'SELECT source_price FROM public.products',      'deny'),
        ('authN SELECT products.source_price',    'authenticated', 'SELECT source_price FROM public.products',      'deny'),
        ('anon  SELECT source_payouts',           'anon',          'SELECT * FROM public.source_payouts',           'deny'),
        ('authN SELECT source_payout_items',      'authenticated', 'SELECT * FROM public.source_payout_items',      'deny'),
        ('anon  SELECT category_pricing_rules',   'anon',          'SELECT * FROM public.category_pricing_rules',   'deny'),
        ('authN SELECT order_complaints',         'authenticated', 'SELECT * FROM public.order_complaints',         'deny'),
        ('anon  SELECT collection_hubs',          'anon',          'SELECT * FROM public.collection_hubs',          'deny'),
        ('anon  SELECT courier_consignments',     'anon',          'SELECT * FROM public.courier_consignments',     'deny'),
        ('anon  SELECT payout_disbursement_jobs', 'anon',          'SELECT * FROM public.payout_disbursement_jobs', 'deny'),
        ('anon  POSITIVE: public_source_profiles','anon',          'SELECT id FROM public.public_source_profiles LIMIT 1', 'allow')
      ) AS x(name, role, stmt, expect)
    LOOP
      IF (t.name LIKE '%source_payout%' AND to_regclass('public.source_payouts') IS NULL)
         OR (t.name LIKE '%category_pricing_rules%' AND to_regclass('public.category_pricing_rules') IS NULL)
         OR (t.name LIKE '%order_complaints%' AND to_regclass('public.order_complaints') IS NULL)
         OR (t.name LIKE '%collection_hubs%' AND to_regclass('public.collection_hubs') IS NULL)
         OR (t.name LIKE '%courier_consignments%' AND to_regclass('public.courier_consignments') IS NULL)
         OR (t.name LIKE '%payout_disbursement_jobs%' AND to_regclass('public.payout_disbursement_jobs') IS NULL)
      THEN CONTINUE; END IF;

      v_out := NULL; v_state := NULL; v_rows := NULL;
      BEGIN
        EXECUTE format('SET LOCAL ROLE %I', t.role);
        PERFORM set_config('request.jwt.claims',
          CASE t.role WHEN 'anon' THEN '{"role":"anon"}'
                      ELSE '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}' END, true);
        EXECUTE t.stmt;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = v_rows::text;
      EXCEPTION
        WHEN SQLSTATE 'P0099' THEN
          v_out := format('ALLOWED (%s rows)', SQLERRM);
        WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
          v_out := format('DENIED (%s)', v_state);
      END;

      v_ok := CASE t.expect
                WHEN 'deny'  THEN v_out LIKE 'DENIED%'
                WHEN 'allow' THEN v_out LIKE 'ALLOWED%'
                ELSE false END;

      test := t.name;
      outcome := v_out;
      verdict := CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END;
      RETURN NEXT;
    END LOOP;
  END IF;
END;
$$;

SELECT *
FROM pg_temp._sb_post_migration_checks()
ORDER BY (verdict = 'PASS'), test;
