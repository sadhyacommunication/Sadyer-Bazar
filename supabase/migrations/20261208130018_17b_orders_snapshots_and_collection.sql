-- =============================================================================
-- MIGRATION 17b -- MULTI-SOURCE ORDER SNAPSHOTS, 12-CHAR ORDER CODES,
--                  EXTENDED ORDER STATUSES, COD CASH GATE & COLLECTION TRACKING
-- Phase 1 — Gate 1C (Safe, Idempotent, Zero-Client-Trust)
--
-- Prerequisites: Migration 17a applied.
-- Rollback for orders_order_status_check: docs/rollback/orders_status_check_rollback.sql
--
-- What this migration delivers:
--   1. Additive `public.orders` columns:
--      * Widen `orders_order_status_check` to 10 lifecycle states:
--        pending, confirmed, awaiting_collection, collected, processing,
--        shipped, delivered, cancelled, delivery_failed, returned
--      * `delivered_at`, `cod_collected_at`, `cod_collected_by`
--      * Operational cost tracking: `collection_cost`, `packaging_cost`,
--        `actual_delivery_cost`, `gateway_fee_amount`
--   2. Additive `public.order_items` columns + S2 column-level `source_unit_price` lock:
--      * Immutable order-time price snapshot (`owner_type`, `source_id`,
--        `source_unit_price`, `source_line_total`)
--      * Per-item collection & QC tracking (`collection_status`, `collected_at`,
--        `collected_by`, `qc_photo_path`, `qc_note`, `actual_weight_grams`,
--        `estimated_pickup_window`)
--      * Explicit column-level GRANT SELECT on `order_items` for `authenticated`
--        strictly EXCLUDING `source_unit_price` and `source_line_total`
--   3. Private Storage Bucket `order-qc-private` (public=false, 5 MB, jpg/png/webp)
--   4. `public.cod_blocked_phones` table (service_role-only COD refusal guard)
--   5. Updated `_sb_quote_order`, `quote_order_server`, `create_order_server`:
--      * 12-char CSPRNG Order Codes (`SB-YYMM-XXXXXXXXXXXX`, 60 bits entropy;
--        legacy 5-char & 10-char codes remain 100% trackable)
--      * Blocks `coming_soon` items when `coming_soon_order_mode = 'disabled'`
--      * Blocks COD for phones in `cod_blocked_phones`
--      * Snapshots frozen `source_unit_price` into `order_items` (NEVER into
--        public `orders.items` JSONB or `quote_order_server` responses!)
--      * Sends safe ZERO-PII, ZERO-retail-price in-app notification to each source
--   6. Extended `admin_set_order_status` + `admin_mark_cod_collected` +
--      `admin_update_item_collection` + `admin_get_collection_list` +
--      `source_list_my_orders` (ZERO customer PII, ZERO retail price)
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Additive Columns & Extended Status CHECK on `public.orders`
-- -----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivered_at         timestamptz,
  ADD COLUMN IF NOT EXISTS cod_collected_at     timestamptz,
  ADD COLUMN IF NOT EXISTS cod_collected_by     uuid,
  ADD COLUMN IF NOT EXISTS collection_cost      numeric(10, 2) NOT NULL DEFAULT 0 CHECK (collection_cost >= 0),
  ADD COLUMN IF NOT EXISTS packaging_cost       numeric(10, 2) NOT NULL DEFAULT 0 CHECK (packaging_cost >= 0),
  ADD COLUMN IF NOT EXISTS actual_delivery_cost numeric(10, 2) NOT NULL DEFAULT 0 CHECK (actual_delivery_cost >= 0),
  ADD COLUMN IF NOT EXISTS gateway_fee_amount   numeric(10, 2) NOT NULL DEFAULT 0 CHECK (gateway_fee_amount >= 0);

-- Backfill delivered_at on any historical delivered orders cleanly
UPDATE public.orders
   SET delivered_at = coalesce(updated_at, created_at)
 WHERE order_status = 'delivered'
   AND delivered_at IS NULL;

-- Drop any existing CHECK constraint on orders.order_status safely, then install canonical 10-value CHECK
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'orders'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%order_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_order_status_check
  CHECK (
    order_status IN (
      'pending',
      'confirmed',
      'awaiting_collection',
      'collected',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'delivery_failed',
      'returned'
    )
  )
  NOT VALID;

