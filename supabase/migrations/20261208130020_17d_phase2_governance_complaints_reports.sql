-- =============================================================================
-- MIGRATION 17d -- PHASE 2: MODERATOR RBAC (S8), CUSTOMER COMPLAINTS INTAKE,
--                  CATEGORY MARGIN RULES, SOURCE RESTOCK, PROFIT REPORTS,
--                  ACTIVITY LOGS & COD RISK MANAGEMENT
-- Phase 2 — Operational Efficiency, Governance & Analytics (Safe, Idempotent)
--
-- Prerequisites: Migrations 17a, 17b, 17c applied.
--
-- What this migration delivers:
--   1. Moderator RBAC & S8 Hardening:
--      * `public.admins`: `role IN ('owner', 'moderator')`, `display_name`,
--        `is_active`, `created_by`.
--      * Tightens `public.is_admin()` to strictly require `role = 'owner'` AND
--        `is_active = true` — automatically locking ALL existing RLS tables &
--        Storage policies (`orders`, `order_items`, `payment_*`, `coupons`,
--        `site_settings`, `products` writes, `site-media`, etc.) to Owner-only
--        without exposing any extra authenticated-callable helper functions!
--      * Tightens `is_owner_admin_id(uuid)` to require `is_active = true` and
--        adds `service_role`-only `is_staff_or_admin_id(uuid)`.
--      * Tightens legacy money RPCs (`admin_mark_order_paid`,
--        `admin_adjust_order_weight`, `admin_resolve_attempt`,
--        `admin_verify_manual_qr_payment`) strictly to Owner Admin.
--   2. Products `content_approved`, Auto `out_of_stock` & Source Quick-Restock:
--      * Widens `products.approval_status` CHECK to include `'content_approved'`.
--      * Automatic trigger flips published source products to `'out_of_stock'`
--        when total variant stock drops to 0.
--      * `source_restock_product`: approved source updates `stock_qty` ONLY on
--        published/out-of-stock products WITHOUT triggering re-review!
--   3. Per-Category Margin Rules (Private S2!) & Perishable Advance Gate:
--      * Additive `public.categories` storefront flags: `is_perishable`,
--        `requires_advance_payment` (zero-downtime for live `categories` reads).
--      * Private `service_role`-only `public.category_pricing_rules` storing
--        confidential `default_margin_type ('percent'|'flat')` and
--        `default_margin_value` (NEVER readable by anon/sources/moderators!).
--      * Updates `_sb_quote_order` to enforce `requires_advance_payment` when
--        enabled on a perishable category.
--   4. Customer Quality Complaints (`public.order_complaints` + Private Bucket):
--      * Private bucket `order-complaints-private` (public=false, 5 MB, jpg/png/webp).
--      * `customer_verify_complaint_target` & `customer_submit_complaint`:
--        enforces delivered + per-category `complaint_window_hours`, creates
--        Owner Admin task ONLY — NEVER auto-holds source payouts!
--      * Owner-only `admin_list_complaints`, `admin_get_complaint_photo_path`,
--        `admin_resolve_complaint` (optional manual payout hold/release).
--      * Updated `track_order_server` returning safe per-item complaint window
--        metadata and submitted complaint status.
--   5. Scoped Moderator RPCs (ZERO pricing / ZERO financial margins):
--      * `admin_get_my_profile`, `admin_list_products_for_pre_review`,
--        `admin_pre_review_product` (`pending_review` -> `content_approved`),
--        `admin_list_orders_for_logistics`, `admin_get_qc_photo_path`.
--   6. Owner Analytics, Activity Logs, COD Blocklist & Team Management:
--      * `admin_get_profit_report`, `admin_get_activity_logs`,
--        `admin_list_customers_cod_risk`, `admin_toggle_cod_block`,
--        `admin_list_team`, `admin_manage_moderator`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Moderator RBAC & Owner-Only `public.is_admin()` Tightening (S1 + S8)
-- -----------------------------------------------------------------------------
ALTER TABLE public.admins
  ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_active    boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_by   uuid;

UPDATE public.admins
   SET role = 'owner'
 WHERE role IS NULL OR role NOT IN ('owner', 'moderator');

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.admins'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.admins DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.admins
    ADD CONSTRAINT admins_role_check CHECK (role IN ('owner', 'moderator'));
END $$;

-- CRITICAL S8 LOCKDOWN:
-- All existing RLS policies across Migrations 05-17c call `public.is_admin()`.
-- Constraining `is_admin()` to active Owner Admins immediately guarantees
-- Moderators CANNOT directly read/write orders, payment tables, coupons,
-- site_settings, products/variants, audit logs, or site-media Storage!
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admins a
    WHERE a.user_id = auth.uid()
      AND coalesce(a.role, 'owner') = 'owner'
      AND coalesce(a.is_active, true) = true
  )
$$;

-- Tighten Owner helper (service_role only) to enforce `is_active = true`
CREATE OR REPLACE FUNCTION public.is_owner_admin_id(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.admins a
    WHERE a.user_id = p_user_id
      AND coalesce(a.role, 'owner') = 'owner'
      AND coalesce(a.is_active, true) = true
  )
$$;

-- Active Owner OR Active Moderator helper (service_role only)
CREATE OR REPLACE FUNCTION public.is_staff_or_admin_id(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.admins a
    WHERE a.user_id = p_user_id
      AND coalesce(a.role, 'owner') IN ('owner', 'moderator')
      AND coalesce(a.is_active, true) = true
  )
$$;

-- -----------------------------------------------------------------------------
-- 2. Products `content_approved`, Auto `out_of_stock` & Source Quick-Restock
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.products'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%approval_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.products
    ADD CONSTRAINT products_approval_status_check
    CHECK (approval_status IN (
      'pending_review',
      'content_approved',
      'revision_requested',
      'published',
      'rejected',
      'out_of_stock',
      'hidden'
    ));
END $$;

-- Widen status_transition_log entity_type CHECK to allow 'complaint'
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.status_transition_log'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%entity_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.status_transition_log DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.status_transition_log
    ADD CONSTRAINT status_transition_log_entity_type_check
    CHECK (entity_type IN ('source', 'product', 'order', 'payout', 'complaint'));
END $$;

-- Trigger: Automatically keep published source products' `out_of_stock` status &
-- public `products.variants` JSONB stockQty synchronized on stock decrements
CREATE OR REPLACE FUNCTION public._sb_sync_source_product_stock()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod      public.products;
  v_total_qty integer := 0;
  v_pub_vars  jsonb;
  v_next_stat text;
BEGIN
  SELECT * INTO v_prod FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR v_prod.owner_type <> 'source' THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(sum(greatest(0, pv.stock_qty)), 0),
         coalesce(jsonb_agg(jsonb_build_object(
           'id', pv.id,
           'label', pv.label,
           'labelBn', pv.label_bn,
           'weightGrams', pv.weight_grams,
           'price', pv.price,
           'compareAtPrice', pv.compare_at_price,
           'stockQty', pv.stock_qty,
           'isDefault', pv.is_default
         ) ORDER BY pv.is_default DESC, pv.id), '[]'::jsonb)
    INTO v_total_qty, v_pub_vars
    FROM public.product_variants pv
   WHERE pv.product_id = v_prod.id;

  v_next_stat := v_prod.approval_status;
  IF v_prod.approval_status = 'published' AND v_total_qty <= 0 THEN
    v_next_stat := 'out_of_stock';
  ELSIF v_prod.approval_status = 'out_of_stock' AND v_total_qty > 0 THEN
    v_next_stat := 'published';
  END IF;

  UPDATE public.products
     SET variants        = v_pub_vars,
         approval_status = v_next_stat,
         updated_at      = now()
   WHERE id = v_prod.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_variants_sync_source_stock ON public.product_variants;
CREATE TRIGGER trg_variants_sync_source_stock
  AFTER UPDATE OF stock_qty ON public.product_variants
  FOR EACH ROW
  WHEN (OLD.stock_qty IS DISTINCT FROM NEW.stock_qty)
  EXECUTE FUNCTION public._sb_sync_source_product_stock();

