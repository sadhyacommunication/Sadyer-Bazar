-- =============================================================================
-- MIGRATION 17a -- SOURCE MARKETPLACE CORE, S1 HARDENING & PRIVATE KYC VAULT
-- Phase 1 — Gate 1A (Safe, Idempotent, Zero-Client-Trust)
--
-- Prerequisite: Phase 0 explicit product column code deployed BEFORE running!
--
-- What this migration delivers:
--   1. S1 Pre-Block (hardens existing Migrations 01-16 BEFORE any source logs in):
--      * REVOKE accidental INSERT/UPDATE on public.orders from authenticated (Mig 11)
--      * Tighten contact_public_insert policy so non-admin authenticated users
--        cannot insert forged status / admin_reply / replied_at values (Mig 05)
--      * Explicitly REVOKE all admin_section_* RPCs from PUBLIC/anon/authenticated
--        and grant exclusively to service_role (Mig 14 defense-in-depth)
--      * Widen section_slides_public_read & section_slider_settings_public_read
--        to (anon, authenticated) so signed-in sources see storefront sliders
--   2. Marketplace Core Tables & Safe Public View:
--      * public.marketplace_settings (singleton id=1: pilot flags, serviceable
--        districts allow-list, payout hold hours, hide selling price toggle)
--      * public.sources (private contact, NID image SHA-256 hashes ONLY — never
--        the NID number, private KYC paths, payout account, verification checklist)
--      * public.public_source_profiles VIEW (approved sources ONLY; photo, name,
--        business name, structured address, slug — ZERO mobile/NID/payout/email)
--      * public.notifications (in_app channel ONLY)
--      * public.status_transition_log (append-only state machine audit log)
--   3. Additive Columns & S2 Column-Level `source_price` Isolation:
--      * public.categories: source_submissions_enabled, complaint_window_hours
--      * public.products: owner_type, source_id, approval_status, source_price,
--        production_address[_bn], quality_notes[_bn], availability_type,
--        available_from_date, product_specs, admin_review_note, submitted_at,
--        approved_at, approved_by
--      * public.product_variants: source_price
--      * Explicit column-level GRANT SELECT/INSERT/UPDATE on products &
--        product_variants STRICTLY EXCLUDING `source_price` and `admin_review_note`
--      * Updated products_public_read / variants_public_read RLS so pending/
--        suspended sources and unpublished products are invisible publicly
--   4. Private Storage Bucket `source-kyc-private` (public = false, 5 MB,
--      jpg/png/webp, ZERO direct anon/authenticated policies — service_role only)
--   5. Scope admin_preorder_sync_product_dates & admin_preorder_reset_batch_booked
--      strictly to `owner_type = 'admin'` (Pre-Order CMS isolation)
--   6. Audited service_role-only RPCs for Gate 1A & Gate 1B workflows
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. S1 PRE-BLOCK: Harden existing privileges before any non-admin `authenticated`
--    Source account can sign in.
-- -----------------------------------------------------------------------------

-- 1a. Fix Migration 11 syntax leak (INSERT had been granted on ALL 46 columns of orders)
REVOKE INSERT, UPDATE ON public.orders FROM authenticated;

-- 1b. Tighten contact_public_insert so non-admin authenticated users cannot forge
--     admin-managed columns (`status`, `admin_reply`, `replied_at`).
DROP POLICY IF EXISTS contact_public_insert ON public.contact_messages;
CREATE POLICY contact_public_insert ON public.contact_messages
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    char_length(name) BETWEEN 2 AND 80
    AND phone ~ '^[0-9+]{11,15}$'
    AND char_length(subject) BETWEEN 1 AND 150
    AND char_length(message) BETWEEN 5 AND 2000
    AND (email IS NULL OR char_length(email) <= 120)
    AND status = 'unread'
    AND admin_reply IS NULL
    AND replied_at IS NULL
  );

-- 1c. Explicitly re-assert service_role-only EXECUTE on all admin_section_* functions
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND (p.proname LIKE 'admin\_section\_%' OR p.proname LIKE '\_sb\_section\_%')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- 1d. Allow signed-in non-admin users (Sources) to read active storefront section sliders
DROP POLICY IF EXISTS section_slides_public_read ON public.section_slides;
CREATE POLICY section_slides_public_read ON public.section_slides
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at   IS NULL OR ends_at   >= now())
  );

DROP POLICY IF EXISTS section_slider_settings_public_read ON public.section_slider_settings;
CREATE POLICY section_slider_settings_public_read ON public.section_slider_settings
  FOR SELECT TO anon, authenticated
  USING (true);

-- Helper: Owner Admin verification (Owner role only — ready for Phase 2 Moderator S8)
CREATE OR REPLACE FUNCTION public.is_owner_admin_id(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.admins a
    WHERE a.user_id = p_user_id
      AND coalesce(a.role, 'owner') = 'owner'
  )
$$;

-- Helper: Clean URL-safe slug builder
CREATE OR REPLACE FUNCTION public._sb_slugify(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(
    regexp_replace(lower(btrim(coalesce(p_text, ''))), '[^a-z0-9]+', '-', 'g'),
    '(^-+|-+$)', '', 'g'
  )
$$;

-- Helper: BD phone normalizer (accepts 01XXXXXXXXX or 8801XXXXXXXXX -> 01XXXXXXXXX)
CREATE OR REPLACE FUNCTION public._sb_normalize_bd_mobile(p_phone text)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_digits text;
BEGIN
  v_digits := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  IF v_digits ~ '^8801[3-9][0-9]{8}$' THEN
    v_digits := substring(v_digits FROM 3);
  END IF;
  RETURN v_digits;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Marketplace Core Tables: marketplace_settings, sources, notifications,
--    status_transition_log + safe public_source_profiles VIEW
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.marketplace_settings (
  id                             int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  coming_soon_order_mode         text NOT NULL DEFAULT 'disabled'
                                 CHECK (coming_soon_order_mode IN ('disabled', 'preorder')),
  payout_hold_hours              integer NOT NULL DEFAULT 24 CHECK (payout_hold_hours BETWEEN 0 AND 720),
  hide_selling_price_from_source boolean NOT NULL DEFAULT true,
  serviceable_districts          text[] NOT NULL DEFAULT ARRAY[
                                   'Dhaka', 'Bogura', 'Sirajganj', 'Rajshahi', 'Jashore', 'Natore', 'Pabna'
                                 ],
  default_collection_cost        numeric(10, 2) NOT NULL DEFAULT 0 CHECK (default_collection_cost >= 0),
  default_packaging_cost         numeric(10, 2) NOT NULL DEFAULT 0 CHECK (default_packaging_cost >= 0),
  updated_by                     uuid,
  updated_at                     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.marketplace_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sources (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                   uuid NOT NULL UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE,
  slug                      text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$'),
  status                    text NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'needs_info', 'approved', 'rejected', 'suspended')),

  -- Public identity & structured address (exposed ONLY via public_source_profiles when approved)
  full_name                 text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 100),
  full_name_bn              text NOT NULL DEFAULT '' CHECK (char_length(full_name_bn) <= 100),
  business_name             text NOT NULL DEFAULT '' CHECK (char_length(business_name) <= 120),
  business_name_bn          text NOT NULL DEFAULT '' CHECK (char_length(business_name_bn) <= 120),
  profile_photo_url         text NOT NULL DEFAULT '' CHECK (char_length(profile_photo_url) <= 500),
  village                   text NOT NULL CHECK (char_length(village) BETWEEN 2 AND 100),
  union_name                text NOT NULL CHECK (char_length(union_name) BETWEEN 2 AND 100),
  upazila                   text NOT NULL CHECK (char_length(upazila) BETWEEN 2 AND 100),
  district                  text NOT NULL CHECK (char_length(district) BETWEEN 2 AND 100),
  bio                       text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 600),
  bio_bn                    text NOT NULL DEFAULT '' CHECK (char_length(bio_bn) <= 600),

  -- Private contact & KYC vault references (NEVER public; NEVER store/hash NID number)
  mobile_normalized         text NOT NULL UNIQUE CHECK (mobile_normalized ~ '^01[3-9][0-9]{8}$'),
  email                     text NOT NULL DEFAULT '' CHECK (char_length(email) <= 180),
  nid_front_path            text,
  nid_back_path             text,
  nid_front_sha256          text CHECK (nid_front_sha256 IS NULL OR nid_front_sha256 ~ '^[0-9a-f]{64}$'),
  nid_back_sha256           text CHECK (nid_back_sha256 IS NULL OR nid_back_sha256 ~ '^[0-9a-f]{64}$'),
  nid_purged_at             timestamptz,
  nid_purged_by             uuid,

  -- Private payout account (post-approval only; NEVER public)
  payout_channel            text CHECK (payout_channel IS NULL OR payout_channel IN ('bkash', 'nagad', 'bank')),
  payout_account_number     text NOT NULL DEFAULT '' CHECK (char_length(payout_account_number) <= 60),
  payout_account_name       text NOT NULL DEFAULT '' CHECK (char_length(payout_account_name) <= 100),
  payout_bank_name          text NOT NULL DEFAULT '' CHECK (char_length(payout_bank_name) <= 100),
  payout_branch_name        text NOT NULL DEFAULT '' CHECK (char_length(payout_branch_name) <= 100),
  payout_account_updated_at timestamptz,

  -- Privacy consent & Source Terms metadata (P5)
  terms_accepted_at         timestamptz NOT NULL DEFAULT now(),
  terms_version             text NOT NULL DEFAULT 'v1.0',
  nid_consent_accepted_at   timestamptz NOT NULL DEFAULT now(),

  -- Admin verification & operational state
  verification_checklist    jsonb NOT NULL DEFAULT jsonb_build_object(
                              'nid_clear_name_match', false,
                              'face_photo_match', false,
                              'address_checked', false,
                              'phone_call_verified', false,
                              'field_visit_notes', ''
                            ),
  admin_note                text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 1000),
  rejection_reason          text NOT NULL DEFAULT '' CHECK (char_length(rejection_reason) <= 600),
  reviewed_by               uuid,
  reviewed_at               timestamptz,
  approved_at               timestamptz,
  suspended_at              timestamptz,
  failed_fulfillment_count  integer NOT NULL DEFAULT 0 CHECK (failed_fulfillment_count >= 0),
  auth_collision_flag       boolean NOT NULL DEFAULT false,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT sources_nid_front_back_distinct
    CHECK (nid_front_sha256 IS NULL OR nid_back_sha256 IS NULL OR nid_front_sha256 <> nid_back_sha256)
);