ALTER TABLE public.orders
  VALIDATE CONSTRAINT orders_order_status_check;

CREATE INDEX IF NOT EXISTS idx_orders_delivered_at
  ON public.orders (delivered_at) WHERE delivered_at IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Additive Columns on `public.order_items` & S2 Column-Level Lockdown
-- -----------------------------------------------------------------------------
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS owner_type              text NOT NULL DEFAULT 'admin'
    CHECK (owner_type IN ('admin', 'source')),
  ADD COLUMN IF NOT EXISTS source_id               uuid REFERENCES public.sources (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS source_unit_price       numeric(10, 2) NOT NULL DEFAULT 0 CHECK (source_unit_price >= 0),
  ADD COLUMN IF NOT EXISTS source_line_total       numeric(12, 2) NOT NULL DEFAULT 0 CHECK (source_line_total >= 0),
  ADD COLUMN IF NOT EXISTS collection_status       text NOT NULL DEFAULT 'not_applicable'
    CHECK (collection_status IN ('not_applicable', 'pending_collection', 'collected', 'qc_rejected', 'source_failed')),
  ADD COLUMN IF NOT EXISTS collected_at            timestamptz,
  ADD COLUMN IF NOT EXISTS collected_by            uuid,
  ADD COLUMN IF NOT EXISTS qc_photo_path           text,
  ADD COLUMN IF NOT EXISTS qc_note                 text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS actual_weight_grams     integer CHECK (actual_weight_grams IS NULL OR actual_weight_grams > 0),
  ADD COLUMN IF NOT EXISTS estimated_pickup_window text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_order_items_source
  ON public.order_items (source_id, collection_status) WHERE source_id IS NOT NULL;

-- S2: Column-level SELECT lockdown on order_items (excludes source_unit_price & source_line_total from authenticated)
REVOKE ALL ON public.order_items FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id, order_id, product_id, variant_id, product_title, product_title_bn,
  product_image, variant_label, cutting_preference, is_preorder,
  quantity, unit_price, line_total,
  owner_type, source_id, collection_status, collected_at, collected_by,
  qc_note, actual_weight_grams, estimated_pickup_window
) ON public.order_items TO authenticated;

GRANT ALL ON public.order_items TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Private Storage Bucket: `order-qc-private` (zero anon/auth policies)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE NOTICE 'Supabase Storage is not available: skipped order-qc-private bucket setup.';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'order-qc-private',
    'order-qc-private',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = 5242880,
        allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Not allowed to create bucket from SQL (%). Create private bucket "order-qc-private" in Dashboard -> Storage.', SQLERRM;
END $$;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  DROP POLICY IF EXISTS order_qc_public_read ON storage.objects;
  DROP POLICY IF EXISTS order_qc_auth_read   ON storage.objects;
  DROP POLICY IF EXISTS order_qc_auth_write  ON storage.objects;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped storage.objects policy cleanup for order-qc-private (%).', SQLERRM;
END $$;

