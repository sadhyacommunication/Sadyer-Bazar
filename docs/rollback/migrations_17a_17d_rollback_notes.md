# Rollback Notes — Migrations `17a` through `17f`

> **Safety Rule:** Never run a rollback script on Production without:
> 1. Rolling back the Cloudflare Worker / static storefront deployment **first** (so live traffic stops writing new columns/statuses).
> 2. Taking a fresh `pg_dump` snapshot immediately before running rollback SQL.
> 3. Having rehearsed the exact rollback on the **Supabase Staging** project first.
>
> **Reverse Rollback Order:** If multiple marketplace migrations have been applied, always roll back in strict reverse order: **`17f` → `17e` → `17d` → `17c` → `17b` → `17a`**.

---

## 0A. Rollback of Migration `17f` (Production Readiness Hardening)

> **Strong Recommendation:** Prefer a **forward fix** over rolling back `17f`. Migration `17f` closes critical money-integrity, RBAC, and privacy bugs (perishable COD gate, `advance` QR verification, negative weight adjustment bounds, Dhaka timezone month-end windows, and `order-qr-proofs-private` bucket).

**If a temporary rollback is strictly unavoidable:**
1. Keep the private `order-qr-proofs-private` bucket intact if any customers have already uploaded QR payment proofs (never delete customer receipts).
2. Re-apply `17e` RPC definitions only for the specific function being reverted, while keeping `idx_processed_webhook_events_trx_ci`, `orders_public_qr_proof_policy` removal, and `is_active_staff_id` / `is_owner_admin_id` intact.
3. Reload PostgREST schema (`NOTIFY pgrst, 'reload schema';`).

---

## 0B. Rollback of Migration `17e` (Phase 3 — Source Pre-Order, Regional Hubs, Courier & Disbursement Readiness)

**Pre-conditions:**
- Roll back Phase 3 Worker/UI first.
- Archive `public.courier_consignments`, `public.payout_disbursement_jobs`, and `public.collection_hubs` if any live records exist.

**Ordered Steps:**
1. Drop `17e`-only RPCs: `admin_toggle_source_preorder`, `admin_list_collection_hubs`, `admin_upsert_collection_hub`, `admin_assign_source_logistics`, `source_mark_self_dispatched`, `source_get_monthly_statement`, `admin_record_courier_consignment`, `admin_list_courier_consignments`, `admin_list_disbursement_jobs`.
2. Drop `public.public_source_trust_stats` view.
3. Drop `public.courier_consignments`, `public.payout_disbursement_jobs` (archive first if non-empty).
4. Drop additive `17e` columns on `public.products` (`source_preorder_enabled`, `source_preorder_advance_percent`), `public.sources` (`collection_hub_id`, `self_delivery_enabled`), `public.order_items` (`source_dispatched_at`, `source_dispatch_note`), and `public.source_payouts` (`disbursement_mode`, `disbursement_provider_ref`).
5. Drop `public.collection_hubs` (only after dropping `sources.collection_hub_id`).
6. Restore `17d` `create_order_server`, `_sb_quote_order`, and `admin_get_collection_list`.
7. Reload PostgREST schema (`NOTIFY pgrst, 'reload schema';`).

---

## 1. Rollback of Migration `17d` (Phase 2 — Complaints, Margins, Reports & Moderator RBAC)

**Pre-conditions:**
- Roll back Phase 2 Worker/UI to Gate 1C release.
- Export `public.order_complaints` if any live customer complaints were submitted.

**Ordered Steps:**
1. Deactivate or remove any `role = 'moderator'` rows from `public.admins` (preventing any moderator from gaining `is_admin()` privileges once policies revert).
2. Remap any `products` currently in `approval_status = 'content_approved'` back to `'pending_review'` (so the reverted `products` CHECK constraint validates cleanly).
3. Drop `17d`-only RPCs: `customer_submit_complaint`, `admin_resolve_complaint`, `admin_pre_review_product`, `admin_get_profit_report`, `admin_manage_moderator`. *(Note: `admin_place_payout_hold` and `admin_release_payout_hold` belong to `17c`, NOT `17d` — leave them intact if staying on Gate 1C!)*
4. Drop `public.order_complaints` and `public.category_pricing_rules` (only after archiving if non-empty).
5. Restore Gate 1C `products.approval_status` CHECK (without `'content_approved'`) and revert `public.admins` CHECK/columns (`role`, `is_active`, `display_name`) added by `17d`.
6. Drop additive Phase 2 columns on `public.categories` (`default_margin_type`, `default_margin_value`, `is_perishable`, `requires_advance_payment`). *(Keep `complaint_window_hours` and `source_submissions_enabled` which were added in `17a`.)*
7. Reload PostgREST schema (`NOTIFY pgrst, 'reload schema';`).

