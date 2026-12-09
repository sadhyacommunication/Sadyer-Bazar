-- =============================================================================
-- MIGRATION 17e -- PHASE 3: ISOLATED SOURCE PRE-ORDERS, SOURCE TRUST RATINGS,
--                  MONTHLY STATEMENTS, REGIONAL COLLECTION HUBS & SELF-DELIVERY,
--                  COURIER CONSIGNMENTS & PAYOUT DISBURSEMENT LEDGER
-- Phase 3 — Expansion & Scale (Safe, Idempotent, Zero-Client-Trust, S1-S8)
--
-- Prerequisites: Migrations 17a, 17b, 17c, 17d applied.
--
-- What this migration delivers:
--   1. Isolated Source Pre-Orders (§2.8):
--      * Adds `source_preorder_enabled` (default false) and optional
--        `source_preorder_advance_percent` (10..100) to `public.products` with
--        explicit S2 column-level grants (still excluding `source_price` &
--        `admin_review_note`).
--      * Keeps `products.is_preorder = false` on source products so Admin's
--        global Pre-Orders CMS (`admin_preorder_sync_product_dates`,
--        `admin_preorder_reset_batch_booked`) NEVER overwrites farmer dates!
--      * Updates `_sb_quote_order` to allow ordering coming-soon source items
--        when `source_preorder_enabled = true` (or global `coming_soon_order_mode
--        = 'preorder'`) and calculates advance deposit cleanly.
--      * Owner-only `admin_toggle_source_preorder` RPC.
--   2. Source Trust Ratings & Verified Deliveries (`public_source_trust_stats`):
--      * Dedicated `security_barrier = true` view over approved sources exposing
--        ONLY `source_id`, `slug`, `avg_rating`, `review_count`,
--        `verified_deliveries` (ZERO private PII; keeps `public_source_profiles`
--        100% unchanged for zero-downtime compatibility!).
--   3. Source Monthly Earnings Statement (`source_get_monthly_statement`):
--      * Dhaka-timezone monthly ledger for approved & suspended sources with
--        strictly ZERO customer PII and ZERO retail selling price.
--   4. Regional Collection Hubs & Optional Source Self-Delivery:
--      * `public.collection_hubs` (RLS + `trg_forbid_api_writes`, `service_role`
--        only).
--      * `sources.collection_hub_id` & `sources.self_delivery_enabled`.
--      * `order_items.dispatch_mode`, `source_dispatch_note`, `source_dispatched_at`.
--      * Updates `source_get_my_status`, `source_list_my_orders`, and
--        `admin_list_sources` additively.
--      * RPCs: `admin_list_collection_hubs` (staff/owner),
--        `admin_upsert_collection_hub` (Owner-only),
--        `admin_assign_source_logistics` (Owner-only),
--        `source_mark_self_dispatched` (approved + self_delivery_enabled source).
--   5. Delivery Partner Consignments & Payout Disbursement Ledger:
--      * `public.courier_consignments` & `public.payout_disbursement_jobs`
--        (RLS + `trg_forbid_api_writes`, `service_role` only).
--      * RPCs: `admin_record_courier_consignment` (staff/owner),
--        `admin_list_courier_consignments` (staff/owner; masks COD amount for
--        Moderators per S8!), `admin_list_disbursement_jobs` (Owner-only),
--        `admin_record_disbursement_job` (Owner-only).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Isolated Source Pre-Orders (§2.8)
-- -----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS source_preorder_enabled         boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS source_preorder_advance_percent integer;

DO $$
BEGIN
  ALTER TABLE public.products
    DROP CONSTRAINT IF EXISTS products_source_preorder_advance_percent_check;
  ALTER TABLE public.products
    ADD CONSTRAINT products_source_preorder_advance_percent_check
    CHECK (
      source_preorder_advance_percent IS NULL
      OR (source_preorder_advance_percent >= 10 AND source_preorder_advance_percent <= 100)
    );
END $$;

-- S2: Explicitly grant ONLY the safe new columns on public.products (keep source_price & admin_review_note locked!)
GRANT SELECT (source_preorder_enabled, source_preorder_advance_percent)
  ON public.products TO anon, authenticated;
GRANT INSERT (source_preorder_enabled, source_preorder_advance_percent)
  ON public.products TO authenticated;
GRANT UPDATE (source_preorder_enabled, source_preorder_advance_percent)
  ON public.products TO authenticated;