-- Source Quick-Restock RPC: updates ONLY `stock_qty` on published/out_of_stock
-- products WITHOUT triggering the anti-bait-and-switch re-review lock!
CREATE OR REPLACE FUNCTION public.source_restock_product(
  p_user_id        uuid,
  p_product_id     text,
  p_variant_stocks jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src         public.sources;
  v_prod        public.products;
  v_entry       record;
  v_new_qty     integer;
  v_updated     integer := 0;
  v_total_stock integer := 0;
  v_new_status  text;
  v_pub_vars    jsonb;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status <> 'approved' THEN
    PERFORM public.sb_fail('Only approved sources may restock products');
  END IF;

  SELECT * INTO v_prod FROM public.products WHERE id = btrim(coalesce(p_product_id, '')) FOR UPDATE;
  IF NOT FOUND OR v_prod.owner_type <> 'source' OR v_prod.source_id <> v_src.id THEN
    PERFORM public.sb_fail('Product not found or not owned by this source');
  END IF;

  IF v_prod.approval_status NOT IN ('published', 'out_of_stock') THEN
    PERFORM public.sb_fail('Quick restock is only available on published or out-of-stock products');
  END IF;

  IF p_variant_stocks IS NULL OR jsonb_typeof(p_variant_stocks) <> 'object' THEN
    PERFORM public.sb_fail('Provide variant stock quantities as an object');
  END IF;

  FOR v_entry IN SELECT key AS variant_id, value FROM jsonb_each_text(p_variant_stocks)
  LOOP
    IF v_entry.value !~ '^[0-9]{1,6}$' THEN
      PERFORM public.sb_fail('Stock quantity must be a whole number (0-100000)');
    END IF;
    v_new_qty := v_entry.value::integer;
    IF v_new_qty < 0 OR v_new_qty > 100000 THEN
      PERFORM public.sb_fail('Stock quantity must be between 0 and 100,000');
    END IF;

    UPDATE public.product_variants
       SET stock_qty = v_new_qty
     WHERE id = v_entry.variant_id
       AND product_id = v_prod.id;
    IF FOUND THEN
      v_updated := v_updated + 1;
    END IF;
  END LOOP;

  IF v_updated = 0 THEN
    PERFORM public.sb_fail('No matching product variants were updated');
  END IF;

  SELECT coalesce(sum(greatest(0, pv.stock_qty)), 0),
         coalesce(jsonb_agg(jsonb_build_object(
           'id', pv.id,
           'label', pv.label,
           'labelBn', pv.label_bn,
           'weightGrams', pv.weight_grams,
           'price', pv.price,
           'compareAtPrice', pv.compare_at_price,
           'stockQty', pv.stock_qty,
           'isDefault', pv.is_default
         ) ORDER BY pv.is_default DESC, pv.id), '[]'::jsonb)
    INTO v_total_stock, v_pub_vars
    FROM public.product_variants pv
   WHERE pv.product_id = v_prod.id;

  v_new_status := CASE WHEN v_total_stock > 0 THEN 'published' ELSE 'out_of_stock' END;

  UPDATE public.products
     SET variants        = v_pub_vars,
         approval_status = v_new_status,
         is_active       = true,
         updated_at      = now()
   WHERE id = v_prod.id;

  IF v_new_status <> v_prod.approval_status THEN
    PERFORM public._sb_log_transition('product', v_prod.id, v_prod.approval_status, v_new_status, p_user_id,
      'Source quick-restock (no price/content change)');
  END IF;

  RETURN jsonb_build_object(
    'id', v_prod.id,
    'approvalStatus', v_new_status,
    'totalStock', v_total_stock,
    'updatedVariants', v_updated
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Per-Category Margin Rules (Private S2!) & Perishable Checkout Flags
-- -----------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS is_perishable            boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS requires_advance_payment boolean NOT NULL DEFAULT false;

-- Mark natural perishable categories (keeps requires_advance_payment = false by default
-- so existing live COD orders remain 100% unaffected until Owner explicitly enables it!)
UPDATE public.categories
   SET is_perishable = true
 WHERE slug IN ('jamuna-river-fish', 'deshi-meat-poultry', 'farm-fresh-eggs');

-- Private confidential margin defaults table (ZERO anon/authenticated/Moderator access!)
CREATE TABLE IF NOT EXISTS public.category_pricing_rules (
  category_id          text PRIMARY KEY REFERENCES public.categories (id) ON DELETE CASCADE,
  default_margin_type  text NOT NULL DEFAULT 'percent'
                       CHECK (default_margin_type IN ('percent', 'flat')),
  default_margin_value numeric(10, 2) NOT NULL DEFAULT 20 CHECK (default_margin_value >= 0),
  updated_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.category_pricing_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.category_pricing_rules FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.category_pricing_rules TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.category_pricing_rules;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.category_pricing_rules
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

INSERT INTO public.category_pricing_rules (category_id, default_margin_type, default_margin_value)
SELECT c.id,
       'percent',
       CASE
         WHEN c.slug = 'farm-fresh-eggs' THEN 18
         WHEN c.slug IN ('ghee-and-dairy', 'date-palm-jaggery') THEN 20
         ELSE 20
       END
  FROM public.categories c
ON CONFLICT (category_id) DO NOTHING;

-- Update _sb_quote_order to also enforce per-category `requires_advance_payment`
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

    IF NOT v_row.is_preorder AND v_row.availability_type = 'coming_soon' AND v_coming_mode = 'disabled' THEN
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
    IF v_row.is_preorder THEN v_has_preorder := true; END IF;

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
      'isPreorder',        v_row.is_preorder,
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

-- Update admin_get_marketplace_settings & admin_update_marketplace_settings with margin rules & perishable flags
CREATE OR REPLACE FUNCTION public.admin_get_marketplace_settings(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ms   public.marketplace_settings;
  v_cats jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;

  SELECT * INTO v_ms FROM public.marketplace_settings WHERE id = 1;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'nameBn', c.name_bn,
    'slug', c.slug,
    'isActive', c.is_active,
    'sourceSubmissionsEnabled', c.source_submissions_enabled,
    'complaintWindowHours', c.complaint_window_hours,
    'isPerishable', coalesce(c.is_perishable, false),
    'requiresAdvancePayment', coalesce(c.requires_advance_payment, false),
    'defaultMarginType', coalesce(r.default_margin_type, 'percent'),
    'defaultMarginValue', coalesce(r.default_margin_value, 20)
  ) ORDER BY c.sort_order ASC, c.name ASC), '[]'::jsonb)
  INTO v_cats
  FROM public.categories c
  LEFT JOIN public.category_pricing_rules r ON r.category_id = c.id;

  RETURN jsonb_build_object(
    'settings', jsonb_build_object(
      'comingSoonOrderMode', v_ms.coming_soon_order_mode,
      'payoutHoldHours', v_ms.payout_hold_hours,
      'hideSellingPriceFromSource', v_ms.hide_selling_price_from_source,
      'serviceableDistricts', to_jsonb(v_ms.serviceable_districts),
      'defaultCollectionCost', v_ms.default_collection_cost,
      'defaultPackagingCost', v_ms.default_packaging_cost,
      'updatedAt', v_ms.updated_at
    ),
    'categories', v_cats
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_marketplace_settings(
  p_actor          uuid,
  p_settings       jsonb DEFAULT '{}'::jsonb,
  p_category_flags jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_districts   text[];
  v_cat         jsonb;
  v_hold        integer;
  v_mode        text;
  v_margin_type text;
  v_margin_val  numeric(10, 2);
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;

  IF p_settings ? 'serviceableDistricts' AND jsonb_typeof(p_settings -> 'serviceableDistricts') = 'array' THEN
    SELECT coalesce(array_agg(DISTINCT public.sb_clean_text(x)), ARRAY[]::text[])
      INTO v_districts
      FROM jsonb_array_elements_text(p_settings -> 'serviceableDistricts') AS x
     WHERE btrim(x) <> '';
  END IF;

  IF p_settings ? 'payoutHoldHours' THEN
    v_hold := (p_settings ->> 'payoutHoldHours')::integer;
    IF v_hold < 0 OR v_hold > 720 THEN PERFORM public.sb_fail('Payout hold hours must be between 0 and 720'); END IF;
  END IF;

  IF p_settings ? 'comingSoonOrderMode' THEN
    v_mode := p_settings ->> 'comingSoonOrderMode';
    IF v_mode NOT IN ('disabled', 'preorder') THEN PERFORM public.sb_fail('Invalid comingSoonOrderMode'); END IF;
  END IF;

  UPDATE public.marketplace_settings SET
    coming_soon_order_mode         = coalesce(v_mode, coming_soon_order_mode),
    payout_hold_hours              = coalesce(v_hold, payout_hold_hours),
    hide_selling_price_from_source = coalesce((p_settings ->> 'hideSellingPriceFromSource')::boolean, hide_selling_price_from_source),
    serviceable_districts          = coalesce(v_districts, serviceable_districts),
    default_collection_cost        = coalesce(greatest(0, (p_settings ->> 'defaultCollectionCost')::numeric), default_collection_cost),
    default_packaging_cost         = coalesce(greatest(0, (p_settings ->> 'defaultPackagingCost')::numeric), default_packaging_cost),
    updated_by                     = p_actor,
    updated_at                     = now()
  WHERE id = 1;

  IF jsonb_typeof(coalesce(p_category_flags, '[]'::jsonb)) = 'array' THEN
    FOR v_cat IN SELECT value FROM jsonb_array_elements(p_category_flags)
    LOOP
      UPDATE public.categories SET
        source_submissions_enabled = coalesce((v_cat ->> 'sourceSubmissionsEnabled')::boolean, source_submissions_enabled),
        complaint_window_hours     = greatest(1, least(336, coalesce((v_cat ->> 'complaintWindowHours')::integer, complaint_window_hours))),
        is_perishable              = coalesce((v_cat ->> 'isPerishable')::boolean, is_perishable),
        requires_advance_payment   = coalesce((v_cat ->> 'requiresAdvancePayment')::boolean, requires_advance_payment)
      WHERE id = v_cat ->> 'id';

      IF FOUND AND (v_cat ? 'defaultMarginType' OR v_cat ? 'defaultMarginValue') THEN
        v_margin_type := coalesce(nullif(v_cat ->> 'defaultMarginType', ''), 'percent');
        IF v_margin_type NOT IN ('percent', 'flat') THEN
          PERFORM public.sb_fail('Margin type must be percent or flat');
        END IF;
        v_margin_val := greatest(0, coalesce((v_cat ->> 'defaultMarginValue')::numeric, 20));
        INSERT INTO public.category_pricing_rules (category_id, default_margin_type, default_margin_value, updated_by, updated_at)
        VALUES (v_cat ->> 'id', v_margin_type, v_margin_val, p_actor, now())
        ON CONFLICT (category_id) DO UPDATE SET
          default_margin_type  = EXCLUDED.default_margin_type,
          default_margin_value = EXCLUDED.default_margin_value,
          updated_by           = EXCLUDED.updated_by,
          updated_at           = now();
      END IF;
    END LOOP;
  END IF;

  PERFORM public._sb_audit(p_actor, 'marketplace.settings_updated', 'marketplace_settings', jsonb_build_object(
    'settings', p_settings,
    'categoryFlagsCount', CASE WHEN jsonb_typeof(coalesce(p_category_flags, '[]'::jsonb)) = 'array' THEN jsonb_array_length(p_category_flags) ELSE 0 END
  ));

  RETURN public.admin_get_marketplace_settings(p_actor);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Customer Quality Complaints (`public.order_complaints` + Private Bucket)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE NOTICE 'Supabase Storage is not available: skipped order-complaints-private bucket setup.';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'order-complaints-private',
    'order-complaints-private',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = 5242880,
        allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Not allowed to create bucket from SQL (%). Create private bucket "order-complaints-private" in Dashboard -> Storage.', SQLERRM;
END $$;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  DROP POLICY IF EXISTS order_complaints_public_read ON storage.objects;
  DROP POLICY IF EXISTS order_complaints_auth_read   ON storage.objects;
  DROP POLICY IF EXISTS order_complaints_auth_write  ON storage.objects;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped storage.objects policy cleanup for order-complaints-private (%).', SQLERRM;
END $$;

CREATE TABLE IF NOT EXISTS public.order_complaints (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id                  text NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  order_code                text NOT NULL,
  order_item_id             text NOT NULL REFERENCES public.order_items (id) ON DELETE CASCADE,
  source_id                 uuid REFERENCES public.sources (id) ON DELETE SET NULL,
  customer_phone_normalized text NOT NULL,
  reason                    text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 160),
  description               text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1500),
  photo_path                text,
  status                    text NOT NULL DEFAULT 'open'
                            CHECK (status IN ('open', 'under_review', 'resolved_refund', 'resolved_partial', 'dismissed')),
  compensation_amount       numeric(10, 2) NOT NULL DEFAULT 0 CHECK (compensation_amount >= 0),
  liability_party           text CHECK (liability_party IS NULL OR liability_party IN ('sadhyer_bazar', 'source', 'shared')),
  admin_note                text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 1000),
  resolved_by               uuid,
  resolved_at               timestamptz,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_complaints_item
  ON public.order_complaints (order_item_id);
CREATE INDEX IF NOT EXISTS idx_order_complaints_status
  ON public.order_complaints (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_complaints_order
  ON public.order_complaints (order_id);

ALTER TABLE public.order_complaints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_complaints FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.order_complaints TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.order_complaints;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.order_complaints
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

-- 4a. Verify complaint target (used before issuing signed upload URL in order-complaints-private)
CREATE OR REPLACE FUNCTION public.customer_verify_complaint_target(
  p_order_code    text,
  p_phone_last4   text,
  p_order_item_id text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order    public.orders;
  v_item     public.order_items;
  v_win_hrs  integer := 24;
  v_deadline timestamptz;
BEGIN
  IF p_order_code IS NULL OR coalesce(p_phone_last4, '') !~ '^[0-9]{4}$' THEN
    PERFORM public.sb_fail('Valid Order ID and mobile last-4 digits are required');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE upper(order_code) = upper(btrim(p_order_code))
     AND right(customer_phone, 4) = p_phone_last4;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('No order found matching that Order ID and mobile last 4 digits');
  END IF;

  IF v_order.order_status <> 'delivered' OR v_order.delivered_at IS NULL THEN
    PERFORM public.sb_fail('Quality issues can only be reported after delivery is completed');
  END IF;

  SELECT * INTO v_item FROM public.order_items
   WHERE id = btrim(coalesce(p_order_item_id, ''))
     AND order_id = v_order.id;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Selected order item was not found on this order');
  END IF;

  IF EXISTS (SELECT 1 FROM public.order_complaints c WHERE c.order_item_id = v_item.id) THEN
    PERFORM public.sb_fail('A quality report has already been submitted for this item');
  END IF;

  SELECT coalesce(cat.complaint_window_hours, 24)
    INTO v_win_hrs
    FROM public.products p
    LEFT JOIN public.categories cat ON cat.id = p.category_id
   WHERE p.id = v_item.product_id;

  v_deadline := v_order.delivered_at + (greatest(1, coalesce(v_win_hrs, 24)) * interval '1 hour');
  IF now() > v_deadline THEN
    PERFORM public.sb_fail(
      format('The %s-hour quality complaint window for this item has closed', coalesce(v_win_hrs, 24))
    );
  END IF;

  RETURN jsonb_build_object(
    'orderId', v_order.id,
    'orderCode', v_order.order_code,
    'orderItemId', v_item.id,
    'customerPhone', v_order.customer_phone,
    'complaintWindowHours', coalesce(v_win_hrs, 24),
    'deadlineAt', v_deadline
  );
END;
$$;

-- 4b. Customer Submit Complaint (creates Admin review task ONLY — NEVER auto-holds source payout!)
CREATE OR REPLACE FUNCTION public.customer_submit_complaint(
  p_order_code    text,
  p_phone_last4   text,
  p_order_item_id text,
  p_reason        text,
  p_description   text DEFAULT '',
  p_photo_path    text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order     public.orders;
  v_item      public.order_items;
  v_win_hrs   integer := 24;
  v_deadline  timestamptz;
  v_reason    text := left(public.sb_clean_text(p_reason), 160);
  v_desc      text := left(public.sb_clean_text(p_description), 1500);
  v_photo     text := nullif(btrim(coalesce(p_photo_path, '')), '');
  v_complaint public.order_complaints;
BEGIN
  IF char_length(v_reason) < 3 THEN
    PERFORM public.sb_fail('Please select or describe the quality issue (min 3 characters)');
  END IF;
  IF p_order_code IS NULL OR coalesce(p_phone_last4, '') !~ '^[0-9]{4}$' THEN
    PERFORM public.sb_fail('Valid Order ID and mobile last-4 digits are required');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE upper(order_code) = upper(btrim(p_order_code))
     AND right(customer_phone, 4) = p_phone_last4
     FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('No order found matching that Order ID and mobile last 4 digits');
  END IF;

  IF v_order.order_status <> 'delivered' OR v_order.delivered_at IS NULL THEN
    PERFORM public.sb_fail('Quality issues can only be reported after delivery is completed');
  END IF;

  SELECT * INTO v_item FROM public.order_items
   WHERE id = btrim(coalesce(p_order_item_id, ''))
     AND order_id = v_order.id;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Selected order item was not found on this order');
  END IF;

  IF EXISTS (SELECT 1 FROM public.order_complaints c WHERE c.order_item_id = v_item.id) THEN
    PERFORM public.sb_fail('A quality report has already been submitted for this item');
  END IF;

  SELECT coalesce(cat.complaint_window_hours, 24)
    INTO v_win_hrs
    FROM public.products p
    LEFT JOIN public.categories cat ON cat.id = p.category_id
   WHERE p.id = v_item.product_id;

  v_deadline := v_order.delivered_at + (greatest(1, coalesce(v_win_hrs, 24)) * interval '1 hour');
  IF now() > v_deadline THEN
    PERFORM public.sb_fail(
      format('The %s-hour quality complaint window for this item has closed', coalesce(v_win_hrs, 24))
    );
  END IF;

  INSERT INTO public.order_complaints (
    order_id, order_code, order_item_id, source_id,
    customer_phone_normalized, reason, description, photo_path, status
  ) VALUES (
    v_order.id, v_order.order_code, v_item.id, v_item.source_id,
    v_order.customer_phone, v_reason, v_desc, v_photo, 'open'
  )
  RETURNING * INTO v_complaint;

  PERFORM public._sb_log_transition('complaint', v_complaint.id::text, NULL, 'open', NULL, v_reason,
    jsonb_build_object('orderCode', v_order.order_code, 'orderItemId', v_item.id));

  -- Notify Owner Admin ONLY (payout is NOT auto-held — Owner reviews & decides manually!)
  PERFORM public._sb_notify(
    'admin', NULL, 'complaint.submitted',
    'Quality Complaint: ' || v_order.order_code || ' (' || v_item.product_title || ')',
    'মান সংক্রান্ত অভিযোগ: ' || v_order.order_code,
    'Customer reported "' || v_reason || '" for ' || v_item.product_title || '. Review evidence and place a manual payout hold if warranted.',
    'গ্রাহক "' || v_reason || '" অভিযোগ করেছেন। পর্যালোচনা করে প্রয়োজনে ম্যানুয়াল পেআউট হোল্ড দিন।',
    '/admin?tab=complaints',
    jsonb_build_object('complaintId', v_complaint.id, 'orderId', v_order.id, 'orderItemId', v_item.id)
  );

  RETURN jsonb_build_object(
    'id', v_complaint.id,
    'orderCode', v_complaint.order_code,
    'orderItemId', v_complaint.order_item_id,
    'status', v_complaint.status,
    'reason', v_complaint.reason,
    'createdAt', v_complaint.created_at
  );
END;
$$;

-- 4c. Owner Admin: List Complaints + KPIs
CREATE OR REPLACE FUNCTION public.admin_list_complaints(
  p_actor  uuid,
  p_status text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_counts jsonb;
  v_rows   jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view customer complaints');
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'open', count(*) FILTER (WHERE status = 'open'),
    'underReview', count(*) FILTER (WHERE status = 'under_review'),
    'resolved', count(*) FILTER (WHERE status IN ('resolved_refund', 'resolved_partial')),
    'dismissed', count(*) FILTER (WHERE status = 'dismissed')
  ) INTO v_counts FROM public.order_complaints;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'orderId', c.order_id,
    'orderCode', c.order_code,
    'orderItemId', c.order_item_id,
    'customerName', o.customer_name,
    'customerPhone', o.customer_phone,
    'deliveredAt', o.delivered_at,
    'productTitle', oi.product_title,
    'variantLabel', oi.variant_label,
    'quantity', oi.quantity,
    'sellingLineTotal', oi.line_total,
    'sourceLineTotal', oi.source_line_total,
    'ownerType', oi.owner_type,
    'source', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object(
      'id', s.id, 'fullName', s.full_name, 'businessName', s.business_name,
      'district', s.district, 'mobile', s.mobile_normalized
    ) ELSE NULL END,
    'payoutItemId', spi.id,
    'payoutStatus', spi.status,
    'payoutAmount', spi.amount,
    'reason', c.reason,
    'description', c.description,
    'hasPhoto', (c.photo_path IS NOT NULL AND btrim(c.photo_path) <> ''),
    'status', c.status,
    'compensationAmount', c.compensation_amount,
    'liabilityParty', c.liability_party,
    'adminNote', c.admin_note,
    'resolvedAt', c.resolved_at,
    'createdAt', c.created_at
  ) ORDER BY
    CASE c.status WHEN 'open' THEN 1 WHEN 'under_review' THEN 2 ELSE 3 END,
    c.created_at DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM public.order_complaints c
  JOIN public.orders o ON o.id = c.order_id
  JOIN public.order_items oi ON oi.id = c.order_item_id
  LEFT JOIN public.sources s ON s.id = c.source_id
  LEFT JOIN public.source_payout_items spi ON spi.order_item_id = c.order_item_id
  WHERE p_status IS NULL OR btrim(p_status) = '' OR p_status = 'all' OR c.status = p_status;

  RETURN jsonb_build_object('counts', v_counts, 'complaints', v_rows);
END;
$$;

-- 4d. Owner Admin: Get Private Complaint Evidence Photo Path (audited)
CREATE OR REPLACE FUNCTION public.admin_get_complaint_photo_path(
  p_actor        uuid,
  p_complaint_id uuid,
  p_ip_hash      text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c public.order_complaints;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to inspect complaint evidence');
  END IF;

  SELECT * INTO v_c FROM public.order_complaints WHERE id = p_complaint_id;
  IF NOT FOUND OR v_c.photo_path IS NULL OR btrim(v_c.photo_path) = '' THEN
    PERFORM public.sb_fail('Complaint evidence photo not found');
  END IF;

  PERFORM public._sb_audit(p_actor, 'complaint.photo_viewed', v_c.id::text, jsonb_build_object(
    'orderCode', v_c.order_code,
    'ipHash', left(coalesce(p_ip_hash, ''), 64)
  ));

  RETURN jsonb_build_object('complaintId', v_c.id, 'photoPath', v_c.photo_path);
END;
$$;

-- 4e. Owner Admin: Resolve / Review Complaint + Optional Manual Payout Hold / Release
CREATE OR REPLACE FUNCTION public.admin_resolve_complaint(
  p_actor               uuid,
  p_complaint_id        uuid,
  p_status              text,
  p_compensation_amount numeric DEFAULT 0,
  p_liability_party     text DEFAULT NULL,
  p_admin_note          text DEFAULT '',
  p_payout_action       text DEFAULT 'none'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c          public.order_complaints;
  v_spi        public.source_payout_items;
  v_src        public.sources;
  v_note       text := left(public.sb_clean_text(p_admin_note), 1000);
  v_comp       numeric(10, 2) := greatest(0, coalesce(p_compensation_amount, 0));
  v_prev_stat  text;
  v_payout_res jsonb := NULL;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to resolve customer complaints');
  END IF;

  IF p_status NOT IN ('under_review', 'resolved_refund', 'resolved_partial', 'dismissed') THEN
    PERFORM public.sb_fail('Invalid complaint resolution status');
  END IF;
  IF p_liability_party IS NOT NULL AND p_liability_party NOT IN ('sadhyer_bazar', 'source', 'shared') THEN
    PERFORM public.sb_fail('Invalid liability party');
  END IF;
  IF coalesce(p_payout_action, 'none') NOT IN ('none', 'place_hold', 'release_hold') THEN
    PERFORM public.sb_fail('Invalid payout hold action');
  END IF;

  SELECT * INTO v_c FROM public.order_complaints WHERE id = p_complaint_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Complaint not found'); END IF;
  v_prev_stat := v_c.status;

  UPDATE public.order_complaints SET
    status              = p_status,
    compensation_amount = CASE WHEN p_status IN ('resolved_refund', 'resolved_partial') THEN v_comp ELSE 0 END,
    liability_party     = CASE WHEN p_status IN ('resolved_refund', 'resolved_partial') THEN coalesce(p_liability_party, 'sadhyer_bazar') ELSE p_liability_party END,
    admin_note          = CASE WHEN v_note <> '' THEN v_note ELSE admin_note END,
    resolved_by         = CASE WHEN p_status <> 'under_review' THEN p_actor ELSE resolved_by END,
    resolved_at         = CASE WHEN p_status <> 'under_review' THEN now() ELSE resolved_at END,
    updated_at          = now()
  WHERE id = v_c.id
  RETURNING * INTO v_c;

  -- Optional explicit Owner payout hold/release tied to this complaint's source_payout_items row
  SELECT * INTO v_spi FROM public.source_payout_items WHERE order_item_id = v_c.order_item_id;
  IF FOUND THEN
    IF p_payout_action = 'place_hold' AND v_spi.status NOT IN ('paid_to_source', 'voided', 'dispute_hold') THEN
      v_payout_res := public.admin_place_payout_hold(
        p_actor, v_spi.id,
        coalesce(nullif(v_note, ''), 'Quality complaint #' || left(v_c.id::text, 8) || ': ' || v_c.reason)
      );
    ELSIF p_payout_action = 'release_hold' AND v_spi.status = 'dispute_hold' THEN
      v_payout_res := public.admin_release_payout_hold(
        p_actor, v_spi.id,
        coalesce(nullif(v_note, ''), 'Complaint resolved (' || p_status || ')')
      );
    END IF;
  END IF;

  -- Notify Source if Owner attributed liability to source or shared (ZERO customer PII!)
  IF v_c.source_id IS NOT NULL AND v_c.liability_party IN ('source', 'shared') AND p_status IN ('resolved_refund', 'resolved_partial') THEN
    SELECT * INTO v_src FROM public.sources WHERE id = v_c.source_id;
    IF FOUND AND v_src.user_id IS NOT NULL THEN
      PERFORM public._sb_notify(
        'source', v_src.user_id, 'complaint.resolved_liability',
        'Quality Review Update: ' || v_c.order_code,
        'মান পর্যালোচনা আপডেট: ' || v_c.order_code,
        'A customer quality review on order ' || v_c.order_code || ' was resolved (' || replace(p_status, '_', ' ') || ', liability: ' || v_c.liability_party || ').' ||
          CASE WHEN v_note <> '' THEN ' Note: ' || v_note ELSE '' END,
        v_c.order_code || ' অর্ডারের মান পর্যালোচনা নিষ্পত্তি হয়েছে।',
        '/source',
        jsonb_build_object('orderCode', v_c.order_code, 'complaintId', v_c.id, 'liabilityParty', v_c.liability_party)
      );
    END IF;
  END IF;

  PERFORM public._sb_log_transition('complaint', v_c.id::text, v_prev_stat, p_status, p_actor, v_note,
    jsonb_build_object('compensationAmount', v_c.compensation_amount, 'liabilityParty', v_c.liability_party, 'payoutAction', p_payout_action));
  PERFORM public._sb_audit(p_actor, 'complaint.resolved', v_c.id::text, jsonb_build_object(
    'orderCode', v_c.order_code,
    'from', v_prev_stat,
    'to', p_status,
    'compensationAmount', v_c.compensation_amount,
    'liabilityParty', v_c.liability_party,
    'payoutAction', p_payout_action
  ));

  RETURN jsonb_build_object(
    'id', v_c.id,
    'status', v_c.status,
    'compensationAmount', v_c.compensation_amount,
    'liabilityParty', v_c.liability_party,
    'payoutResult', v_payout_res
  );
END;
$$;

-- 4f. Update track_order_server to expose safe complaint eligibility & live complaint status
CREATE OR REPLACE FUNCTION public.track_order_server(p_order_code text, p_phone_last4 text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order   public.orders;
  v_attempt text;
BEGIN
  IF p_order_code IS NULL OR length(p_order_code) > 40 OR coalesce(p_phone_last4, '') !~ '^[0-9]{4}$' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE upper(order_code) = upper(btrim(p_order_code))
     AND right(customer_phone, 4) = p_phone_last4;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT a.status INTO v_attempt FROM public.payment_attempts a
   WHERE a.order_id = v_order.id ORDER BY a.created_at DESC LIMIT 1;

  RETURN jsonb_build_object(
    'orderCode',             v_order.order_code,
    'createdAt',             v_order.created_at,
    'updatedAt',             v_order.updated_at,
    'deliveredAt',           v_order.delivered_at,
    'orderStatus',           v_order.order_status,
    'paymentStatus',         v_order.payment_status,
    'paymentMethod',         v_order.payment_method,
    'paymentPlan',           v_order.payment_plan,
    'latestPaymentAttempt',  v_attempt,
    'deliveryZone',          v_order.delivery_zone,
    'customerDistrict',      v_order.customer_district,
    'customerName',          split_part(v_order.customer_name, ' ', 1),
    'maskedPhone',           left(v_order.customer_phone, 5) || '-****' || right(v_order.customer_phone, 2),
    'maskedAddress',         split_part(v_order.customer_address, ' ', 1) || ' ***, ' || v_order.customer_district,
    'subtotal',              v_order.subtotal,
    'deliveryCharge',        v_order.delivery_charge,
    'discountAmount',        v_order.discount_amount,
    'weightAdjustmentAmount', v_order.weight_adjustment_amount,
    'weightAdjustmentNote',  v_order.weight_adjustment_note,
    'totalAmount',           v_order.total_amount,
    'advancePaid',           v_order.advance_paid,
    'dueAmount',             v_order.due_amount,
    'hasPreorderItems',      v_order.has_preorder_items,
    'courierName',           v_order.courier_name,
    'trackingReference',     v_order.tracking_reference,
    'riderName',             v_order.rider_name,
    'riderPhone',            v_order.rider_phone,
    'manualPayChannel',      v_order.manual_pay_channel,
    'manualPayTrxId',        v_order.manual_pay_trx_id,
    'manualPayVerifiedAt',   v_order.manual_pay_verified_at,
    'manualPayRejectReason', v_order.manual_pay_reject_reason,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'orderItemId',          i.id,
               'productId',            i.product_id,
               'variantId',            i.variant_id,
               'productTitle',         i.product_title,
               'productTitleBn',       i.product_title_bn,
               'productImage',         i.product_image,
               'variantLabel',         i.variant_label,
               'cuttingPreference',    i.cutting_preference,
               'isPreorder',           i.is_preorder,
               'quantity',             i.quantity,
               'unitPrice',            i.unit_price,
               'lineTotal',            i.line_total,
               'complaintWindowHours', coalesce(cat.complaint_window_hours, 24),
               'complaintDeadlineAt',  CASE WHEN v_order.delivered_at IS NOT NULL
                                         THEN v_order.delivered_at + (greatest(1, coalesce(cat.complaint_window_hours, 24)) * interval '1 hour')
                                         ELSE NULL END,
               'canComplain',          (v_order.order_status = 'delivered'
                                         AND v_order.delivered_at IS NOT NULL
                                         AND now() <= v_order.delivered_at + (greatest(1, coalesce(cat.complaint_window_hours, 24)) * interval '1 hour')
                                         AND oc.id IS NULL)
             ) ORDER BY i.id)
      FROM public.order_items i
      LEFT JOIN public.products p ON p.id = i.product_id
      LEFT JOIN public.categories cat ON cat.id = p.category_id
      LEFT JOIN public.order_complaints oc ON oc.order_item_id = i.id
      WHERE i.order_id = v_order.id), '[]'::jsonb),
    'complaints', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', oc.id,
               'orderItemId', oc.order_item_id,
               'reason', oc.reason,
               'status', oc.status,
               'compensationAmount', oc.compensation_amount,
               'createdAt', oc.created_at,
               'resolvedAt', oc.resolved_at
             ) ORDER BY oc.created_at DESC)
      FROM public.order_complaints oc
      WHERE oc.order_id = v_order.id), '[]'::jsonb)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Scoped Moderator RPCs (ZERO source_price / ZERO financial data) & S8 Tightening