**Post-Rollback Verification:**
- `SELECT count(*) FROM public.admins WHERE role <> 'owner';` → `0`.
- `SELECT count(*) FROM public.products WHERE approval_status = 'content_approved';` → `0`.
- Re-run Gate 1C test suite (`test:db`, `test:edge`, `test:api`, `marketplace-17a..17c`).

---

## 2. Rollback of Migration `17c` (Phase 1 Gate 1C — Source Payouts, Owner Holds & Ledger)

**Pre-conditions:**
- Roll back Gate 1C payout UI/Edge actions first.
- **Financial Safety Gate:** Check `SELECT count(*) FROM public.source_payouts;` and `SELECT count(*) FROM public.source_payout_items WHERE status = 'paid_to_source';`. If **any** real payout has already been disbursed to a source, **DO NOT DROP** `source_payouts` or `source_payout_items` — instead export/archive to immutable accounting tables (`_archive_source_payouts`, `_archive_source_payout_items`) or prefer a forward fix over rollback!

**Ordered Steps (only after financial safety gate passes):**
1. Drop `17c` RPCs: `admin_create_source_payout`, `admin_place_payout_hold`, `admin_release_payout_hold`, `source_get_earnings_summary`.
2. Drop triggers linking `orders` / `order_items` to `source_payout_items`.
3. Drop `public.source_payout_items` and `public.source_payouts` (only if empty or safely archived).
4. Reload PostgREST schema (`NOTIFY pgrst, 'reload schema';`).

**Post-Rollback Verification:**
- Existing customer orders, checkout, and `/admin` order management continue unaffected.
- `npm run test:db` passes 100%.

---

## 3. Rollback of Migration `17b` (Phase 1 Gate 1C — Order Snapshots, Extended Statuses & Collection Tracking)

**Pre-conditions:**
- Migration `17c` rolled back first (removes FK references from `source_payout_items` to `orders`/`order_items`).
- Roll back Gate 1C Worker/UI first so no new rows write extended `order_status` values or 12-char order codes (if regexes are also rolled back).
- **Important Compatibility Note on 12-char Order Codes:** If any live orders were already created with 12-char suffixes (`SB-YYMM-XXXXXXXXXXXX`), keep the `{5,12}` regex widened in `track.ts`, `reviews/submit.ts`, and payment routes even after DB rollback so existing customers can still track their orders!