-- Update _sb_quote_order: supports isolated source pre-orders WITHOUT ever using `is_preorder = true`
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
  v_effective_adv_pct  integer := 25;
  v_items              jsonb := '[]'::jsonb;
  v_public_items       jsonb := '[]'::jsonb;
  v_coupon             public.coupons;
  v_coupon_code        text := nullif(btrim(coalesce(p_coupon, '')), '');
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
           p.title, p.title_bn, p.primary_image, p.is_preorder, p.cutting_options,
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

    -- Isolated Source Pre-Order check (§2.8): uses source_preorder_enabled (or global coming_soon_order_mode),
    -- NEVER requiring products.is_preorder = true!
    v_is_source_preorder := (
      v_row.owner_type = 'source'
      AND v_row.availability_type = 'coming_soon'
      AND (v_row.source_preorder_enabled = true OR v_coming_mode = 'preorder')
    );

    IF NOT v_row.is_preorder AND v_row.availability_type = 'coming_soon' AND NOT v_is_source_preorder THEN
      PERFORM public.sb_fail(
        format('%s is coming soon%s and cannot be ordered yet',
          v_row.title,
          CASE WHEN v_row.available_from_date IS NOT NULL THEN ' (available around ' || v_row.available_from_date::text || ')' ELSE '' END
        )
      );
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
    'hasPreorder',     v_has_preorder
  );
END;
$$;