-- -----------------------------------------------------------------------------

-- 5a. Authenticated Admin/Moderator Self Profile
CREATE OR REPLACE FUNCTION public.admin_get_my_profile(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_adm public.admins;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active admin or moderator account required');
  END IF;
  SELECT * INTO v_adm FROM public.admins WHERE user_id = p_actor;
  RETURN jsonb_build_object(
    'userId', v_adm.user_id,
    'email', coalesce(v_adm.email, ''),
    'role', coalesce(v_adm.role, 'owner'),
    'displayName', coalesce(v_adm.display_name, ''),
    'isActive', coalesce(v_adm.is_active, true)
  );
END;
$$;

-- 5b. Moderator/Owner Content Pre-Review Queue (STRICTLY ZERO source_price or selling_price!)
CREATE OR REPLACE FUNCTION public.admin_list_products_for_pre_review(
  p_actor  uuid,
  p_status text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_counts jsonb;
  v_rows   jsonb;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'pendingReview', count(*) FILTER (WHERE approval_status = 'pending_review'),
    'contentApproved', count(*) FILTER (WHERE approval_status = 'content_approved'),
    'revisionRequested', count(*) FILTER (WHERE approval_status = 'revision_requested'),
    'published', count(*) FILTER (WHERE approval_status = 'published')
  ) INTO v_counts
  FROM public.products
  WHERE owner_type = 'source';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'slug', p.slug,
    'categoryId', p.category_id,
    'categoryName', p.category_name,
    'categorySlug', p.category_slug,
    'title', p.title,
    'titleBn', p.title_bn,
    'shortDescription', p.short_description,
    'shortDescriptionBn', p.short_description_bn,
    'description', p.description,
    'descriptionBn', p.description_bn,
    'primaryImage', p.primary_image,
    'galleryImages', p.gallery_images,
    'unitType', p.unit_type,
    'approvalStatus', p.approval_status,
    'productionAddress', p.production_address,
    'productionAddressBn', p.production_address_bn,
    'qualityNotes', p.quality_notes,
    'qualityNotesBn', p.quality_notes_bn,
    'availabilityType', p.availability_type,
    'availableFromDate', p.available_from_date,
    'productSpecs', p.product_specs,
    'adminReviewNote', p.admin_review_note,
    'submittedAt', p.submitted_at,
    'updatedAt', p.updated_at,
    'variants', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pv.id,
        'label', pv.label,
        'labelBn', pv.label_bn,
        'weightGrams', pv.weight_grams,
        'stockQty', pv.stock_qty,
        'isDefault', pv.is_default
      ) ORDER BY pv.is_default DESC, pv.id)
      FROM public.product_variants pv
      WHERE pv.product_id = p.id
    ), '[]'::jsonb),
    'source', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object(
      'id', s.id,
      'fullName', s.full_name,
      'businessName', s.business_name,
      'village', s.village,
      'upazila', s.upazila,
      'district', s.district,
      'status', s.status
    ) ELSE NULL END
  ) ORDER BY
    CASE p.approval_status WHEN 'pending_review' THEN 1 WHEN 'revision_requested' THEN 2 WHEN 'content_approved' THEN 3 ELSE 4 END,
    p.submitted_at DESC NULLS LAST, p.updated_at DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM public.products p
  LEFT JOIN public.sources s ON s.id = p.source_id
  WHERE p.owner_type = 'source'
    AND (p_status IS NULL OR btrim(p_status) = '' OR p_status = 'all' OR p.approval_status = p_status);

  RETURN jsonb_build_object('counts', v_counts, 'products', v_rows);
