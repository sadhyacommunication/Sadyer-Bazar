-- =============================================================================
-- MIGRATION 17c -- SOURCE PAYOUTS, COMBINED ELIGIBILITY RULE, OWNER PAYOUT
--                  HOLDS & IMMUTABLE REPLAY-PROOF FINANCIAL LEDGER
-- Phase 1 — Gate 1C (Safe, Idempotent, Zero-Client-Trust, S7 Money Integrity)
--
-- Prerequisites: Migrations 17a and 17b applied.
--
-- What this migration delivers:
--   1. `public.source_payouts` (append-only settled payout batches):
--      * UNIQUE (channel, transaction_ref) replay guard
--      * Zero grants to anon/authenticated + trg_forbid_api_writes
--   2. `public.source_payout_items` (one payable row per source order_item):
--      * UNIQUE (order_item_id) double-payout prevention
--      * Status lifecycle: pending_delivery | in_complaint_window |
--        dispute_hold | ready_for_payout | paid_to_source | voided
--      * Combined eligibility rule evaluated atomically in PostgreSQL:
--          settlement_base       = GREATEST(delivered_at, COALESCE(cod_collected_at, paid_at))
--          complaint_deadline_at = delivered_at + categories.complaint_window_hours
--          payout_hold_until     = settlement_base + marketplace_settings.payout_hold_hours
--          eligible_at           = GREATEST(complaint_deadline_at, payout_hold_until)
--   3. Automatic sync triggers on `orders` and `order_items` so every delivery,
--      collection, QC reject, COD collection, or online payment settlement
--      atomically updates `source_payout_items` without breaking existing RPCs
--   4. Owner-only `service_role` RPCs:
--      * `admin_list_payout_ledger`
--      * `admin_place_payout_hold`   (Owner-only dispute hold)
--      * `admin_release_payout_hold` (Owner-only hold release)
--      * `admin_create_source_payout` (FOR UPDATE lock + auth_collision_flag guard +
--        UNIQUE(channel, transaction_ref) replay guard + in-app notification)
--      * `source_get_earnings_summary` (source's own payables & TrxID history,
--        strictly zero customer PII and zero retail selling price)
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tables: `public.source_payouts` & `public.source_payout_items`
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.source_payouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id       uuid NOT NULL REFERENCES public.sources (id) ON DELETE RESTRICT,
  total_amount    numeric(12, 2) NOT NULL CHECK (total_amount > 0),
  channel         text NOT NULL CHECK (channel IN ('bkash', 'nagad', 'bank')),
  account_number  text NOT NULL,
  account_name    text NOT NULL DEFAULT '',
  transaction_ref text NOT NULL,
  paid_at         timestamptz NOT NULL DEFAULT now(),
  note            text NOT NULL DEFAULT '',
  actor_id        uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT source_payouts_channel_trx_unique UNIQUE (channel, transaction_ref)
);