-- -----------------------------------------------------------------------------
-- 4. COD Refusal Blocklist (`public.cod_blocked_phones`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cod_blocked_phones (
  phone_normalized      text PRIMARY KEY,
  reason                text NOT NULL DEFAULT '',
  failed_delivery_count integer NOT NULL DEFAULT 1 CHECK (failed_delivery_count >= 0),
  blocked_by            uuid,
  blocked_at            timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cod_blocked_phones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cod_blocked_phones FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cod_blocked_phones TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.cod_blocked_phones;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.cod_blocked_phones
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

-- -----------------------------------------------------------------------------
-- 5. Updated Order Summary, Quoting & Multi-Source Order Creation
-- -----------------------------------------------------------------------------

-- 5a. Update _sb_order_summary (strictly additive fields: deliveredAt, codCollectedAt)
CREATE OR REPLACE FUNCTION public._sb_order_summary(p_order public.orders)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'orderId',               p_order.id,
    'orderCode',             p_order.order_code,
    'subtotal',              p_order.subtotal,
    'deliveryCharge',        p_order.delivery_charge,
    'discountAmount',        p_order.discount_amount,
    'totalAmount',           p_order.total_amount,
    'payableNow',            p_order.payable_now,
    'advancePaid',           p_order.advance_paid,
    'dueAmount',             p_order.due_amount,
    'paymentMethod',         p_order.payment_method,
    'paymentPlan',           p_order.payment_plan,
    'paymentStatus',         p_order.payment_status,
    'orderStatus',           p_order.order_status,
    'hasPreorderItems',      p_order.has_preorder_items,
    'isSuspicious',          p_order.is_suspicious,
    'deliveredAt',           p_order.delivered_at,
    'codCollectedAt',        p_order.cod_collected_at,
    'manualPayChannel',      p_order.manual_pay_channel,
    'manualPaySender',       p_order.manual_pay_sender,
    'manualPayTrxId',        p_order.manual_pay_trx_id,
    'manualPayProofUrl',     p_order.manual_pay_proof_url,
    'manualPayVerifiedAt',   p_order.manual_pay_verified_at,
    'manualPayRejectReason', p_order.manual_pay_reject_reason,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'productId',         i.product_id,
               'variantId',         i.variant_id,
               'productTitle',      i.product_title,
               'productTitleBn',    i.product_title_bn,
               'productImage',      i.product_image,
               'variantLabel',      i.variant_label,
               'cuttingPreference', i.cutting_preference,
               'isPreorder',        i.is_preorder,
               'quantity',          i.quantity,
               'unitPrice',         i.unit_price,
               'lineTotal',         i.line_total) ORDER BY i.id)
      FROM public.order_items i WHERE i.order_id = p_order.id), '[]'::jsonb)
  )
$$;

-- 5b. Internal authoritative quote (now checks coming_soon, approval_status, source status & snapshots source_price internally)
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
  v_settings       public.site_settings;
  v_coming_mode    text := 'disabled';
  v_item           jsonb;
  v_row            record;
  v_qty            integer;
  v_cut            text;
  v_line           numeric(12, 2);
  v_src_unit       numeric(10, 2);
  v_src_line       numeric(12, 2);
  v_subtotal       numeric(12, 2) := 0;
  v_fee            numeric(12, 2);
  v_discount       numeric(12, 2) := 0;
  v_total          numeric(12, 2);
  v_payable        numeric(12, 2);
  v_has_preorder   boolean := false;
  v_items          jsonb := '[]'::jsonb;
  v_public_items   jsonb := '[]'::jsonb;
  v_coupon         public.coupons;
  v_coupon_code    text := nullif(btrim(coalesce(p_coupon, '')), '');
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
           p.title, p.title_bn, p.primary_image, p.is_preorder, p.cutting_options,
           p.is_active AS prod_active,
           p.owner_type, p.source_id, p.approval_status, p.source_price AS prod_source_price,
           p.availability_type, p.available_from_date,
           s.status AS source_status, s.user_id AS source_user_id
      INTO v_row
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      LEFT JOIN public.sources s ON s.id = p.source_id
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

    IF NOT v_row.is_preorder AND v_row.availability_type = 'coming_soon' AND v_coming_mode = 'disabled' THEN
      PERFORM public.sb_fail(
        format('%s is coming soon%s and cannot be ordered yet',
          v_row.title,
          CASE WHEN v_row.available_from_date IS NOT NULL THEN ' (available around ' || v_row.available_from_date::text || ')' ELSE '' END
        )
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
    IF v_row.is_preorder THEN v_has_preorder := true; END IF;

    IF v_row.owner_type = 'source' THEN
      v_src_unit := greatest(0, coalesce(v_row.var_source_price, v_row.prod_source_price, 0));
      v_src_line := v_src_unit * v_qty;
    ELSE
      v_src_unit := 0;
      v_src_line := 0;
    END IF;

    -- Public-clean line item (ZERO private source_price!)
    v_public_items := v_public_items || jsonb_build_array(jsonb_build_object(
      'productId',         v_row.product_id,
      'variantId',         v_row.variant_id,
      'productTitle',      v_row.title,
      'productTitleBn',    v_row.title_bn,
      'productImage',      v_row.primary_image,
      'variantLabel',      v_row.label,
      'cuttingPreference', coalesce(v_cut, ''),
      'isPreorder',        v_row.is_preorder,
      'quantity',          v_qty,
      'unitPrice',         v_row.price,
      'lineTotal',         v_line
    ));

    -- Internal snapshot line item (used ONLY inside create_order_server to populate order_items)
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productId',         v_row.product_id,
      'variantId',         v_row.variant_id,
      'productTitle',      v_row.title,
      'productTitleBn',    v_row.title_bn,
      'productImage',      v_row.primary_image,
      'variantLabel',      v_row.label,
      'cuttingPreference', coalesce(v_cut, ''),
      'isPreorder',        v_row.is_preorder,
      'quantity',          v_qty,
      'unitPrice',         v_row.price,
      'lineTotal',         v_line,
      '_ownerType',        v_row.owner_type,
      '_sourceId',         v_row.source_id,
      '_sourceUserId',     v_row.source_user_id,
      '_sourceUnitPrice',  v_src_unit,
      '_sourceLineTotal',  v_src_line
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
    v_payable := least(v_total, greatest(v_fee, round(greatest(0, v_subtotal - v_discount) * coalesce(v_settings.preorder_advance_percent, 25) / 100.0, 0)));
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
    'hasPreorder',     v_has_preorder
  );