END;
$$;

-- 5c. Moderator/Owner Content Pre-Review Action (`pending_review` -> `content_approved` or `revision_requested`)
CREATE OR REPLACE FUNCTION public.admin_pre_review_product(
  p_actor      uuid,
  p_product_id text,
  p_action     text,
  p_note       text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod     public.products;
  v_src      public.sources;
  v_note     text := left(public.sb_clean_text(p_note), 600);
  v_new_stat text;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;

  SELECT * INTO v_prod FROM public.products WHERE id = btrim(coalesce(p_product_id, '')) FOR UPDATE;
  IF NOT FOUND OR v_prod.owner_type <> 'source' THEN
    PERFORM public.sb_fail('Source product not found');
  END IF;

  IF v_prod.approval_status NOT IN ('pending_review', 'revision_requested', 'content_approved') THEN
    PERFORM public.sb_fail('Only pending or revision-stage products can be content pre-reviewed');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE id = v_prod.source_id;

  IF p_action = 'approve_content' THEN
    v_new_stat := 'content_approved';
    UPDATE public.products SET
      approval_status   = v_new_stat,
      is_active         = false,
      admin_review_note = CASE WHEN v_note <> '' THEN v_note ELSE admin_review_note END,
      updated_at        = now()
    WHERE id = v_prod.id;

    -- Notify Owner Admin that content is pre-approved and ready for pricing & publish
    PERFORM public._sb_notify(
      'admin', NULL, 'product.content_approved',
      'Ready for Pricing & Publish: ' || v_prod.title,
      'মূল্য নির্ধারণের জন্য প্রস্তুত: ' || v_prod.title_bn,
      'Content pre-review passed for "' || v_prod.title || '". Set selling prices and publish.',
      '"' || v_prod.title_bn || '" পণ্যের কনটেন্ট যাচাই সম্পন্ন। বিক্রয়মূল্য নির্ধারণ করে প্রকাশ করুন।',
      '/admin?tab=source_products',
      jsonb_build_object('productId', v_prod.id, 'sourceId', v_prod.source_id)
    );
  ELSIF p_action = 'request_revision' THEN
    IF char_length(v_note) < 3 THEN
      PERFORM public.sb_fail('A clear revision note (min 3 characters) is required');
    END IF;
    v_new_stat := 'revision_requested';
    UPDATE public.products SET
      approval_status   = v_new_stat,
      is_active         = false,
      admin_review_note = v_note,
      updated_at        = now()
    WHERE id = v_prod.id;

    IF v_src.user_id IS NOT NULL THEN
      PERFORM public._sb_notify(
        'source', v_src.user_id, 'product.request_revision',
        'Product Revision Requested: ' || v_prod.title,
        'পণ্য সংশোধনের অনুরোধ: ' || v_prod.title_bn,
        'Please update "' || v_prod.title || '". Note: ' || v_note,
        'অনুগ্রহ করে "' || v_prod.title_bn || '" সংশোধন করুন। নোট: ' || v_note,
        '/source',
        jsonb_build_object('productId', v_prod.id, 'status', v_new_stat)
      );
    END IF;
  ELSE
    PERFORM public.sb_fail('Invalid content pre-review action (use approve_content or request_revision)');
  END IF;

  PERFORM public._sb_log_transition('product', v_prod.id, v_prod.approval_status, v_new_stat, p_actor, v_note);
  PERFORM public._sb_audit(p_actor, 'product.pre_review_' || p_action, v_prod.id, jsonb_build_object(
    'from', v_prod.approval_status,
    'to', v_new_stat,
    'note', v_note
  ));

  RETURN jsonb_build_object(
    'id', v_prod.id,
    'approvalStatus', v_new_stat,
    'isActive', false
  );
END;
$$;

-- 5d. Scoped Non-Financial Orders Logistics View (for Moderator Orders & Dispatch tab)
CREATE OR REPLACE FUNCTION public.admin_list_orders_for_logistics(
  p_actor  uuid,
  p_status text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_rows jsonb;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id,
    'orderCode', o.order_code,
    'orderStatus', o.order_status,
    'deliveryZone', o.delivery_zone,
    'customerName', o.customer_name,
    'customerPhone', o.customer_phone,
    'customerDistrict', o.customer_district,
    'customerAddress', o.customer_address,
    'courierName', o.courier_name,
    'trackingReference', o.tracking_reference,
    'riderName', o.rider_name,
    'riderPhone', o.rider_phone,
    'deliveredAt', o.delivered_at,
    'createdAt', o.created_at,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', oi.id,
        'productTitle', oi.product_title,
        'variantLabel', oi.variant_label,
        'quantity', oi.quantity,
        'ownerType', oi.owner_type,
        'collectionStatus', oi.collection_status
      ) ORDER BY oi.id)
      FROM public.order_items oi WHERE oi.order_id = o.id
    ), '[]'::jsonb)
  ) ORDER BY o.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM public.orders o
  WHERE p_status IS NULL OR btrim(p_status) = '' OR p_status = 'all' OR o.order_status = p_status;

  RETURN jsonb_build_object('orders', v_rows);
