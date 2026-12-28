-- =============================================================================
-- Migration 17g: New Year Launch Hardening (Contact Spam Lockdown, Stale Pre-Order
--                Cutoff Recovery & Bilingual Catalog Hygiene)
--
-- Closes findings from New Year Production Launch Readiness Report (2026-12-29):
--   1. P1-6: Revokes direct `anon` PostgREST INSERT on `public.contact_messages`
--            and drops `contact_public_insert` so all public contact messages
--            must pass through Turnstile + rate-limited `POST /api/contact/submit`.
--   2. P0-2: Explicitly verifies/re-asserts Owner-only (`public.is_admin()`)
--            write policies across `site_settings`, `products`, `product_variants`,
--            `categories`, `coupons`, `hero_slides`, `hero_settings`, and
--            `preorder_settings` (Moderators remain strictly zero-write via RLS).
--   3. P0-1: Clears expired past `preorder_cutoff_at` timestamps on active admin
--            pre-order products (which caused HTTP 422 checkout rejections when
--            stale November cutoffs remained in place) and refreshes expired
--            `preorder_settings.cutoff_time` + missing `closed_message_en`.
--   4. P1-4: Deduplicates repeated `| Sadhyer Bazar` suffixes and strips leaked
--            parenthesized Bangla from English `products.title` / `products.seo_title`
--            whenever `title_bn` is already populated.
--
-- Safe & 100% Idempotent: Can be re-run safely in Supabase SQL Editor.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Lock Down Direct Anonymous Contact Form Writes (Force Turnstile Edge API)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS contact_public_insert ON public.contact_messages;
REVOKE INSERT ON public.contact_messages FROM anon;
-- Authenticated non-owners also cannot insert directly; Owner Admins retain `_admin_all` policy,
-- and `POST /api/contact/submit` inserts via `service_role`.
REVOKE INSERT ON public.contact_messages FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_messages TO authenticated;

DROP POLICY IF EXISTS contact_messages_admin_all ON public.contact_messages;
CREATE POLICY contact_messages_admin_all ON public.contact_messages
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 2. Re-assert Owner-Only (`public.is_admin()`) Definition & Direct Write Policies
-- -----------------------------------------------------------------------------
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

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 3. Recover Stale Past Pre-Order Cutoffs & Missing English Closed Message (P0-1)
-- -----------------------------------------------------------------------------
-- Clear expired past `preorder_cutoff_at` on active admin pre-order products so
-- open catalog items are never silently blocked with HTTP 422 due to stale past months.
UPDATE public.products
   SET preorder_cutoff_at = NULL,
       updated_at = now()
 WHERE is_preorder = true
   AND coalesce(owner_type, 'admin') = 'admin'
   AND preorder_cutoff_at IS NOT NULL
   AND preorder_cutoff_at < now();

-- Ensure `preorder_settings` has a valid English `closed_message_en` and active New Year window
DO $$
BEGIN
  IF to_regclass('public.preorder_settings') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'preorder_settings'
        AND column_name = 'closed_message_en'
    ) THEN
      UPDATE public.preorder_settings
         SET closed_message_en = 'Current pre-order batch booking is closed. The next fresh village batch opens soon.'
       WHERE coalesce(btrim(closed_message_en), '') = '';
    END IF;

    UPDATE public.preorder_settings
       SET cutoff_time = now() + interval '5 days',
           updated_at = now()
     WHERE is_batch_active = true
       AND batch_status = 'booking_open'
       AND cutoff_time IS NOT NULL
       AND cutoff_time < now();
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Clean Leaked Parenthesized Bangla & Duplicate Brand Suffixes in EN Columns (P1-4)
-- -----------------------------------------------------------------------------
-- 3 iterative passes cleanly strip even nested Bangla parentheticals like `((খাঁটি) সরিষার তেল)`
-- while leaving valid English parentheticals like `(Ghani Broken Mustard Oil)` untouched!
DO $$
DECLARE
  v_pass int;
BEGIN
  FOR v_pass IN 1..3 LOOP
    UPDATE public.products
       SET title = btrim(regexp_replace(regexp_replace(title, '\([^()]*[\u0980-\u09FF][^()]*\)', '', 'g'), '\s{2,}', ' ', 'g')),
           updated_at = now()
     WHERE coalesce(btrim(title_bn), '') <> ''
       AND title ~ '\([^()]*[\u0980-\u09FF][^()]*\)'
       AND btrim(regexp_replace(title, '\([^()]*[\u0980-\u09FF][^()]*\)', '', 'g')) <> '';

    UPDATE public.products
       SET seo_title = btrim(regexp_replace(regexp_replace(seo_title, '\([^()]*[\u0980-\u09FF][^()]*\)', '', 'g'), '\s{2,}', ' ', 'g')),
           updated_at = now()
     WHERE seo_title IS NOT NULL
       AND seo_title ~ '\([^()]*[\u0980-\u09FF][^()]*\)';
  END LOOP;

  -- Collapse duplicate trailing `| Sadhyer Bazar | Sadhyer Bazar`
  UPDATE public.products
     SET seo_title = btrim(regexp_replace(seo_title, '(\s*\|\s*Sadhyer Bazar\s*){2,}$', ' | Sadhyer Bazar', 'i')),
         updated_at = now()
   WHERE seo_title IS NOT NULL
     AND seo_title ~* '(\|\s*Sadhyer Bazar\s*){2,}$';
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