END;
$$;

-- 5c. Public quote wrapper: strictly strips internal `_internalItems` & `couponId` (S2!)
CREATE OR REPLACE FUNCTION public.quote_order_server(
  p_items jsonb, p_delivery_zone text, p_coupon_code text, p_payment_method text, p_payment_plan text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_q jsonb;
BEGIN
  v_q := public._sb_quote_order(p_items, p_delivery_zone, p_coupon_code, p_payment_method, p_payment_plan);
  RETURN (v_q - 'couponId') - '_internalItems';
END;
$$;

-- 5d. Multi-source order creation with immutable price snapshots, 12-char Order ID & safe source notifications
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
  p_idempotency_key   text,
  p_client_ip_hash    text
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
  v_quote        jsonb;
  v_existing     public.orders;
  v_order        public.orders;
  v_order_id     text;
  v_code         text;
  v_item         jsonb;
  v_qty          integer;
  v_recent_phone integer;
  v_recent_ip    integer;
  v_score        integer := 0;
  v_reasons      text[] := ARRAY[]::text[];
  v_suspicious   boolean := false;
  v_total        numeric(12, 2);
  v_attempt      integer;
  v_src_notif    record;
BEGIN
  -- 1. Input validation
  v_phone := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  IF v_phone LIKE '8801%' AND length(v_phone) = 13 THEN v_phone := substr(v_phone, 3); END IF;
  IF v_phone !~ '^01[3-9][0-9]{8}$' THEN PERFORM public.sb_fail('Please enter a valid Bangladeshi mobile number'); END IF;
  IF length(v_name) < 2 OR length(v_name) > 80 THEN PERFORM public.sb_fail('Please enter your full name'); END IF;
  IF length(v_district) < 2 OR length(v_district) > 80 THEN PERFORM public.sb_fail('Please enter your district / area'); END IF;
  IF length(v_address) < 8 OR length(v_address) > 350 THEN PERFORM public.sb_fail('Please provide a complete delivery address'); END IF;
  IF v_note IS NOT NULL AND length(v_note) > 300 THEN PERFORM public.sb_fail('Order note is too long'); END IF;
  IF v_idem IS NOT NULL AND (length(v_idem) < 8 OR length(v_idem) > 100) THEN PERFORM public.sb_fail('Invalid request key'); END IF;
  IF p_client_ip_hash IS NOT NULL AND length(p_client_ip_hash) > 64 THEN PERFORM public.sb_fail('Invalid client reference'); END IF;

  -- 2. Idempotent replay
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.orders WHERE idempotency_key = v_idem;
    IF FOUND THEN
      IF v_existing.customer_phone <> v_phone THEN PERFORM public.sb_fail('Invalid request key'); END IF;
      RETURN public._sb_order_summary(v_existing) || jsonb_build_object('idempotent', true);
    END IF;
  END IF;

  -- 2b. COD refusal blocklist check
  IF p_payment_method = 'cod' AND EXISTS (
    SELECT 1 FROM public.cod_blocked_phones cbp WHERE cbp.phone_normalized = v_phone
  ) THEN
    PERFORM public.sb_fail('Cash on Delivery is unavailable for this mobile number. Please choose prepaid payment.');
  END IF;

  -- 3. Velocity limits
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

  -- 4. Authoritative pricing & internal source price snapshot
  v_quote := public._sb_quote_order(p_items, p_delivery_zone, p_coupon_code, p_payment_method, p_payment_plan);
  v_total := (v_quote ->> 'totalAmount')::numeric;

  -- 5. Reserve inventory atomically
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_quote -> '_internalItems') LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF (v_item ->> 'isPreorder')::boolean THEN
      UPDATE public.products
         SET batch_booked_qty = batch_booked_qty + v_qty, updated_at = now()
       WHERE id = (v_item ->> 'productId') AND batch_booked_qty + v_qty <= batch_target_qty;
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

  -- 6. Anti-fraud scoring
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

  -- 7. Insert order with 12-char CSPRNG code (32^12 = 60 bits entropy; retry on collision)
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
        v_quote -> 'items', -- Strictly public-clean JSONB (ZERO sourceUnitPrice!)
        v_score, v_suspicious, to_jsonb(v_reasons), false, 'unverified',
        v_idem, p_client_ip_hash, v_now, v_now
      );
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt = 5 THEN RAISE; END IF;
    END;
  END LOOP;

  -- 8. Insert immutable order_items with frozen source_unit_price & collection_status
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

  -- 9. Send safe ZERO-PII, ZERO-retail-price in-app notification to each distinct source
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

