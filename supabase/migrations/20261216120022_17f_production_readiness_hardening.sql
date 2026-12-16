-- =============================================================================
-- MIGRATION 17f -- PRODUCTION READINESS HARDENING (P0/P1/P2 AUDIT REMEDIATION)
-- Safe, Idempotent, Zero-Client-Trust, S1-S8 & S7 Money Integrity Fixes
--
-- Prerequisites: Migrations 17a, 17b, 17c, 17d, 17e applied.
--
-- What this migration fixes:
--   1. Private Storage Bucket Creation Isolation (P0-8 + P0-2):
--      * Re-creates `source-kyc-private`, `order-qc-private`,
--        `order-complaints-private`, and NEW `order-qr-proofs-private` each in
--        its own `BEGIN ... EXCEPTION` block separate from `storage.objects`
--        policy statements so Supabase hosted `42501` never rolls back buckets!
--   2. Isolated Source Pre-Order Stock Integrity & Cutoff Restoration (P0-6, P1-11, P2-4):
--      * `_sb_quote_order`: restores `preorder_cutoff_at`, stock/batch preview
--        checks, aggregates duplicate `variantId` quantities against the 50-unit
--        cap, and emits `_usesBatchCapacity` (true ONLY for admin `is_preorder`).
--      * `create_order_server`: deterministic lock order (eliminates deadlocks)
--        and branches on `_usesBatchCapacity` so isolated source pre-orders
--        atomically decrement `product_variants.stock_qty` (never `batch_booked_qty`).
--      * `_sb_cancel_order`: blocks cancelling `'returned'` orders and restores
--        `product_variants.stock_qty` for isolated source pre-orders.
--   3. Bangla QR Advance Payment & Cross-Gateway Case-Insensitive Replay Guard (P0-7, P1-4):
--      * Adds global case-insensitive unique index on `processed_webhook_events`
--        `(upper(btrim(transaction_id)))`.
--      * `submit_manual_qr_payment_proof`: locks `FOR UPDATE`, requires
--        `payment_method = 'qr_pay'`, `order_status` active, `payment_status IN
--        ('pending', 'failed')`, validates `p_proof_url` scheme/path, and checks
--        case-insensitive replay across all gateways.
--      * `admin_verify_manual_qr_payment`: credits `payable_now` (not full
--        `total_amount`!) for `'advance'` plan via `_sb_apply_payment`, checks
--        `ROW_COUNT` on `processed_webhook_events`, and rejects `'returned'` /
--        `'delivery_failed'` orders.
--      * `admin_mark_order_paid`: restores `order_code` lookup & normalizes
--        `upper(btrim(p_reference))`.
--      * `expire_unpaid_online_orders`: includes abandoned `qr_pay` (`pending`/`failed`).
--   4. Moderator RBAC Hardening, Non-Financial Logistics Summaries & Lifecycle (P1-3, P1-12):
--      * `_sb_order_logistics_summary`: stripped non-financial JSON for Moderators.
--      * `admin_set_order_status`: enforces `'qr_pay'` verified payment before
--        confirm/ship/deliver; restricts `'cancelled'`, `'returned'`, and
--        post-delivery `'delivery_failed'` to Owner Admin; blocks reopening
--        `'returned'` via `'cancelled'`; returns stripped summary to Moderators.
--      * `admin_update_item_collection`: blocks non-Owner mutations on shipped /
--        delivered / cancelled / returned orders and blocks mutating paid items.
--      * `admin_assign_logistics`, `admin_verify_cod_phone`,
--        `admin_adjust_order_weight`, `admin_record_courier_consignment`: restore
--        `order_code` lookup, guard terminal statuses, prevent weight reductions
--        below `advance_paid`, and mask financials for Moderators.
--      * `mark_notifications_read`: scopes Moderator read updates to Moderator
--        event keys so Owner security/complaint/KYC alerts are never cleared.
--   5. Dhaka Timezone Accuracy (P0-5, P2-2):
--      * `source_get_monthly_statement`: computes `v_end` via `make_timestamptz`
--        for the 1st of next month in `Asia/Dhaka` (eliminates 1-3 dropped days
--        in March, May, July, October, and December).
--      * `admin_get_profit_report`: aligns `v_from`/`v_to` with `Asia/Dhaka` midnight.
--   6. Product Unhide, COD Blocklist Validation, Exact Email Admin Lookup & Indexes:
--      * `admin_publish_source_product('unhide')`: requires `hidden` + approved
--        source + positive variant prices.
--      * `admin_toggle_cod_block`: validates `^01[3-9][0-9]{8}$` + table CHECK.
--      * `admin_lookup_by_email`: exact case-insensitive lookup (no `ILIKE _` wildcard).
--      * Tightens legacy preorder/resilient RPCs to `is_owner_admin_id`.
--      * Adds 10 missing FK and hot-path indexes for Supabase Free Plan scale.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Isolated Private Storage Bucket Provisioning (Never Rolled Back by 42501)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_b text;
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE NOTICE 'Supabase Storage is not available: skipped private bucket provisioning.';
    RETURN;
  END IF;

  FOREACH v_b IN ARRAY ARRAY[
    'source-kyc-private',
    'order-qc-private',
    'order-complaints-private',
    'order-qr-proofs-private'
  ]
  LOOP
    BEGIN
      INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES (
        v_b, v_b, false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
      )
      ON CONFLICT (id) DO UPDATE
        SET public = false,
            file_size_limit = 5242880,
            allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'Create private bucket "%" (public=false, 5MB, jpg/png/webp) in Dashboard -> Storage: %', v_b, SQLERRM;
    END;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Data Hygiene, Global Case-Insensitive TrxID Guard & Missing Indexes
-- -----------------------------------------------------------------------------
DELETE FROM public.cod_blocked_phones
 WHERE phone_normalized IS NULL
    OR phone_normalized !~ '^01[3-9][0-9]{8}$';

DO $$
BEGIN
  ALTER TABLE public.cod_blocked_phones
    DROP CONSTRAINT IF EXISTS cod_blocked_phones_phone_check;
  ALTER TABLE public.cod_blocked_phones
    ADD CONSTRAINT cod_blocked_phones_phone_check
    CHECK (phone_normalized ~ '^01[3-9][0-9]{8}$');
END $$;

-- Global case-insensitive cross-gateway TrxID replay guard
CREATE UNIQUE INDEX IF NOT EXISTS uq_pwe_trx_upper
  ON public.processed_webhook_events (upper(btrim(transaction_id)));

-- Missing FK & Hot-Path Indexes (P2-3)
CREATE INDEX IF NOT EXISTS idx_product_variants_product_id
  ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_source_payout_items_payout_id
  ON public.source_payout_items (payout_id)
  WHERE payout_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_id
  ON public.payment_transactions (order_id);
CREATE INDEX IF NOT EXISTS idx_sources_collection_hub_id
  ON public.sources (collection_hub_id)
  WHERE collection_hub_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_complaints_source_id
  ON public.order_complaints (source_id)
  WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_client_ip_created
  ON public.orders (client_ip_hash, created_at DESC)
  WHERE client_ip_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_upper_order_code
  ON public.orders (upper(order_code));
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created
  ON public.admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_created
  ON public.security_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_status_transition_log_created
  ON public.status_transition_log (created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Internal Helpers: Non-Financial Logistics Summary & Exact Admin Email Lookup
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sb_order_logistics_summary(p_order public.orders)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'orderId', p_order.id,
    'orderCode', p_order.order_code,
    'orderStatus', p_order.order_status,
    'deliveryZone', p_order.delivery_zone,
    'customerDistrict', p_order.customer_district,
    'courierName', p_order.courier_name,
    'trackingReference', p_order.tracking_reference,
    'riderName', p_order.rider_name,
    'riderPhone', p_order.rider_phone,
    'isPhoneVerified', p_order.is_phone_verified,
    'deliveredAt', p_order.delivered_at,
    'updatedAt', p_order.updated_at
  )
$$;

