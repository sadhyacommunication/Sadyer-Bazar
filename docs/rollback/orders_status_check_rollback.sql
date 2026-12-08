-- =============================================================================
-- DRAFT ROLLBACK SCRIPT (DO NOT RUN IN PHASE 0 — REHEARSE ON STAGING FIRST!)
-- Target: Revert Migration 17b's `public.orders.order_status` CHECK extension
--         back to the original 6-value live constraint & Migration 15 RPC.
--
-- Pre-requisites BEFORE executing this script:
--   1. Roll back Cloudflare Worker / Admin UI first so no concurrent traffic
--      inserts extended statuses ('awaiting_collection', 'collected',
--      'delivery_failed', 'returned').
--   2. Confirm a fresh logical pg_dump backup has been captured & verified.
--   3. Rehearse this script on the Staging Supabase project with synthetic rows
--      in every extended status first.
--
-- Behavior:
--   * Archives affected order rows into `public.orders_status_rollback_archive`
--     so zero audit history is lost.
--   * Remaps extended statuses deterministically:
--       'awaiting_collection', 'collected' -> 'processing'
--       'delivery_failed',     'returned'  -> 'cancelled'
--   * Logs every remapped row in `public.admin_audit_log`.
--   * Drops extended CHECK and restores the original 6-value CHECK using
--     NOT VALID followed by VALIDATE CONSTRAINT (minimizes exclusive lock time).
--   * Restores Migration 15's exact `public.admin_set_order_status` definition
--     and service_role-only EXECUTE lock.
--   * Aborts the entire transaction if any invalid row remains.
-- =============================================================================

BEGIN;

-- 1. Create archive table (idempotent) to preserve original statuses before remapping
CREATE TABLE IF NOT EXISTS public.orders_status_rollback_archive (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        text NOT NULL,
  order_code      text NOT NULL,
  original_status text NOT NULL,
  remapped_status text NOT NULL,
  archived_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.orders_status_rollback_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orders_status_rollback_archive FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.orders_status_rollback_archive TO service_role;

-- 2. Archive and deterministically remap any rows holding Migration 17b extended statuses
WITH target_rows AS (
  SELECT
    id,
    order_code,
    order_status AS original_status,
    CASE order_status
      WHEN 'awaiting_collection' THEN 'processing'
      WHEN 'collected'           THEN 'processing'
      WHEN 'delivery_failed'     THEN 'cancelled'
      WHEN 'returned'            THEN 'cancelled'
      ELSE 'cancelled'
    END AS remapped_status
  FROM public.orders
  WHERE order_status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')
  FOR UPDATE
),
archived AS (
  INSERT INTO public.orders_status_rollback_archive (order_id, order_code, original_status, remapped_status)
  SELECT id, order_code, original_status, remapped_status
  FROM target_rows
  RETURNING order_id, order_code, original_status, remapped_status
),
audited AS (
  INSERT INTO public.admin_audit_log (actor, action, target, detail)
  SELECT
    NULL,
    'rollback.order_status_remap',
    order_id,
    jsonb_build_object(
      'orderCode', order_code,
      'from', original_status,
      'to', remapped_status,
      'reason', 'Migration 17b orders_order_status_check rollback'
    )
  FROM archived
)
UPDATE public.orders o
SET
  order_status = t.remapped_status,
  updated_at   = now()
FROM target_rows t
WHERE o.id = t.id;

-- 3. Verify zero rows remain outside the original 6-value domain before altering constraint
DO $$
DECLARE
  v_remaining integer;
BEGIN
  SELECT count(*) INTO v_remaining
  FROM public.orders
  WHERE order_status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled');

  IF v_remaining > 0 THEN
    RAISE EXCEPTION 'Rollback aborted: % order row(s) still hold non-legacy order_status values', v_remaining;
  END IF;
END $$;

-- 4. Drop extended CHECK and re-add the original 6-value CHECK cleanly (NOT VALID -> VALIDATE)
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_order_status_check
  CHECK (order_status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'))
  NOT VALID;

ALTER TABLE public.orders
  VALIDATE CONSTRAINT orders_order_status_check;

-- 5. Restore Migration 15's exact `public.admin_set_order_status` definition
CREATE OR REPLACE FUNCTION public.admin_set_order_status(
  p_order_id text,
  p_new_status text,
  p_actor uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_flow  text[] := ARRAY['pending', 'confirmed', 'processing', 'shipped', 'delivered'];
  v_old   integer;
  v_new   integer;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Admin identity required'); END IF;

  IF p_new_status IS NULL OR p_new_status NOT IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled') THEN
    PERFORM public.sb_fail('Invalid order status');
  END IF;

  -- Match order by id OR order_code
  SELECT * INTO v_order FROM public.orders
   WHERE id = p_order_id OR order_code = upper(trim(p_order_id))
     FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Order not found'); END IF;

  IF p_new_status = 'cancelled' THEN
    RETURN public._sb_cancel_order(v_order.id, 'Cancelled by admin', p_actor);
  END IF;

  IF v_order.order_status = 'cancelled' THEN PERFORM public.sb_fail('Cancelled orders cannot be reopened'); END IF;

  v_old := array_position(v_flow, v_order.order_status);
  v_new := array_position(v_flow, p_new_status);
  IF v_new <= v_old THEN PERFORM public.sb_fail('Order status can only move forward'); END IF;
  IF v_new >= 2 AND v_order.payment_method IN ('bkash', 'nagad') AND v_order.payment_status NOT IN ('advance_paid', 'paid') THEN
    PERFORM public.sb_fail('This online order has no verified payment yet');
  END IF;

  UPDATE public.orders SET order_status = p_new_status, updated_at = now() WHERE id = v_order.id
  RETURNING * INTO v_order;
  PERFORM public._sb_audit(p_actor, 'order.status', v_order.id, jsonb_build_object('to', p_new_status));
  RETURN public._sb_order_summary(v_order);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_order_status(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_order_status(text, text, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- =============================================================================
-- POST-ROLLBACK VERIFICATION QUERIES (run read-only after COMMIT):
--   1. SELECT count(*) FROM public.orders
--      WHERE order_status NOT IN ('pending','confirmed','processing','shipped','delivered','cancelled');
--      -- Expected: 0
--   2. SELECT conname, convalidated, pg_get_constraintdef(oid)
--      FROM pg_constraint WHERE conname = 'orders_order_status_check';
--      -- Expected: convalidated = true, 6-value IN list
--   3. SELECT count(*) FROM public.orders_status_rollback_archive;
--      -- Verify archived rows match expected count
--   4. Run `npm run test:db` against staging / local PGlite to confirm 100% green.
-- =============================================================================