-- -----------------------------------------------------------------------------
-- 6. Extended Order Statuses, COD Cash-Collected Gate & Item Collection RPCs
-- -----------------------------------------------------------------------------

-- 6a. Extended admin_set_order_status (10 statuses, stamps delivered_at, logs transitions)
CREATE OR REPLACE FUNCTION public.admin_set_order_status(
  p_order_id   text,
  p_new_status text,
  p_actor      uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_flow  text[] := ARRAY[
    'pending',
    'confirmed',
    'awaiting_collection',
    'collected',
    'processing',
    'shipped',
    'delivered'
  ];
  v_old   integer;
  v_new   integer;
  v_prev  text;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;

  IF p_new_status IS NULL OR p_new_status NOT IN (
    'pending', 'confirmed', 'awaiting_collection', 'collected',
    'processing', 'shipped', 'delivered', 'cancelled', 'delivery_failed', 'returned'
  ) THEN
    PERFORM public.sb_fail('Invalid order status');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR order_code = upper(trim(p_order_id))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;

  v_prev := v_order.order_status;

  IF p_new_status = 'cancelled' THEN
    RETURN public._sb_cancel_order(v_order.id, 'Cancelled by admin', p_actor);
  END IF;

  IF v_prev IN ('cancelled', 'returned') THEN
    PERFORM public.sb_fail('Cancelled or returned orders cannot be reopened');
  END IF;

  IF p_new_status IN ('delivery_failed', 'returned') THEN
    IF v_prev NOT IN ('shipped', 'delivered', 'delivery_failed') THEN
      PERFORM public.sb_fail('Order must be shipped or delivered before marking delivery failed or returned');
    END IF;
    UPDATE public.orders
       SET order_status = p_new_status,
           updated_at   = now()
     WHERE id = v_order.id
     RETURNING * INTO v_order;

    PERFORM public._sb_log_transition('order', v_order.id, v_prev, p_new_status, p_actor, 'Admin marked ' || p_new_status);
    PERFORM public._sb_audit(p_actor, 'order.status', v_order.id, jsonb_build_object('from', v_prev, 'to', p_new_status));
    RETURN public._sb_order_summary(v_order);
  END IF;

  IF v_prev = 'delivery_failed' THEN
    -- Allow redelivery attempt only back into shipped/delivered
    IF p_new_status NOT IN ('shipped', 'delivered') THEN
      PERFORM public.sb_fail('Failed deliveries can only move to shipped, delivered, or returned');
    END IF;
  ELSE
    v_old := array_position(v_flow, v_prev);
    v_new := array_position(v_flow, p_new_status);
    IF v_old IS NULL OR v_new IS NULL OR v_new <= v_old THEN
      PERFORM public.sb_fail('Order status can only move forward');
    END IF;
    IF v_new >= 2 AND v_order.payment_method IN ('bkash', 'nagad') AND v_order.payment_status NOT IN ('advance_paid', 'paid') THEN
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
  RETURN public._sb_order_summary(v_order);
END;
$$;

-- 6b. Owner-Only COD Cash-Collected Gate (mandatory before COD source payouts can become eligible!)
CREATE OR REPLACE FUNCTION public.admin_mark_cod_collected(
  p_order_id text,
  p_actor    uuid,
  p_note     text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_note  text := left(public.sb_clean_text(p_note), 300);
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to mark COD cash collected');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR order_code = upper(trim(p_order_id))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;

  IF v_order.payment_method <> 'cod' THEN
    PERFORM public.sb_fail('COD cash collection applies only to Cash on Delivery orders');
  END IF;
  IF v_order.order_status IN ('cancelled', 'delivery_failed', 'returned') THEN
    PERFORM public.sb_fail('Cannot mark cash collected on a cancelled or failed order');
  END IF;
  IF v_order.order_status NOT IN ('shipped', 'delivered') THEN
    PERFORM public.sb_fail('Order must be shipped or delivered before marking COD cash collected');
  END IF;
  IF v_order.cod_collected_at IS NOT NULL THEN
    RETURN public._sb_order_summary(v_order) || jsonb_build_object('alreadyCollected', true);
  END IF;

  UPDATE public.orders
     SET cod_collected_at = now(),
         cod_collected_by = p_actor,
         payment_status   = 'paid',
         advance_paid     = total_amount,
         due_amount       = 0,
         paid_at          = coalesce(paid_at, now()),
         delivered_at     = coalesce(delivered_at, CASE WHEN order_status = 'delivered' THEN now() ELSE NULL END),
         updated_at       = now()
   WHERE id = v_order.id
   RETURNING * INTO v_order;

  PERFORM public._sb_audit(p_actor, 'order.cod_collected', v_order.id, jsonb_build_object(
    'orderCode', v_order.order_code,
    'amount', v_order.total_amount,
    'note', v_note
  ));

  RETURN public._sb_order_summary(v_order);
END;
$$;

-- 6c. Per-Item Collection & QC Update (collect / qc_rejected / source_failed)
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
  v_item   public.order_items;
  v_order  public.orders;
  v_src    public.sources;
  v_note   text := left(public.sb_clean_text(p_qc_note), 500);
  v_prev   text;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;

  IF p_status NOT IN ('pending_collection', 'collected', 'qc_rejected', 'source_failed') THEN
    PERFORM public.sb_fail('Invalid collection status');
  END IF;

  SELECT * INTO v_item FROM public.order_items WHERE id = p_order_item_id FOR UPDATE;
  IF NOT FOUND OR v_item.owner_type <> 'source' THEN
    PERFORM public.sb_fail('Source order item not found');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;
  SELECT * INTO v_src FROM public.sources WHERE id = v_item.source_id;
  v_prev := v_item.collection_status;

  IF p_status IN ('qc_rejected', 'source_failed') AND char_length(v_note) < 3 THEN
    PERFORM public.sb_fail('Please provide a brief QC or failure note (min 3 characters)');
  END IF;

  UPDATE public.order_items
     SET collection_status   = p_status,
         collected_at        = CASE WHEN p_status = 'collected' THEN coalesce(collected_at, now()) ELSE collected_at END,
         collected_by        = CASE WHEN p_status = 'collected' THEN p_actor ELSE collected_by END,
         actual_weight_grams = coalesce(p_actual_weight_grams, actual_weight_grams),
         qc_note             = CASE WHEN v_note <> '' THEN v_note ELSE qc_note END,
         qc_photo_path       = coalesce(nullif(btrim(coalesce(p_qc_photo_path, '')), ''), qc_photo_path)
   WHERE id = v_item.id
   RETURNING * INTO v_item;

  -- Increment source failed fulfillment counter once if transitioning into source_failed
  IF p_status = 'source_failed' AND v_prev <> 'source_failed' AND v_src.id IS NOT NULL THEN
    UPDATE public.sources
       SET failed_fulfillment_count = failed_fulfillment_count + 1,
           updated_at = now()
     WHERE id = v_src.id;
  END IF;

  -- Notify source on collection or QC rejection / failure (ZERO customer PII!)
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
    'note', v_note
  ));

  RETURN jsonb_build_object(
    'id', v_item.id,
    'orderId', v_item.order_id,
    'collectionStatus', v_item.collection_status,
    'collectedAt', v_item.collected_at,
    'qcNote', v_item.qc_note,
    'actualWeightGrams', v_item.actual_weight_grams
  );