**Ordered Steps:**
1. Execute [`docs/rollback/orders_status_check_rollback.sql`](./orders_status_check_rollback.sql) verbatim (archives extended-status rows, remaps `'awaiting_collection'/'collected' -> 'processing'` and `'delivery_failed'/'returned' -> 'cancelled'`, restores the 6-value `orders_order_status_check` via `NOT VALID` + `VALIDATE CONSTRAINT`, and restores Migration `15`'s `admin_set_order_status`).
2. Restore Migration `13`/`15` versions of `_sb_quote_order`, `create_order_server`, `_sb_order_summary`, and `track_order_server` (re-applying `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;`).
3. Drop `17b`-only RPCs: `admin_mark_cod_collected`, `source_list_my_orders`, `admin_get_collection_list`, `admin_update_item_collection`.
4. Drop `public.cod_blocked_phones` (archive first if non-empty).
5. Drop additive columns on `public.order_items` (`owner_type`, `source_id`, `source_unit_price`, `source_line_total`, `collection_status`, `collected_at`, `collected_by`, `qc_photo_path`, `qc_note`, `actual_weight_grams`, `estimated_pickup_window`) and `public.orders` (`delivered_at`, `cod_collected_at`, `cod_collected_by`, `collection_cost`, `packaging_cost`, `actual_delivery_cost`, `gateway_fee_amount`).
6. Remove Storage policies on `order-qc-private` (empty bucket first if removing bucket; retain bucket if QC evidence must be preserved).
7. Reload PostgREST schema (`NOTIFY pgrst, 'reload schema';`).

**Post-Rollback Verification:**
- Run verification queries at bottom of `orders_status_check_rollback.sql`.
- Test placing a fresh COD order, tracking an existing order, and updating status in `/admin`.
- Re-run `npm run test:db`, `npm run test:edge`, `npm run test:api`.

---

## 4. Rollback of Migration `17a` (Phase 1 Gates 1A/1B — Sources, KYC Vault, Product Ownership & Column Grants)

**Pre-conditions:**
- Migrations `17d`, `17c`, `17b` rolled back first.
- Roll back Gate 1A/1B Worker/UI to Phase 0 release (note: Phase 0 explicit column queries already work with BOTH pre-`17a` and post-`17a` schemas!).
- Export `public.sources` and archive any KYC objects in `source-kyc-private` securely offline if real applications were already received (or purge per privacy policy).

**Ordered Steps:**
1. **Keep S1 Security Fixes Active:** Do **NOT** re-introduce the Migration `11` `orders` `INSERT`/`UPDATE` grant bug, the Migration `05` `contact_public_insert` column-forgery gap, or un-revoked Migration `14` `admin_section_*` grants during rollback — keep those S1 hardenings in place!
2. Drop `17a` RPCs (`source_register_application`, `source_get_my_status`, `source_resubmit_application`, `source_update_payout_account`, `source_upsert_product`, `source_list_my_products`, `admin_review_source`, `admin_purge_source_nid`, `admin_publish_source_product`, `admin_update_marketplace_settings`).
3. Restore `products_public_read` (`USING (is_active)`) and `variants_public_read` policies from Migration `05`, and restore `GRANT SELECT ON public.products, public.product_variants TO anon, authenticated;` and `GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.product_variants TO authenticated;` (safe once `source_price` column is dropped in step 5).
4. Restore Migration `16`'s `admin_preorder_sync_product_dates` and Migration `07`'s `admin_preorder_reset_batch_booked` (removing `AND owner_type = 'admin'` before dropping `owner_type`).
5. Remove or archive any `owner_type = 'source'` rows in `public.products` (after confirming zero `order_items` depend on them), then drop additive columns on `public.products` (`owner_type`, `source_id`, `approval_status`, `source_price`, `production_address`, `production_address_bn`, `quality_notes`, `quality_notes_bn`, `availability_type`, `available_from_date`, `product_specs`, `admin_review_note`, `submitted_at`, `approved_at`, `approved_by`), `public.product_variants` (`source_price`), and `public.categories` (`source_submissions_enabled`, `complaint_window_hours`).
6. Drop `public.public_source_profiles` view, `public.notifications`, `public.status_transition_log`, `public.sources`, and `public.marketplace_settings`.
7. Drop Storage RLS policies for `source-kyc-private` (only delete the bucket after explicitly emptying/archiving its contents).
8. Reload PostgREST schema (`NOTIFY pgrst, 'reload schema';`).

**Post-Rollback Verification:**
- Verify live storefront loads `products`, `categories`, `site_settings`, `hero_slides`, `section_slides`, and `preorder_settings` with zero PostgREST errors.
- Re-run `supabase/verify/post_migration_checks.sql` and `npm test` (`100%` pass).

---

## 5. Rollback of Migration `17g` (New Year Launch Hardening — Contact Spam Lock & Catalog Hygiene)

**Notes:**
- Do **NOT** re-enable direct `anon` `INSERT` on `public.contact_messages` unless rolling back `POST /api/contact/submit` as well; keeping public contact inserts behind Turnstile + edge rate-limiting prevents database spam.
- If rolling back `POST /api/contact/submit`, restore `GRANT INSERT (id, name, phone, email, subject, message) ON public.contact_messages TO anon, authenticated;` and recreate `contact_public_insert` from Migration `17a`, then run `NOTIFY pgrst, 'reload schema';`.