CREATE INDEX IF NOT EXISTS idx_sources_status ON public.sources (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sources_district ON public.sources (district);

-- Duplicate prevention: unique NID image file SHA-256 across active/non-rejected records
CREATE UNIQUE INDEX IF NOT EXISTS uq_sources_nid_front_sha256_active
  ON public.sources (nid_front_sha256)
  WHERE nid_front_sha256 IS NOT NULL AND status IN ('pending', 'needs_info', 'approved', 'suspended');

CREATE UNIQUE INDEX IF NOT EXISTS uq_sources_nid_back_sha256_active
  ON public.sources (nid_back_sha256)
  WHERE nid_back_sha256 IS NOT NULL AND status IN ('pending', 'needs_info', 'approved', 'suspended');

-- Safe public view: approved sources ONLY, strictly public fields (ZERO mobile/NID/email/payout)
CREATE OR REPLACE VIEW public.public_source_profiles
WITH (security_barrier = true)
AS
SELECT
  s.id,
  s.slug,
  s.full_name,
  s.full_name_bn,
  s.business_name,
  s.business_name_bn,
  s.profile_photo_url,
  s.village,
  s.union_name,
  s.upazila,
  s.district,
  s.bio,
  s.bio_bn,
  s.approved_at
FROM public.sources s
WHERE s.status = 'approved';

-- In-App Notifications Table (strictly `channel = 'in_app'` — zero SMS/email pipeline)
CREATE TABLE IF NOT EXISTS public.notifications (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_type    text NOT NULL CHECK (recipient_type IN ('admin', 'moderator', 'source')),
  recipient_user_id uuid,
  channel           text NOT NULL DEFAULT 'in_app' CHECK (channel = 'in_app'),
  event_key         text NOT NULL CHECK (char_length(event_key) BETWEEN 2 AND 80),
  title_en          text NOT NULL CHECK (char_length(title_en) BETWEEN 1 AND 180),
  title_bn          text NOT NULL DEFAULT '' CHECK (char_length(title_bn) <= 180),
  body_en           text NOT NULL DEFAULT '' CHECK (char_length(body_en) <= 1000),
  body_bn           text NOT NULL DEFAULT '' CHECK (char_length(body_bn) <= 1000),
  action_url        text NOT NULL DEFAULT '' CHECK (char_length(action_url) <= 300),
  metadata          jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at           timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON public.notifications (recipient_type, recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON public.notifications (recipient_type, recipient_user_id) WHERE read_at IS NULL;

-- Append-Only State Machine Transition Log
CREATE TABLE IF NOT EXISTS public.status_transition_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN ('source', 'product', 'order', 'payout')),
  entity_id   text NOT NULL,
  from_status text,
  to_status   text NOT NULL,
  actor_id    uuid,
  reason      text NOT NULL DEFAULT '',
  metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_status_transition_entity
  ON public.status_transition_log (entity_type, entity_id, created_at DESC);

-- RLS & Zero-Client-Trust Lockdown on new tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['marketplace_settings', 'sources', 'notifications', 'status_transition_log']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER trg_forbid_api_writes BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes()',
      t
    );
  END LOOP;
END $$;

-- Public storefront can read ONLY non-sensitive public marketplace settings columns
GRANT SELECT (id, coming_soon_order_mode, serviceable_districts)
  ON public.marketplace_settings TO anon, authenticated;
DROP POLICY IF EXISTS marketplace_settings_public_read ON public.marketplace_settings;
CREATE POLICY marketplace_settings_public_read ON public.marketplace_settings
  FOR SELECT TO anon, authenticated USING (true);

-- Public storefront can read ONLY approved source profiles via the safe view
REVOKE ALL ON public.public_source_profiles FROM PUBLIC;
GRANT SELECT ON public.public_source_profiles TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Additive Columns on categories, products, product_variants & S2 Grants
-- -----------------------------------------------------------------------------

-- 3a. Categories: Pilot feature flags & per-category complaint window defaults
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS source_submissions_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS complaint_window_hours     integer NOT NULL DEFAULT 24
    CHECK (complaint_window_hours BETWEEN 1 AND 336);

-- Seed pilot category Date-Palm Jaggery if missing
INSERT INTO public.categories (
  id, name, name_bn, slug, description, description_bn, image_url,
  badge_text, badge_text_bn, sort_order, is_active,
  source_submissions_enabled, complaint_window_hours
) VALUES (
  'cat-date-palm-jaggery',
  'Date-Palm Jaggery (Gur)',
  'খেজুরের গুড়',
  'date-palm-jaggery',
  'Pure winter artisanal Patali & Jhola Khejurer Gur crafted directly by rural gachhis without sugar or chemical additives.',
  'চিনি ও কেমিক্যাল ছাড়া গ্রামের অভিজ্ঞ গাছিদের তৈরি খাঁটি পাটালি ও ঝোলা খেজুরের গুড়।',
  '/images/products/gawa-ghee.jpg',
  'Pilot Source Category',
  'পাইলট সোর্স ক্যাটাগরি',
  6,
  true,
  true,
  48
) ON CONFLICT (slug) DO NOTHING;

-- Set Pilot Defaults (Ghee, Date-Palm Jaggery, Eggs ON; Fish, Chicken, Duck OFF)
-- and Per-Category Complaint Windows (6h perishables; 48h Ghee & Jaggery)
UPDATE public.categories
SET
  source_submissions_enabled = CASE
    WHEN slug IN ('ghee-and-dairy', 'date-palm-jaggery', 'farm-fresh-eggs') THEN true
    ELSE false
  END,
  complaint_window_hours = CASE
    WHEN slug IN ('jamuna-river-fish', 'deshi-meat-poultry', 'farm-fresh-eggs') THEN 6
    WHEN slug IN ('ghee-and-dairy', 'date-palm-jaggery', 'organic-rice-honey') THEN 48
    ELSE 24
  END
WHERE slug IN (
  'jamuna-river-fish', 'ghee-and-dairy', 'deshi-meat-poultry',
  'farm-fresh-eggs', 'organic-rice-honey', 'date-palm-jaggery'
);

-- 3b. Products: ownership, approval workflow, private source_price & specs
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS owner_type               text NOT NULL DEFAULT 'admin'
    CHECK (owner_type IN ('admin', 'source')),
  ADD COLUMN IF NOT EXISTS source_id                uuid REFERENCES public.sources (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approval_status          text NOT NULL DEFAULT 'published'
    CHECK (approval_status IN ('pending_review', 'revision_requested', 'published', 'rejected', 'out_of_stock', 'hidden')),
  ADD COLUMN IF NOT EXISTS source_price             numeric(10, 2) CHECK (source_price IS NULL OR source_price >= 0),
  ADD COLUMN IF NOT EXISTS production_address       text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS production_address_bn    text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS quality_notes            text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS quality_notes_bn         text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS availability_type        text NOT NULL DEFAULT 'ready_now'
    CHECK (availability_type IN ('ready_now', 'coming_soon')),
  ADD COLUMN IF NOT EXISTS available_from_date      date,
  ADD COLUMN IF NOT EXISTS product_specs            jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS admin_review_note        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS submitted_at             timestamptz,
  ADD COLUMN IF NOT EXISTS approved_at              timestamptz,
  ADD COLUMN IF NOT EXISTS approved_by              uuid;

-- Ensure owner_type / source_id consistency
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_owner_source_chk') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_owner_source_chk
      CHECK (
        (owner_type = 'admin' AND source_id IS NULL)
        OR (owner_type = 'source' AND source_id IS NOT NULL)
      ) NOT VALID;
    ALTER TABLE public.products VALIDATE CONSTRAINT products_owner_source_chk;
  END IF;
END $$;

-- Expand unit_type check safely to support marketplace units (kg, liter, dozen, hali, piece, jar, pot, pack, gram, box)
DO $$
DECLARE r record;
BEGIN
  UPDATE public.products
     SET unit_type = CASE
       WHEN lower(btrim(coalesce(unit_type, ''))) IN ('kg', 'liter', 'dozen', 'hali', 'piece', 'jar', 'pot', 'pack', 'gram', 'box')
         THEN lower(btrim(unit_type))
       WHEN lower(btrim(coalesce(unit_type, ''))) IN ('pcs', 'pc') THEN 'piece'
       WHEN lower(btrim(coalesce(unit_type, ''))) IN ('gm', 'g', 'grams') THEN 'gram'
       WHEN lower(btrim(coalesce(unit_type, ''))) IN ('ltr', 'l', 'litre') THEN 'liter'
       ELSE 'kg'
     END
   WHERE unit_type IS NULL
      OR unit_type NOT IN ('kg', 'liter', 'dozen', 'hali', 'piece', 'jar', 'pot', 'pack', 'gram', 'box');

  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.products'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%unit_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.products ADD CONSTRAINT products_unit_type_check
    CHECK (unit_type IN ('kg', 'liter', 'dozen', 'hali', 'piece', 'jar', 'pot', 'pack', 'gram', 'box'));
END $$;

CREATE INDEX IF NOT EXISTS idx_products_source ON public.products (source_id) WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_approval ON public.products (owner_type, approval_status);

-- 3c. Product Variants: private source_price
ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS source_price numeric(10, 2) CHECK (source_price IS NULL OR source_price >= 0);

-- 3d. CRITICAL S2 LOCKDOWN: Replace table-level grants on products & product_variants
--     with explicit column-level grants STRICTLY EXCLUDING `source_price` & `admin_review_note`!
REVOKE ALL ON public.products, public.product_variants FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id, category_id, category_name, category_slug, title, title_bn, slug,
  short_description, description, origin_source, primary_image, gallery_images,
  is_preorder, preorder_cutoff_at, expected_delivery_date,
  batch_target_qty, batch_booked_qty, unit_type,
  cutting_options, nutrition_highlights, seo_title, seo_description, search_keywords,
  is_featured, is_active, rating, review_count, variants, created_at, updated_at,
  short_description_bn, description_bn, origin_source_bn, expected_delivery_date_bn,
  cutting_options_bn, nutrition_highlights_bn, seo_title_bn, seo_description_bn,
  owner_type, source_id, approval_status, production_address, production_address_bn,
  quality_notes, quality_notes_bn, availability_type, available_from_date, product_specs
) ON public.products TO anon, authenticated;

GRANT INSERT (
  id, category_id, category_name, category_slug, title, title_bn, slug,
  short_description, description, origin_source, primary_image, gallery_images,
  is_preorder, preorder_cutoff_at, expected_delivery_date,
  batch_target_qty, batch_booked_qty, unit_type,
  cutting_options, nutrition_highlights, seo_title, seo_description, search_keywords,
  is_featured, is_active, rating, review_count, variants, created_at, updated_at,
  short_description_bn, description_bn, origin_source_bn, expected_delivery_date_bn,
  cutting_options_bn, nutrition_highlights_bn, seo_title_bn, seo_description_bn,
  owner_type, source_id, approval_status, production_address, production_address_bn,
  quality_notes, quality_notes_bn, availability_type, available_from_date, product_specs
) ON public.products TO authenticated;

GRANT UPDATE (
  category_id, category_name, category_slug, title, title_bn, slug,
  short_description, description, origin_source, primary_image, gallery_images,
  is_preorder, preorder_cutoff_at, expected_delivery_date,
  batch_target_qty, batch_booked_qty, unit_type,
  cutting_options, nutrition_highlights, seo_title, seo_description, search_keywords,
  is_featured, is_active, rating, review_count, variants, updated_at,
  short_description_bn, description_bn, origin_source_bn, expected_delivery_date_bn,
  cutting_options_bn, nutrition_highlights_bn, seo_title_bn, seo_description_bn,
  production_address, production_address_bn, quality_notes, quality_notes_bn,
  availability_type, available_from_date, product_specs
) ON public.products TO authenticated;

GRANT DELETE ON public.products TO authenticated;

GRANT SELECT (
  id, product_id, label, label_bn, weight_grams, price, compare_at_price, stock_qty, is_default, created_at
) ON public.product_variants TO anon, authenticated;

GRANT INSERT (
  id, product_id, label, label_bn, weight_grams, price, compare_at_price, stock_qty, is_default, created_at
) ON public.product_variants TO authenticated;

GRANT UPDATE (
  label, label_bn, weight_grams, price, compare_at_price, stock_qty, is_default
) ON public.product_variants TO authenticated;

GRANT DELETE ON public.product_variants TO authenticated;

GRANT ALL ON public.products, public.product_variants TO service_role;

-- Update RLS policies on products & product_variants:
-- Public storefront sees ONLY active + published/out_of_stock products whose source (if any) is approved.
-- Uses `public.public_source_profiles` (security_barrier view filtered to status='approved') so
-- `public.sources` keeps ZERO direct grants to anon/authenticated and zero extra callable functions!
DROP POLICY IF EXISTS products_public_read ON public.products;
CREATE POLICY products_public_read ON public.products
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND approval_status IN ('published', 'out_of_stock')
    AND (
      owner_type = 'admin'
      OR EXISTS (
        SELECT 1 FROM public.public_source_profiles sp
        WHERE sp.id = products.source_id
      )
    )
  );