-- Owner-only toggle for Isolated Source Pre-Orders
CREATE OR REPLACE FUNCTION public.admin_toggle_source_preorder(
  p_actor           uuid,
  p_product_id      text,
  p_enabled         boolean,
  p_advance_percent integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod public.products;
  v_src  public.sources;
  v_pct  integer := p_advance_percent;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to toggle source pre-orders');
  END IF;

  SELECT * INTO v_prod
    FROM public.products
   WHERE id = btrim(coalesce(p_product_id, ''))
     FOR UPDATE;
  IF NOT FOUND OR v_prod.owner_type <> 'source' THEN
    PERFORM public.sb_fail('Source product not found');
  END IF;

  IF coalesce(p_enabled, false) = true AND v_prod.availability_type <> 'coming_soon' THEN
    PERFORM public.sb_fail('Only seasonal/coming-soon source products can enable isolated source pre-orders');
  END IF;

  IF v_pct IS NOT NULL AND (v_pct < 10 OR v_pct > 100) THEN
    PERFORM public.sb_fail('Advance payment percentage must be between 10 and 100');
  END IF;

  UPDATE public.products
     SET source_preorder_enabled         = coalesce(p_enabled, false),
         source_preorder_advance_percent = CASE WHEN coalesce(p_enabled, false) THEN v_pct ELSE NULL END,
         is_preorder                     = false, -- Strictly isolate from Admin Pre-Orders CMS!
         updated_at                      = now()
   WHERE id = v_prod.id;

  PERFORM public._sb_audit(p_actor, 'product.source_preorder_toggled', v_prod.id, jsonb_build_object(
    'enabled', coalesce(p_enabled, false),
    'advancePercent', CASE WHEN coalesce(p_enabled, false) THEN v_pct ELSE NULL END
  ));

  IF v_prod.source_id IS NOT NULL THEN
    SELECT * INTO v_src FROM public.sources WHERE id = v_prod.source_id;
    IF FOUND THEN
      PERFORM public._sb_notify(
        'source', v_src.user_id, 'product.source_preorder_updated',
        CASE WHEN coalesce(p_enabled, false) THEN 'Seasonal Pre-Orders Opened: ' || v_prod.title ELSE 'Seasonal Pre-Orders Paused: ' || v_prod.title END,
        CASE WHEN coalesce(p_enabled, false) THEN 'মৌসুমি প্রি-অর্ডার চালু হয়েছে: ' || coalesce(nullif(v_prod.title_bn, ''), v_prod.title) ELSE 'মৌসুমি প্রি-অর্ডার বন্ধ করা হয়েছে: ' || coalesce(nullif(v_prod.title_bn, ''), v_prod.title) END,
        CASE WHEN coalesce(p_enabled, false)
          THEN 'Customers can now reserve your upcoming seasonal harvest in advance while your harvest date stays independent from admin batches.'
          ELSE 'Advance pre-orders for this seasonal item have been turned off. It remains listed as coming soon.'
        END,
        CASE WHEN coalesce(p_enabled, false)
          THEN 'গ্রাহকরা এখন আপনার আসন্ন মৌসুমি ফসলের অগ্রিম অর্ডার করতে পারবেন।'
          ELSE 'এই মৌসুমি পণ্যের অগ্রিম অর্ডার বন্ধ করা হয়েছে।'
        END,
        '/source?tab=products',
        jsonb_build_object('productId', v_prod.id, 'enabled', coalesce(p_enabled, false))
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'productId', v_prod.id,
    'sourcePreorderEnabled', coalesce(p_enabled, false),
    'sourcePreorderAdvancePercent', CASE WHEN coalesce(p_enabled, false) THEN v_pct ELSE NULL END
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Source Trust Ratings & Verified Deliveries (Safe Public View)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_source_trust_stats
WITH (security_barrier = true) AS
SELECT
  s.id AS source_id,
  s.slug,
  coalesce((
    SELECT round(avg(pr.rating)::numeric, 2)
      FROM public.product_reviews pr
      JOIN public.products p ON p.id = pr.product_id
     WHERE p.source_id = s.id
       AND p.owner_type = 'source'
       AND p.is_active = true
       AND p.approval_status IN ('published', 'out_of_stock')
  ), 0)::numeric(3, 2) AS avg_rating,
  coalesce((
    SELECT count(*)::integer
      FROM public.product_reviews pr
      JOIN public.products p ON p.id = pr.product_id
     WHERE p.source_id = s.id
       AND p.owner_type = 'source'
       AND p.is_active = true
       AND p.approval_status IN ('published', 'out_of_stock')
  ), 0) AS review_count,
  coalesce((
    SELECT count(*)::integer
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
     WHERE oi.owner_type = 'source'
       AND oi.source_id = s.id
       AND o.order_status = 'delivered'
       AND oi.collection_status = 'collected'
  ), 0) AS verified_deliveries
FROM public.sources s
WHERE s.status = 'approved';

REVOKE ALL ON public.public_source_trust_stats FROM PUBLIC;
GRANT SELECT ON public.public_source_trust_stats TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Source Wallet & Monthly Payout Statement (ZERO Customer PII / Selling Price)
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

  v_start := make_timestamptz(v_year, v_month, 1, 0, 0, 0, 'Asia/Dhaka');
  v_end   := v_start + interval '1 month';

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

-- -----------------------------------------------------------------------------
-- 4. Regional Collection Hubs & Optional Source Self-Delivery
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_hubs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  name_bn       text NOT NULL DEFAULT '' CHECK (char_length(name_bn) <= 120),
  district      text NOT NULL CHECK (char_length(btrim(district)) BETWEEN 2 AND 80),
  upazila       text NOT NULL DEFAULT '' CHECK (char_length(upazila) <= 80),
  address       text NOT NULL DEFAULT '' CHECK (char_length(address) <= 300),
  manager_name  text NOT NULL DEFAULT '' CHECK (char_length(manager_name) <= 100),
  manager_phone text NOT NULL DEFAULT '' CHECK (char_length(manager_phone) <= 30),
  is_active     boolean NOT NULL DEFAULT true,
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_collection_hubs_district
  ON public.collection_hubs (district, is_active);

ALTER TABLE public.collection_hubs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collection_hubs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.collection_hubs TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.collection_hubs;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.collection_hubs
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

ALTER TABLE public.sources
  ADD COLUMN IF NOT EXISTS collection_hub_id     uuid REFERENCES public.collection_hubs (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS self_delivery_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS dispatch_mode        text NOT NULL DEFAULT 'hub_pickup',
  ADD COLUMN IF NOT EXISTS source_dispatch_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_dispatched_at timestamptz;

DO $$
BEGIN
  ALTER TABLE public.order_items
    DROP CONSTRAINT IF EXISTS order_items_dispatch_mode_check;
  ALTER TABLE public.order_items
    ADD CONSTRAINT order_items_dispatch_mode_check
    CHECK (dispatch_mode IN ('hub_pickup', 'source_self_delivery'));
END $$;

-- Update source_get_my_status additively with collectionHub & selfDeliveryEnabled
CREATE OR REPLACE FUNCTION public.source_get_my_status(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row         public.sources;
  v_hub         public.collection_hubs;
  v_hub_json    jsonb := NULL;
  v_serviceable boolean := false;
  v_unread      integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM public.sb_fail('Authentication required');
  END IF;

  SELECT * INTO v_row FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('registered', false);
  END IF;

  SELECT v_row.district = ANY(ms.serviceable_districts)
    INTO v_serviceable
    FROM public.marketplace_settings ms WHERE ms.id = 1;

  SELECT count(*) INTO v_unread
    FROM public.notifications n
   WHERE n.recipient_type = 'source'
     AND n.recipient_user_id = p_user_id
     AND n.read_at IS NULL;

  IF v_row.status = 'approved' AND v_row.collection_hub_id IS NOT NULL THEN
    SELECT * INTO v_hub FROM public.collection_hubs WHERE id = v_row.collection_hub_id AND is_active = true;
    IF FOUND THEN
      v_hub_json := jsonb_build_object(
        'id', v_hub.id,
        'name', v_hub.name,
        'nameBn', v_hub.name_bn,
        'district', v_hub.district,
        'upazila', v_hub.upazila,
        'address', v_hub.address,
        'managerName', v_hub.manager_name,
        'managerPhone', v_hub.manager_phone
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'registered', true,
    'id', v_row.id,
    'slug', v_row.slug,
    'status', v_row.status,
    'fullName', v_row.full_name,
    'fullNameBn', v_row.full_name_bn,
    'businessName', v_row.business_name,
    'businessNameBn', v_row.business_name_bn,
    'profilePhotoUrl', v_row.profile_photo_url,
    'village', v_row.village,
    'unionName', v_row.union_name,
    'upazila', v_row.upazila,
    'district', v_row.district,
    'bio', v_row.bio,
    'bioBn', v_row.bio_bn,
    'mobile', v_row.mobile_normalized,
    'email', v_row.email,
    'isServiceableDistrict', coalesce(v_serviceable, false),
    'rejectionReason', CASE WHEN v_row.status IN ('needs_info', 'rejected', 'suspended') THEN v_row.rejection_reason ELSE '' END,
    'nidUploaded', (v_row.nid_front_path IS NOT NULL AND v_row.nid_back_path IS NOT NULL),
    'nidPurged', (v_row.nid_purged_at IS NOT NULL),
    'payoutChannel', v_row.payout_channel,
    'payoutAccountNumber', v_row.payout_account_number,
    'payoutAccountName', v_row.payout_account_name,
    'payoutBankName', v_row.payout_bank_name,
    'payoutBranchName', v_row.payout_branch_name,
    'payoutAccountUpdatedAt', v_row.payout_account_updated_at,
    'authCollisionFlag', v_row.auth_collision_flag,
    'selfDeliveryEnabled', coalesce(v_row.self_delivery_enabled, false),
    'collectionHubId', v_row.collection_hub_id,
    'collectionHub', v_hub_json,
    'unreadNotifications', v_unread,
    'approvedAt', v_row.approved_at,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at
  );
END;
$$;

-- Update source_list_my_orders additively with self-delivery dispatch status (ZERO PII / ZERO retail price!)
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
    'estimatedPickupWindow', oi.estimated_pickup_window,
    'dispatchMode', oi.dispatch_mode,
    'sourceDispatchNote', oi.source_dispatch_note,
    'sourceDispatchedAt', oi.source_dispatched_at
  ) ORDER BY o.created_at DESC, oi.id ASC), '[]'::jsonb)
  INTO v_rows
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.owner_type = 'source'
    AND oi.source_id = v_src.id;

  RETURN jsonb_build_object('orders', v_rows);
END;
$$;

-- Update admin_list_sources additively with collectionHub & selfDeliveryEnabled
CREATE OR REPLACE FUNCTION public.admin_list_sources(
  p_actor  uuid,
  p_status text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_districts text[];
  v_sources   jsonb;
  v_counts    jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;

  SELECT serviceable_districts INTO v_districts FROM public.marketplace_settings WHERE id = 1;

  SELECT jsonb_build_object(
    'total', count(*),
    'pending', count(*) FILTER (WHERE status = 'pending'),
    'needsInfo', count(*) FILTER (WHERE status = 'needs_info'),
    'approved', count(*) FILTER (WHERE status = 'approved'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'suspended', count(*) FILTER (WHERE status = 'suspended')
  ) INTO v_counts FROM public.sources;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'userId', s.user_id,
    'slug', s.slug,
    'status', s.status,
    'fullName', s.full_name,
    'fullNameBn', s.full_name_bn,
    'businessName', s.business_name,
    'businessNameBn', s.business_name_bn,
    'profilePhotoUrl', s.profile_photo_url,
    'village', s.village,
    'unionName', s.union_name,
    'upazila', s.upazila,
    'district', s.district,
    'isServiceableDistrict', (s.district = ANY(coalesce(v_districts, ARRAY[]::text[]))),
    'bio', s.bio,
    'bioBn', s.bio_bn,
    'mobile', s.mobile_normalized,
    'email', s.email,
    'hasNidFiles', (s.nid_front_path IS NOT NULL OR s.nid_back_path IS NOT NULL),
    'nidPurgedAt', s.nid_purged_at,
    'payoutChannel', s.payout_channel,
    'payoutAccountNumber', s.payout_account_number,
    'payoutAccountName', s.payout_account_name,
    'payoutBankName', s.payout_bank_name,
    'payoutBranchName', s.payout_branch_name,
    'payoutAccountUpdatedAt', s.payout_account_updated_at,
    'verificationChecklist', s.verification_checklist,
    'adminNote', s.admin_note,
    'rejectionReason', s.rejection_reason,
    'failedFulfillmentCount', s.failed_fulfillment_count,
    'authCollisionFlag', s.auth_collision_flag,
    'collectionHubId', s.collection_hub_id,
    'collectionHubName', h.name,
    'collectionHubDistrict', h.district,
    'selfDeliveryEnabled', coalesce(s.self_delivery_enabled, false),
    'termsAcceptedAt', s.terms_accepted_at,
    'termsVersion', s.terms_version,
    'reviewedAt', s.reviewed_at,
    'approvedAt', s.approved_at,
    'suspendedAt', s.suspended_at,
    'createdAt', s.created_at,
    'updatedAt', s.updated_at
  ) ORDER BY
    CASE s.status WHEN 'pending' THEN 1 WHEN 'needs_info' THEN 2 WHEN 'approved' THEN 3 WHEN 'suspended' THEN 4 ELSE 5 END,
    s.created_at DESC
  ), '[]'::jsonb)
  INTO v_sources
  FROM public.sources s
  LEFT JOIN public.collection_hubs h ON h.id = s.collection_hub_id
  WHERE p_status IS NULL OR btrim(p_status) = '' OR p_status = 'all' OR s.status = p_status;

  RETURN jsonb_build_object('sources', v_sources, 'counts', v_counts);