END;
$$;

-- 6d. Owner Admin: Get Collection & Multi-Source Breakdown (for Orders & Collection List)
CREATE OR REPLACE FUNCTION public.admin_get_collection_list(
  p_actor    uuid,
  p_order_id text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_owner boolean := false;
  v_rows     jsonb;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;

  v_is_owner := public.is_owner_admin_id(p_actor);

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', oi.id,
      'orderId', oi.order_id,
      'orderCode', o.order_code,
      'orderStatus', o.order_status,
      'paymentMethod', o.payment_method,
      'paymentStatus', o.payment_status,
      'codCollectedAt', o.cod_collected_at,
      'deliveredAt', o.delivered_at,
      'orderCreatedAt', o.created_at,
      'productId', oi.product_id,
      'productTitle', oi.product_title,
      'variantLabel', oi.variant_label,
      'quantity', oi.quantity,
      'collectionStatus', oi.collection_status,
      'collectedAt', oi.collected_at,
      'qcNote', oi.qc_note,
      'actualWeightGrams', oi.actual_weight_grams,
      'source', jsonb_build_object(
        'id', s.id,
        'fullName', s.full_name,
        'businessName', s.business_name,
        'village', s.village,
        'unionName', s.union_name,
        'upazila', s.upazila,
        'district', s.district,
        'mobile', s.mobile_normalized
      )
    ) || CASE WHEN v_is_owner THEN jsonb_build_object(
      'sourceUnitPrice', oi.source_unit_price,
      'sourceLineTotal', oi.source_line_total,
      'sellingUnitPrice', oi.unit_price,
      'sellingLineTotal', oi.line_total
    ) ELSE '{}'::jsonb END
    ORDER BY s.district ASC, s.upazila ASC, s.union_name ASC, o.created_at DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  JOIN public.sources s ON s.id = oi.source_id
  WHERE oi.owner_type = 'source'
    AND (p_order_id IS NULL OR btrim(p_order_id) = '' OR oi.order_id = p_order_id OR o.order_code = upper(btrim(p_order_id)));

  RETURN jsonb_build_object('items', v_rows);