-- Exact case-insensitive admin lookup (avoids PostgREST ILIKE `_` wildcard matching)
CREATE OR REPLACE FUNCTION public.admin_lookup_by_email(p_email text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce((
    SELECT jsonb_build_object(
      'found', true,
      'userId', a.user_id,
      'email', a.email,
      'role', coalesce(a.role, 'owner'),
      'isActive', coalesce(a.is_active, true)
    )
    FROM public.admins a
    WHERE lower(btrim(coalesce(a.email, ''))) = lower(btrim(coalesce(p_email, '')))
      AND btrim(coalesce(p_email, '')) <> ''
    LIMIT 1
  ), jsonb_build_object('found', false))
$$;

-- -----------------------------------------------------------------------------
-- 4. Payment Blocker & Attempt Terminal-State Guards (P1-9)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sb_payment_blocker(p_order public.orders, p_amount numeric)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_order.order_status IN ('cancelled', 'returned', 'delivery_failed') THEN 'order_closed'
    WHEN p_order.payment_status = 'paid' OR p_order.due_amount <= 0           THEN 'already_paid'
    WHEN p_amount <= 0                                                        THEN 'invalid_amount'
    WHEN p_order.advance_paid + p_amount > p_order.total_amount + 0.001       THEN 'overpayment'
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION public.begin_payment_attempt(
  p_order_code     text,
  p_gateway        text,
  p_client_ip_hash text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order    public.orders;
  v_settings public.site_settings;
  v_purpose  text;
  v_amount   numeric(10, 2);
  v_ref      text;
  v_id       uuid;
  v_recent   integer;
BEGIN
  IF p_gateway IS NULL OR p_gateway NOT IN ('bkash', 'nagad') THEN PERFORM public.sb_fail('Unsupported payment gateway'); END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE upper(order_code) = upper(btrim(coalesce(p_order_code, ''))) FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF v_order.order_status IN ('cancelled', 'delivered', 'returned', 'delivery_failed') THEN
    PERFORM public.sb_fail('This order can no longer be paid online');
  END IF;
  IF v_order.payment_method = 'cod' OR v_order.payment_plan = 'cod' THEN PERFORM public.sb_fail('This is a cash-on-delivery order'); END IF;
  IF v_order.payment_status = 'paid' OR v_order.due_amount <= 0 THEN PERFORM public.sb_fail('This order is already fully paid'); END IF;

  SELECT * INTO v_settings FROM public.site_settings WHERE id = 1;
  IF (p_gateway = 'bkash' AND NOT coalesce(v_settings.bkash_enabled, false))
     OR (p_gateway = 'nagad' AND NOT coalesce(v_settings.nagad_enabled, false)) THEN
    PERFORM public.sb_fail('This payment method is currently unavailable');
  END IF;

  IF v_order.advance_paid = 0 THEN
    v_purpose := 'initial';
    IF v_order.payment_method <> p_gateway THEN
      PERFORM public.sb_fail(format('This order must be paid with %s', v_order.payment_method));
    END IF;
    v_amount := v_order.payable_now;
  ELSE
    v_purpose := 'due';
    v_amount := v_order.due_amount;
  END IF;
  IF v_amount IS NULL OR v_amount <= 0 THEN PERFORM public.sb_fail('Nothing is payable for this order'); END IF;

  UPDATE public.payment_attempts SET status = 'expired', updated_at = now()
   WHERE order_id = v_order.id AND status = 'created' AND created_at < now() - interval '30 minutes';

  SELECT count(*) INTO v_recent FROM public.payment_attempts
   WHERE order_id = v_order.id AND created_at > now() - interval '1 hour';
  IF v_recent >= 8 THEN PERFORM public.sb_fail('Too many payment attempts. Please wait a while and try again.'); END IF;

  v_ref := 'SBP' || public._sb_random_code(14);
  INSERT INTO public.payment_attempts (order_id, order_code, gateway, purpose, expected_amount, gateway_order_ref, client_ip_hash)
  VALUES (v_order.id, v_order.order_code, p_gateway, v_purpose, v_amount, v_ref, p_client_ip_hash)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'attemptId', v_id,
    'orderId', v_order.id,
    'orderCode', v_order.order_code,
    'purpose', v_purpose,
    'amount', v_amount,
    'gatewayOrderRef', v_ref,
    'customerName', v_order.customer_name,
    'customerPhone', v_order.customer_phone
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Quote, Order Creation & Cancellation Integrity (P0-6, P1-11, P2-4)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sb_quote_order(
  p_items  jsonb,
  p_zone   text,
  p_coupon text,
  p_method text,
  p_plan   text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings           public.site_settings;
  v_coming_mode        text := 'disabled';
  v_item               jsonb;
  v_row                record;
  v_qty                integer;
  v_cut                text;
  v_line               numeric(12, 2);
  v_src_unit           numeric(10, 2);
  v_src_line           numeric(12, 2);
  v_subtotal           numeric(12, 2) := 0;
  v_fee                numeric(12, 2);
  v_discount           numeric(12, 2) := 0;
  v_total              numeric(12, 2);
  v_payable            numeric(12, 2);
  v_has_preorder       boolean := false;
  v_is_source_preorder boolean := false;
  v_uses_batch         boolean := false;
  v_effective_adv_pct  integer := 25;
  v_items              jsonb := '[]'::jsonb;
  v_public_items       jsonb := '[]'::jsonb;
  v_coupon             public.coupons;
  v_coupon_code        text := nullif(btrim(coalesce(p_coupon, '')), '');
  v_var_totals         jsonb := '{}'::jsonb;
  v_prod_batch_totals  jsonb := '{}'::jsonb;
  v_cum_var_qty        integer;
  v_cum_batch_qty      integer;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    PERFORM public.sb_fail('Your basket is invalid');
  END IF;
  IF jsonb_array_length(p_items) < 1 THEN PERFORM public.sb_fail('Your basket is empty'); END IF;
  IF jsonb_array_length(p_items) > 30 THEN PERFORM public.sb_fail('Too many line items in your basket'); END IF;
  IF p_zone IS NULL OR p_zone NOT IN ('inside_dhaka', 'outside_dhaka') THEN
    PERFORM public.sb_fail('Please choose a valid delivery area');
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('bkash', 'nagad', 'cod', 'qr_pay') THEN
    PERFORM public.sb_fail('Unsupported payment method');
  END IF;
  IF p_plan IS NULL OR p_plan NOT IN ('full', 'advance', 'cod') THEN
    PERFORM public.sb_fail('Unsupported payment plan');
  END IF;
  IF (p_method = 'cod') <> (p_plan = 'cod') THEN
    PERFORM public.sb_fail('Payment plan does not match the payment method');
  END IF;

  SELECT * INTO v_settings FROM public.site_settings WHERE id = 1;
  IF NOT FOUND THEN PERFORM public.sb_fail('Store settings are not initialised'); END IF;
  IF (p_method = 'bkash' AND NOT coalesce(v_settings.bkash_enabled, false))
     OR (p_method = 'nagad' AND NOT coalesce(v_settings.nagad_enabled, false))
     OR (p_method = 'cod' AND NOT coalesce(v_settings.cod_enabled, false))
     OR (p_method = 'qr_pay' AND NOT coalesce(v_settings.qr_payment_enabled, false)) THEN
    PERFORM public.sb_fail('This payment method is currently unavailable');
  END IF;

  v_effective_adv_pct := greatest(10, least(100, coalesce(v_settings.preorder_advance_percent, 25)));

  SELECT coalesce(ms.coming_soon_order_mode, 'disabled')
    INTO v_coming_mode
    FROM public.marketplace_settings ms
   WHERE ms.id = 1;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN PERFORM public.sb_fail('Your basket is invalid'); END IF;
    IF coalesce(v_item ->> 'quantity', '') !~ '^[0-9]{1,2}$' THEN PERFORM public.sb_fail('Invalid item quantity'); END IF;
    v_qty := (v_item ->> 'quantity')::integer;
    IF v_qty < 1 OR v_qty > 50 THEN PERFORM public.sb_fail('Quantity must be between 1 and 50'); END IF;

    SELECT pv.id AS variant_id, pv.product_id, pv.label, pv.price, pv.source_price AS var_source_price,
           pv.stock_qty,
           p.title, p.title_bn, p.primary_image, p.is_preorder, p.preorder_cutoff_at,
           p.batch_target_qty, p.batch_booked_qty, p.cutting_options,
           p.is_active AS prod_active,
           p.owner_type, p.source_id, p.approval_status, p.source_price AS prod_source_price,
           p.availability_type, p.available_from_date,
           coalesce(p.source_preorder_enabled, false) AS source_preorder_enabled,
           p.source_preorder_advance_percent,
           s.status AS source_status, s.user_id AS source_user_id,
           coalesce(c.requires_advance_payment, false) AS requires_advance_payment
      INTO v_row
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      LEFT JOIN public.sources s ON s.id = p.source_id
      LEFT JOIN public.categories c ON c.id = p.category_id
     WHERE pv.id = (v_item ->> 'variantId')
       AND p.id  = (v_item ->> 'productId');

    IF NOT FOUND OR NOT v_row.prod_active THEN
      PERFORM public.sb_fail(format('Product %s is unavailable', coalesce(v_item ->> 'productId', 'item')));
    END IF;

    IF v_row.approval_status <> 'published' THEN
      PERFORM public.sb_fail(format('%s is not currently available for ordering', v_row.title));
    END IF;

    IF v_row.owner_type = 'source' AND coalesce(v_row.source_status, '') <> 'approved' THEN
      PERFORM public.sb_fail(format('%s is currently unavailable', v_row.title));
    END IF;

    v_is_source_preorder := (
      v_row.owner_type = 'source'
      AND v_row.availability_type = 'coming_soon'
      AND (v_row.source_preorder_enabled = true OR v_coming_mode = 'preorder')
    );

    -- ONLY Admin-owned batch pre-orders use products.batch_booked_qty/batch_target_qty
    v_uses_batch := (v_row.owner_type = 'admin' AND v_row.is_preorder = true);

    IF NOT v_row.is_preorder AND v_row.availability_type = 'coming_soon' AND NOT v_is_source_preorder THEN
      PERFORM public.sb_fail(
        format('%s is coming soon%s and cannot be ordered yet',
          v_row.title,
          CASE WHEN v_row.available_from_date IS NOT NULL THEN ' (available around ' || v_row.available_from_date::text || ')' ELSE '' END
        )
      );
    END IF;

    -- Restored P1-11: Admin batch pre-order cutoff enforcement & capacity / stock checks
    IF v_uses_batch THEN
      IF v_row.preorder_cutoff_at IS NOT NULL AND v_row.preorder_cutoff_at <= now() THEN
        PERFORM public.sb_fail(format('%s: pre-order booking window has closed for this batch', v_row.title));
      END IF;
      v_cum_batch_qty := coalesce((v_prod_batch_totals ->> v_row.product_id)::integer, 0) + v_qty;
      IF v_cum_batch_qty > 50 THEN
        PERFORM public.sb_fail('Quantity must be between 1 and 50');
      END IF;
      IF v_row.batch_booked_qty + v_cum_batch_qty > v_row.batch_target_qty THEN
        PERFORM public.sb_fail(format('%s: this batch is fully booked', v_row.title));
      END IF;
      v_prod_batch_totals := jsonb_set(v_prod_batch_totals, ARRAY[v_row.product_id], to_jsonb(v_cum_batch_qty));
    ELSE
      v_cum_var_qty := coalesce((v_var_totals ->> v_row.variant_id)::integer, 0) + v_qty;
      IF v_cum_var_qty > 50 THEN
        PERFORM public.sb_fail('Quantity must be between 1 and 50');
      END IF;
      IF v_row.stock_qty < v_cum_var_qty THEN
        PERFORM public.sb_fail(format('Insufficient stock for %s', v_row.title));
      END IF;
      v_var_totals := jsonb_set(v_var_totals, ARRAY[v_row.variant_id], to_jsonb(v_cum_var_qty));
    END IF;

    IF p_method = 'cod' AND v_row.requires_advance_payment THEN
      PERFORM public.sb_fail(
        format('%s requires advance or prepaid payment instead of Cash on Delivery', v_row.title)
      );
    END IF;

    IF v_row.price IS NULL OR v_row.price <= 0 THEN
      PERFORM public.sb_fail(format('%s does not have an active selling price yet', v_row.title));
    END IF;

    v_cut := nullif(btrim(coalesce(v_item ->> 'cuttingPreference', '')), '');
    IF v_cut IS NOT NULL AND jsonb_array_length(coalesce(v_row.cutting_options, '[]'::jsonb)) > 0 THEN
      IF NOT (v_row.cutting_options ? v_cut) THEN
        PERFORM public.sb_fail(format('Invalid preparation option for %s', v_row.title));
      END IF;
    ELSE
      v_cut := NULL;
    END IF;

    v_line := v_row.price * v_qty;
    v_subtotal := v_subtotal + v_line;
    IF v_row.is_preorder OR v_is_source_preorder THEN
      v_has_preorder := true;
      IF v_is_source_preorder AND v_row.source_preorder_advance_percent IS NOT NULL THEN
        v_effective_adv_pct := greatest(v_effective_adv_pct, v_row.source_preorder_advance_percent);
      END IF;
    END IF;

    IF v_row.owner_type = 'source' THEN
      v_src_unit := greatest(0, coalesce(v_row.var_source_price, v_row.prod_source_price, 0));
      v_src_line := v_src_unit * v_qty;
    ELSE
      v_src_unit := 0;
      v_src_line := 0;
    END IF;

    v_public_items := v_public_items || jsonb_build_array(jsonb_build_object(
      'productId',         v_row.product_id,
      'variantId',         v_row.variant_id,
      'productTitle',      v_row.title,
      'productTitleBn',    v_row.title_bn,
      'productImage',      v_row.primary_image,
      'variantLabel',      v_row.label,
      'cuttingPreference', coalesce(v_cut, ''),
      'isPreorder',        (v_row.is_preorder OR v_is_source_preorder),
      'quantity',          v_qty,
      'unitPrice',         v_row.price,
      'lineTotal',         v_line
    ));

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productId',          v_row.product_id,
      'variantId',          v_row.variant_id,
      'productTitle',       v_row.title,
      'productTitleBn',     v_row.title_bn,
      'productImage',       v_row.primary_image,
      'variantLabel',       v_row.label,
      'cuttingPreference',  coalesce(v_cut, ''),
      'isPreorder',         (v_row.is_preorder OR v_is_source_preorder),
      '_usesBatchCapacity', v_uses_batch,
      'quantity',           v_qty,
      'unitPrice',          v_row.price,
      'lineTotal',          v_line,
      '_ownerType',         v_row.owner_type,
      '_sourceId',          v_row.source_id,
      '_sourceUserId',      v_row.source_user_id,
      '_sourceUnitPrice',   v_src_unit,
      '_sourceLineTotal',   v_src_line
    ));
  END LOOP;

  IF coalesce(v_settings.enable_free_delivery, false) AND v_subtotal >= coalesce(v_settings.free_delivery_threshold, 3000) THEN
    v_fee := 0;
  ELSIF p_zone = 'inside_dhaka' THEN
    v_fee := coalesce(v_settings.inside_dhaka_fee, 70);
  ELSE
    v_fee := coalesce(v_settings.outside_dhaka_fee, 130);
  END IF;

  IF v_coupon_code IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons
     WHERE upper(code) = upper(v_coupon_code) AND is_active = true
       AND (expires_at IS NULL OR expires_at > now());
    IF NOT FOUND THEN PERFORM public.sb_fail('This coupon code is invalid or has expired'); END IF;
    IF v_coupon.max_uses IS NOT NULL AND v_coupon.usage_count >= v_coupon.max_uses THEN
      PERFORM public.sb_fail('This coupon code is invalid or has expired');
    END IF;
    IF v_subtotal < v_coupon.min_order_amount THEN
      PERFORM public.sb_fail(format('Minimum order of BDT %s required for this coupon', v_coupon.min_order_amount));
    END IF;

    IF v_coupon.discount_type = 'flat' THEN
      v_discount := v_coupon.discount_value;
    ELSIF v_coupon.discount_type = 'percentage' THEN
      v_discount := round((v_subtotal * v_coupon.discount_value) / 100.0, 0);
      IF v_coupon.max_discount_amount IS NOT NULL AND v_discount > v_coupon.max_discount_amount THEN
        v_discount := v_coupon.max_discount_amount;
      END IF;
    ELSE
      PERFORM public.sb_fail('Unknown coupon discount type');
    END IF;
    v_discount := least(v_subtotal, greatest(0, v_discount));
  END IF;

  v_total := greatest(0, v_subtotal - v_discount + v_fee);
  IF v_total <= 0 THEN PERFORM public.sb_fail('Order total must be greater than zero'); END IF;

  IF p_plan = 'cod' THEN
    v_payable := 0;
  ELSIF p_plan = 'full' THEN
    v_payable := v_total;
  ELSE
    v_payable := least(v_total, greatest(v_fee, round(greatest(0, v_subtotal - v_discount) * v_effective_adv_pct / 100.0, 0)));
  END IF;

  RETURN jsonb_build_object(
    'items',           v_public_items,
    '_internalItems',  v_items,
    'subtotal',        v_subtotal,
    'deliveryCharge',  v_fee,
    'discountAmount',  v_discount,
    'couponId',        v_coupon.id,
    'couponCode',      v_coupon.code,
    'totalAmount',     v_total,
    'payableNow',      v_payable,
    'dueAfterPayable', v_total - v_payable,
    'hasPreorder',     v_has_preorder,
    'advancePercent',  v_effective_adv_pct
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_order_server(
  p_customer_name     text,
  p_customer_phone    text,
  p_delivery_zone     text,
  p_customer_district text,
  p_customer_address  text,
  p_customer_note     text,
  p_coupon_code       text,
  p_payment_method    text,
  p_payment_plan      text,
  p_items             jsonb,
  p_idempotency_key   text DEFAULT NULL,
  p_client_ip_hash    text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now          timestamptz := now();
  v_phone        text;
  v_name         text := public.sb_clean_text(p_customer_name);
  v_district     text := public.sb_clean_text(p_customer_district);
  v_address      text := public.sb_clean_text(p_customer_address);
  v_note         text := nullif(public.sb_clean_text(p_customer_note), '');
  v_idem         text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_existing     public.orders;
  v_quote        jsonb;
  v_item         jsonb;
  v_qty          integer;
  v_order_id     text;
  v_code         text;
  v_order        public.orders;
  v_recent_phone integer;
  v_recent_ip    integer;
  v_score        integer := 0;
  v_reasons      text[]  := ARRAY[]::text[];
  v_suspicious   boolean := false;
  v_total        numeric(12, 2);
  v_attempt      integer;
  v_src_notif    record;
BEGIN
  v_phone := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  IF v_phone LIKE '8801%' AND length(v_phone) = 13 THEN v_phone := substr(v_phone, 3); END IF;
  IF v_phone !~ '^01[3-9][0-9]{8}$' THEN PERFORM public.sb_fail('Please enter a valid Bangladeshi mobile number'); END IF;
  IF length(v_name) < 2 OR length(v_name) > 80 THEN PERFORM public.sb_fail('Please enter your full name'); END IF;
  IF length(v_district) < 2 OR length(v_district) > 80 THEN PERFORM public.sb_fail('Please enter your district / area'); END IF;
  IF length(v_address) < 8 OR length(v_address) > 350 THEN PERFORM public.sb_fail('Please provide a complete delivery address'); END IF;
  IF v_note IS NOT NULL AND length(v_note) > 300 THEN PERFORM public.sb_fail('Order note is too long'); END IF;
  IF v_idem IS NOT NULL AND (length(v_idem) < 8 OR length(v_idem) > 100) THEN PERFORM public.sb_fail('Invalid request key'); END IF;
  IF p_client_ip_hash IS NOT NULL AND length(p_client_ip_hash) > 64 THEN PERFORM public.sb_fail('Invalid client reference'); END IF;

  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.orders WHERE idempotency_key = v_idem;
    IF FOUND THEN
      IF v_existing.customer_phone <> v_phone THEN PERFORM public.sb_fail('Invalid request key'); END IF;
      RETURN public._sb_order_summary(v_existing) || jsonb_build_object('idempotent', true);
    END IF;
  END IF;

  IF p_payment_method = 'cod' AND EXISTS (
    SELECT 1 FROM public.cod_blocked_phones cbp WHERE cbp.phone_normalized = v_phone
  ) THEN
    PERFORM public.sb_fail('Cash on Delivery is unavailable for this mobile number. Please choose prepaid payment.');
  END IF;

  SELECT count(*) INTO v_recent_phone FROM public.orders
   WHERE customer_phone = v_phone AND created_at >= v_now - interval '3 hours';
  IF v_recent_phone >= 5 THEN
    PERFORM public.sb_fail('Too many orders from this number. Please wait before placing another order.');
  END IF;
  IF p_client_ip_hash IS NOT NULL THEN
    SELECT count(*) INTO v_recent_ip FROM public.orders
     WHERE client_ip_hash = p_client_ip_hash AND created_at >= v_now - interval '1 hour';
    IF v_recent_ip >= 10 THEN
      PERFORM public.sb_fail('Too many orders from your connection. Please try again later.');
    END IF;
  END IF;

  v_quote := public._sb_quote_order(p_items, p_delivery_zone, p_coupon_code, p_payment_method, p_payment_plan);
  v_total := (v_quote ->> 'totalAmount')::numeric;

  -- Deterministic lock ordering (prevents concurrent multi-item deadlocks) + isolated source pre-order stock decrement
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(v_quote -> '_internalItems')
    ORDER BY (value ->> 'productId'), (value ->> 'variantId')
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF coalesce((v_item ->> '_usesBatchCapacity')::boolean, false) THEN
      UPDATE public.products
         SET batch_booked_qty = batch_booked_qty + v_qty, updated_at = now()
       WHERE id = (v_item ->> 'productId')
         AND batch_booked_qty + v_qty <= batch_target_qty
         AND (preorder_cutoff_at IS NULL OR preorder_cutoff_at > now());
      IF NOT FOUND THEN PERFORM public.sb_fail(format('%s: this batch is fully booked', v_item ->> 'productTitle')); END IF;
    ELSE
      UPDATE public.product_variants
         SET stock_qty = stock_qty - v_qty
       WHERE id = (v_item ->> 'variantId') AND stock_qty >= v_qty;
      IF NOT FOUND THEN PERFORM public.sb_fail(format('Insufficient stock for %s', v_item ->> 'productTitle')); END IF;
    END IF;
  END LOOP;

  IF (v_quote ->> 'couponId') IS NOT NULL THEN
    UPDATE public.coupons SET usage_count = usage_count + 1
     WHERE id = (v_quote ->> 'couponId') AND (max_uses IS NULL OR usage_count < max_uses);
    IF NOT FOUND THEN PERFORM public.sb_fail('This coupon code is invalid or has expired'); END IF;
  END IF;

  IF p_payment_method = 'cod' AND v_total > 5000 THEN
    v_score := v_score + 35; v_reasons := array_append(v_reasons, 'High-value COD order (> BDT 5,000)');
  END IF;
  IF v_recent_phone >= 2 THEN
    v_score := v_score + 25; v_reasons := array_append(v_reasons, 'Multiple orders from same phone within 3 hours');
  END IF;
  IF p_delivery_zone = 'inside_dhaka' AND v_district !~* 'dhaka' THEN
    v_score := v_score + 20; v_reasons := array_append(v_reasons, 'Inside-Dhaka zone selected for non-Dhaka district');
  END IF;
  v_suspicious := v_score >= 35;

  v_order_id := 'ord-' || replace(gen_random_uuid()::text, '-', '');
  FOR v_attempt IN 1 .. 5 LOOP
    v_code := 'SB-' || to_char(v_now, 'YYMM') || '-' || public._sb_random_code(12);
    BEGIN
      INSERT INTO public.orders (
        id, order_code, customer_name, customer_phone, delivery_zone, customer_district,
        customer_address, customer_note, subtotal, delivery_charge, discount_amount, coupon_code,
        weight_adjustment_amount, total_amount, advance_paid, due_amount, payable_now,
        payment_method, payment_plan, payment_status, order_status, has_preorder_items, items,
        fraud_risk_score, is_suspicious, review_reasons, is_phone_verified, verification_method,
        idempotency_key, client_ip_hash, created_at, updated_at
      ) VALUES (
        v_order_id, v_code, v_name, v_phone, p_delivery_zone, v_district,
        v_address, v_note, (v_quote ->> 'subtotal')::numeric, (v_quote ->> 'deliveryCharge')::numeric,
        (v_quote ->> 'discountAmount')::numeric, v_quote ->> 'couponCode',
        0, v_total, 0, v_total, (v_quote ->> 'payableNow')::numeric,
        p_payment_method, p_payment_plan, 'pending', 'pending', (v_quote ->> 'hasPreorder')::boolean,
        v_quote -> 'items',
        v_score, v_suspicious, to_jsonb(v_reasons), false, 'unverified',
        v_idem, p_client_ip_hash, v_now, v_now
      );
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt = 5 THEN RAISE; END IF;
    END;
  END LOOP;

  INSERT INTO public.order_items (
    id, order_id, product_id, variant_id, product_title, product_title_bn, product_image,
    variant_label, cutting_preference, is_preorder, quantity, unit_price, line_total,
    owner_type, source_id, source_unit_price, source_line_total, collection_status
  )
  SELECT
    'item-' || replace(gen_random_uuid()::text, '-', ''),
    v_order_id,
    e ->> 'productId',
    e ->> 'variantId',
    e ->> 'productTitle',
    e ->> 'productTitleBn',
    e ->> 'productImage',
    e ->> 'variantLabel',
    nullif(e ->> 'cuttingPreference', ''),
    (e ->> 'isPreorder')::boolean,
    (e ->> 'quantity')::integer,
    (e ->> 'unitPrice')::numeric,
    (e ->> 'lineTotal')::numeric,
    coalesce(e ->> '_ownerType', 'admin'),
    nullif(e ->> '_sourceId', '')::uuid,
    coalesce((e ->> '_sourceUnitPrice')::numeric, 0),
    coalesce((e ->> '_sourceLineTotal')::numeric, 0),
    CASE WHEN coalesce(e ->> '_ownerType', 'admin') = 'source' THEN 'pending_collection' ELSE 'not_applicable' END
  FROM jsonb_array_elements(v_quote -> '_internalItems') AS e;

  FOR v_src_notif IN
    SELECT
      oi.source_id,
      s.user_id,
      sum(oi.quantity) AS total_qty,
      sum(oi.source_line_total) AS total_payable,
      string_agg(oi.quantity::text || 'x ' || oi.product_title || ' (' || oi.variant_label || ')', ', ' ORDER BY oi.id) AS summary_en,
      string_agg(oi.quantity::text || 'x ' || coalesce(nullif(oi.product_title_bn, ''), oi.product_title) || ' (' || oi.variant_label || ')', ', ' ORDER BY oi.id) AS summary_bn
    FROM public.order_items oi
    JOIN public.sources s ON s.id = oi.source_id
    WHERE oi.order_id = v_order_id
      AND oi.owner_type = 'source'
    GROUP BY oi.source_id, s.user_id
  LOOP
    PERFORM public._sb_notify(
      'source',
      v_src_notif.user_id,
      'order.source_new_order',
      'New Order Prep: ' || v_code,
      'নতুন অর্ডার প্রস্তুতি: ' || v_code,
      'Prepare ' || v_src_notif.summary_en || '. Your payable: BDT ' || round(v_src_notif.total_payable, 0)::text || '. Sadhyer Bazar will coordinate pickup.',
      v_src_notif.summary_bn || ' প্রস্তুত রাখুন। আপনার প্রাপ্য: ৳' || round(v_src_notif.total_payable, 0)::text || '। সাধ্যের বাজার সংগ্রহের সময় জানাবে।',
      '/source',
      jsonb_build_object(
        'orderCode', v_code,
        'totalQty', v_src_notif.total_qty,
        'sourcePayable', v_src_notif.total_payable
      )
    );
  END LOOP;

  SELECT * INTO v_order FROM public.orders WHERE id = v_order_id;
  RETURN public._sb_order_summary(v_order) || jsonb_build_object(
    'idempotent', false,
    'reviewReasons', to_jsonb(v_reasons),
    'fraudRiskScore', v_score
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._sb_cancel_order(p_order_id text, p_reason text, p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  r       record;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF v_order.order_status = 'cancelled' THEN RETURN jsonb_build_object('ok', true, 'idempotent', true); END IF;
  IF v_order.order_status IN ('shipped', 'delivered', 'returned') THEN
    PERFORM public.sb_fail('Shipped, delivered, or returned orders cannot be cancelled');
  END IF;
  IF v_order.advance_paid > 0 THEN
    PERFORM public.sb_fail('This order has received payment. Refund it first, then cancel it.');
  END IF;

  FOR r IN
    SELECT i.variant_id, i.product_id, i.quantity, i.is_preorder, i.owner_type
      FROM public.order_items i
     WHERE i.order_id = p_order_id
     ORDER BY i.product_id, i.variant_id
  LOOP
    IF r.owner_type = 'admin' AND r.is_preorder THEN
      UPDATE public.products SET batch_booked_qty = greatest(0, batch_booked_qty - r.quantity), updated_at = now()
       WHERE id = r.product_id;
    ELSE
      UPDATE public.product_variants SET stock_qty = stock_qty + r.quantity WHERE id = r.variant_id;
    END IF;
  END LOOP;

  IF v_order.coupon_code IS NOT NULL THEN
    UPDATE public.coupons SET usage_count = greatest(0, usage_count - 1) WHERE upper(code) = upper(v_order.coupon_code);
  END IF;

  UPDATE public.payment_attempts
     SET status = 'cancelled', failure_reason = coalesce(p_reason, 'order cancelled'), updated_at = now()
   WHERE order_id = p_order_id AND status IN ('created', 'redirected');

  UPDATE public.orders SET order_status = 'cancelled', updated_at = now() WHERE id = p_order_id;
  PERFORM public._sb_audit(p_actor, 'order.cancel', p_order_id, jsonb_build_object('reason', p_reason));
  RETURN jsonb_build_object('ok', true, 'orderCode', v_order.order_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_unpaid_online_orders(p_minutes integer DEFAULT 120)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  IF p_minutes < 30 THEN PERFORM public.sb_fail('p_minutes must be at least 30'); END IF;
  FOR r IN
    SELECT o.id FROM public.orders o
     WHERE o.payment_method IN ('bkash', 'nagad', 'qr_pay')
       AND o.payment_status IN ('pending', 'failed')
       AND o.order_status = 'pending'
       AND o.advance_paid = 0
       AND o.created_at < now() - make_interval(mins => p_minutes)
       AND NOT EXISTS (
         SELECT 1 FROM public.payment_attempts a
          WHERE a.order_id = o.id
            AND (a.status IN ('executing', 'needs_review')
                 OR (a.status IN ('created', 'redirected') AND a.created_at > now() - interval '45 minutes')))
  LOOP
    PERFORM public._sb_cancel_order(r.id, 'Expired: online payment was not completed', NULL);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Bangla QR Proof, Manual Payment Verification & TrxID Replay Fixes (P0-7, P1-4)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_manual_qr_payment_proof(
  p_order_id          text,
  p_order_code        text,
  p_channel           text,
  p_sender            text,
  p_trx_id            text,
  p_proof_url         text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order     public.orders;
  v_clean_trx text := upper(btrim(coalesce(p_trx_id, '')));
  v_proof     text := nullif(btrim(coalesce(p_proof_url, '')), '');
BEGIN
  IF v_clean_trx = '' OR char_length(v_clean_trx) < 4 OR char_length(v_clean_trx) > 64 THEN
    PERFORM public.sb_fail('Valid Transaction ID (TrxID, 4-64 characters) is required');
  END IF;

  IF v_proof IS NOT NULL THEN
    IF char_length(v_proof) > 500
       OR position('..' IN v_proof) > 0
       OR position('\' IN v_proof) > 0
       OR (v_proof !~ '^qr-proofs/[a-zA-Z0-9._/-]+$' AND v_proof !~* '^https://') THEN
      PERFORM public.sb_fail('Invalid payment proof attachment path');
    END IF;
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE id = p_order_id
     AND upper(order_code) = upper(btrim(coalesce(p_order_code, '')))
     FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Order not found or invalid credentials');
  END IF;

  IF v_order.payment_method <> 'qr_pay' THEN
    PERFORM public.sb_fail('This order does not use Bangla QR payment');
  END IF;
  IF v_order.order_status IN ('cancelled', 'returned', 'delivery_failed') THEN
    PERFORM public.sb_fail('Payment proof cannot be submitted for a closed order');
  END IF;
  IF v_order.payment_status NOT IN ('pending', 'failed') THEN
    PERFORM public.sb_fail('Payment proof has already been submitted or verified for this order');
  END IF;

  -- Case-insensitive cross-gateway replay guard
  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE upper(btrim(coalesce(manual_pay_trx_id, ''))) = v_clean_trx
      AND id <> v_order.id
  ) OR EXISTS (
    SELECT 1 FROM public.processed_webhook_events
    WHERE upper(btrim(transaction_id)) = v_clean_trx
  ) OR EXISTS (
    SELECT 1 FROM public.payment_transactions
    WHERE upper(btrim(transaction_id)) = v_clean_trx
      AND order_id <> v_order.id
  ) THEN
    PERFORM public.sb_fail('This Transaction ID has already been submitted for another order');
  END IF;

  UPDATE public.orders
     SET manual_pay_channel       = left(btrim(coalesce(p_channel, 'bangla_qr')), 40),
         manual_pay_sender        = left(btrim(coalesce(p_sender, '')), 50),
         manual_pay_trx_id        = v_clean_trx,
         manual_pay_proof_url     = v_proof,
         manual_pay_reject_reason = NULL,
         payment_status           = 'review_pending',
         updated_at               = now()
   WHERE id = v_order.id
   RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'success', true,
    'orderCode', v_order.order_code,
    'status', 'review_pending',
    'paymentStatus', 'review_pending'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_verify_manual_qr_payment(
  p_order_id text,
  p_action   text,
  p_actor    uuid,
  p_note     text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order      public.orders;
  v_ref        text;
  v_pay_amount numeric(10, 2);
  v_rows       integer;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_actor THEN
    PERFORM public.sb_fail('Actor mismatch');
  END IF;
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to verify QR payments');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR upper(order_code) = upper(btrim(coalesce(p_order_id, '')))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF v_order.order_status IN ('cancelled', 'returned', 'delivery_failed') THEN
    PERFORM public.sb_fail('Closed orders cannot be verified or reopened');
  END IF;

  IF p_action = 'verify_confirm' THEN
    IF v_order.payment_status = 'paid' OR v_order.due_amount <= 0 THEN
      PERFORM public.sb_fail('Order is already marked as paid');
    END IF;
    v_ref := upper(btrim(coalesce(v_order.manual_pay_trx_id, '')));
    IF v_ref = '' THEN PERFORM public.sb_fail('Order has no customer TrxID to verify'); END IF;

    -- Case-insensitive cross-gateway replay guard
    IF EXISTS (
      SELECT 1 FROM public.payment_transactions
      WHERE upper(btrim(transaction_id)) = v_ref AND order_id <> v_order.id
    ) OR EXISTS (
      SELECT 1 FROM public.processed_webhook_events
      WHERE upper(btrim(transaction_id)) = v_ref
    ) THEN
      PERFORM public.sb_fail('This transaction ID has already been credited to another order');
    END IF;

    -- P0-7 FIX: Respect `'advance'` payment plan — credit ONLY payable_now when advance_paid = 0!
    IF v_order.payment_plan = 'advance' AND coalesce(v_order.advance_paid, 0) = 0 AND coalesce(v_order.payable_now, 0) > 0 THEN
      v_pay_amount := least(v_order.due_amount, v_order.payable_now);
    ELSE
      v_pay_amount := v_order.due_amount;
    END IF;

    INSERT INTO public.processed_webhook_events (gateway, transaction_id, order_code, amount, currency, payload)
    VALUES ('manual_verify', v_ref, v_order.order_code, v_pay_amount, 'BDT',
            jsonb_build_object('actor', p_actor, 'channel', v_order.manual_pay_channel, 'plan', v_order.payment_plan, 'note', left(coalesce(p_note, ''), 300)))
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      PERFORM public.sb_fail('This transaction ID has already been credited to another order');
    END IF;

    v_order := public._sb_apply_payment(v_order.id, v_pay_amount, v_ref);

    UPDATE public.orders
       SET manual_pay_verified_at   = now(),
           manual_pay_verified_by   = p_actor,
           manual_pay_reject_reason = NULL,
           updated_at               = now()
     WHERE id = v_order.id
     RETURNING * INTO v_order;

    INSERT INTO public.payment_transactions (
      id, order_id, order_code, gateway, transaction_id, validation_id,
      amount, currency, status, verified_at, created_at
    ) VALUES (
      'tx-qr-' || replace(gen_random_uuid()::text, '-', ''),
      v_order.id, v_order.order_code, 'manual_verify', v_ref,
      'QR:' || p_actor::text, v_pay_amount, 'BDT', 'validated', now(), now()
    );

    PERFORM public._sb_audit(p_actor, 'order.verify_qr_payment', v_order.id,
      jsonb_build_object('action', p_action, 'trxId', v_ref, 'amount', v_pay_amount, 'paymentStatus', v_order.payment_status, 'note', left(coalesce(p_note, ''), 300)));
  ELSIF p_action = 'reject_mismatch' THEN
    UPDATE public.orders
       SET payment_status           = 'failed',
           manual_pay_reject_reason = left(coalesce(nullif(btrim(p_note), ''), 'TrxID not found in statement'), 300),
           updated_at               = now()
     WHERE id = v_order.id
     RETURNING * INTO v_order;

    PERFORM public._sb_audit(p_actor, 'order.reject_qr_payment', v_order.id,
      jsonb_build_object('action', p_action, 'reason', v_order.manual_pay_reject_reason));
  ELSE
    PERFORM public.sb_fail('Invalid QR verification action');
  END IF;

  RETURN public._sb_order_summary(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_mark_order_paid(
  p_order_id  text,
  p_amount    numeric,
  p_reference text,
  p_note      text,
  p_actor     uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_block text;
  v_rows  integer;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to mark payments received');
  END IF;
  IF length(v_ref) < 4 OR length(v_ref) > 64 THEN PERFORM public.sb_fail('Reference must be 4 to 64 characters'); END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR upper(order_code) = upper(btrim(coalesce(p_order_id, '')))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > v_order.due_amount THEN
    PERFORM public.sb_fail('Amount must be greater than zero and not exceed the amount due');
  END IF;
  v_block := public._sb_payment_blocker(v_order, p_amount);
  IF v_block IS NOT NULL THEN PERFORM public.sb_fail('Payment cannot be recorded: ' || v_block); END IF;

  INSERT INTO public.processed_webhook_events (gateway, transaction_id, order_code, amount, currency, payload)
  VALUES ('manual_verify', v_ref, v_order.order_code, p_amount, 'BDT',
          jsonb_build_object('actor', p_actor, 'note', left(coalesce(p_note, ''), 300)))
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN PERFORM public.sb_fail('This reference has already been used'); END IF;

  v_order := public._sb_apply_payment(v_order.id, p_amount, v_ref);

  INSERT INTO public.payment_transactions (id, order_id, order_code, gateway, transaction_id, validation_id,
                                           amount, currency, status, verified_at, created_at)
  VALUES ('tx-' || replace(gen_random_uuid()::text, '-', ''), v_order.id, v_order.order_code, 'manual_verify', v_ref,
          'ADMIN:' || p_actor::text, p_amount, 'BDT', 'validated', now(), now());

  PERFORM public._sb_audit(p_actor, 'order.mark_paid', v_order.id,
    jsonb_build_object('amount', p_amount, 'reference', v_ref, 'note', left(coalesce(p_note, ''), 300)));
  RETURN public._sb_order_summary(v_order);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Order Status, Logistics, Weight Adjuster, Collection & Consignments (P1-3, P1-12)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_adjust_order_weight(
  p_order_id   text,
  p_adjustment numeric,
  p_note       text,
  p_actor      uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_total numeric(10, 2);
  v_due   numeric(10, 2);
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to adjust order billing');
  END IF;
  IF p_adjustment IS NULL OR abs(p_adjustment) > 5000 THEN PERFORM public.sb_fail('Adjustment must be within +/- BDT 5,000'); END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR upper(order_code) = upper(btrim(coalesce(p_order_id, '')))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF v_order.order_status IN ('cancelled', 'delivered', 'returned', 'delivery_failed') THEN
    PERFORM public.sb_fail('This order can no longer be adjusted');
  END IF;

  v_total := greatest(0, v_order.subtotal - v_order.discount_amount + v_order.delivery_charge + p_adjustment);
  IF v_total < v_order.advance_paid THEN
    PERFORM public.sb_fail('Adjusted total cannot be lower than the amount already paid by the customer');
  END IF;
  v_due := greatest(0, v_total - v_order.advance_paid);

  UPDATE public.orders
     SET weight_adjustment_amount = p_adjustment,
         weight_adjustment_note   = left(public.sb_clean_text(p_note), 300),
         total_amount             = v_total,
         due_amount               = v_due,
         payment_status           = CASE
           WHEN v_due = 0 AND advance_paid > 0 THEN 'paid'
           WHEN v_due > 0 AND payment_status = 'paid' THEN 'advance_paid'
           ELSE payment_status END,
         updated_at               = now()
   WHERE id = v_order.id
   RETURNING * INTO v_order;

  PERFORM public._sb_audit(p_actor, 'order.adjust_weight', v_order.id, jsonb_build_object('adjustment', p_adjustment));
  RETURN public._sb_order_summary(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_order_status(
  p_order_id   text,
  p_new_status text,
  p_actor      uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order    public.orders;
  v_is_owner boolean := false;
  v_flow     text[] := ARRAY[
    'pending', 'confirmed', 'awaiting_collection', 'collected',
    'processing', 'shipped', 'delivered'
  ];
  v_old      integer;
  v_new      integer;
  v_prev     text;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  v_is_owner := public.is_owner_admin_id(p_actor);

  IF p_new_status IS NULL OR p_new_status NOT IN (
    'pending', 'confirmed', 'awaiting_collection', 'collected',
    'processing', 'shipped', 'delivered', 'cancelled', 'delivery_failed', 'returned'
  ) THEN
    PERFORM public.sb_fail('Invalid order status');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR upper(order_code) = upper(btrim(coalesce(p_order_id, '')))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;

  v_prev := v_order.order_status;

  -- Check terminal state FIRST so `returned -> cancelled` is impossible!
  IF v_prev IN ('cancelled', 'returned') THEN
    PERFORM public.sb_fail('Cancelled or returned orders cannot be reopened');
  END IF;

  IF p_new_status = 'cancelled' THEN
    IF NOT v_is_owner THEN
      PERFORM public.sb_fail('Only Owner Admin can cancel customer orders');
    END IF;
    RETURN public._sb_cancel_order(v_order.id, 'Cancelled by admin', p_actor);
  END IF;

  IF p_new_status IN ('delivery_failed', 'returned') THEN
    IF v_prev NOT IN ('shipped', 'delivered', 'delivery_failed') THEN
      PERFORM public.sb_fail('Order must be shipped or delivered before marking delivery failed or returned');
    END IF;
    -- S8: Marking `returned` (or post-delivery failure) voids source payouts -> strictly Owner-only!
    IF (p_new_status = 'returned' OR v_prev = 'delivered') AND NOT v_is_owner THEN
      PERFORM public.sb_fail('Only Owner Admin can mark an order returned or reverse a delivered order');
    END IF;

    UPDATE public.orders
       SET order_status = p_new_status,
           updated_at   = now()
     WHERE id = v_order.id
     RETURNING * INTO v_order;

    PERFORM public._sb_log_transition('order', v_order.id, v_prev, p_new_status, p_actor, 'Admin marked ' || p_new_status);
    PERFORM public._sb_audit(p_actor, 'order.status', v_order.id, jsonb_build_object('from', v_prev, 'to', p_new_status));
    RETURN CASE WHEN v_is_owner THEN public._sb_order_summary(v_order) ELSE public._sb_order_logistics_summary(v_order) END;
  END IF;

  IF v_prev = 'delivery_failed' THEN
    IF p_new_status NOT IN ('shipped', 'delivered') THEN
      PERFORM public.sb_fail('Failed deliveries can only move to shipped, delivered, or returned');
    END IF;
  ELSE
    v_old := array_position(v_flow, v_prev);
    v_new := array_position(v_flow, p_new_status);
    IF v_old IS NULL OR v_new IS NULL OR v_new <= v_old THEN
      PERFORM public.sb_fail('Order status can only move forward');
    END IF;
    -- P1-4 FIX: Include `qr_pay` so unpaid Bangla QR orders cannot be confirmed/shipped/delivered!
    IF v_new >= 2 AND v_order.payment_method IN ('bkash', 'nagad', 'qr_pay') AND v_order.payment_status NOT IN ('advance_paid', 'paid') THEN
      PERFORM public.sb_fail('This online order has no verified payment yet');
    END IF;
  END IF;

  UPDATE public.orders
     SET order_status = p_new_status,
         delivered_at = CASE WHEN p_new_status = 'delivered' THEN coalesce(delivered_at, now()) ELSE delivered_at END,
         updated_at   = now()
   WHERE id = v_order.id
   RETURNING * INTO v_order;

  PERFORM public._sb_log_transition('order', v_order.id, v_prev, p_new_status, p_actor, 'Admin order status update');
  PERFORM public._sb_audit(p_actor, 'order.status', v_order.id, jsonb_build_object('from', v_prev, 'to', p_new_status));
  RETURN CASE WHEN v_is_owner THEN public._sb_order_summary(v_order) ELSE public._sb_order_logistics_summary(v_order) END;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_logistics(
  p_order_id text, p_courier text, p_tracking_ref text, p_rider_name text, p_rider_phone text, p_actor uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order    public.orders;
  v_is_owner boolean := false;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  v_is_owner := public.is_owner_admin_id(p_actor);

  UPDATE public.orders
     SET courier_name       = nullif(left(public.sb_clean_text(p_courier), 80), ''),
         tracking_reference = nullif(left(public.sb_clean_text(p_tracking_ref), 80), ''),
         rider_name         = nullif(left(public.sb_clean_text(p_rider_name), 80), ''),
         rider_phone        = nullif(left(regexp_replace(coalesce(p_rider_phone, ''), '[^0-9+]', '', 'g'), 20), ''),
         updated_at         = now()
   WHERE (id = p_order_id OR upper(order_code) = upper(btrim(coalesce(p_order_id, ''))))
     AND order_status NOT IN ('cancelled', 'returned')
   RETURNING * INTO v_order;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found or closed'); END IF;

  PERFORM public._sb_audit(p_actor, 'order.assign_logistics', v_order.id, '{}'::jsonb);
  RETURN CASE WHEN v_is_owner THEN public._sb_order_summary(v_order) ELSE public._sb_order_logistics_summary(v_order) END;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_verify_cod_phone(p_order_id text, p_method text, p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order    public.orders;
  v_is_owner boolean := false;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  v_is_owner := public.is_owner_admin_id(p_actor);

  IF p_method IS NULL OR p_method NOT IN ('manual_call', 'sms_otp') THEN PERFORM public.sb_fail('Invalid verification method'); END IF;

  UPDATE public.orders
     SET is_phone_verified   = true,
         verification_method = p_method,
         order_status        = CASE WHEN order_status = 'pending' THEN 'confirmed' ELSE order_status END,
         updated_at          = now()
   WHERE (id = p_order_id OR upper(order_code) = upper(btrim(coalesce(p_order_id, ''))))
     AND order_status NOT IN ('cancelled', 'returned', 'delivery_failed')
     AND payment_method = 'cod'
   RETURNING * INTO v_order;
  IF NOT FOUND THEN PERFORM public.sb_fail('COD order not found or not eligible'); END IF;

  PERFORM public._sb_audit(p_actor, 'order.verify_cod_phone', v_order.id, jsonb_build_object('method', p_method));
  RETURN CASE WHEN v_is_owner THEN public._sb_order_summary(v_order) ELSE public._sb_order_logistics_summary(v_order) END;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_item_collection(
  p_order_item_id       text,
  p_status              text,
  p_actor               uuid,
  p_actual_weight_grams integer DEFAULT NULL,
  p_qc_note             text DEFAULT '',
  p_qc_photo_path       text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item       public.order_items;
  v_order      public.orders;
  v_src        public.sources;
  v_is_owner   boolean := false;
  v_note       text := left(public.sb_clean_text(p_qc_note), 500);
  v_photo      text := nullif(btrim(coalesce(p_qc_photo_path, '')), '');
  v_prev       text;
  v_payout_st  text;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  v_is_owner := public.is_owner_admin_id(p_actor);

  IF p_status NOT IN ('pending_collection', 'collected', 'qc_rejected', 'source_failed') THEN
    PERFORM public.sb_fail('Invalid collection status');
  END IF;

  IF v_photo IS NOT NULL AND (position('..' IN v_photo) > 0 OR position('\' IN v_photo) > 0 OR v_photo !~ '^qc/[a-zA-Z0-9._/-]+$') THEN
    PERFORM public.sb_fail('Invalid QC photo storage path');
  END IF;

  SELECT * INTO v_item FROM public.order_items WHERE id = p_order_item_id FOR UPDATE;
  IF NOT FOUND OR v_item.owner_type <> 'source' THEN
    PERFORM public.sb_fail('Source order item not found');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;
  SELECT * INTO v_src FROM public.sources WHERE id = v_item.source_id;
  v_prev := v_item.collection_status;

  -- S7/S8 Guard: Never mutate collection status after payout is settled, or by Moderator once shipped/delivered/closed!
  SELECT spi.status INTO v_payout_st FROM public.source_payout_items spi WHERE spi.order_item_id = v_item.id;
  IF v_payout_st = 'paid_to_source' THEN
    PERFORM public.sb_fail('Collection status cannot be changed after source payout is settled');
  END IF;

  IF v_order.order_status IN ('shipped', 'delivered', 'cancelled', 'returned') AND NOT v_is_owner THEN
    PERFORM public.sb_fail('Only Owner Admin can modify item collection status after shipment or closure');
  END IF;

  IF v_order.order_status IN ('cancelled', 'returned') THEN
    PERFORM public.sb_fail('Cannot update item collection status on a cancelled or returned order');
  END IF;

  IF p_status IN ('qc_rejected', 'source_failed') AND char_length(v_note) < 3 THEN
    PERFORM public.sb_fail('Please provide a brief QC or failure note (min 3 characters)');
  END IF;

  UPDATE public.order_items
     SET collection_status   = p_status,
         collected_at        = CASE WHEN p_status = 'collected' THEN coalesce(collected_at, now()) ELSE collected_at END,
         collected_by        = CASE WHEN p_status = 'collected' THEN p_actor ELSE collected_by END,
         actual_weight_grams = coalesce(p_actual_weight_grams, actual_weight_grams),
         qc_note             = CASE WHEN v_note <> '' THEN v_note ELSE qc_note END,
         qc_photo_path       = coalesce(v_photo, qc_photo_path)
   WHERE id = v_item.id
   RETURNING * INTO v_item;

  IF p_status = 'source_failed' AND v_prev <> 'source_failed' AND v_src.id IS NOT NULL THEN
    UPDATE public.sources
       SET failed_fulfillment_count = failed_fulfillment_count + 1,
           updated_at = now()
     WHERE id = v_src.id;
  END IF;

  IF v_src.user_id IS NOT NULL AND p_status <> v_prev THEN
    IF p_status = 'collected' THEN
      PERFORM public._sb_notify(
        'source', v_src.user_id, 'order.item_collected',
        'Item Collected: ' || v_order.order_code,
        'পণ্য সংগ্রহ সম্পন্ন: ' || v_order.order_code,
        v_item.quantity::text || 'x ' || v_item.product_title || ' (' || v_item.variant_label || ') collected successfully.',
        v_item.quantity::text || 'x ' || coalesce(nullif(v_item.product_title_bn, ''), v_item.product_title) || ' সফলভাবে সংগ্রহ করা হয়েছে।',
        '/source',
        jsonb_build_object('orderCode', v_order.order_code, 'orderItemId', v_item.id)
      );
    ELSIF p_status IN ('qc_rejected', 'source_failed') THEN
      PERFORM public._sb_notify(
        'source', v_src.user_id, 'order.item_' || p_status,
        'Collection Issue: ' || v_order.order_code,
        'সংগ্রহ সংক্রান্ত সমস্যা: ' || v_order.order_code,
        v_item.product_title || ' marked ' || replace(p_status, '_', ' ') || '. Note: ' || v_note || ' (No payout for rejected/unfulfilled items.)',
        coalesce(nullif(v_item.product_title_bn, ''), v_item.product_title) || ' বাতিল হয়েছে। কারণ: ' || v_note,
        '/source',
        jsonb_build_object('orderCode', v_order.order_code, 'orderItemId', v_item.id, 'status', p_status)
      );
    END IF;
  END IF;

  PERFORM public._sb_log_transition('order', v_item.order_id, v_prev, p_status, p_actor, v_note, jsonb_build_object('orderItemId', v_item.id));
  PERFORM public._sb_audit(p_actor, 'order_item.collection', v_item.id, jsonb_build_object(
    'orderId', v_item.order_id,
    'from', v_prev,
    'to', p_status,
    'actualWeightGrams', v_item.actual_weight_grams,
    'hasQcPhoto', (v_item.qc_photo_path IS NOT NULL),
    'note', v_note
  ));

  RETURN jsonb_build_object(
    'id', v_item.id,
    'orderId', v_item.order_id,
    'collectionStatus', v_item.collection_status,
    'collectedAt', v_item.collected_at,
    'qcNote', v_item.qc_note,
    'hasQcPhoto', (v_item.qc_photo_path IS NOT NULL AND btrim(v_item.qc_photo_path) <> ''),
    'actualWeightGrams', v_item.actual_weight_grams
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_courier_consignment(
  p_actor          uuid,
  p_order_id       text,
  p_provider       text,
  p_consignment_id text  DEFAULT '',
  p_tracking_code  text  DEFAULT '',
  p_status         text  DEFAULT 'created',
  p_raw_response   jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ord      public.orders;
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_status   text := lower(btrim(coalesce(p_status, 'created')));
  v_cid      text := left(public.sb_clean_text(p_consignment_id), 120);
  v_track    text := left(public.sb_clean_text(p_tracking_code), 120);
  v_cod      numeric(12, 2);
  v_row      public.courier_consignments;
  v_label    text;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Staff or Owner Admin privileges required');
  END IF;

  IF v_provider NOT IN ('steadfast', 'pathao', 'redx', 'manual') THEN
    PERFORM public.sb_fail('Unsupported courier provider');
  END IF;
  IF v_status NOT IN ('created', 'in_transit', 'delivered', 'partial_delivered', 'returned', 'cancelled', 'failed') THEN
    PERFORM public.sb_fail('Unsupported consignment status');
  END IF;

  SELECT * INTO v_ord FROM public.orders
   WHERE id = btrim(coalesce(p_order_id, ''))
      OR upper(order_code) = upper(btrim(coalesce(p_order_id, '')))
     FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Order not found');
  END IF;
  IF v_ord.order_status IN ('cancelled', 'returned', 'delivered') THEN
    PERFORM public.sb_fail('Cannot create courier consignment for a cancelled, returned, or delivered order');
  END IF;
  IF v_ord.payment_method IN ('bkash', 'nagad', 'qr_pay') AND v_ord.payment_status NOT IN ('advance_paid', 'paid') THEN
    PERFORM public.sb_fail('Online order must have verified payment before courier consignment booking');
  END IF;

  v_cod := greatest(0, coalesce(v_ord.due_amount, 0));

  INSERT INTO public.courier_consignments (
    order_id, order_code, provider, consignment_id, tracking_code,
    status, cod_amount, recipient_district, raw_response, created_by
  ) VALUES (
    v_ord.id, v_ord.order_code, v_provider, v_cid, v_track,
    v_status, v_cod, coalesce(v_ord.customer_district, ''), coalesce(p_raw_response, '{}'::jsonb), p_actor
  )
  RETURNING * INTO v_row;

  v_label := CASE v_provider
    WHEN 'steadfast' THEN 'Steadfast Courier'
    WHEN 'pathao' THEN 'Pathao Parcel'
    WHEN 'redx' THEN 'RedX Logistics'
    ELSE 'Manual Courier'
  END;

  UPDATE public.orders
     SET courier_name       = v_label,
         tracking_reference = CASE WHEN v_track <> '' THEN v_track ELSE tracking_reference END,
         updated_at         = now()
   WHERE id = v_ord.id;

  PERFORM public._sb_audit(p_actor, 'courier.consignment_recorded', v_ord.order_code, jsonb_build_object(
    'consignmentRowId', v_row.id,
    'provider', v_provider,
    'consignmentId', v_cid,
    'trackingCode', v_track,
    'status', v_status
  ));

  RETURN jsonb_build_object(
    'id', v_row.id,
    'orderId', v_row.order_id,
    'orderCode', v_row.order_code,
    'provider', v_row.provider,
    'consignmentId', v_row.consignment_id,
    'trackingCode', v_row.tracking_code,
    'status', v_row.status,
    'codAmount', CASE WHEN public.is_owner_admin_id(p_actor) THEN v_row.cod_amount ELSE NULL END,
    'recipientDistrict', v_row.recipient_district,
    'createdAt', v_row.created_at
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Scoped Notifications Read, Product Unhide, COD Validation (P1-3, P1-11, P1-12)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_notifications_read(
  p_actor          uuid,
  p_recipient_type text,
  p_ids            uuid[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count    integer := 0;
  v_is_owner boolean := false;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  IF p_recipient_type = 'admin' THEN
    IF NOT public.is_staff_or_admin_id(p_actor) THEN
      PERFORM public.sb_fail('Active admin or moderator privileges required');
    END IF;
    v_is_owner := public.is_owner_admin_id(p_actor);

    UPDATE public.notifications SET read_at = now()
     WHERE recipient_type IN ('admin', 'moderator')
       AND (recipient_user_id IS NULL OR recipient_user_id = p_actor)
       AND read_at IS NULL
       AND (v_is_owner OR event_key IN ('product.submitted_for_review', 'order.new_source_order'))
       AND (p_ids IS NULL OR id = ANY(p_ids));
    GET DIAGNOSTICS v_count = ROW_COUNT;
  ELSIF p_recipient_type = 'source' THEN
    UPDATE public.notifications SET read_at = now()
     WHERE recipient_type = 'source'
       AND recipient_user_id = p_actor
       AND read_at IS NULL
       AND (p_ids IS NULL OR id = ANY(p_ids));
    GET DIAGNOSTICS v_count = ROW_COUNT;
  ELSE
    PERFORM public.sb_fail('Invalid recipient type');
  END IF;

  RETURN jsonb_build_object('markedRead', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_publish_source_product(
  p_actor          uuid,
  p_product_id     text,
  p_action         text,
  p_selling_price  numeric DEFAULT NULL,
  p_variant_prices jsonb DEFAULT NULL,
  p_note           text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod      public.products;
  v_src       public.sources;
  v_note      text := left(public.sb_clean_text(p_note), 600);
  v_new_stat  text;
  v_active    boolean;
  v_pub_vars  jsonb;
  v_vp        record;
  v_var_count integer := 0;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Only Owner Admin can set selling prices and publish source products');
  END IF;

  SELECT * INTO v_prod FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND OR v_prod.owner_type <> 'source' THEN
    PERFORM public.sb_fail('Source product not found');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE id = v_prod.source_id;
  IF NOT FOUND THEN PERFORM public.sb_fail('Linked source not found'); END IF;

  IF p_action = 'publish' THEN
    IF v_src.status <> 'approved' THEN
      PERFORM public.sb_fail('Cannot publish product while source is not approved');
    END IF;
    IF p_selling_price IS NULL OR p_selling_price <= 0 THEN
      PERFORM public.sb_fail('A positive selling price is required to publish');
    END IF;

    FOR v_vp IN SELECT id, price FROM public.product_variants WHERE product_id = v_prod.id FOR UPDATE
    LOOP
      UPDATE public.product_variants SET
        price = greatest(1, coalesce((p_variant_prices ->> v_vp.id)::numeric, p_selling_price))
      WHERE id = v_vp.id;
    END LOOP;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', pv.id,
      'label', pv.label,
      'labelBn', pv.label_bn,
      'weightGrams', pv.weight_grams,
      'price', pv.price,
      'compareAtPrice', pv.compare_at_price,
      'stockQty', pv.stock_qty,
      'isDefault', pv.is_default
    ) ORDER BY pv.is_default DESC, pv.id), '[]'::jsonb)
    INTO v_pub_vars
    FROM public.product_variants pv
    WHERE pv.product_id = v_prod.id;

    v_new_stat := 'published';
    v_active := true;

    UPDATE public.products SET
      variants          = v_pub_vars,
      approval_status   = v_new_stat,
      is_active         = v_active,
      admin_review_note = v_note,
      approved_at       = now(),
      approved_by       = p_actor,
      updated_at        = now()
    WHERE id = v_prod.id;

    PERFORM public._sb_notify(
      'source', v_src.user_id, 'product.published',
      'Product Published: ' || v_prod.title,
      'আপনার পণ্য প্রকাশিত হয়েছে: ' || v_prod.title_bn,
      'Your product "' || v_prod.title || '" has been approved and published on Sadhyer Bazar.',
      'আপনার "' || v_prod.title_bn || '" পণ্যটি অনুমোদিত হয়ে সাধ্যের বাজারে প্রকাশিত হয়েছে।',
      '/source',
      jsonb_build_object('productId', v_prod.id)
    );
  ELSIF p_action IN ('request_revision', 'reject', 'hide', 'unhide') THEN
    IF p_action IN ('request_revision', 'reject') AND char_length(v_note) < 3 THEN
      PERFORM public.sb_fail('A review note / reason is required');
    END IF;

    -- P1-11 FIX: Strict unhide guard — only previously hidden products from approved sources with positive prices!
    IF p_action = 'unhide' THEN
      IF v_prod.approval_status <> 'hidden' THEN
        PERFORM public.sb_fail('Only hidden products can be unhidden; use publish with a selling price instead');
      END IF;
      IF v_src.status <> 'approved' THEN
        PERFORM public.sb_fail('Cannot unhide product while source is not approved');
      END IF;
      SELECT count(*) INTO v_var_count FROM public.product_variants WHERE product_id = v_prod.id;
      IF v_var_count = 0 OR EXISTS (
        SELECT 1 FROM public.product_variants WHERE product_id = v_prod.id AND (price IS NULL OR price <= 0)
      ) THEN
        PERFORM public.sb_fail('Cannot unhide product without valid positive selling prices on all variants');
      END IF;
    END IF;

    v_new_stat := CASE p_action
      WHEN 'request_revision' THEN 'revision_requested'
      WHEN 'reject'           THEN 'rejected'
      WHEN 'hide'             THEN 'hidden'
      WHEN 'unhide'           THEN 'published'
    END;
    v_active := (v_new_stat = 'published');

    UPDATE public.products SET
      approval_status   = v_new_stat,
      is_active         = v_active,
      admin_review_note = CASE WHEN v_note <> '' THEN v_note ELSE admin_review_note END,
      updated_at        = now()
    WHERE id = v_prod.id;

    PERFORM public._sb_notify(
      'source', v_src.user_id, 'product.' || p_action,
      'Product Update: ' || v_prod.title,
      'পণ্যের আপডেট: ' || v_prod.title_bn,
      'Status changed to ' || v_new_stat || CASE WHEN v_note <> '' THEN '. Note: ' || v_note ELSE '' END,
      'স্ট্যাটাস পরিবর্তন হয়েছে (' || v_new_stat || ')' || CASE WHEN v_note <> '' THEN '। নোট: ' || v_note ELSE '' END,
      '/source',
      jsonb_build_object('productId', v_prod.id, 'status', v_new_stat)
    );
  ELSE
    PERFORM public.sb_fail('Invalid product review action');
  END IF;

  PERFORM public._sb_log_transition('product', v_prod.id, v_prod.approval_status, v_new_stat, p_actor, v_note);
  PERFORM public._sb_audit(p_actor, 'product.' || p_action, v_prod.id, jsonb_build_object(
    'from', v_prod.approval_status,
    'to', v_new_stat,
    'sellingPrice', p_selling_price
  ));

  RETURN jsonb_build_object('id', v_prod.id, 'approvalStatus', v_new_stat, 'isActive', v_active);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_cod_block(
  p_actor  uuid,
  p_phone  text,
  p_block  boolean,
  p_reason text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_phone  text := public._sb_normalize_bd_mobile(p_phone);
  v_reason text := left(public.sb_clean_text(p_reason), 300);
  v_failed integer := 0;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to manage COD blocklist');
  END IF;
  IF v_phone IS NULL OR v_phone !~ '^01[3-9][0-9]{8}$' THEN
    PERFORM public.sb_fail('Please provide a valid Bangladeshi mobile number');
  END IF;

  IF p_block THEN
    SELECT count(*) INTO v_failed
      FROM public.orders o
     WHERE o.customer_phone = v_phone
       AND o.order_status IN ('delivery_failed', 'returned', 'cancelled');

    INSERT INTO public.cod_blocked_phones (phone_normalized, reason, failed_delivery_count, blocked_by, blocked_at)
    VALUES (v_phone, coalesce(nullif(v_reason, ''), 'Repeat COD refusal / delivery failure'), v_failed, p_actor, now())
    ON CONFLICT (phone_normalized) DO UPDATE SET
      reason                = EXCLUDED.reason,
      failed_delivery_count = EXCLUDED.failed_delivery_count,
      blocked_by            = EXCLUDED.blocked_by,
      blocked_at            = now();

    PERFORM public._sb_audit(p_actor, 'customer.cod_blocked', v_phone, jsonb_build_object('reason', v_reason));
  ELSE
    DELETE FROM public.cod_blocked_phones WHERE phone_normalized = v_phone;
    PERFORM public._sb_audit(p_actor, 'customer.cod_unblocked', v_phone, jsonb_build_object('reason', v_reason));
  END IF;

  RETURN jsonb_build_object('phone', v_phone, 'isCodBlocked', p_block);
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Dhaka Timezone Accuracy: Monthly Statement (P0-5) & Profit Report (P2-2)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.source_get_monthly_statement(
  p_user_id uuid,
  p_year    integer DEFAULT NULL,
  p_month   integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src         public.sources;
  v_dhaka_now   timestamp := (now() AT TIME ZONE 'Asia/Dhaka');
  v_year        integer   := coalesce(p_year, extract(year FROM v_dhaka_now)::integer);
  v_month       integer   := coalesce(p_month, extract(month FROM v_dhaka_now)::integer);
  v_next_year   integer;
  v_next_month  integer;
  v_start       timestamptz;
  v_end         timestamptz;
  v_summary     jsonb;
  v_items       jsonb;
  v_payouts     jsonb;
  v_paid_month  numeric(12, 2) := 0;
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM public.sb_fail('Authentication required');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status NOT IN ('approved', 'suspended') THEN
    PERFORM public.sb_fail('Only approved or suspended sources may access monthly earnings statements');
  END IF;

  IF v_year < 2024 OR v_year > 2100 OR v_month < 1 OR v_month > 12 THEN
    PERFORM public.sb_fail('Invalid statement year or month');
  END IF;

  -- P0-5 FIX: Exact 1st-of-month to 1st-of-next-month in Asia/Dhaka regardless of UTC session TZ!
  v_next_year  := CASE WHEN v_month = 12 THEN v_year + 1 ELSE v_year END;
  v_next_month := CASE WHEN v_month = 12 THEN 1 ELSE v_month + 1 END;
  v_start := make_timestamptz(v_year, v_month, 1, 0, 0, 0, 'Asia/Dhaka');
  v_end   := make_timestamptz(v_next_year, v_next_month, 1, 0, 0, 0, 'Asia/Dhaka');

  SELECT coalesce(sum(sp.total_amount), 0)
    INTO v_paid_month
    FROM public.source_payouts sp
   WHERE sp.source_id = v_src.id
     AND sp.paid_at >= v_start
     AND sp.paid_at < v_end;

  SELECT jsonb_build_object(
    'totalOrders', count(DISTINCT spi.order_id)::integer,
    'totalUnits', coalesce(sum(oi.quantity), 0)::integer,
    'totalEarned', coalesce(sum(spi.amount) FILTER (WHERE spi.status <> 'voided'), 0),
    'totalPaidInMonth', v_paid_month,
    'readyForPayout', coalesce(sum(spi.amount) FILTER (
      WHERE spi.status = 'ready_for_payout'
         OR (spi.status = 'in_complaint_window' AND spi.eligible_at IS NOT NULL AND spi.eligible_at <= now())
    ), 0),
    'inWindow', coalesce(sum(spi.amount) FILTER (
      WHERE spi.status = 'in_complaint_window' AND (spi.eligible_at IS NULL OR spi.eligible_at > now())
    ), 0),
    'onHold', coalesce(sum(spi.amount) FILTER (WHERE spi.status = 'dispute_hold'), 0),
    'pendingDelivery', coalesce(sum(spi.amount) FILTER (WHERE spi.status = 'pending_delivery'), 0),
    'voidedAmount', coalesce(sum(spi.amount) FILTER (WHERE spi.status = 'voided'), 0)
  )
    INTO v_summary
    FROM public.source_payout_items spi
    JOIN public.order_items oi ON oi.id = spi.order_item_id
    JOIN public.orders o ON o.id = spi.order_id
   WHERE spi.source_id = v_src.id
     AND o.created_at >= v_start
     AND o.created_at < v_end;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'payoutItemId', spi.id,
    'orderCode', o.order_code,
    'createdAt', o.created_at,
    'deliveredAt', o.delivered_at,
    'orderStatus', o.order_status,
    'productTitle', oi.product_title,
    'productTitleBn', oi.product_title_bn,
    'variantLabel', oi.variant_label,
    'quantity', oi.quantity,
    'sourceUnitPrice', oi.source_unit_price,
    'amount', spi.amount,
    'status', spi.status,
    'effectiveStatus', CASE
      WHEN spi.status = 'in_complaint_window' AND spi.eligible_at IS NOT NULL AND spi.eligible_at <= now()
      THEN 'ready_for_payout'
      ELSE spi.status
    END,
    'eligibleAt', spi.eligible_at,
    'holdReason', spi.hold_reason,
    'payoutTrxRef', sp.transaction_ref,
    'paidAt', sp.paid_at
  ) ORDER BY o.created_at DESC, spi.created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM public.source_payout_items spi
    JOIN public.order_items oi ON oi.id = spi.order_item_id
    JOIN public.orders o ON o.id = spi.order_id
    LEFT JOIN public.source_payouts sp ON sp.id = spi.payout_id
   WHERE spi.source_id = v_src.id
     AND o.created_at >= v_start
     AND o.created_at < v_end;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', sp.id,
    'paidAt', sp.paid_at,
    'channel', sp.channel,
    'accountNumber', sp.account_number,
    'accountName', sp.account_name,
    'transactionRef', sp.transaction_ref,
    'totalAmount', sp.total_amount,
    'note', sp.note,
    'itemCount', (SELECT count(*)::integer FROM public.source_payout_items x WHERE x.payout_id = sp.id)
  ) ORDER BY sp.paid_at DESC), '[]'::jsonb)
    INTO v_payouts
    FROM public.source_payouts sp
   WHERE sp.source_id = v_src.id
     AND sp.paid_at >= v_start
     AND sp.paid_at < v_end;

  RETURN jsonb_build_object(
    'period', jsonb_build_object(
      'year', v_year,
      'month', v_month,
      'label', to_char(v_start AT TIME ZONE 'Asia/Dhaka', 'FMMonth YYYY'),
      'startAt', v_start,
      'endAt', v_end
    ),
    'source', jsonb_build_object(
      'id', v_src.id,
      'fullName', v_src.full_name,
      'fullNameBn', v_src.full_name_bn,
      'businessName', v_src.business_name,
      'businessNameBn', v_src.business_name_bn,
      'district', v_src.district,
      'payoutChannel', v_src.payout_channel,
      'payoutAccountNumber', v_src.payout_account_number,
      'payoutAccountName', v_src.payout_account_name
    ),
    'summary', v_summary,
    'items', v_items,
    'payouts', v_payouts
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_profit_report(
  p_actor     uuid,
  p_from_date date DEFAULT NULL,
  p_to_date   date DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_dhaka_today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_from_date   date := coalesce(p_from_date, v_dhaka_today - 30);
  v_to_date     date := coalesce(p_to_date, v_dhaka_today);
  v_from        timestamptz := (v_from_date::timestamp AT TIME ZONE 'Asia/Dhaka');
  v_to          timestamptz := ((v_to_date + 1)::timestamp AT TIME ZONE 'Asia/Dhaka');
  v_summary     jsonb;
  v_by_prod     jsonb;
  v_by_src      jsonb;
  v_daily       jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view profit & margin reports');
  END IF;

  WITH scoped_orders AS (
    SELECT *
    FROM public.orders o
    WHERE o.created_at >= v_from
      AND o.created_at < v_to
      AND o.order_status NOT IN ('cancelled', 'delivery_failed', 'returned')
  ),
  scoped_items AS (
    SELECT oi.*, o.order_status, o.created_at AS order_created_at
    FROM public.order_items oi
    JOIN scoped_orders o ON o.id = oi.order_id
    WHERE oi.collection_status NOT IN ('qc_rejected', 'source_failed')
  ),
  scoped_comp AS (
    SELECT coalesce(sum(oc.compensation_amount), 0) AS comp_total
    FROM public.order_complaints oc
    JOIN scoped_orders o ON o.id = oc.order_id
    WHERE oc.status IN ('resolved_refund', 'resolved_partial')
  ),
  order_agg AS (
    SELECT
      count(*) AS total_orders,
      count(*) FILTER (WHERE order_status = 'delivered') AS delivered_orders,
      coalesce(sum(subtotal), 0) AS gross_item_sales,
      coalesce(sum(discount_amount), 0) AS discounts,
      coalesce(sum(delivery_charge), 0) AS delivery_collected,
      coalesce(sum(total_amount), 0) AS total_billed,
      coalesce(sum(collection_cost + packaging_cost + actual_delivery_cost + gateway_fee_amount), 0) AS operating_costs
    FROM scoped_orders
  ),
  item_agg AS (
    SELECT
      coalesce(sum(line_total), 0) AS item_revenue,
      coalesce(sum(source_line_total), 0) AS source_payables,
      coalesce(sum(line_total) FILTER (WHERE owner_type = 'source'), 0) AS source_item_revenue,
      coalesce(sum(line_total) FILTER (WHERE owner_type = 'admin'), 0) AS admin_item_revenue
    FROM scoped_items
  )
  SELECT jsonb_build_object(
    'totalOrders', oa.total_orders,
    'deliveredOrders', oa.delivered_orders,
    'grossSales', oa.gross_item_sales,
    'totalBilled', oa.total_billed,
    'discounts', oa.discounts,
    'deliveryCollected', oa.delivery_collected,
    'sourceItemRevenue', ia.source_item_revenue,
    'adminItemRevenue', ia.admin_item_revenue,
    'sourcePayables', ia.source_payables,
    'operatingCosts', oa.operating_costs,
    'compensationRefunds', sc.comp_total,
    'grossMargin', (oa.gross_item_sales - oa.discounts - ia.source_payables),
    'trueNetProfit', (oa.total_billed - ia.source_payables - oa.operating_costs - sc.comp_total)
  )
  INTO v_summary
  FROM order_agg oa, item_agg ia, scoped_comp sc;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'productId', sub.product_id,
    'productTitle', sub.product_title,
    'ownerType', sub.owner_type,
    'unitsSold', sub.units_sold,
    'revenue', sub.revenue,
    'sourceCost', sub.source_cost,
    'grossMargin', (sub.revenue - sub.source_cost)
  ) ORDER BY sub.revenue DESC), '[]'::jsonb)
  INTO v_by_prod
  FROM (
    SELECT
      oi.product_id,
      max(oi.product_title) AS product_title,
      max(oi.owner_type) AS owner_type,
      sum(oi.quantity) AS units_sold,
      sum(oi.line_total) AS revenue,
      sum(oi.source_line_total) AS source_cost
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.created_at >= v_from AND o.created_at < v_to
      AND o.order_status NOT IN ('cancelled', 'delivery_failed', 'returned')
      AND oi.collection_status NOT IN ('qc_rejected', 'source_failed')
    GROUP BY oi.product_id
  ) sub;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'sourceId', sub.source_id,
    'sourceName', sub.full_name,
    'district', sub.district,
    'itemsSold', sub.items_sold,
    'retailRevenue', sub.retail_revenue,
    'sourcePayable', sub.source_payable,
    'grossMargin', (sub.retail_revenue - sub.source_payable)
  ) ORDER BY sub.retail_revenue DESC), '[]'::jsonb)
  INTO v_by_src
  FROM (
    SELECT
      s.id AS source_id,
      s.full_name,
      s.district,
      sum(oi.quantity) AS items_sold,
      sum(oi.line_total) AS retail_revenue,
      sum(oi.source_line_total) AS source_payable
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    JOIN public.sources s ON s.id = oi.source_id
    WHERE o.created_at >= v_from AND o.created_at < v_to
      AND oi.owner_type = 'source'
      AND o.order_status NOT IN ('cancelled', 'delivery_failed', 'returned')
      AND oi.collection_status NOT IN ('qc_rejected', 'source_failed')
    GROUP BY s.id, s.full_name, s.district
  ) sub;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'day', sub.day_key,
    'orders', sub.order_count,
    'totalBilled', sub.total_billed,
    'sourcePayables', sub.source_payables,
    'operatingCosts', sub.operating_costs,
    'netEstimate', (sub.total_billed - sub.source_payables - sub.operating_costs)
  ) ORDER BY sub.day_key DESC), '[]'::jsonb)
  INTO v_daily
  FROM (
    SELECT
      to_char(o.created_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS day_key,
      count(DISTINCT o.id) AS order_count,
      coalesce(sum(DISTINCT_O.total_amount), 0) AS total_billed,
      coalesce(sum(DISTINCT_O.op_cost), 0) AS operating_costs,
      coalesce(sum(DISTINCT_O.src_payable), 0) AS source_payables
    FROM (
      SELECT
        o2.id,
        o2.created_at,
        o2.total_amount,
        (o2.collection_cost + o2.packaging_cost + o2.actual_delivery_cost + o2.gateway_fee_amount) AS op_cost,
        coalesce((
          SELECT sum(oi2.source_line_total)
          FROM public.order_items oi2
          WHERE oi2.order_id = o2.id
            AND oi2.collection_status NOT IN ('qc_rejected', 'source_failed')
        ), 0) AS src_payable
      FROM public.orders o2
      WHERE o2.created_at >= v_from AND o2.created_at < v_to
        AND o2.order_status NOT IN ('cancelled', 'delivery_failed', 'returned')
    ) DISTINCT_O
    JOIN public.orders o ON o.id = DISTINCT_O.id
    GROUP BY to_char(o.created_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD')
  ) sub;

  RETURN jsonb_build_object(
    'fromDate', to_char(v_from_date, 'YYYY-MM-DD'),
    'toDate', to_char(v_to_date, 'YYYY-MM-DD'),
    'summary', v_summary,
    'byProduct', v_by_prod,
    'bySource', v_by_src,
    'daily', v_daily
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. DB-Layer Owner-Only Defense-in-Depth on Pre-Order CMS RPCs (P2-1)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_preorder_sync_product_dates(
  p_actor       uuid,
  p_cutoff      timestamptz,
  p_delivery    text,
  p_delivery_bn text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count    integer := 0;
  v_deliv    text := public.sb_clean_text(p_delivery);
  v_deliv_bn text := public.sb_clean_text(coalesce(p_delivery_bn, ''));
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;
  IF p_cutoff IS NULL THEN PERFORM public.sb_fail('Cut-off timestamp is required'); END IF;
  IF length(v_deliv) < 2 OR length(v_deliv) > 120 THEN PERFORM public.sb_fail('Expected delivery date must be 2-120 characters'); END IF;

  UPDATE public.products
     SET preorder_cutoff_at        = p_cutoff,
         expected_delivery_date    = v_deliv,
         expected_delivery_date_bn = CASE WHEN v_deliv_bn <> '' THEN v_deliv_bn ELSE expected_delivery_date_bn END,
         updated_at                = now()
   WHERE is_preorder = true
     AND owner_type = 'admin';

  GET DIAGNOSTICS v_count = ROW_COUNT;

  PERFORM public._sb_audit(p_actor, 'preorder.sync_product_dates', 'products', jsonb_build_object(
    'updated', v_count,
    'cutoffTime', p_cutoff,
    'expectedDeliveryDate', v_deliv,
    'expectedDeliveryDateBn', v_deliv_bn
  ));

  RETURN jsonb_build_object('updated', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_preorder_reset_batch_booked(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;

  UPDATE public.products
     SET batch_booked_qty = 0,
         updated_at       = now()
   WHERE is_preorder = true
     AND owner_type = 'admin';

  GET DIAGNOSTICS v_count = ROW_COUNT;

  PERFORM public._sb_audit(p_actor, 'preorder.reset_batch_booked', 'products', jsonb_build_object('reset', v_count));
  RETURN jsonb_build_object('reset', v_count);
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. Zero-Client-Trust RPC Lockdown (ALL 17f functions -> service_role ONLY)
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        '_sb_order_logistics_summary',
        'admin_lookup_by_email',
        '_sb_payment_blocker',
        'begin_payment_attempt',
        '_sb_quote_order',
        'create_order_server',
        '_sb_cancel_order',
        'expire_unpaid_online_orders',
        'submit_manual_qr_payment_proof',
        'admin_verify_manual_qr_payment',
        'admin_mark_order_paid',
        'admin_adjust_order_weight',
        'admin_set_order_status',
        'admin_assign_logistics',
        'admin_verify_cod_phone',
        'admin_update_item_collection',
        'admin_record_courier_consignment',
        'mark_notifications_read',
        'admin_publish_source_product',
        'admin_toggle_cod_block',
        'source_get_monthly_statement',
        'admin_get_profit_report',
        'admin_preorder_sync_product_dates',
        'admin_preorder_reset_batch_booked'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