END;
$$;

-- Staff/Owner: List Regional Collection Hubs
CREATE OR REPLACE FUNCTION public.admin_list_collection_hubs(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_hubs jsonb;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Staff or Owner Admin privileges required');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id,
    'name', h.name,
    'nameBn', h.name_bn,
    'district', h.district,
    'upazila', h.upazila,
    'address', h.address,
    'managerName', h.manager_name,
    'managerPhone', h.manager_phone,
    'isActive', h.is_active,
    'assignedSourceCount', (
      SELECT count(*)::integer FROM public.sources s WHERE s.collection_hub_id = h.id AND s.status = 'approved'
    ),
    'createdAt', h.created_at,
    'updatedAt', h.updated_at
  ) ORDER BY h.is_active DESC, h.district ASC, h.name ASC), '[]'::jsonb)
    INTO v_hubs
    FROM public.collection_hubs h;

  RETURN jsonb_build_object('hubs', v_hubs);
END;
$$;

-- Owner-only: Create or Update a Regional Collection Hub
CREATE OR REPLACE FUNCTION public.admin_upsert_collection_hub(
  p_actor         uuid,
  p_hub_id        uuid    DEFAULT NULL,
  p_name          text    DEFAULT '',
  p_name_bn       text    DEFAULT '',
  p_district      text    DEFAULT '',
  p_upazila       text    DEFAULT '',
  p_address       text    DEFAULT '',
  p_manager_name  text    DEFAULT '',
  p_manager_phone text    DEFAULT '',
  p_is_active     boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name     text := left(public.sb_clean_text(p_name), 120);
  v_name_bn  text := left(public.sb_clean_text(p_name_bn), 120);
  v_district text := left(public.sb_clean_text(p_district), 80);
  v_upazila  text := left(public.sb_clean_text(p_upazila), 80);
  v_address  text := left(public.sb_clean_text(p_address), 300);
  v_mgr_name text := left(public.sb_clean_text(p_manager_name), 100);
  v_mgr_ph   text := left(public.sb_clean_text(p_manager_phone), 30);
  v_row      public.collection_hubs;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to manage collection hubs');
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_district) < 2 THEN
    PERFORM public.sb_fail('Hub name and district are required (minimum 2 characters)');
  END IF;

  IF p_hub_id IS NULL THEN
    INSERT INTO public.collection_hubs (
      name, name_bn, district, upazila, address, manager_name, manager_phone, is_active, created_by
    ) VALUES (
      v_name, v_name_bn, v_district, v_upazila, v_address, v_mgr_name, v_mgr_ph, coalesce(p_is_active, true), p_actor
    )
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.collection_hubs
       SET name          = v_name,
           name_bn       = v_name_bn,
           district      = v_district,
           upazila       = v_upazila,
           address       = v_address,
           manager_name  = v_mgr_name,
           manager_phone = v_mgr_ph,
           is_active     = coalesce(p_is_active, true),
           updated_at    = now()
     WHERE id = p_hub_id
    RETURNING * INTO v_row;
    IF NOT FOUND THEN
      PERFORM public.sb_fail('Collection hub not found');
    END IF;
  END IF;

  PERFORM public._sb_audit(p_actor, 'hub.upserted', v_row.id::text, jsonb_build_object(
    'name', v_row.name, 'district', v_row.district, 'isActive', v_row.is_active
  ));

  RETURN jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'nameBn', v_row.name_bn,
    'district', v_row.district,
    'upazila', v_row.upazila,
    'address', v_row.address,
    'managerName', v_row.manager_name,
    'managerPhone', v_row.manager_phone,
    'isActive', v_row.is_active
  );