END;
$$;

-- 6e. Source Order Prep Queue (STRICTLY ZERO customer PII & ZERO retail selling price!)
CREATE OR REPLACE FUNCTION public.source_list_my_orders(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src  public.sources;
  v_rows jsonb;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status NOT IN ('approved', 'suspended') THEN
    PERFORM public.sb_fail('Only approved sources may view their order prep queue');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'orderItemId', oi.id,
    'orderCode', o.order_code,
    'orderStatus', o.order_status,
    'createdAt', o.created_at,
    'deliveredAt', o.delivered_at,
    'productId', oi.product_id,
    'productTitle', oi.product_title,
    'productTitleBn', oi.product_title_bn,
    'productImage', oi.product_image,
    'variantLabel', oi.variant_label,
    'quantity', oi.quantity,
    'sourceUnitPrice', oi.source_unit_price,
    'sourceLineTotal', oi.source_line_total,
    'collectionStatus', oi.collection_status,
    'collectedAt', oi.collected_at,
    'qcNote', oi.qc_note,
    'estimatedPickupWindow', oi.estimated_pickup_window
  ) ORDER BY o.created_at DESC, oi.id ASC), '[]'::jsonb)
  INTO v_rows
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.owner_type = 'source'
    AND oi.source_id = v_src.id;

  RETURN jsonb_build_object('orders', v_rows);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Zero-Client-Trust RPC Lockdown (ALL 17b functions -> service_role ONLY)
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        '_sb_order_summary', '_sb_quote_order', 'quote_order_server', 'create_order_server',
        'admin_set_order_status', 'admin_mark_cod_collected',
        'admin_update_item_collection', 'admin_get_collection_list', 'source_list_my_orders'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