-- Replace broad products_admin_all with explicit per-command policies so DELETE is restricted to admin-owned items
DROP POLICY IF EXISTS products_admin_all ON public.products;
DROP POLICY IF EXISTS products_admin_select ON public.products;
DROP POLICY IF EXISTS products_admin_insert ON public.products;
DROP POLICY IF EXISTS products_admin_update ON public.products;
DROP POLICY IF EXISTS products_admin_delete ON public.products;

CREATE POLICY products_admin_select ON public.products
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY products_admin_insert ON public.products
  FOR INSERT TO authenticated WITH CHECK (public.is_admin() AND owner_type = 'admin');
CREATE POLICY products_admin_update ON public.products
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY products_admin_delete ON public.products
  FOR DELETE TO authenticated USING (public.is_admin() AND owner_type = 'admin');

DROP POLICY IF EXISTS variants_public_read ON public.product_variants;
CREATE POLICY variants_public_read ON public.product_variants
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_variants.product_id
        AND p.is_active = true
        AND p.approval_status IN ('published', 'out_of_stock')
        AND (
          p.owner_type = 'admin'
          OR EXISTS (
            SELECT 1 FROM public.public_source_profiles sp
            WHERE sp.id = p.source_id
          )
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Private Storage Bucket: `source-kyc-private` (S3 — ZERO public URLs!)
--    No anon or authenticated policies on `source-kyc-private`: all uploads &
--    60-second audited downloads flow strictly through server `service_role`.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE NOTICE 'Supabase Storage is not available: skipped source-kyc-private bucket setup.';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'source-kyc-private',
    'source-kyc-private',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = 5242880,
        allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Not allowed to create bucket from SQL (%). Create private bucket "source-kyc-private" (public=false, 5MB, jpg/png/webp) in Dashboard -> Storage.', SQLERRM;
END $$;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  -- Ensure zero permissive anon/authenticated policies ever exist on source-kyc-private
  DROP POLICY IF EXISTS source_kyc_public_read ON storage.objects;
  DROP POLICY IF EXISTS source_kyc_auth_read   ON storage.objects;
  DROP POLICY IF EXISTS source_kyc_auth_write  ON storage.objects;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped storage.objects policy cleanup for source-kyc-private (%) — verify zero public policies in Dashboard -> Storage.', SQLERRM;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Pre-Orders CMS Isolation: Scope bulk date sync & batch reset to owner_type='admin'
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_preorder_sync_product_dates(
  p_actor       uuid,
  p_cutoff      timestamptz,
  p_delivery    text,
  p_delivery_bn text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_count integer := 0;
  v_deliv text := public.sb_clean_text(p_delivery);
  v_deliv_bn text := public.sb_clean_text(coalesce(p_delivery_bn, ''));
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;
  IF p_cutoff IS NULL THEN PERFORM public.sb_fail('Cut-off timestamp is required'); END IF;
  IF length(v_deliv) < 2 OR length(v_deliv) > 120 THEN PERFORM public.sb_fail('Expected delivery date must be 2-120 characters'); END IF;

  UPDATE public.products
     SET preorder_cutoff_at = p_cutoff,
         expected_delivery_date = v_deliv,
         expected_delivery_date_bn = CASE WHEN v_deliv_bn <> '' THEN v_deliv_bn ELSE expected_delivery_date_bn END,
         updated_at = now()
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
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;

  UPDATE public.products
     SET batch_booked_qty = 0,
         updated_at = now()
   WHERE is_preorder = true
     AND owner_type = 'admin';

  GET DIAGNOSTICS v_count = ROW_COUNT;

  PERFORM public._sb_audit(p_actor, 'preorder.reset_batch_booked', 'products', jsonb_build_object('reset', v_count));
  RETURN jsonb_build_object('reset', v_count);
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Internal Notification & Transition Helpers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sb_notify(
  p_recipient_type    text,
  p_recipient_user_id uuid,
  p_event_key         text,
  p_title_en          text,
  p_title_bn          text,
  p_body_en           text,
  p_body_bn           text,
  p_action_url        text DEFAULT '',
  p_metadata          jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.notifications (
    recipient_type, recipient_user_id, channel, event_key,
    title_en, title_bn, body_en, body_bn, action_url, metadata
  ) VALUES (
    p_recipient_type, p_recipient_user_id, 'in_app', p_event_key,
    left(coalesce(p_title_en, ''), 180),
    left(coalesce(p_title_bn, ''), 180),
    left(coalesce(p_body_en, ''), 1000),
    left(coalesce(p_body_bn, ''), 1000),
    left(coalesce(p_action_url, ''), 300),
    coalesce(p_metadata, '{}'::jsonb)
  )
$$;

CREATE OR REPLACE FUNCTION public._sb_log_transition(
  p_entity_type text,
  p_entity_id   text,
  p_from_status text,
  p_to_status   text,
  p_actor_id    uuid,
  p_reason      text DEFAULT '',
  p_metadata    jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.status_transition_log (
    entity_type, entity_id, from_status, to_status, actor_id, reason, metadata
  ) VALUES (
    p_entity_type, p_entity_id, p_from_status, p_to_status, p_actor_id,
    left(coalesce(p_reason, ''), 500), coalesce(p_metadata, '{}'::jsonb)
  )
$$;

-- -----------------------------------------------------------------------------
-- 7. Service-Role-Only Source & Admin Marketplace RPCs (Gate 1A + 1B core)
-- -----------------------------------------------------------------------------

-- 7a. Register a new Source Application (always lands in `status = 'pending'`)
CREATE OR REPLACE FUNCTION public.source_register_application(
  p_user_id           uuid,
  p_email             text,
  p_full_name         text,
  p_full_name_bn      text DEFAULT '',
  p_business_name     text DEFAULT '',
  p_business_name_bn  text DEFAULT '',
  p_profile_photo_url text DEFAULT '',
  p_village           text DEFAULT '',
  p_union_name        text DEFAULT '',
  p_upazila           text DEFAULT '',
  p_district          text DEFAULT '',
  p_mobile            text DEFAULT '',
  p_nid_front_path    text DEFAULT NULL,
  p_nid_back_path     text DEFAULT NULL,
  p_nid_front_sha256  text DEFAULT NULL,
  p_nid_back_sha256   text DEFAULT NULL,
  p_bio               text DEFAULT '',
  p_bio_bn            text DEFAULT '',
  p_terms_version     text DEFAULT 'v1.0'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mobile      text := public._sb_normalize_bd_mobile(p_mobile);
  v_full_name   text := public.sb_clean_text(p_full_name);
  v_village     text := public.sb_clean_text(p_village);
  v_union       text := public.sb_clean_text(p_union_name);
  v_upazila     text := public.sb_clean_text(p_upazila);
  v_district    text := public.sb_clean_text(p_district);
  v_base_slug   text;
  v_slug        text;
  v_front_hash  text := lower(nullif(btrim(coalesce(p_nid_front_sha256, '')), ''));
  v_back_hash   text := lower(nullif(btrim(coalesce(p_nid_back_sha256, '')), ''));
  v_row         public.sources;
  v_serviceable boolean := false;
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM public.sb_fail('Authenticated user identity is required');
  END IF;

  IF EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_user_id) THEN
    PERFORM public.sb_fail('Admin accounts cannot register as a marketplace source');
  END IF;

  IF EXISTS (SELECT 1 FROM public.sources s WHERE s.user_id = p_user_id) THEN
    PERFORM public.sb_fail('A source application already exists for this account');
  END IF;

  IF char_length(v_full_name) < 2 OR char_length(v_full_name) > 100 THEN
    PERFORM public.sb_fail('Full name must be between 2 and 100 characters');
  END IF;
  IF v_mobile !~ '^01[3-9][0-9]{8}$' THEN
    PERFORM public.sb_fail('Please enter a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX)');
  END IF;
  IF char_length(v_village) < 2 OR char_length(v_union) < 2 OR char_length(v_upazila) < 2 OR char_length(v_district) < 2 THEN
    PERFORM public.sb_fail('Complete Village, Union, Upazila, and District are required');
  END IF;
  IF p_nid_front_path IS NULL OR btrim(p_nid_front_path) = '' OR p_nid_back_path IS NULL OR btrim(p_nid_back_path) = '' THEN
    PERFORM public.sb_fail('Both NID front and back photos are required');
  END IF;
  IF v_front_hash IS NULL OR v_front_hash !~ '^[0-9a-f]{64}$' OR v_back_hash IS NULL OR v_back_hash !~ '^[0-9a-f]{64}$' THEN
    PERFORM public.sb_fail('Valid NID image integrity hashes are required');
  END IF;
  IF v_front_hash = v_back_hash THEN
    PERFORM public.sb_fail('NID front and back photos must be distinct images');
  END IF;

  IF EXISTS (SELECT 1 FROM public.sources s WHERE s.mobile_normalized = v_mobile) THEN
    PERFORM public.sb_fail('This mobile number is already registered with another source application');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sources s
    WHERE s.status IN ('pending', 'needs_info', 'approved', 'suspended')
      AND (s.nid_front_sha256 IN (v_front_hash, v_back_hash) OR s.nid_back_sha256 IN (v_front_hash, v_back_hash))
  ) THEN
    PERFORM public.sb_fail('These NID documents are already linked to an existing source application');
  END IF;

  v_base_slug := left(nullif(public._sb_slugify(coalesce(nullif(public.sb_clean_text(p_business_name), ''), v_full_name)), ''), 60);
  IF v_base_slug IS NULL OR char_length(v_base_slug) < 2 THEN
    v_base_slug := 'source';
  END IF;
  v_slug := v_base_slug || '-' || lower(public._sb_random_code(6));

  INSERT INTO public.sources (
    user_id, slug, status,
    full_name, full_name_bn, business_name, business_name_bn,
    profile_photo_url, village, union_name, upazila, district,
    bio, bio_bn, mobile_normalized, email,
    nid_front_path, nid_back_path, nid_front_sha256, nid_back_sha256,
    terms_accepted_at, terms_version, nid_consent_accepted_at
  ) VALUES (
    p_user_id, v_slug, 'pending',
    v_full_name, left(public.sb_clean_text(p_full_name_bn), 100),
    left(public.sb_clean_text(p_business_name), 120), left(public.sb_clean_text(p_business_name_bn), 120),
    left(btrim(coalesce(p_profile_photo_url, '')), 500),
    left(v_village, 100), left(v_union, 100), left(v_upazila, 100), left(v_district, 100),
    left(public.sb_clean_text(p_bio), 600), left(public.sb_clean_text(p_bio_bn), 600),
    v_mobile, left(lower(btrim(coalesce(p_email, ''))), 180),
    btrim(p_nid_front_path), btrim(p_nid_back_path), v_front_hash, v_back_hash,
    now(), left(coalesce(nullif(btrim(p_terms_version), ''), 'v1.0'), 20), now()
  )
  RETURNING * INTO v_row;

  SELECT v_district = ANY(ms.serviceable_districts)
    INTO v_serviceable
    FROM public.marketplace_settings ms WHERE ms.id = 1;

  PERFORM public._sb_log_transition('source', v_row.id::text, NULL, 'pending', p_user_id, 'Initial source application', jsonb_build_object('district', v_district, 'serviceable', coalesce(v_serviceable, false)));
  PERFORM public._sb_notify(
    'admin', NULL, 'source.application_submitted',
    'New Source Application: ' || v_row.full_name,
    'নতুন সোর্স আবেদন: ' || coalesce(nullif(v_row.full_name_bn, ''), v_row.full_name),
    v_row.full_name || ' from ' || v_row.upazila || ', ' || v_row.district || ' applied for verification.',
    coalesce(nullif(v_row.full_name_bn, ''), v_row.full_name) || ' (' || v_row.district || ') যাচাইকরণের জন্য আবেদন করেছেন।',
    '/admin?tab=sources',
    jsonb_build_object('sourceId', v_row.id, 'district', v_row.district, 'serviceable', coalesce(v_serviceable, false))
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'slug', v_row.slug,
    'status', v_row.status,
    'district', v_row.district,
    'isServiceableDistrict', coalesce(v_serviceable, false),
    'createdAt', v_row.created_at
  );
END;
$$;

-- 7b. Source Status Check (ONLY endpoint allowed while `pending`)
CREATE OR REPLACE FUNCTION public.source_get_my_status(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row         public.sources;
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
    'unreadNotifications', v_unread,
    'approvedAt', v_row.approved_at,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at
  );
END;
$$;

-- 7c. Resubmit Application (ONLY allowed when status IN ('needs_info', 'rejected'))
CREATE OR REPLACE FUNCTION public.source_resubmit_application(
  p_user_id           uuid,
  p_full_name         text DEFAULT NULL,
  p_full_name_bn      text DEFAULT NULL,
  p_business_name     text DEFAULT NULL,
  p_business_name_bn  text DEFAULT NULL,
  p_profile_photo_url text DEFAULT NULL,
  p_village           text DEFAULT NULL,
  p_union_name        text DEFAULT NULL,
  p_upazila           text DEFAULT NULL,
  p_district          text DEFAULT NULL,
  p_mobile            text DEFAULT NULL,
  p_nid_front_path    text DEFAULT NULL,
  p_nid_back_path     text DEFAULT NULL,
  p_nid_front_sha256  text DEFAULT NULL,
  p_nid_back_sha256   text DEFAULT NULL,
  p_bio               text DEFAULT NULL,
  p_bio_bn            text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old         public.sources;
  v_row         public.sources;
  v_mobile      text;
  v_front_hash  text;
  v_back_hash   text;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_old FROM public.sources WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Source application not found'); END IF;

  IF v_old.status NOT IN ('needs_info', 'rejected') THEN
    PERFORM public.sb_fail('Resubmission is only allowed when more info is requested or an application was rejected');
  END IF;

  v_mobile := CASE WHEN p_mobile IS NOT NULL AND btrim(p_mobile) <> '' THEN public._sb_normalize_bd_mobile(p_mobile) ELSE v_old.mobile_normalized END;
  IF v_mobile !~ '^01[3-9][0-9]{8}$' THEN
    PERFORM public.sb_fail('Please enter a valid 11-digit Bangladeshi mobile number');
  END IF;
  IF EXISTS (SELECT 1 FROM public.sources s WHERE s.mobile_normalized = v_mobile AND s.id <> v_old.id) THEN
    PERFORM public.sb_fail('This mobile number is already registered with another source');
  END IF;

  v_front_hash := coalesce(lower(nullif(btrim(coalesce(p_nid_front_sha256, '')), '')), v_old.nid_front_sha256);
  v_back_hash  := coalesce(lower(nullif(btrim(coalesce(p_nid_back_sha256, '')), '')), v_old.nid_back_sha256);
  IF v_front_hash IS NOT NULL AND v_back_hash IS NOT NULL AND v_front_hash = v_back_hash THEN
    PERFORM public.sb_fail('NID front and back photos must be distinct images');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sources s
    WHERE s.id <> v_old.id
      AND s.status IN ('pending', 'needs_info', 'approved', 'suspended')
      AND (
        (v_front_hash IS NOT NULL AND (s.nid_front_sha256 = v_front_hash OR s.nid_back_sha256 = v_front_hash))
        OR (v_back_hash IS NOT NULL AND (s.nid_front_sha256 = v_back_hash OR s.nid_back_sha256 = v_back_hash))
      )
  ) THEN
    PERFORM public.sb_fail('These NID documents are already linked to another source application');
  END IF;

  UPDATE public.sources SET
    status            = 'pending',
    full_name         = coalesce(nullif(public.sb_clean_text(p_full_name), ''), full_name),
    full_name_bn      = CASE WHEN p_full_name_bn IS NOT NULL THEN left(public.sb_clean_text(p_full_name_bn), 100) ELSE full_name_bn END,
    business_name     = CASE WHEN p_business_name IS NOT NULL THEN left(public.sb_clean_text(p_business_name), 120) ELSE business_name END,
    business_name_bn  = CASE WHEN p_business_name_bn IS NOT NULL THEN left(public.sb_clean_text(p_business_name_bn), 120) ELSE business_name_bn END,
    profile_photo_url = CASE WHEN p_profile_photo_url IS NOT NULL AND btrim(p_profile_photo_url) <> '' THEN left(btrim(p_profile_photo_url), 500) ELSE profile_photo_url END,
    village           = coalesce(nullif(public.sb_clean_text(p_village), ''), village),
    union_name        = coalesce(nullif(public.sb_clean_text(p_union_name), ''), union_name),
    upazila           = coalesce(nullif(public.sb_clean_text(p_upazila), ''), upazila),
    district          = coalesce(nullif(public.sb_clean_text(p_district), ''), district),
    bio               = CASE WHEN p_bio IS NOT NULL THEN left(public.sb_clean_text(p_bio), 600) ELSE bio END,
    bio_bn            = CASE WHEN p_bio_bn IS NOT NULL THEN left(public.sb_clean_text(p_bio_bn), 600) ELSE bio_bn END,
    mobile_normalized = v_mobile,
    nid_front_path    = coalesce(nullif(btrim(coalesce(p_nid_front_path, '')), ''), nid_front_path),
    nid_back_path     = coalesce(nullif(btrim(coalesce(p_nid_back_path, '')), ''), nid_back_path),
    nid_front_sha256  = v_front_hash,
    nid_back_sha256   = v_back_hash,
    rejection_reason  = '',
    updated_at        = now()
  WHERE id = v_old.id
  RETURNING * INTO v_row;

  PERFORM public._sb_log_transition('source', v_row.id::text, v_old.status, 'pending', p_user_id, 'Source resubmitted application');
  PERFORM public._sb_notify(
    'admin', NULL, 'source.application_resubmitted',
    'Source Resubmitted Application: ' || v_row.full_name,
    'সোর্স পুনরায় আবেদন করেছেন: ' || coalesce(nullif(v_row.full_name_bn, ''), v_row.full_name),
    v_row.full_name || ' updated their verification details and resubmitted.',
    coalesce(nullif(v_row.full_name_bn, ''), v_row.full_name) || ' তথ্য হালনাগাদ করে পুনরায় আবেদন করেছেন।',
    '/admin?tab=sources',
    jsonb_build_object('sourceId', v_row.id)
  );

  RETURN jsonb_build_object('id', v_row.id, 'status', v_row.status, 'updatedAt', v_row.updated_at);
END;
$$;

-- 7d. Update Payout Account (ONLY approved sources; logged in admin_audit_log)
CREATE OR REPLACE FUNCTION public.source_update_payout_account(
  p_user_id        uuid,
  p_channel        text,
  p_account_number text,
  p_account_name   text DEFAULT '',
  p_bank_name      text DEFAULT '',
  p_branch_name    text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src public.sources;
  v_num text := left(public.sb_clean_text(p_account_number), 60);
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_src.status <> 'approved' THEN
    PERFORM public.sb_fail('Only approved sources may configure payout accounts');
  END IF;
  IF v_src.auth_collision_flag THEN
    PERFORM public.sb_fail('Payout account changes are temporarily locked pending security review');
  END IF;
  IF p_channel NOT IN ('bkash', 'nagad', 'bank') THEN
    PERFORM public.sb_fail('Invalid payout channel');
  END IF;
  IF p_channel IN ('bkash', 'nagad') THEN
    v_num := public._sb_normalize_bd_mobile(v_num);
    IF v_num !~ '^01[3-9][0-9]{8}$' THEN
      PERFORM public.sb_fail('Please enter a valid 11-digit bKash/Nagad mobile number');
    END IF;
  ELSIF char_length(v_num) < 6 THEN
    PERFORM public.sb_fail('Please enter a valid bank account number');
  END IF;

  UPDATE public.sources SET
    payout_channel            = p_channel,
    payout_account_number     = v_num,
    payout_account_name       = left(public.sb_clean_text(p_account_name), 100),
    payout_bank_name          = left(public.sb_clean_text(p_bank_name), 100),
    payout_branch_name        = left(public.sb_clean_text(p_branch_name), 100),
    payout_account_updated_at = now(),
    updated_at                = now()
  WHERE id = v_src.id;

  PERFORM public._sb_audit(p_user_id, 'source.payout_account_changed', v_src.id::text, jsonb_build_object(
    'channel', p_channel,
    'previousChannel', v_src.payout_channel
  ));

  RETURN jsonb_build_object('success', true, 'payoutChannel', p_channel);
END;
$$;

-- 7e. Auth Collision Handler (called strictly by /api/source/auth-guard for Pre-ATO Layer 2)
CREATE OR REPLACE FUNCTION public.source_handle_auth_collision(
  p_user_id uuid,
  p_detail  jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src public.sources;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('User identity required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._sb_security_event('auth.unverified_email_collision_purged', 'critical',
      jsonb_build_object('userId', p_user_id, 'hadSourceRow', false) || coalesce(p_detail, '{}'::jsonb));
    RETURN jsonb_build_object('action', 'purged_no_profile');
  END IF;

  IF v_src.status IN ('pending', 'needs_info', 'rejected') THEN
    -- Reset any squatter-submitted unapproved draft so genuine Google owner applies cleanly
    DELETE FROM public.sources WHERE id = v_src.id;
    PERFORM public._sb_security_event('auth.unverified_email_collision_purged', 'critical',
      jsonb_build_object('userId', p_user_id, 'deletedDraftSourceId', v_src.id, 'oldStatus', v_src.status) || coalesce(p_detail, '{}'::jsonb));
    RETURN jsonb_build_object('action', 'purged_and_reset_draft', 'deletedSourceId', v_src.id);
  END IF;

  -- Already approved (or suspended): lock payout edits & alert Owner Admin immediately
  UPDATE public.sources SET
    auth_collision_flag = true,
    updated_at          = now()
  WHERE id = v_src.id;

  PERFORM public._sb_security_event('auth.approved_source_collision_review', 'critical',
    jsonb_build_object('userId', p_user_id, 'sourceId', v_src.id, 'status', v_src.status) || coalesce(p_detail, '{}'::jsonb));

  PERFORM public._sb_notify(
    'admin', NULL, 'security.auth_collision_review',
    'SECURITY ALERT: Auth Collision on Approved Source ' || v_src.full_name,
    'নিরাপত্তা সতর্কতা: অনুমোদিত সোর্স অ্যাকাউন্টে লগইন সংঘর্ষ',
    'Unverified email password was purged after Google sign-in. Payout account edits are locked pending Owner review.',
    'Google লগইনের পর অযাচাইকৃত পাসওয়ার্ড বাতিল করা হয়েছে। মালিকের পর্যালোচনা না হওয়া পর্যন্ত পেআউট পরিবর্তন বন্ধ আছে।',
    '/admin?tab=sources',
    jsonb_build_object('sourceId', v_src.id, 'severity', 'critical')
  );

  RETURN jsonb_build_object('action', 'flagged_approved_source', 'sourceId', v_src.id);
END;
$$;

-- 7f. Source Product Upsert (Gate 1B ready; enforces approved status, pilot category flag & re-review lock!)
CREATE OR REPLACE FUNCTION public.source_upsert_product(
  p_user_id               uuid,
  p_product_id            text DEFAULT NULL,
  p_category_id           text DEFAULT NULL,
  p_title                 text DEFAULT '',
  p_title_bn              text DEFAULT '',
  p_short_description     text DEFAULT '',
  p_short_description_bn  text DEFAULT '',
  p_description           text DEFAULT '',
  p_description_bn        text DEFAULT '',
  p_production_address    text DEFAULT '',
  p_production_address_bn text DEFAULT '',
  p_quality_notes         text DEFAULT '',
  p_quality_notes_bn      text DEFAULT '',
  p_primary_image         text DEFAULT '',
  p_gallery_images        jsonb DEFAULT '[]'::jsonb,
  p_source_price          numeric DEFAULT NULL,
  p_unit_type             text DEFAULT 'kg',
  p_availability_type     text DEFAULT 'ready_now',
  p_available_from_date   date DEFAULT NULL,
  p_product_specs         jsonb DEFAULT '{}'::jsonb,
  p_variants              jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src       public.sources;
  v_cat       public.categories;
  v_existing  public.products;
  v_prod_id   text;
  v_slug      text;
  v_title     text := public.sb_clean_text(p_title);
  v_title_bn  text := coalesce(nullif(public.sb_clean_text(p_title_bn), ''), v_title);
  v_var       jsonb;
  v_pub_vars  jsonb := '[]'::jsonb;
  v_var_id    text;
  v_var_idx   integer := 0;
  v_var_sp    numeric(10,2);
  v_old_stat  text := NULL;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status <> 'approved' THEN
    PERFORM public.sb_fail('Only approved sources may upload or edit products');
  END IF;

  SELECT * INTO v_cat FROM public.categories WHERE id = p_category_id AND is_active = true;
  IF NOT FOUND THEN
    PERFORM public.sb_fail('Selected category was not found');
  END IF;
  IF NOT v_cat.source_submissions_enabled THEN
    PERFORM public.sb_fail('Source product submissions are not currently enabled for this category');
  END IF;

  IF char_length(v_title) < 3 OR char_length(v_title) > 160 THEN
    PERFORM public.sb_fail('Product title must be 3-160 characters');
  END IF;
  IF p_source_price IS NULL OR p_source_price <= 0 THEN
    PERFORM public.sb_fail('A valid positive source price is required');
  END IF;
  IF p_availability_type NOT IN ('ready_now', 'coming_soon') THEN
    PERFORM public.sb_fail('Invalid availability type');
  END IF;
  IF p_availability_type = 'coming_soon' AND p_available_from_date IS NULL THEN
    PERFORM public.sb_fail('Available-from date is required for Coming Soon products');
  END IF;
  IF btrim(coalesce(p_primary_image, '')) = '' THEN
    PERFORM public.sb_fail('At least one product photo is required');
  END IF;

  IF p_product_id IS NOT NULL AND btrim(p_product_id) <> '' THEN
    SELECT * INTO v_existing FROM public.products WHERE id = btrim(p_product_id) FOR UPDATE;
    IF NOT FOUND OR v_existing.owner_type <> 'source' OR v_existing.source_id <> v_src.id THEN
      PERFORM public.sb_fail('Product not found or not owned by this source');
    END IF;
    v_prod_id := v_existing.id;
    v_slug := v_existing.slug;
    v_old_stat := v_existing.approval_status;
  ELSE
    v_prod_id := 'srcprod-' || lower(public._sb_random_code(12));
    v_slug := left(coalesce(nullif(public._sb_slugify(v_title), ''), 'product'), 70) || '-' || lower(public._sb_random_code(6));
  END IF;

  -- Build variants cleanly (keeping `source_price` out of public JSONB!)
  IF jsonb_typeof(coalesce(p_variants, '[]'::jsonb)) = 'array' AND jsonb_array_length(coalesce(p_variants, '[]'::jsonb)) > 0 THEN
    FOR v_var IN SELECT value FROM jsonb_array_elements(p_variants)
    LOOP
      v_var_idx := v_var_idx + 1;
      v_var_sp := coalesce((v_var ->> 'sourcePrice')::numeric, p_source_price);
      IF v_var_sp <= 0 THEN PERFORM public.sb_fail('Variant source price must be positive'); END IF;
      v_var_id := coalesce(nullif(btrim(v_var ->> 'id'), ''), v_prod_id || '-v' || v_var_idx::text);
      v_pub_vars := v_pub_vars || jsonb_build_array(jsonb_build_object(
        'id', v_var_id,
        'label', left(public.sb_clean_text(coalesce(v_var ->> 'label', 'Standard')), 60),
        'labelBn', left(public.sb_clean_text(coalesce(v_var ->> 'labelBn', v_var ->> 'label', 'স্ট্যান্ডার্ড')), 60),
        'weightGrams', greatest(1, coalesce((v_var ->> 'weightGrams')::integer, 1000)),
        'price', 0,
        'stockQty', greatest(0, coalesce((v_var ->> 'stockQty')::integer, 0)),
        'isDefault', (v_var_idx = 1)
      ));
    END LOOP;
  ELSE
    v_var_id := v_prod_id || '-v1';
    v_pub_vars := jsonb_build_array(jsonb_build_object(
      'id', v_var_id,
      'label', '1 ' || p_unit_type,
      'labelBn', '১ ' || p_unit_type,
      'weightGrams', 1000,
      'price', 0,
      'stockQty', 10,
      'isDefault', true
    ));
  END IF;

  -- Upsert product: ALWAYS enforces `is_active = false` & `approval_status = 'pending_review'` (anti-bait-and-switch lock!)
  INSERT INTO public.products (
    id, category_id, category_name, category_slug,
    title, title_bn, slug,
    short_description, short_description_bn,
    description, description_bn,
    origin_source, origin_source_bn,
    primary_image, gallery_images,
    is_preorder, unit_type, variants,
    is_featured, is_active,
    owner_type, source_id, approval_status, source_price,
    production_address, production_address_bn,
    quality_notes, quality_notes_bn,
    availability_type, available_from_date, product_specs,
    submitted_at, updated_at
  ) VALUES (
    v_prod_id, v_cat.id, v_cat.name, v_cat.slug,
    v_title, v_title_bn, v_slug,
    left(coalesce(nullif(public.sb_clean_text(p_short_description), ''), v_title), 260),
    left(public.sb_clean_text(p_short_description_bn), 260),
    left(coalesce(nullif(public.sb_clean_text(p_description), ''), v_title), 4000),
    left(public.sb_clean_text(p_description_bn), 4000),
    v_src.upazila || ', ' || v_src.district,
    v_src.upazila || ', ' || v_src.district,
    left(btrim(p_primary_image), 500), coalesce(p_gallery_images, '[]'::jsonb),
    false, p_unit_type, v_pub_vars,
    false, false,
    'source', v_src.id, 'pending_review', p_source_price,
    left(coalesce(nullif(public.sb_clean_text(p_production_address), ''), v_src.village || ', ' || v_src.upazila || ', ' || v_src.district), 300),
    left(public.sb_clean_text(p_production_address_bn), 300),
    left(public.sb_clean_text(p_quality_notes), 1500),
    left(public.sb_clean_text(p_quality_notes_bn), 1500),
    p_availability_type, p_available_from_date, coalesce(p_product_specs, '{}'::jsonb),
    now(), now()
  )
  ON CONFLICT (id) DO UPDATE SET
    category_id           = EXCLUDED.category_id,
    category_name         = EXCLUDED.category_name,
    category_slug         = EXCLUDED.category_slug,
    title                 = EXCLUDED.title,
    title_bn              = EXCLUDED.title_bn,
    short_description     = EXCLUDED.short_description,
    short_description_bn  = EXCLUDED.short_description_bn,
    description           = EXCLUDED.description,
    description_bn        = EXCLUDED.description_bn,
    primary_image         = EXCLUDED.primary_image,
    gallery_images        = EXCLUDED.gallery_images,
    unit_type             = EXCLUDED.unit_type,
    variants              = EXCLUDED.variants,
    source_price          = EXCLUDED.source_price,
    production_address    = EXCLUDED.production_address,
    production_address_bn = EXCLUDED.production_address_bn,
    quality_notes         = EXCLUDED.quality_notes,
    quality_notes_bn      = EXCLUDED.quality_notes_bn,
    availability_type     = EXCLUDED.availability_type,
    available_from_date   = EXCLUDED.available_from_date,
    product_specs         = EXCLUDED.product_specs,
    is_active             = false,
    approval_status       = 'pending_review',
    submitted_at          = now(),
    updated_at            = now();

  -- Sync normalized product_variants rows with private `source_price`
  DELETE FROM public.product_variants WHERE product_id = v_prod_id;
  v_var_idx := 0;
  FOR v_var IN SELECT value FROM jsonb_array_elements(v_pub_vars)
  LOOP
    v_var_idx := v_var_idx + 1;
    v_var_sp := CASE
      WHEN jsonb_typeof(coalesce(p_variants, '[]'::jsonb)) = 'array' AND jsonb_array_length(coalesce(p_variants, '[]'::jsonb)) >= v_var_idx
      THEN coalesce((p_variants -> (v_var_idx - 1) ->> 'sourcePrice')::numeric, p_source_price)
      ELSE p_source_price
    END;
    INSERT INTO public.product_variants (
      id, product_id, label, label_bn, weight_grams, price, source_price, stock_qty, is_default
    ) VALUES (
      v_var ->> 'id', v_prod_id, v_var ->> 'label', coalesce(v_var ->> 'labelBn', ''),
      (v_var ->> 'weightGrams')::integer, 0, v_var_sp, (v_var ->> 'stockQty')::integer, (v_var ->> 'isDefault')::boolean
    );
  END LOOP;

  PERFORM public._sb_log_transition('product', v_prod_id, v_old_stat, 'pending_review', p_user_id,
    CASE WHEN v_old_stat = 'published' THEN 'Re-review lock triggered by source edit' ELSE 'Source product submitted' END);

  PERFORM public._sb_notify(
    'admin', NULL, 'product.submitted_for_review',
    'Source Product Pending Review: ' || v_title,
    'নতুন সোর্স পণ্য পর্যালোচনার অপেক্ষায়: ' || v_title_bn,
    v_src.full_name || ' submitted "' || v_title || '" for review and pricing.',
    v_src.full_name || ' "' || v_title_bn || '" পণ্যটি পর্যালোচনা ও মূল্য নির্ধারণের জন্য জমা দিয়েছেন।',
    '/admin?tab=products',
    jsonb_build_object('productId', v_prod_id, 'sourceId', v_src.id)
  );

  RETURN jsonb_build_object(
    'id', v_prod_id,
    'slug', v_slug,
    'approvalStatus', 'pending_review',
    'isActive', false
  );
END;
$$;

-- 7g. Source List Own Products (strictly omits Admin retail `price` when hide_selling_price_from_source = true)
CREATE OR REPLACE FUNCTION public.source_list_my_products(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src         public.sources;
  v_hide_retail boolean := true;
  v_items       jsonb;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status NOT IN ('approved', 'suspended') THEN
    PERFORM public.sb_fail('Only approved sources may view their product catalog');
  END IF;

  SELECT ms.hide_selling_price_from_source INTO v_hide_retail
    FROM public.marketplace_settings ms WHERE ms.id = 1;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'slug', p.slug,
    'categoryId', p.category_id,
    'categoryName', p.category_name,
    'title', p.title,
    'titleBn', p.title_bn,
    'primaryImage', p.primary_image,
    'approvalStatus', p.approval_status,
    'isActive', p.is_active,
    'sourcePrice', p.source_price,
    'unitType', p.unit_type,
    'availabilityType', p.availability_type,
    'availableFromDate', p.available_from_date,
    'adminReviewNote', p.admin_review_note,
    'variants', (
      SELECT coalesce(jsonb_agg(
        CASE WHEN coalesce(v_hide_retail, true) THEN
          jsonb_build_object(
            'id', pv.id, 'label', pv.label, 'labelBn', pv.label_bn,
            'weightGrams', pv.weight_grams, 'sourcePrice', pv.source_price,
            'stockQty', pv.stock_qty, 'isDefault', pv.is_default
          )
        ELSE
          jsonb_build_object(
            'id', pv.id, 'label', pv.label, 'labelBn', pv.label_bn,
            'weightGrams', pv.weight_grams, 'sourcePrice', pv.source_price,
            'sellingPrice', pv.price, 'stockQty', pv.stock_qty, 'isDefault', pv.is_default
          )
        END
      ORDER BY pv.is_default DESC, pv.id), '[]'::jsonb)
      FROM public.product_variants pv WHERE pv.product_id = p.id
    ),
    'submittedAt', p.submitted_at,
    'approvedAt', p.approved_at,
    'updatedAt', p.updated_at
  ) ORDER BY p.updated_at DESC), '[]'::jsonb)
  INTO v_items
  FROM public.products p
  WHERE p.owner_type = 'source' AND p.source_id = v_src.id;

  RETURN jsonb_build_object('products', v_items, 'hideSellingPrice', coalesce(v_hide_retail, true));
END;
$$;

-- 7h. Owner Admin: List Sources & KPIs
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
  WHERE p_status IS NULL OR btrim(p_status) = '' OR p_status = 'all' OR s.status = p_status;

  RETURN jsonb_build_object('sources', v_sources, 'counts', v_counts);
END;
$$;

-- 7i. Owner Admin: Review Source Application (approve / reject / needs_info / suspend / reinstate / save_checklist)
CREATE OR REPLACE FUNCTION public.admin_review_source(
  p_actor      uuid,
  p_source_id  uuid,
  p_action     text,
  p_checklist  jsonb DEFAULT NULL,
  p_reason     text DEFAULT '',
  p_admin_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src        public.sources;
  v_new_status text;
  v_reason     text := left(public.sb_clean_text(p_reason), 600);
  v_checklist  jsonb;
  v_title_en   text;
  v_title_bn   text;
  v_body_en    text;
  v_body_bn    text;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE id = p_source_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Source application not found'); END IF;

  v_checklist := coalesce(p_checklist, v_src.verification_checklist);

  IF p_action = 'save_checklist' THEN
    UPDATE public.sources SET
      verification_checklist = v_checklist,
      admin_note             = coalesce(left(public.sb_clean_text(p_admin_note), 1000), admin_note),
      updated_at             = now()
    WHERE id = v_src.id;
    PERFORM public._sb_audit(p_actor, 'source.checklist_updated', v_src.id::text, jsonb_build_object('checklist', v_checklist));
    RETURN jsonb_build_object('id', v_src.id, 'status', v_src.status, 'verificationChecklist', v_checklist);
  END IF;

  IF p_action = 'approve' THEN
    v_new_status := 'approved';
    v_title_en := 'Your Sadhyer Bazar Source Account is Approved!';
    v_title_bn := 'আপনার সাধ্যের বাজার সোর্স অ্যাকাউন্ট অনুমোদিত হয়েছে!';
    v_body_en := 'Congratulations! Your verification is complete. You can now sign in and manage your products and payouts.';
    v_body_bn := 'অভিনন্দন! আপনার যাচাইকরণ সম্পন্ন হয়েছে। এখন আপনি লগইন করে পণ্য ও পেআউট পরিচালনা করতে পারবেন।';
  ELSIF p_action = 'reject' THEN
    IF char_length(v_reason) < 4 THEN PERFORM public.sb_fail('A clear rejection reason (min 4 chars) is required'); END IF;
    v_new_status := 'rejected';
    v_title_en := 'Source Application Not Approved';
    v_title_bn := 'সোর্স আবেদন অনুমোদিত হয়নি';
    v_body_en := 'Reason: ' || v_reason;
    v_body_bn := 'কারণ: ' || v_reason;
  ELSIF p_action = 'needs_info' THEN
    IF char_length(v_reason) < 4 THEN PERFORM public.sb_fail('Please specify what additional information is needed'); END IF;
    v_new_status := 'needs_info';
    v_title_en := 'More Information Requested for Verification';
    v_title_bn := 'যাচাইকরণের জন্য আরও তথ্য প্রয়োজন';
    v_body_en := 'Instructions: ' || v_reason;
    v_body_bn := 'নির্দেশনা: ' || v_reason;
  ELSIF p_action = 'suspend' THEN
    IF char_length(v_reason) < 4 THEN PERFORM public.sb_fail('A suspension reason is required'); END IF;
    v_new_status := 'suspended';
    v_title_en := 'Your Source Account Has Been Suspended';
    v_title_bn := 'আপনার সোর্স অ্যাকাউন্ট সাময়িকভাবে স্থগিত করা হয়েছে';
    v_body_en := 'Reason: ' || v_reason || ' (Existing order & payout history remains preserved.)';
    v_body_bn := 'কারণ: ' || v_reason || ' (পূর্বের অর্ডার ও পেআউট ইতিহাস সংরক্ষিত থাকবে।)';
  ELSIF p_action = 'reinstate' THEN
    v_new_status := 'approved';
    v_title_en := 'Your Source Account Has Been Reinstated';
    v_title_bn := 'আপনার সোর্স অ্যাকাউন্ট পুনরায় সক্রিয় করা হয়েছে';
    v_body_en := 'Your account and published products are active again.';
    v_body_bn := 'আপনার অ্যাকাউন্ট এবং প্রকাশিত পণ্যসমূহ পুনরায় সক্রিয় হয়েছে।';
  ELSIF p_action = 'clear_collision_flag' THEN
    UPDATE public.sources SET auth_collision_flag = false, updated_at = now() WHERE id = v_src.id;
    PERFORM public._sb_audit(p_actor, 'source.collision_flag_cleared', v_src.id::text, jsonb_build_object('note', p_admin_note));
    RETURN jsonb_build_object('id', v_src.id, 'status', v_src.status, 'authCollisionFlag', false);
  ELSE
    PERFORM public.sb_fail('Unsupported review action');
  END IF;

  UPDATE public.sources SET
    status                 = v_new_status,
    verification_checklist = v_checklist,
    admin_note             = coalesce(left(public.sb_clean_text(p_admin_note), 1000), admin_note),
    rejection_reason       = CASE WHEN v_new_status IN ('rejected', 'needs_info', 'suspended') THEN v_reason ELSE '' END,
    reviewed_by            = p_actor,
    reviewed_at            = now(),
    approved_at            = CASE WHEN v_new_status = 'approved' THEN coalesce(approved_at, now()) ELSE approved_at END,
    suspended_at           = CASE WHEN v_new_status = 'suspended' THEN now() WHEN v_new_status = 'approved' THEN NULL ELSE suspended_at END,
    updated_at             = now()
  WHERE id = v_src.id;

  PERFORM public._sb_log_transition('source', v_src.id::text, v_src.status, v_new_status, p_actor, v_reason);
  PERFORM public._sb_audit(p_actor, 'source.' || p_action, v_src.id::text, jsonb_build_object(
    'from', v_src.status,
    'to', v_new_status,
    'reason', v_reason
  ));
  PERFORM public._sb_notify(
    'source', v_src.user_id, 'source.status_' || v_new_status,
    v_title_en, v_title_bn, v_body_en, v_body_bn,
    '/source',
    jsonb_build_object('sourceId', v_src.id, 'status', v_new_status)
  );

  RETURN jsonb_build_object('id', v_src.id, 'status', v_new_status);
END;
$$;

-- 7j. Owner Admin: Purge NID Storage Paths Post-Verification (retains SHA-256 hashes + audit trail!)
CREATE OR REPLACE FUNCTION public.admin_purge_source_nid(
  p_actor     uuid,
  p_source_id uuid,
  p_reason    text DEFAULT 'Post-verification KYC purge'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src public.sources;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE id = p_source_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Source not found'); END IF;

  UPDATE public.sources SET
    nid_front_path = NULL,
    nid_back_path  = NULL,
    nid_purged_at  = now(),
    nid_purged_by  = p_actor,
    updated_at     = now()
  WHERE id = v_src.id;

  PERFORM public._sb_audit(p_actor, 'source.nid_purged', v_src.id::text, jsonb_build_object(
    'reason', left(public.sb_clean_text(p_reason), 300),
    'hashesRetained', true
  ));

  RETURN jsonb_build_object(
    'id', v_src.id,
    'purgedFrontPath', v_src.nid_front_path,
    'purgedBackPath', v_src.nid_back_path,
    'purgedAt', now()
  );
END;
$$;

-- 7k. Owner Admin: Get & Audit Private NID Paths (called strictly by POST /api/admin/source-kyc-url)
CREATE OR REPLACE FUNCTION public.admin_get_source_nid_paths(
  p_actor     uuid,
  p_source_id uuid,
  p_ip_hash   text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src public.sources;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view NID documents');
  END IF;

  SELECT * INTO v_src FROM public.sources WHERE id = p_source_id;
  IF NOT FOUND THEN PERFORM public.sb_fail('Source not found'); END IF;

  IF v_src.nid_front_path IS NULL AND v_src.nid_back_path IS NULL THEN
    PERFORM public.sb_fail('NID files have been purged or are not available');
  END IF;

  PERFORM public._sb_audit(p_actor, 'source.nid_viewed', v_src.id::text, jsonb_build_object(
    'ipHash', left(coalesce(p_ip_hash, ''), 64),
    'signedUrlTtlSec', 60
  ));

  RETURN jsonb_build_object(
    'sourceId', v_src.id,
    'frontPath', v_src.nid_front_path,
    'backPath', v_src.nid_back_path
  );
END;
$$;

-- 7l. Owner Admin: Publish / Revise / Reject / Hide Source Product (Owner-Only Pricing & Publish!)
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

    -- Apply per-variant retail prices (or default selling price)
    FOR v_vp IN SELECT id, price FROM public.product_variants WHERE product_id = v_prod.id FOR UPDATE
    LOOP
      UPDATE public.product_variants SET
        price = greatest(1, coalesce((p_variant_prices ->> v_vp.id)::numeric, p_selling_price))
      WHERE id = v_vp.id;
    END LOOP;

    -- Rebuild public products.variants JSONB WITHOUT source_price (S2 guarantee!)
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

-- 7m. Owner Admin: Get & Update Core Marketplace Settings + Pilot Category Flags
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
    'complaintWindowHours', c.complaint_window_hours
  ) ORDER BY c.sort_order ASC, c.name ASC), '[]'::jsonb)
  INTO v_cats FROM public.categories c;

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
  v_districts text[];
  v_cat       jsonb;
  v_hold      integer;
  v_mode      text;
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
        complaint_window_hours     = greatest(1, least(336, coalesce((v_cat ->> 'complaintWindowHours')::integer, complaint_window_hours)))
      WHERE id = v_cat ->> 'id';
    END LOOP;
  END IF;

  PERFORM public._sb_audit(p_actor, 'marketplace.settings_updated', 'marketplace_settings', jsonb_build_object(
    'settings', p_settings,
    'categoryFlagsCount', CASE WHEN jsonb_typeof(coalesce(p_category_flags, '[]'::jsonb)) = 'array' THEN jsonb_array_length(p_category_flags) ELSE 0 END
  ));

  RETURN public.admin_get_marketplace_settings(p_actor);
END;
$$;

-- 7n. In-App Notifications Inbox RPCs (Admin & Source)
CREATE OR REPLACE FUNCTION public.list_my_notifications(
  p_actor          uuid,
  p_recipient_type text,
  p_limit          integer DEFAULT 30
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lim integer := greatest(1, least(100, coalesce(p_limit, 30)));
  v_rows jsonb;
  v_unread integer := 0;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  IF p_recipient_type = 'admin' THEN
    IF NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
      PERFORM public.sb_fail('Admin privileges required');
    END IF;
    SELECT count(*) INTO v_unread FROM public.notifications
     WHERE recipient_type = 'admin' AND (recipient_user_id IS NULL OR recipient_user_id = p_actor) AND read_at IS NULL;
    SELECT coalesce(jsonb_agg(row_json), '[]'::jsonb) INTO v_rows FROM (
      SELECT jsonb_build_object(
        'id', n.id, 'eventKey', n.event_key, 'titleEn', n.title_en, 'titleBn', n.title_bn,
        'bodyEn', n.body_en, 'bodyBn', n.body_bn, 'actionUrl', n.action_url,
        'metadata', n.metadata, 'readAt', n.read_at, 'createdAt', n.created_at
      ) AS row_json
      FROM public.notifications n
      WHERE n.recipient_type = 'admin' AND (n.recipient_user_id IS NULL OR n.recipient_user_id = p_actor)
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
    IF NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
      PERFORM public.sb_fail('Admin privileges required');
    END IF;
    UPDATE public.notifications SET read_at = now()
     WHERE recipient_type = 'admin'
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
-- 8. Zero-Client-Trust RPC Lockdown (ALL new & modified functions -> service_role ONLY)
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'is_owner_admin_id', '_sb_slugify', '_sb_normalize_bd_mobile',
        '_sb_notify', '_sb_log_transition',
        'admin_preorder_sync_product_dates', 'admin_preorder_reset_batch_booked',
        'source_register_application', 'source_get_my_status', 'source_resubmit_application',
        'source_update_payout_account', 'source_handle_auth_collision',
        'source_upsert_product', 'source_list_my_products',
        'admin_list_sources', 'admin_review_source', 'admin_purge_source_nid',
        'admin_get_source_nid_paths', 'admin_publish_source_product',
        'admin_get_marketplace_settings', 'admin_update_marketplace_settings',
        'list_my_notifications', 'mark_notifications_read'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