CREATE INDEX IF NOT EXISTS idx_source_payouts_source
  ON public.source_payouts (source_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS public.source_payout_items (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id         text NOT NULL UNIQUE REFERENCES public.order_items (id) ON DELETE RESTRICT,
  order_id              text NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  source_id             uuid NOT NULL REFERENCES public.sources (id) ON DELETE RESTRICT,
  category_id           text,
  amount                numeric(12, 2) NOT NULL CHECK (amount >= 0),
  status                text NOT NULL DEFAULT 'pending_delivery'
    CHECK (status IN ('pending_delivery', 'in_complaint_window', 'dispute_hold', 'ready_for_payout', 'paid_to_source', 'voided')),
  complaint_deadline_at timestamptz,
  payout_hold_until     timestamptz,
  eligible_at           timestamptz,
  payout_id             uuid REFERENCES public.source_payouts (id) ON DELETE RESTRICT,
  hold_placed_by        uuid,
  hold_placed_at        timestamptz,
  hold_reason           text NOT NULL DEFAULT '',
  hold_released_by      uuid,
  hold_released_at      timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_source_payout_items_source_status
  ON public.source_payout_items (source_id, status);
CREATE INDEX IF NOT EXISTS idx_source_payout_items_order
  ON public.source_payout_items (order_id);
CREATE INDEX IF NOT EXISTS idx_source_payout_items_eligible
  ON public.source_payout_items (status, eligible_at);

-- Strict S1/S7 Lockdown: zero direct client access; service_role ONLY
ALTER TABLE public.source_payouts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_payout_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.source_payouts, public.source_payout_items FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.source_payouts, public.source_payout_items TO service_role;

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.source_payouts;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.source_payouts
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

DROP TRIGGER IF EXISTS trg_forbid_api_writes ON public.source_payout_items;
CREATE TRIGGER trg_forbid_api_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.source_payout_items
  FOR EACH ROW EXECUTE FUNCTION public.forbid_api_writes();

-- -----------------------------------------------------------------------------
-- 2. Atomic Payout Eligibility Engine & Sync Triggers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sb_sync_order_payout_items(p_order_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order               public.orders;
  v_hold_hours          integer := 24;
  v_rec                 record;
  v_settled_at          timestamptz;
  v_settlement_base     timestamptz;
  v_complaint_deadline  timestamptz;
  v_payout_hold_until   timestamptz;
  v_eligible_at         timestamptz;
  v_next_status         text;
  v_existing            public.source_payout_items;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT coalesce(ms.payout_hold_hours, 24)
    INTO v_hold_hours
    FROM public.marketplace_settings ms
   WHERE ms.id = 1;

  -- Determine payment settlement timestamp (COD strictly requires cod_collected_at!)
  IF v_order.payment_method = 'cod' THEN
    v_settled_at := v_order.cod_collected_at;
  ELSIF v_order.payment_status = 'paid' THEN
    v_settled_at := coalesce(v_order.paid_at, v_order.manual_pay_verified_at, v_order.updated_at);
  ELSE
    v_settled_at := NULL;
  END IF;

  FOR v_rec IN
    SELECT
      oi.id AS order_item_id,
      oi.order_id,
      oi.source_id,
      oi.source_line_total,
      oi.collection_status,
      p.category_id,
      coalesce(c.complaint_window_hours, 24) AS complaint_window_hours
    FROM public.order_items oi
    LEFT JOIN public.products p ON p.id = oi.product_id
    LEFT JOIN public.categories c ON c.id = p.category_id
    WHERE oi.order_id = p_order_id
      AND oi.owner_type = 'source'
      AND oi.source_id IS NOT NULL
  LOOP
    SELECT * INTO v_existing
      FROM public.source_payout_items
     WHERE order_item_id = v_rec.order_item_id
       FOR UPDATE;

    -- Already settled payouts are immutable
    IF FOUND AND v_existing.status = 'paid_to_source' THEN
      CONTINUE;
    END IF;

    v_complaint_deadline := NULL;
    v_payout_hold_until  := NULL;
    v_eligible_at        := NULL;

    IF v_order.order_status IN ('cancelled', 'delivery_failed', 'returned')
       OR v_rec.collection_status IN ('qc_rejected', 'source_failed') THEN
      v_next_status := 'voided';
    ELSIF v_order.order_status = 'delivered'
          AND v_order.delivered_at IS NOT NULL
          AND v_rec.collection_status = 'collected'
          AND v_settled_at IS NOT NULL THEN
      v_settlement_base    := GREATEST(v_order.delivered_at, v_settled_at);
      v_complaint_deadline := v_order.delivered_at + (v_rec.complaint_window_hours * interval '1 hour');
      v_payout_hold_until  := v_settlement_base + (v_hold_hours * interval '1 hour');
      v_eligible_at        := GREATEST(v_complaint_deadline, v_payout_hold_until);
      v_next_status        := CASE WHEN now() >= v_eligible_at THEN 'ready_for_payout' ELSE 'in_complaint_window' END;
    ELSE
      v_next_status := 'pending_delivery';
    END IF;

    IF FOUND THEN
      -- Preserve explicit Owner dispute_hold unless item was voided by cancellation/rejection
      UPDATE public.source_payout_items
         SET amount                = greatest(0, v_rec.source_line_total),
             category_id           = coalesce(v_rec.category_id, category_id),
             complaint_deadline_at = v_complaint_deadline,
             payout_hold_until     = v_payout_hold_until,
             eligible_at           = v_eligible_at,
             status                = CASE
                                       WHEN v_existing.status = 'dispute_hold' AND v_next_status <> 'voided'
                                       THEN 'dispute_hold'
                                       ELSE v_next_status
                                     END,
             updated_at            = now()
       WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.source_payout_items (
        order_item_id, order_id, source_id, category_id, amount,
        status, complaint_deadline_at, payout_hold_until, eligible_at
      ) VALUES (
        v_rec.order_item_id, v_rec.order_id, v_rec.source_id, v_rec.category_id,
        greatest(0, v_rec.source_line_total),
        v_next_status, v_complaint_deadline, v_payout_hold_until, v_eligible_at
      )
      ON CONFLICT (order_item_id) DO NOTHING;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._sb_trg_sync_payout_from_order_item()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.owner_type = 'source' AND NEW.source_id IS NOT NULL THEN
    PERFORM public._sb_sync_order_payout_items(NEW.order_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public._sb_trg_sync_payout_from_order()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.order_status IS DISTINCT FROM OLD.order_status
     OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
     OR NEW.cod_collected_at IS DISTINCT FROM OLD.cod_collected_at
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at THEN
    PERFORM public._sb_sync_order_payout_items(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_items_sync_payout ON public.order_items;
CREATE TRIGGER trg_order_items_sync_payout
  AFTER INSERT OR UPDATE OF collection_status, source_line_total ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public._sb_trg_sync_payout_from_order_item();

DROP TRIGGER IF EXISTS trg_orders_sync_payout ON public.orders;
CREATE TRIGGER trg_orders_sync_payout
  AFTER UPDATE OF order_status, payment_status, delivered_at, cod_collected_at, paid_at ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public._sb_trg_sync_payout_from_order();

-- Backfill any existing source order_items idempotently
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT order_id FROM public.order_items WHERE owner_type = 'source' AND source_id IS NOT NULL
  LOOP
    PERFORM public._sb_sync_order_payout_items(r.order_id);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Owner-Only Payout Ledger, Hold/Release & Manual Settlement RPCs
-- -----------------------------------------------------------------------------

-- 3a. Owner Admin: List Payout Ledger + KPIs + Completed Payout Batches
CREATE OR REPLACE FUNCTION public.admin_list_payout_ledger(
  p_actor     uuid,
  p_status    text DEFAULT NULL,
  p_source_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_kpis    jsonb;
  v_items   jsonb;
  v_payouts jsonb;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Owner Admin privileges required to view payout ledger');
  END IF;

  -- Promote any items whose combined window has now elapsed
  UPDATE public.source_payout_items
     SET status     = 'ready_for_payout',
         updated_at = now()
   WHERE status = 'in_complaint_window'
     AND eligible_at IS NOT NULL
     AND eligible_at <= now();

  SELECT jsonb_build_object(
    'pendingDeliveryAmount', coalesce(sum(amount) FILTER (WHERE status = 'pending_delivery'), 0),
    'pendingDeliveryCount',  count(*) FILTER (WHERE status = 'pending_delivery'),
    'inWindowAmount',        coalesce(sum(amount) FILTER (WHERE status = 'in_complaint_window'), 0),
    'inWindowCount',         count(*) FILTER (WHERE status = 'in_complaint_window'),
    'disputeHoldAmount',     coalesce(sum(amount) FILTER (WHERE status = 'dispute_hold'), 0),
    'disputeHoldCount',      count(*) FILTER (WHERE status = 'dispute_hold'),
    'readyForPayoutAmount',  coalesce(sum(amount) FILTER (WHERE status = 'ready_for_payout'), 0),
    'readyForPayoutCount',   count(*) FILTER (WHERE status = 'ready_for_payout'),
    'paidTotalAmount',       coalesce(sum(amount) FILTER (WHERE status = 'paid_to_source'), 0),
    'paidCount',             count(*) FILTER (WHERE status = 'paid_to_source')
  ) INTO v_kpis
  FROM public.source_payout_items;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', spi.id,
    'orderItemId', spi.order_item_id,
    'orderId', spi.order_id,
    'orderCode', o.order_code,
    'orderStatus', o.order_status,
    'paymentMethod', o.payment_method,
    'paymentStatus', o.payment_status,
    'deliveredAt', o.delivered_at,
    'codCollectedAt', o.cod_collected_at,
    'productTitle', oi.product_title,
    'variantLabel', oi.variant_label,
    'quantity', oi.quantity,
    'collectionStatus', oi.collection_status,
    'amount', spi.amount,
    'status', spi.status,
    'complaintDeadlineAt', spi.complaint_deadline_at,
    'payoutHoldUntil', spi.payout_hold_until,
    'eligibleAt', spi.eligible_at,
    'payoutId', spi.payout_id,
    'holdReason', spi.hold_reason,
    'holdPlacedAt', spi.hold_placed_at,
    'createdAt', spi.created_at,
    'source', jsonb_build_object(
      'id', s.id,
      'fullName', s.full_name,
      'businessName', s.business_name,
      'district', s.district,
      'mobile', s.mobile_normalized,
      'status', s.status,
      'payoutChannel', s.payout_channel,
      'payoutAccountNumber', s.payout_account_number,
      'payoutAccountName', s.payout_account_name,
      'payoutBankName', s.payout_bank_name,
      'payoutBranchName', s.payout_branch_name,
      'payoutAccountUpdatedAt', s.payout_account_updated_at,
      'authCollisionFlag', s.auth_collision_flag
    )
  ) ORDER BY
    CASE spi.status
      WHEN 'ready_for_payout' THEN 1
      WHEN 'dispute_hold' THEN 2
      WHEN 'in_complaint_window' THEN 3
      WHEN 'pending_delivery' THEN 4
      WHEN 'paid_to_source' THEN 5
      ELSE 6
    END,
    spi.eligible_at ASC NULLS LAST,
    spi.created_at DESC
  ), '[]'::jsonb)
  INTO v_items
  FROM public.source_payout_items spi
  JOIN public.orders o ON o.id = spi.order_id
  JOIN public.order_items oi ON oi.id = spi.order_item_id
  JOIN public.sources s ON s.id = spi.source_id
  WHERE (p_status IS NULL OR btrim(p_status) = '' OR p_status = 'all' OR spi.status = p_status)
    AND (p_source_id IS NULL OR spi.source_id = p_source_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', sp.id,
    'sourceId', sp.source_id,
    'sourceName', s.full_name,
    'sourceBusinessName', s.business_name,
    'sourceDistrict', s.district,
    'totalAmount', sp.total_amount,
    'channel', sp.channel,
    'accountNumber', sp.account_number,
    'accountName', sp.account_name,
    'transactionRef', sp.transaction_ref,
    'paidAt', sp.paid_at,
    'note', sp.note,
    'itemCount', (SELECT count(*) FROM public.source_payout_items x WHERE x.payout_id = sp.id)
  ) ORDER BY sp.paid_at DESC), '[]'::jsonb)
  INTO v_payouts
  FROM public.source_payouts sp
  JOIN public.sources s ON s.id = sp.source_id
  WHERE p_source_id IS NULL OR sp.source_id = p_source_id;

  RETURN jsonb_build_object(
    'kpis', v_kpis,
    'items', v_items,
    'payouts', v_payouts
  );
END;
$$;

-- 3b. Owner Admin: Place Explicit Dispute / Manual Payout Hold
CREATE OR REPLACE FUNCTION public.admin_place_payout_hold(
  p_actor          uuid,
  p_payout_item_id uuid,
  p_reason         text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item   public.source_payout_items;
  v_order  public.orders;
  v_src    public.sources;
  v_reason text := left(public.sb_clean_text(p_reason), 500);
  v_prev   text;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Only Owner Admin can place a payout hold');
  END IF;
  IF char_length(v_reason) < 4 THEN
    PERFORM public.sb_fail('A clear hold reason (min 4 characters) is required');
  END IF;

  SELECT * INTO v_item FROM public.source_payout_items WHERE id = p_payout_item_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Payout item not found'); END IF;

  IF v_item.status IN ('paid_to_source', 'voided') THEN
    PERFORM public.sb_fail('Cannot place a hold on an already paid or voided payout item');
  END IF;

  v_prev := v_item.status;

  UPDATE public.source_payout_items
     SET status           = 'dispute_hold',
         hold_placed_by   = p_actor,
         hold_placed_at   = now(),
         hold_reason      = v_reason,
         hold_released_by = NULL,
         hold_released_at = NULL,
         updated_at       = now()
   WHERE id = v_item.id
   RETURNING * INTO v_item;

  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;
  SELECT * INTO v_src FROM public.sources WHERE id = v_item.source_id;

  PERFORM public._sb_log_transition('payout', v_item.id::text, v_prev, 'dispute_hold', p_actor, v_reason);
  PERFORM public._sb_audit(p_actor, 'payout.hold_placed', v_item.id::text, jsonb_build_object(
    'orderCode', v_order.order_code,
    'amount', v_item.amount,
    'reason', v_reason
  ));

  IF v_src.user_id IS NOT NULL THEN
    PERFORM public._sb_notify(
      'source', v_src.user_id, 'payout.held',
      'Payout Placed on Hold: ' || v_order.order_code,
      'পেআউট সাময়িকভাবে স্থগিত রাখা হয়েছে: ' || v_order.order_code,
      'Your payout of BDT ' || round(v_item.amount, 0)::text || ' for order ' || v_order.order_code || ' is temporarily on hold. Reason: ' || v_reason,
      'অর্ডার ' || v_order.order_code || '-এর ৳' || round(v_item.amount, 0)::text || ' পেআউট সাময়িকভাবে স্থগিত আছে। কারণ: ' || v_reason,
      '/source',
      jsonb_build_object('payoutItemId', v_item.id, 'orderCode', v_order.order_code)
    );
  END IF;

  RETURN jsonb_build_object('id', v_item.id, 'status', v_item.status, 'holdReason', v_item.hold_reason);
END;
$$;

-- 3c. Owner Admin: Release Explicit Payout Hold (recalculates eligibility atomically!)
CREATE OR REPLACE FUNCTION public.admin_release_payout_hold(
  p_actor          uuid,
  p_payout_item_id uuid,
  p_note           text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item  public.source_payout_items;
  v_order public.orders;
  v_src   public.sources;
  v_note  text := left(public.sb_clean_text(p_note), 400);
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Only Owner Admin can release a payout hold');
  END IF;

  SELECT * INTO v_item FROM public.source_payout_items WHERE id = p_payout_item_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Payout item not found'); END IF;
  IF v_item.status <> 'dispute_hold' THEN
    PERFORM public.sb_fail('This payout item is not currently on hold');
  END IF;

  UPDATE public.source_payout_items
     SET status           = 'pending_delivery',
         hold_released_by = p_actor,
         hold_released_at = now(),
         updated_at       = now()
   WHERE id = v_item.id;

  -- Re-evaluate exact current eligibility (pending_delivery / in_complaint_window / ready_for_payout / voided)
  PERFORM public._sb_sync_order_payout_items(v_item.order_id);

  SELECT * INTO v_item FROM public.source_payout_items WHERE id = p_payout_item_id;
  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;
  SELECT * INTO v_src FROM public.sources WHERE id = v_item.source_id;

  PERFORM public._sb_log_transition('payout', v_item.id::text, 'dispute_hold', v_item.status, p_actor, coalesce(nullif(v_note, ''), 'Owner released hold'));
  PERFORM public._sb_audit(p_actor, 'payout.hold_released', v_item.id::text, jsonb_build_object(
    'orderCode', v_order.order_code,
    'newStatus', v_item.status,
    'note', v_note
  ));

  IF v_src.user_id IS NOT NULL THEN
    PERFORM public._sb_notify(
      'source', v_src.user_id, 'payout.hold_released',
      'Payout Hold Released: ' || v_order.order_code,
      'পেআউট স্থগিতাদেশ প্রত্যাহার হয়েছে: ' || v_order.order_code,
      'The hold on your payout for order ' || v_order.order_code || ' has been lifted. Current status: ' || replace(v_item.status, '_', ' ') || '.',
      'অর্ডার ' || v_order.order_code || '-এর পেআউট স্থগিতাদেশ প্রত্যাহার করা হয়েছে।',
      '/source',
      jsonb_build_object('payoutItemId', v_item.id, 'status', v_item.status)
    );
  END IF;

  RETURN jsonb_build_object('id', v_item.id, 'status', v_item.status, 'eligibleAt', v_item.eligible_at);
END;
$$;

-- 3d. Owner Admin: Settle Single or Batch Source Payout (Double-Spend & TrxID Replay Proof!)
CREATE OR REPLACE FUNCTION public.admin_create_source_payout(
  p_actor           uuid,
  p_source_id       uuid,
  p_payout_item_ids uuid[],
  p_channel         text,
  p_transaction_ref text,
  p_note            text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src         public.sources;
  v_trx         text := upper(btrim(coalesce(p_transaction_ref, '')));
  v_note        text := left(public.sb_clean_text(p_note), 500);
  v_unique_ids  uuid[];
  v_rec         record;
  v_locked_cnt  integer := 0;
  v_total       numeric(12, 2) := 0;
  v_payout      public.source_payouts;
BEGIN
  IF NOT public.is_owner_admin_id(p_actor) THEN
    PERFORM public.sb_fail('Only Owner Admin can record source payouts');
  END IF;
  IF p_source_id IS NULL THEN
    PERFORM public.sb_fail('Source ID is required');
  END IF;
  IF p_channel IS NULL OR p_channel NOT IN ('bkash', 'nagad', 'bank') THEN
    PERFORM public.sb_fail('Payout channel must be bKash, Nagad, or Bank');
  END IF;
  IF char_length(v_trx) < 4 OR char_length(v_trx) > 80 THEN
    PERFORM public.sb_fail('A valid transaction reference / TrxID (4-80 chars) is required');
  END IF;

  SELECT array_agg(DISTINCT x) INTO v_unique_ids
    FROM unnest(coalesce(p_payout_item_ids, ARRAY[]::uuid[])) AS x
   WHERE x IS NOT NULL;

  IF v_unique_ids IS NULL OR array_length(v_unique_ids, 1) IS NULL OR array_length(v_unique_ids, 1) < 1 THEN
    PERFORM public.sb_fail('Select at least one eligible payout item');
  END IF;

  -- Lock source & check Pre-ATO collision freeze + payout account presence
  SELECT * INTO v_src FROM public.sources WHERE id = p_source_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public.sb_fail('Source not found'); END IF;

  IF v_src.auth_collision_flag THEN
    PERFORM public.sb_fail('Payouts are frozen for this source due to an active Pre-ATO security flag. Verify identity and clear the flag first.');
  END IF;
  IF btrim(coalesce(v_src.payout_account_number, '')) = '' THEN
    PERFORM public.sb_fail('Source has not configured a payout account number yet');
  END IF;

  -- Replay check before locking items (DB UNIQUE constraint also enforces this atomically!)
  IF EXISTS (
    SELECT 1 FROM public.source_payouts sp
    WHERE sp.channel = p_channel AND sp.transaction_ref = v_trx
  ) THEN
    PERFORM public.sb_fail('This transaction reference (TrxID) has already been used for another payout');
  END IF;

  -- Lock ALL target payout items FOR UPDATE in deterministic order to prevent deadlocks & double-payouts
  FOR v_rec IN
    SELECT
      spi.*,
      o.order_code,
      o.order_status,
      o.payment_method,
      o.payment_status,
      o.delivered_at,
      o.cod_collected_at,
      o.paid_at,
      oi.collection_status
    FROM public.source_payout_items spi
    JOIN public.orders o ON o.id = spi.order_id
    JOIN public.order_items oi ON oi.id = spi.order_item_id
    WHERE spi.id = ANY(v_unique_ids)
    ORDER BY spi.id ASC
    FOR UPDATE OF spi
  LOOP
    v_locked_cnt := v_locked_cnt + 1;

    IF v_rec.source_id <> p_source_id THEN
      PERFORM public.sb_fail('All selected items must belong to the same source');
    END IF;
    IF v_rec.payout_id IS NOT NULL OR v_rec.status = 'paid_to_source' THEN
      PERFORM public.sb_fail(format('Order %s item has already been paid out', v_rec.order_code));
    END IF;
    IF v_rec.status = 'dispute_hold' THEN
      PERFORM public.sb_fail(format('Order %s item is currently on Owner dispute hold', v_rec.order_code));
    END IF;
    IF v_rec.status = 'voided' THEN
      PERFORM public.sb_fail(format('Order %s item is voided and cannot be paid out', v_rec.order_code));
    END IF;
    IF v_rec.order_status <> 'delivered' OR v_rec.delivered_at IS NULL THEN
      PERFORM public.sb_fail(format('Order %s is not delivered yet', v_rec.order_code));
    END IF;
    IF v_rec.collection_status <> 'collected' THEN
      PERFORM public.sb_fail(format('Order %s item has not been marked collected', v_rec.order_code));
    END IF;
    IF v_rec.payment_method = 'cod' AND v_rec.cod_collected_at IS NULL THEN
      PERFORM public.sb_fail(format('COD cash has not been marked collected yet for order %s', v_rec.order_code));
    END IF;
    IF v_rec.payment_method <> 'cod' AND v_rec.payment_status <> 'paid' THEN
      PERFORM public.sb_fail(format('Customer payment is not fully settled yet for order %s', v_rec.order_code));
    END IF;
    IF v_rec.eligible_at IS NULL OR now() < v_rec.eligible_at THEN
      PERFORM public.sb_fail(
        format('Order %s item is still inside its complaint/payout hold window (eligible at %s)',
          v_rec.order_code,
          coalesce(to_char(v_rec.eligible_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI" UTC"'), 'pending'))
      );
    END IF;

    v_total := v_total + v_rec.amount;
  END LOOP;

  IF v_locked_cnt <> array_length(v_unique_ids, 1) THEN
    PERFORM public.sb_fail('One or more selected payout items were not found');
  END IF;
  IF v_total <= 0 THEN
    PERFORM public.sb_fail('Total payout amount must be greater than zero');
  END IF;

  -- Insert settled payout batch (UNIQUE(channel, transaction_ref) protects against concurrent TrxID reuse!)
  BEGIN
    INSERT INTO public.source_payouts (
      source_id, total_amount, channel, account_number, account_name,
      transaction_ref, paid_at, note, actor_id
    ) VALUES (
      p_source_id, v_total, p_channel, v_src.payout_account_number, v_src.payout_account_name,
      v_trx, now(), v_note, p_actor
    )
    RETURNING * INTO v_payout;
  EXCEPTION WHEN unique_violation THEN
    PERFORM public.sb_fail('This transaction reference (TrxID) has already been used for another payout');
  END;

  UPDATE public.source_payout_items
     SET status     = 'paid_to_source',
         payout_id  = v_payout.id,
         updated_at = now()
   WHERE id = ANY(v_unique_ids);

  PERFORM public._sb_audit(p_actor, 'payout.settled', v_payout.id::text, jsonb_build_object(
    'sourceId', p_source_id,
    'totalAmount', v_total,
    'channel', p_channel,
    'transactionRef', v_trx,
    'itemCount', v_locked_cnt
  ));

  IF v_src.user_id IS NOT NULL THEN
    PERFORM public._sb_notify(
      'source', v_src.user_id, 'payout.paid',
      'Payout Sent: BDT ' || round(v_total, 0)::text,
      'পেআউট পাঠানো হয়েছে: ৳' || round(v_total, 0)::text,
      'BDT ' || round(v_total, 0)::text || ' has been sent via ' || upper(p_channel) || ' (TrxID: ' || v_trx || ') covering ' || v_locked_cnt::text || ' order item(s).',
      upper(p_channel) || '-এর মাধ্যমে ৳' || round(v_total, 0)::text || ' পাঠানো হয়েছে (TrxID: ' || v_trx || ')।',
      '/source',
      jsonb_build_object('payoutId', v_payout.id, 'totalAmount', v_total, 'channel', p_channel, 'transactionRef', v_trx)
    );
  END IF;

  RETURN jsonb_build_object(
    'payoutId', v_payout.id,
    'totalAmount', v_payout.total_amount,
    'channel', v_payout.channel,
    'accountNumber', v_payout.account_number,
    'transactionRef', v_payout.transaction_ref,
    'itemCount', v_locked_cnt,
    'paidAt', v_payout.paid_at
  );
END;
$$;

-- 3e. Source Earnings & Payout History (STRICTLY own source, ZERO customer PII, ZERO retail price!)
CREATE OR REPLACE FUNCTION public.source_get_earnings_summary(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_src     public.sources;
  v_kpis    jsonb;
  v_items   jsonb;
  v_payouts jsonb;
BEGIN
  IF p_user_id IS NULL THEN PERFORM public.sb_fail('Authentication required'); END IF;

  SELECT * INTO v_src FROM public.sources WHERE user_id = p_user_id;
  IF NOT FOUND OR v_src.status NOT IN ('approved', 'suspended') THEN
    PERFORM public.sb_fail('Only approved sources may view earnings and payouts');
  END IF;

  -- Refresh this source's elapsed hold windows
  UPDATE public.source_payout_items
     SET status     = 'ready_for_payout',
         updated_at = now()
   WHERE source_id = v_src.id
     AND status = 'in_complaint_window'
     AND eligible_at IS NOT NULL
     AND eligible_at <= now();

  SELECT jsonb_build_object(
    'pendingDelivery', coalesce(sum(amount) FILTER (WHERE status = 'pending_delivery'), 0),
    'inWindow',        coalesce(sum(amount) FILTER (WHERE status = 'in_complaint_window'), 0),
    'onHold',          coalesce(sum(amount) FILTER (WHERE status = 'dispute_hold'), 0),
    'readyForPayout',  coalesce(sum(amount) FILTER (WHERE status = 'ready_for_payout'), 0),
    'totalPaid',       coalesce(sum(amount) FILTER (WHERE status = 'paid_to_source'), 0)
  ) INTO v_kpis
  FROM public.source_payout_items
  WHERE source_id = v_src.id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', spi.id,
    'orderCode', o.order_code,
    'orderStatus', o.order_status,
    'productTitle', oi.product_title,
    'productTitleBn', oi.product_title_bn,
    'variantLabel', oi.variant_label,
    'quantity', oi.quantity,
    'amount', spi.amount,
    'status', spi.status,
    'eligibleAt', spi.eligible_at,
    'holdReason', CASE WHEN spi.status = 'dispute_hold' THEN spi.hold_reason ELSE '' END,
    'payoutId', spi.payout_id,
    'createdAt', spi.created_at
  ) ORDER BY spi.created_at DESC), '[]'::jsonb)
  INTO v_items
  FROM public.source_payout_items spi
  JOIN public.orders o ON o.id = spi.order_id
  JOIN public.order_items oi ON oi.id = spi.order_item_id
  WHERE spi.source_id = v_src.id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', sp.id,
    'totalAmount', sp.total_amount,
    'channel', sp.channel,
    'accountNumber', sp.account_number,
    'transactionRef', sp.transaction_ref,
    'paidAt', sp.paid_at,
    'note', sp.note,
    'itemCount', (SELECT count(*) FROM public.source_payout_items x WHERE x.payout_id = sp.id)
  ) ORDER BY sp.paid_at DESC), '[]'::jsonb)
  INTO v_payouts
  FROM public.source_payouts sp
  WHERE sp.source_id = v_src.id;

  RETURN jsonb_build_object(
    'kpis', v_kpis,
    'items', v_items,
    'payouts', v_payouts
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Zero-Client-Trust RPC Lockdown (ALL 17c functions -> service_role ONLY)
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        '_sb_sync_order_payout_items',
        '_sb_trg_sync_payout_from_order_item',
        '_sb_trg_sync_payout_from_order',
        'admin_list_payout_ledger',
        'admin_place_payout_hold',
        'admin_release_payout_hold',
        'admin_create_source_payout',
        'source_get_earnings_summary'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