END;
$$;

-- 5e. Staff/Admin QC Photo Path Lookup (for 60s signed view URL from order-qc-private)
CREATE OR REPLACE FUNCTION public.admin_get_qc_photo_path(
  p_actor         uuid,
  p_order_item_id text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_item public.order_items;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  SELECT * INTO v_item FROM public.order_items WHERE id = btrim(coalesce(p_order_item_id, ''));
  IF NOT FOUND OR v_item.qc_photo_path IS NULL OR btrim(v_item.qc_photo_path) = '' THEN
    PERFORM public.sb_fail('QC photo not found for this item');
  END IF;
  RETURN jsonb_build_object('orderItemId', v_item.id, 'qcPhotoPath', v_item.qc_photo_path);
END;
$$;

-- 5f. Update `admin_get_collection_list` & `admin_update_item_collection` to enforce `is_staff_or_admin_id`
--     and expose `hasQcPhoto` cleanly (still hiding source/selling prices from Moderators!)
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
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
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
      'hasQcPhoto', (oi.qc_photo_path IS NOT NULL AND btrim(oi.qc_photo_path) <> ''),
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
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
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

-- 5g. Tighten legacy money RPCs strictly to Owner Admin (S8 defense-in-depth!)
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
  v_ref   text := btrim(coalesce(p_reference, ''));
  v_block text;
  v_rows  integer;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to mark payments received');
  END IF;
  IF length(v_ref) < 4 OR length(v_ref) > 64 THEN PERFORM public.sb_fail('Reference must be 4 to 64 characters'); END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > v_order.due_amount THEN
    PERFORM public.sb_fail('Amount must be greater than zero and not exceed the amount due');
  END IF;
  v_block := public._sb_payment_blocker(v_order, p_amount);
  IF v_block IS NOT NULL THEN PERFORM public.sb_fail('Payment cannot be recorded: ' || v_block); END IF;

  INSERT INTO public.processed_webhook_events (gateway, transaction_id, order_code, amount, currency, payload)
  VALUES ('manual_verify', v_ref, v_order.order_code, p_amount, 'BDT',
          jsonb_build_object('actor', p_actor, 'note', left(coalesce(p_note, ''), 300)))
  ON CONFLICT (gateway, transaction_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN PERFORM public.sb_fail('This reference has already been used'); END IF;

  v_order := public._sb_apply_payment(p_order_id, p_amount, v_ref);

  INSERT INTO public.payment_transactions (id, order_id, order_code, gateway, transaction_id, validation_id,
                                           amount, currency, status, verified_at, created_at)
  VALUES ('tx-' || replace(gen_random_uuid()::text, '-', ''), v_order.id, v_order.order_code, 'manual_verify', v_ref,
          'ADMIN:' || p_actor::text, p_amount, 'BDT', 'validated', now(), now());

  PERFORM public._sb_audit(p_actor, 'order.mark_paid', p_order_id,
    jsonb_build_object('amount', p_amount, 'reference', v_ref, 'note', left(coalesce(p_note, ''), 300)));
  RETURN public._sb_order_summary(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_order_weight(p_order_id text, p_adjustment numeric, p_note text, p_actor uuid)
RETURNS jsonb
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

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF v_order.order_status IN ('cancelled', 'delivered') THEN PERFORM public.sb_fail('This order can no longer be adjusted'); END IF;

  v_total := greatest(0, v_order.subtotal - v_order.discount_amount + v_order.delivery_charge + p_adjustment);
  v_due   := greatest(0, v_total - v_order.advance_paid);

  UPDATE public.orders
     SET weight_adjustment_amount = p_adjustment,
         weight_adjustment_note   = left(public.sb_clean_text(p_note), 300),
         total_amount = v_total,
         due_amount   = v_due,
         payment_status = CASE
           WHEN v_due = 0 AND advance_paid > 0 THEN 'paid'
           WHEN v_due > 0 AND payment_status = 'paid' THEN 'advance_paid'
           ELSE payment_status END,
         updated_at = now()
   WHERE id = p_order_id
   RETURNING * INTO v_order;
  PERFORM public._sb_audit(p_actor, 'order.adjust_weight', p_order_id, jsonb_build_object('adjustment', p_adjustment));
  RETURN public._sb_order_summary(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_attempt(p_attempt_id uuid, p_resolution text, p_note text, p_actor uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to resolve payment attempts');
  END IF;
  IF p_resolution NOT IN ('refunded', 'dismissed') THEN PERFORM public.sb_fail('Invalid resolution'); END IF;
  UPDATE public.payment_attempts
     SET status = 'failed', failure_reason = 'resolved:' || p_resolution || ':' || left(coalesce(p_note, ''), 200),
         completed_at = now(), updated_at = now()
   WHERE id = p_attempt_id AND status = 'needs_review';
  IF NOT FOUND THEN PERFORM public.sb_fail('Attempt not found or not awaiting review'); END IF;
  PERFORM public._sb_audit(p_actor, 'payment.resolve_attempt', p_attempt_id::text,
                           jsonb_build_object('resolution', p_resolution, 'note', left(coalesce(p_note, ''), 200)));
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
  v_order public.orders;
  v_ref   text;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_actor THEN
    PERFORM public.sb_fail('Actor mismatch');
  END IF;
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to verify QR payments');
  END IF;

  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR order_code = upper(trim(p_order_id))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;
  IF v_order.order_status = 'cancelled' THEN
    PERFORM public.sb_fail('Cancelled orders cannot be verified or reopened');
  END IF;

  IF p_action = 'verify_confirm' THEN
    IF v_order.payment_status = 'paid' THEN
      PERFORM public.sb_fail('Order is already marked as paid');
    END IF;
    v_ref := upper(trim(coalesce(v_order.manual_pay_trx_id, '')));
    IF v_ref = '' THEN PERFORM public.sb_fail('Order has no customer TrxID to verify'); END IF;

    IF EXISTS (
      SELECT 1 FROM public.payment_transactions
      WHERE gateway = 'manual_verify' AND transaction_id = v_ref AND order_id <> v_order.id
    ) THEN
      PERFORM public.sb_fail('This transaction ID has already been credited to another order');
    END IF;

    INSERT INTO public.processed_webhook_events (gateway, transaction_id, order_code, amount, currency, payload)
    VALUES ('manual_verify', v_ref, v_order.order_code, v_order.total_amount, 'BDT',
            jsonb_build_object('actor', p_actor, 'channel', v_order.manual_pay_channel, 'note', left(coalesce(p_note, ''), 300)))
    ON CONFLICT (gateway, transaction_id) DO NOTHING;

    UPDATE public.orders
    SET payment_status = 'paid',
        order_status = CASE WHEN order_status = 'pending' THEN 'confirmed' ELSE order_status END,
        advance_paid = total_amount,
        due_amount = 0,
        paid_at = now(),
        manual_pay_verified_at = now(),
        manual_pay_verified_by = p_actor,
        manual_pay_reject_reason = NULL,
        updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

    INSERT INTO public.payment_transactions (
      id, order_id, order_code, gateway, transaction_id, validation_id,
      amount, currency, status, verified_at, created_at
    ) VALUES (
      'tx-qr-' || replace(gen_random_uuid()::text, '-', ''),
      v_order.id, v_order.order_code, 'manual_verify', v_ref,
      'QR:' || p_actor::text, v_order.total_amount, 'BDT', 'validated', now(), now()
    );

    PERFORM public._sb_audit(p_actor, 'order.verify_qr_payment', v_order.id,
      jsonb_build_object('action', p_action, 'trxId', v_ref, 'note', left(coalesce(p_note, ''), 300)));
  ELSIF p_action = 'reject_mismatch' THEN
    UPDATE public.orders
    SET payment_status = 'failed',
        manual_pay_reject_reason = left(coalesce(nullif(trim(p_note), ''), 'TrxID not found in statement'), 300),
        updated_at = now()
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

-- Enforce active staff check on order logistics/status RPCs (Owner-only for cancellation!)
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
    'pending', 'confirmed', 'awaiting_collection', 'collected',
    'processing', 'shipped', 'delivered'
  ];
  v_old   integer;
  v_new   integer;
  v_prev  text;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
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
    IF NOT public.is_owner_admin_id(p_actor) THEN
      PERFORM public.sb_fail('Only Owner Admin can cancel customer orders');
    END IF;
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

CREATE OR REPLACE FUNCTION public.admin_assign_logistics(
  p_order_id text, p_courier text, p_tracking_ref text, p_rider_name text, p_rider_phone text, p_actor uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_order public.orders;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  UPDATE public.orders
     SET courier_name       = nullif(left(public.sb_clean_text(p_courier), 80), ''),
         tracking_reference = nullif(left(public.sb_clean_text(p_tracking_ref), 80), ''),
         rider_name         = nullif(left(public.sb_clean_text(p_rider_name), 80), ''),
         rider_phone        = nullif(left(regexp_replace(coalesce(p_rider_phone, ''), '[^0-9+]', '', 'g'), 20), ''),
         updated_at = now()
   WHERE id = p_order_id AND order_status <> 'cancelled'
   RETURNING * INTO v_order;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found or cancelled'); END IF;
  PERFORM public._sb_audit(p_actor, 'order.assign_logistics', p_order_id, '{}'::jsonb);
  RETURN public._sb_order_summary(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_verify_cod_phone(p_order_id text, p_method text, p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_order public.orders;
BEGIN
  IF NOT public.is_staff_or_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Active staff or admin privileges required');
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('manual_call', 'sms_otp') THEN PERFORM public.sb_fail('Invalid verification method'); END IF;
  UPDATE public.orders
     SET is_phone_verified = true, verification_method = p_method,
         order_status = CASE WHEN order_status = 'pending' THEN 'confirmed' ELSE order_status END,
         updated_at = now()
   WHERE id = p_order_id AND order_status <> 'cancelled' AND payment_method = 'cod'
   RETURNING * INTO v_order;
  IF NOT FOUND THEN PERFORM public.sb_fail('COD order not found or not eligible'); END IF;
  PERFORM public._sb_audit(p_actor, 'order.verify_cod_phone', p_order_id, jsonb_build_object('method', p_method));
  RETURN public._sb_order_summary(v_order);
END;
$$;

-- Enforce active staff check on `list_my_notifications`, `mark_notifications_read`, `admin_set_order_status`
CREATE OR REPLACE FUNCTION public.list_my_notifications(
  p_actor          uuid,
  p_recipient_type text,
  p_limit          integer DEFAULT 30
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lim      integer := greatest(1, least(100, coalesce(p_limit, 30)));
  v_is_owner boolean := false;
  v_rows     jsonb;
  v_unread   integer := 0;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  IF p_recipient_type = 'admin' THEN
    IF NOT public.is_staff_or_admin_id(p_actor) THEN
      PERFORM public.sb_fail('Active admin or moderator privileges required');
    END IF;
    v_is_owner := public.is_owner_admin_id(p_actor);

    -- Moderators see ONLY product/order operational notifications (never security/payout/complaint owner alerts)
    SELECT count(*) INTO v_unread FROM public.notifications n
     WHERE n.recipient_type IN ('admin', 'moderator')
       AND (n.recipient_user_id IS NULL OR n.recipient_user_id = p_actor)
       AND n.read_at IS NULL
       AND (v_is_owner OR n.event_key IN ('product.submitted_for_review', 'order.new_source_order'));

    SELECT coalesce(jsonb_agg(row_json), '[]'::jsonb) INTO v_rows FROM (
      SELECT jsonb_build_object(
        'id', n.id, 'eventKey', n.event_key, 'titleEn', n.title_en, 'titleBn', n.title_bn,
        'bodyEn', n.body_en, 'bodyBn', n.body_bn, 'actionUrl', n.action_url,
        'metadata', n.metadata, 'readAt', n.read_at, 'createdAt', n.created_at
      ) AS row_json
      FROM public.notifications n
      WHERE n.recipient_type IN ('admin', 'moderator')
        AND (n.recipient_user_id IS NULL OR n.recipient_user_id = p_actor)
        AND (v_is_owner OR n.event_key IN ('product.submitted_for_review', 'order.new_source_order'))
      ORDER BY n.created_at DESC LIMIT v_lim
    ) sub;
  ELSIF p_recipient_type = 'source' THEN
    SELECT count(*) INTO v_unread FROM public.notifications
     WHERE recipient_type = 'source' AND recipient_user_id = p_actor AND read_at IS NULL;
    SELECT coalesce(jsonb_agg(row_json), '[]'::jsonb) INTO v_rows FROM (
      SELECT jsonb_build_object(
        'id', n.id, 'eventKey', n.event_key, 'titleEn', n.title_en, 'titleBn', n.title_bn,
        'bodyEn', n.body_en, 'bodyBn', n.body_bn, 'actionUrl', n.action_url,
        'metadata', n.metadata, 'readAt', n.read_at, 'createdAt', n.created_at
      ) AS row_json
      FROM public.notifications n
      WHERE n.recipient_type = 'source' AND n.recipient_user_id = p_actor
      ORDER BY n.created_at DESC LIMIT v_lim
    ) sub;
  ELSE
    PERFORM public.sb_fail('Invalid recipient type');
  END IF;

  RETURN jsonb_build_object('notifications', v_rows, 'unreadCount', v_unread);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_notifications_read(
  p_actor          uuid,
  p_recipient_type text,
  p_ids            uuid[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  IF p_recipient_type = 'admin' THEN
    IF NOT public.is_staff_or_admin_id(p_actor) THEN
      PERFORM public.sb_fail('Active admin or moderator privileges required');
    END IF;
    UPDATE public.notifications SET read_at = now()
     WHERE recipient_type IN ('admin', 'moderator')
       AND (recipient_user_id IS NULL OR recipient_user_id = p_actor)
       AND read_at IS NULL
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

-- -----------------------------------------------------------------------------
-- 6. Owner Analytics, Activity Logs, Customers COD Blocklist & Team Management
-- -----------------------------------------------------------------------------

-- 6a. Owner-Only Profit & Margin Report (Daily, Product-wise & Source-wise)
CREATE OR REPLACE FUNCTION public.admin_get_profit_report(
  p_actor     uuid,
  p_from_date date DEFAULT NULL,
  p_to_date   date DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_from      timestamptz := coalesce(p_from_date::timestamptz, now() - interval '30 days');
  v_to        timestamptz := coalesce((p_to_date + 1)::timestamptz, now() + interval '1 day');
  v_summary   jsonb;
  v_by_prod   jsonb;
  v_by_src    jsonb;
  v_daily     jsonb;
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

  -- Product-wise breakdown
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

  -- Source-wise breakdown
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

  -- Daily rollup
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
    'fromDate', to_char(v_from AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD'),
    'toDate', to_char((v_to - interval '1 day') AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD'),
    'summary', v_summary,
    'byProduct', v_by_prod,
    'bySource', v_by_src,
    'daily', v_daily
  );
END;
$$;

-- 6b. Owner-Only Activity & Security Log Viewer (admin_audit_log + status_transition_log + security_events)
CREATE OR REPLACE FUNCTION public.admin_get_activity_logs(
  p_actor  uuid,
  p_source text DEFAULT 'all',
  p_limit  integer DEFAULT 80
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lim  integer := greatest(1, least(250, coalesce(p_limit, 80)));
  v_src  text := coalesce(nullif(btrim(p_source), ''), 'all');
  v_rows jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view activity and security logs');
  END IF;

  SELECT coalesce(jsonb_agg(entry ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT * FROM (
      SELECT
        'audit:' || a.id::text AS id,
        'audit' AS log_type,
        'info' AS severity,
        a.action AS event_key,
        coalesce(a.target, '') AS target_id,
        coalesce(adm.email, a.actor::text, 'system') AS actor_label,
        '' AS summary,
        a.detail AS metadata,
        a.created_at
      FROM public.admin_audit_log a
      LEFT JOIN public.admins adm ON adm.user_id = a.actor
      WHERE v_src IN ('all', 'audit')

      UNION ALL

      SELECT
        'transition:' || st.id::text AS id,
        'transition' AS log_type,
        'info' AS severity,
        st.entity_type || ': ' || coalesce(st.from_status, 'new') || ' -> ' || st.to_status AS event_key,
        st.entity_id AS target_id,
        coalesce(adm.email, st.actor_id::text, 'system') AS actor_label,
        st.reason AS summary,
        st.metadata AS metadata,
        st.created_at
      FROM public.status_transition_log st
      LEFT JOIN public.admins adm ON adm.user_id = st.actor_id
      WHERE v_src IN ('all', 'transition')

      UNION ALL

      SELECT
        'security:' || se.id::text AS id,
        'security' AS log_type,
        se.severity AS severity,
        se.kind AS event_key,
        coalesce(se.detail ->> 'orderCode', se.detail ->> 'sourceId', '') AS target_id,
        'security_engine' AS actor_label,
        coalesce(se.detail ->> 'reason', '') AS summary,
        se.detail AS metadata,
        se.created_at
      FROM public.security_events se
      WHERE v_src IN ('all', 'security')
    ) merged
    ORDER BY merged.created_at DESC
    LIMIT v_lim
  ) top_rows
  CROSS JOIN LATERAL (
    SELECT jsonb_build_object(
      'id', top_rows.id,
      'logType', top_rows.log_type,
      'severity', top_rows.severity,
      'eventKey', top_rows.event_key,
      'targetId', top_rows.target_id,
      'actorLabel', top_rows.actor_label,
      'summary', top_rows.summary,
      'metadata', top_rows.metadata,
      'createdAt', top_rows.created_at
    ) AS entry
  ) formatted;

  RETURN jsonb_build_object('logs', v_rows);
END;
$$;

-- 6c. Owner-Only Customer Refusal Risk & COD Blocklist Manager
CREATE OR REPLACE FUNCTION public.admin_list_customers_cod_risk(
  p_actor  uuid,
  p_search text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_q    text := lower(btrim(coalesce(p_search, '')));
  v_rows jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view customer COD risk list');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'phone', agg.phone,
    'customerName', agg.latest_name,
    'district', agg.latest_district,
    'totalOrders', agg.total_orders,
    'deliveredOrders', agg.delivered_orders,
    'refusedOrFailedOrders', agg.refused_orders,
    'totalSpent', agg.total_spent,
    'lastOrderAt', agg.last_order_at,
    'isCodBlocked', (cbp.phone_normalized IS NOT NULL),
    'blockReason', coalesce(cbp.reason, ''),
    'blockedAt', cbp.blocked_at
  ) ORDER BY (cbp.phone_normalized IS NOT NULL) DESC, agg.refused_orders DESC, agg.total_orders DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      o.customer_phone AS phone,
      (array_agg(o.customer_name ORDER BY o.created_at DESC))[1] AS latest_name,
      (array_agg(o.customer_district ORDER BY o.created_at DESC))[1] AS latest_district,
      count(*) AS total_orders,
      count(*) FILTER (WHERE o.order_status = 'delivered') AS delivered_orders,
      count(*) FILTER (WHERE o.order_status IN ('delivery_failed', 'returned', 'cancelled')) AS refused_orders,
      coalesce(sum(o.total_amount) FILTER (WHERE o.order_status NOT IN ('cancelled', 'delivery_failed', 'returned')), 0) AS total_spent,
      max(o.created_at) AS last_order_at
    FROM public.orders o
    GROUP BY o.customer_phone
  ) agg
  LEFT JOIN public.cod_blocked_phones cbp ON cbp.phone_normalized = agg.phone
  WHERE v_q = ''
     OR agg.phone ILIKE '%' || v_q || '%'
     OR lower(agg.latest_name) LIKE '%' || v_q || '%'
     OR lower(agg.latest_district) LIKE '%' || v_q || '%';

  RETURN jsonb_build_object('customers', v_rows);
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
  IF v_phone IS NULL THEN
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

-- 6d. Owner-Only Team & Moderator Management
CREATE OR REPLACE FUNCTION public.admin_list_team(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_rows jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view team roster');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'userId', a.user_id,
    'email', coalesce(a.email, ''),
    'role', coalesce(a.role, 'owner'),
    'displayName', coalesce(a.display_name, ''),
    'isActive', coalesce(a.is_active, true),
    'createdAt', a.created_at
  ) ORDER BY (coalesce(a.role, 'owner') = 'owner') DESC, a.created_at ASC), '[]'::jsonb)
  INTO v_rows
  FROM public.admins a;

  RETURN jsonb_build_object('members', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_manage_moderator(
  p_actor          uuid,
  p_action         text,
  p_target_user_id uuid DEFAULT NULL,
  p_email          text DEFAULT NULL,
  p_display_name   text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid          uuid := p_target_user_id;
  v_email        text := lower(btrim(coalesce(p_email, '')));
  v_name         text := left(public.sb_clean_text(p_display_name), 100);
  v_target       public.admins;
  v_owner_count  integer := 0;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to manage team moderators');
  END IF;

  IF p_action = 'upsert_moderator' THEN
    IF v_uid IS NULL AND v_email <> '' THEN
      SELECT u.id, lower(coalesce(u.email, v_email))
        INTO v_uid, v_email
        FROM auth.users u
       WHERE lower(u.email) = v_email
       LIMIT 1;
    END IF;
    IF v_uid IS NULL THEN
      PERFORM public.sb_fail('No Supabase Auth user found with that email or User ID. Create the user in Authentication -> Users first.');
    END IF;

    -- Prevent accidentally downgrading an existing Owner via moderator form
    SELECT * INTO v_target FROM public.admins WHERE user_id = v_uid;
    IF FOUND AND v_target.role = 'owner' THEN
      PERFORM public.sb_fail('Cannot convert an Owner Admin into a Moderator from this screen');
    END IF;

    -- Ensure this user is not already registered as a Village Source (role separation!)
    IF EXISTS (SELECT 1 FROM public.sources s WHERE s.user_id = v_uid) THEN
      PERFORM public.sb_fail('This account is already registered as a Village Source and cannot be a Moderator');
    END IF;

    IF v_email = '' THEN
      SELECT lower(coalesce(u.email, '')) INTO v_email FROM auth.users u WHERE u.id = v_uid;
    END IF;

    INSERT INTO public.admins (user_id, email, role, display_name, is_active, created_by)
    VALUES (v_uid, v_email, 'moderator', v_name, true, p_actor)
    ON CONFLICT (user_id) DO UPDATE SET
      email        = coalesce(nullif(EXCLUDED.email, ''), public.admins.email),
      display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE public.admins.display_name END,
      is_active    = true;

    PERFORM public._sb_audit(p_actor, 'team.moderator_upserted', v_uid::text, jsonb_build_object(
      'email', v_email,
      'displayName', v_name
    ));
    RETURN jsonb_build_object('userId', v_uid, 'email', v_email, 'role', 'moderator', 'isActive', true);

  ELSIF p_action IN ('deactivate', 'reactivate') THEN
    IF v_uid IS NULL THEN PERFORM public.sb_fail('Target user ID is required'); END IF;
    SELECT * INTO v_target FROM public.admins WHERE user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN PERFORM public.sb_fail('Team member not found'); END IF;

    IF p_action = 'deactivate' THEN
      IF v_uid = p_actor THEN
        PERFORM public.sb_fail('You cannot deactivate your own active session');
      END IF;
      IF v_target.role = 'owner' THEN
        SELECT count(*) INTO v_owner_count
          FROM public.admins WHERE role = 'owner' AND is_active = true AND user_id <> v_uid;
        IF v_owner_count = 0 THEN
          PERFORM public.sb_fail('Cannot deactivate the last active Owner Admin');
        END IF;
      END IF;
    END IF;

    UPDATE public.admins
       SET is_active = (p_action = 'reactivate')
     WHERE user_id = v_uid;

    PERFORM public._sb_audit(p_actor, 'team.member_' || p_action, v_uid::text, jsonb_build_object(
      'role', v_target.role,
      'email', v_target.email
    ));
    RETURN jsonb_build_object('userId', v_uid, 'isActive', (p_action = 'reactivate'));
  ELSE
    PERFORM public.sb_fail('Unsupported team management action');
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Zero-Client-Trust RPC Lockdown
--    (Keep ONLY `public.is_admin()` executable by authenticated; ALL others service_role ONLY!)
-- -----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'is_owner_admin_id', 'is_staff_or_admin_id',
        '_sb_sync_source_product_stock', 'source_restock_product',
        '_sb_quote_order', 'admin_get_marketplace_settings', 'admin_update_marketplace_settings',
        'customer_verify_complaint_target', 'customer_submit_complaint',
        'admin_list_complaints', 'admin_get_complaint_photo_path', 'admin_resolve_complaint',
        'track_order_server',
        'admin_get_my_profile', 'admin_list_products_for_pre_review', 'admin_pre_review_product',
        'admin_list_orders_for_logistics', 'admin_get_qc_photo_path',
        'admin_get_collection_list', 'admin_update_item_collection',
        'admin_set_order_status', 'admin_assign_logistics', 'admin_verify_cod_phone',
        'admin_mark_order_paid', 'admin_adjust_order_weight', 'admin_resolve_attempt', 'admin_verify_manual_qr_payment',
        'list_my_notifications', 'mark_notifications_read',
        'admin_get_profit_report', 'admin_get_activity_logs',
        'admin_list_customers_cod_risk', 'admin_toggle_cod_block',
        'admin_list_team', 'admin_manage_moderator'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