END;
$$;

-- Owner-only: Assign Collection Hub & Self-Delivery Mode to a Source
CREATE OR REPLACE FUNCTION public.admin_assign_source_logistics(
  p_actor                 uuid,
  p_source_id             uuid,
  p_hub_id                uuid    DEFAULT NULL,
  p_self_delivery_enabled boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src public.sources;
  v_hub public.collection_hubs;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to update source logistics');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE id = p_source_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Source not found');
  END IF;

  IF p_hub_id IS NOT NULL THEN
    SELECT * INTO v_hub FROM public.collection_hubs WHERE id = p_hub_id;
    IF NOT FOUND THEN
      PERFORM public.sb_fail('Selected collection hub does not exist');
    END IF;
  END IF;

  UPDATE public.sources
     SET collection_hub_id     = p_hub_id,
         self_delivery_enabled = coalesce(p_self_delivery_enabled, false),
         updated_at            = now()
   WHERE id = v_src.id;

  PERFORM public._sb_audit(p_actor, 'source.logistics_updated', v_src.id::text, jsonb_build_object(
    'collectionHubId', p_hub_id,
    'selfDeliveryEnabled', coalesce(p_self_delivery_enabled, false)
  ));

  PERFORM public._sb_notify(
    'source', v_src.user_id, 'source.logistics_updated',
    'Collection & Dispatch Settings Updated',
    'পণ্য সংগ্রহ ও ডিসপ্যাচ সেটিংস আপডেট হয়েছে',
    CASE
      WHEN p_hub_id IS NOT NULL AND coalesce(p_self_delivery_enabled, false)
        THEN 'Assigned to hub ' || v_hub.name || ' (' || v_hub.district || ') with self-delivery dispatch enabled.'
      WHEN p_hub_id IS NOT NULL
        THEN 'Assigned to regional collection hub ' || v_hub.name || ' (' || v_hub.district || ').'
      WHEN coalesce(p_self_delivery_enabled, false)
        THEN 'Direct self-delivery dispatch has been enabled on your verified source account.'
      ELSE 'Your collection hub and dispatch assignment has been updated by Admin.'
    END,
    CASE
      WHEN p_hub_id IS NOT NULL
        THEN 'আপনাকে ' || coalesce(nullif(v_hub.name_bn, ''), v_hub.name) || ' সংগ্রহ হাবে যুক্ত করা হয়েছে।'
      ELSE 'আপনার ডিসপ্যাচ সেটিংস আপডেট করা হয়েছে।'
    END,
    '/source?tab=orders',
    jsonb_build_object('collectionHubId', p_hub_id, 'selfDeliveryEnabled', coalesce(p_self_delivery_enabled, false))
  );

  RETURN jsonb_build_object(
    'sourceId', v_src.id,
    'collectionHubId', p_hub_id,
    'collectionHubName', CASE WHEN p_hub_id IS NOT NULL THEN v_hub.name ELSE NULL END,
    'selfDeliveryEnabled', coalesce(p_self_delivery_enabled, false)
  );
END;
$$;

-- Source Self-Delivery Dispatch Action (ONLY approved sources with self_delivery_enabled = true!)
CREATE OR REPLACE FUNCTION public.source_mark_self_dispatched(
  p_user_id       uuid,
  p_order_item_id text,
  p_dispatch_note text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src  public.sources;
  v_item public.order_items;
  v_ord  public.orders;
  v_note text := left(public.sb_clean_text(p_dispatch_note), 300);
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM public.sb_fail('Authentication required');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status <> 'approved' THEN
    PERFORM public.sb_fail('Only approved sources may mark items dispatched');
  END IF;
  IF NOT coalesce(v_src.self_delivery_enabled, false) THEN
    PERFORM public.sb_fail('Self-delivery dispatch is not enabled on your source account');
  END IF;

  SELECT * INTO v_item
    FROM public.order_items
   WHERE id = btrim(coalesce(p_order_item_id, ''))
     AND owner_type = 'source'
     AND source_id = v_src.id
     FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Order item not found or not owned by this source');
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = v_item.order_id;
  IF NOT FOUND OR v_ord.order_status IN ('cancelled', 'delivered', 'returned') THEN
    PERFORM public.sb_fail('This order can no longer be marked dispatched');
  END IF;

  IF v_item.collection_status <> 'pending_collection' THEN
    PERFORM public.sb_fail('This item has already been processed by collection QC');
  END IF;

  UPDATE public.order_items
     SET dispatch_mode        = 'source_self_delivery',
         source_dispatch_note = v_note,
         source_dispatched_at = now()
   WHERE id = v_item.id;

  PERFORM public._sb_notify(
    'admin', NULL, 'source.self_dispatched',
    'Self-Delivery Dispatched: ' || v_ord.order_code,
    'সোর্স সেলফ-ডেলিভারি পাঠিয়েছেন: ' || v_ord.order_code,
    v_src.full_name || ' dispatched ' || v_item.quantity || 'x ' || v_item.product_title ||
      CASE WHEN v_note <> '' THEN ' (Note: ' || v_note || ')' ELSE '' END || '.',
    v_src.full_name || ' ' || v_item.product_title || ' সেলফ-ডেলিভারির জন্য পাঠিয়েছেন।',
    '/admin?tab=collection',
    jsonb_build_object('orderId', v_ord.id, 'orderItemId', v_item.id, 'sourceId', v_src.id)
  );

  RETURN jsonb_build_object(
    'orderItemId', v_item.id,
    'orderCode', v_ord.order_code,
    'dispatchMode', 'source_self_delivery',
    'sourceDispatchNote', v_note,
    'sourceDispatchedAt', now()
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Delivery Partner Consignments & Payout Disbursement Ledger
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.courier_consignments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           text NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  order_code         text NOT NULL,
  provider           text NOT NULL CHECK (provider IN ('steadfast', 'pathao', 'redx', 'manual')),
  consignment_id     text NOT NULL DEFAULT '',
  tracking_code      text NOT NULL DEFAULT '',
  status             text NOT NULL DEFAULT 'created'
                     CHECK (status IN ('created', 'in_transit', 'delivered', 'partial_delivered', 'returned', 'cancelled', 'failed')),
  cod_amount         numeric(12, 2) NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
  recipient_district text NOT NULL DEFAULT '',
  raw_response       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_courier_consignments_order
  ON public.courier_consignments (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_courier_consignments_provider_tracking
  ON public.courier_consignments (provider, tracking_code);

ALTER TABLE public.courier_consignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.courier_consignments FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.courier_consignments TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.courier_consignments;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.courier_consignments
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

CREATE TABLE IF NOT EXISTS public.payout_disbursement_jobs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id      uuid REFERENCES public.source_payouts (id) ON DELETE CASCADE,
  source_id      uuid NOT NULL REFERENCES public.sources (id) ON DELETE RESTRICT,
  provider       text NOT NULL CHECK (provider IN ('bkash_b2c', 'nagad_disburse', 'manual')),
  amount         numeric(12, 2) NOT NULL CHECK (amount > 0),
  account_number text NOT NULL,
  status         text NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued', 'submitted', 'succeeded', 'failed')),
  external_ref   text NOT NULL DEFAULT '',
  error_message  text NOT NULL DEFAULT '',
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payout_disbursement_jobs_source
  ON public.payout_disbursement_jobs (source_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_disbursement_jobs_payout
  ON public.payout_disbursement_jobs (payout_id);

ALTER TABLE public.payout_disbursement_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payout_disbursement_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payout_disbursement_jobs TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.payout_disbursement_jobs;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.payout_disbursement_jobs
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

-- Staff/Owner: Record Courier Consignment & Sync Order Tracking Reference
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

  SELECT * INTO v_ord FROM public.orders WHERE id = btrim(coalesce(p_order_id, '')) FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Order not found');
  END IF;
  IF v_ord.order_status = 'cancelled' THEN
    PERFORM public.sb_fail('Cannot create courier consignment for a cancelled order');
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

-- Staff/Owner: List Recent Courier Consignments (S8: masks COD amount for Moderators!)
CREATE OR REPLACE FUNCTION public.admin_list_courier_consignments(
  p_actor uuid,
  p_limit integer DEFAULT 60
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_owner boolean := public.is_owner_admin_id(p_actor);
  v_limit    integer := greatest(1, least(200, coalesce(p_limit, 60)));
  v_rows     jsonb;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Staff or Owner Admin privileges required');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'orderId', c.order_id,
    'orderCode', c.order_code,
    'provider', c.provider,
    'consignmentId', c.consignment_id,
    'trackingCode', c.tracking_code,
    'status', c.status,
    'codAmount', CASE WHEN v_is_owner THEN c.cod_amount ELSE NULL END,
    'recipientDistrict', c.recipient_district,
    'createdAt', c.created_at
  ) ORDER BY c.created_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT * FROM public.courier_consignments
       ORDER BY created_at DESC
       LIMIT v_limit
    ) c;

  RETURN jsonb_build_object('consignments', v_rows);
END;
$$;

-- Owner-only: List Payout Disbursement Jobs
CREATE OR REPLACE FUNCTION public.admin_list_disbursement_jobs(
  p_actor uuid,
  p_limit integer DEFAULT 60
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := greatest(1, least(200, coalesce(p_limit, 60)));
  v_rows  jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view payout disbursement jobs');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', j.id,
    'payoutId', j.payout_id,
    'sourceId', j.source_id,
    'sourceName', s.full_name,
    'provider', j.provider,
    'amount', j.amount,
    'accountNumber', j.account_number,
    'status', j.status,
    'externalRef', j.external_ref,
    'errorMessage', j.error_message,
    'createdAt', j.created_at
  ) ORDER BY j.created_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT * FROM public.payout_disbursement_jobs
       ORDER BY created_at DESC
       LIMIT v_limit
    ) j
    JOIN public.sources s ON s.id = j.source_id;

  RETURN jsonb_build_object('jobs', v_rows);
END;
$$;

-- Owner-only: Record Automated or Manual Payout Disbursement Job
CREATE OR REPLACE FUNCTION public.admin_record_disbursement_job(
  p_actor         uuid,
  p_payout_id     uuid,
  p_provider      text DEFAULT 'manual',
  p_status        text DEFAULT 'submitted',
  p_external_ref  text DEFAULT '',
  p_error_message text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payout   public.source_payouts;
  v_provider text := lower(btrim(coalesce(p_provider, 'manual')));
  v_status   text := lower(btrim(coalesce(p_status, 'submitted')));
  v_row      public.payout_disbursement_jobs;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to record payout disbursements');
  END IF;

  IF v_provider NOT IN ('bkash_b2c', 'nagad_disburse', 'manual') THEN
    PERFORM public.sb_fail('Unsupported disbursement provider');
  END IF;
  IF v_status NOT IN ('queued', 'submitted', 'succeeded', 'failed') THEN
    PERFORM public.sb_fail('Unsupported disbursement status');
  END IF;

  SELECT * INTO v_payout FROM public.source_payouts WHERE id = p_payout_id;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Source payout batch not found');
  END IF;

  INSERT INTO public.payout_disbursement_jobs (
    payout_id, source_id, provider, amount, account_number,
    status, external_ref, error_message, created_by
  ) VALUES (
    v_payout.id, v_payout.source_id, v_provider, v_payout.total_amount, v_payout.account_number,
    v_status, left(public.sb_clean_text(p_external_ref), 120), left(public.sb_clean_text(p_error_message), 400), p_actor
  )
  RETURNING * INTO v_row;

  PERFORM public._sb_audit(p_actor, 'payout.disbursement_recorded', v_payout.id::text, jsonb_build_object(
    'jobId', v_row.id, 'provider', v_provider, 'status', v_status, 'externalRef', v_row.external_ref
  ));

  RETURN jsonb_build_object(
    'id', v_row.id,
    'payoutId', v_row.payout_id,
    'sourceId', v_row.source_id,
    'provider', v_row.provider,
    'amount', v_row.amount,
    'status', v_row.status,
    'externalRef', v_row.external_ref,
    'createdAt', v_row.created_at
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Zero-Client-Trust RPC Lockdown (ALL 17e functions -> service_role ONLY)
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        '_sb_quote_order',
        'admin_toggle_source_preorder',
        'source_get_monthly_statement',
        'source_get_my_status',
        'source_list_my_orders',
        'admin_list_sources',
        'admin_list_collection_hubs',
        'admin_upsert_collection_hub',
        'admin_assign_source_logistics',
        'source_mark_self_dispatched',
        'admin_record_courier_consignment',
        'admin_list_courier_consignments',
        'admin_list_disbursement_jobs',
        'admin_record_disbursement_job'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
