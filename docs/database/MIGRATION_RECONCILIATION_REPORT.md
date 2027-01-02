# HoneyBee Learning Store — Supabase Migration History Reconciliation Report

**Audit Date:** 2027-01-02  
**Target Project:** `honeybee-learning-store` (`ahoxenaspjpnddpnctss` — **PRODUCTION**)  
**Supabase CLI Detected:** `3.8.0`  
**Mode:** Strictly **read-only** forensic audit (no migration repairs, no pending migrations run, no schema or data modifications)

> **Safety Notice:** Zero credentials, API keys, passwords, or customer PII appear in this document.

---

## 1. Executive Summary

| Metric | Count |
|---|---:|
| Local migration files in `supabase/migrations/` | **54** (`20261221000001` → `20270102000002`) |
| Production records in `supabase_migrations.schema_migrations` | **24** (`20261221000001` → `20261225000012`) |
| Remote-only versions (not present locally) | **0** |
| Local-only / unrecorded migrations | **30** (`20261226000001` → `20270102000002`) |
| Unrecorded migrations **already live in production** (incl. cumulative function replacements) | **30 / 30** (22 directly verified + 8 intermediate function redefinitions superseded by later applied versions whose cumulative logic is live) |
| Unrecorded migrations **NOT applied** | **0** |
| Unrecorded migrations **partially applied** | **0** |
| Unrecorded migrations containing `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` | **0** |
| Untracked local files already applied live | **2** (`20270102000001`, `20270102000002` — untracked in `git status`) |

### Root Cause of Drift
1. Migrations **1–24** (`20261221000001`–`20261225000012`) are recorded in `supabase_migrations.schema_migrations` (note migrations 3–7 have `stmts=0`, showing a prior `migration repair --status applied` run was used earlier).
2. Migrations **25–54** (`20261226000001`–`20270102000002`) were executed directly against production (e.g., Supabase SQL Editor / `db query` / Management API) **without** writing records to `supabase_migrations.schema_migrations`.

---

## 2. Production Migration History (24 Recorded Rows)

| # | Version | Name | Recorded Statements | Status vs Local |
|---:|---|---|---:|---|
| 1 | `20261221000001` | `initial_v2_schema` | 133 | Matches local file |
| 2 | `20261221000002` | `seed_catalog` | 3 | Matches local file |
| 3 | `20261221000003` | `modular_admin_schema` | 0 *(repaired previously)* | Matches local file |
| 4 | `20261221000004` | `new_order_system` | 0 *(repaired previously; contains `DROP TABLE ... CASCADE`)* | Matches local file |
| 5 | `20261221000005` | `legacy_items_in_orders` | 0 *(repaired previously)* | Matches local file |
| 6 | `20261222000001` | `material_and_cart_orders` | 0 *(repaired previously)* | Matches local file |
| 7 | `20261222000002` | `coupons_and_points_checkout` | 0 *(repaired previously)* | Matches local file |
| 8 | `20261223000001` | `dynamic_catalog_and_storage` | 116 *(contains `DROP TABLE ... CASCADE`)* | Matches local file |
| 9 | `20261223000002` | `seed_dynamic_catalog` | 12 | Matches local file |
| 10 | `20261224000001` | `telegram_monitoring_and_activity` | 48 | Matches local file |
| 11 | `20261224000002` | `update_theme_ai_covers` | 4 | Matches local file |
| 12 | `20261224000003` | `activity_digest_daily_9pm_ist` | 1 | Matches local file |
| 13 | `20261225000001` | `update_support_email` | 2 | Matches local file |
| 14 | `20261225000002` | `order_tracking_rls_and_status_email` | 13 | Matches local file |
| 15 | `20261225000003` | `admin_finance_and_expenses` | 14 | Matches local file |
| 16 | `20261225000004` | `update_hulk_ai_cover` | 2 | Matches local file |
| 17 | `20261225000005` | `phase1_security_and_integrity` | 21 | Matches local file |
| 18 | `20261225000006` | `phase2_inventory_archive_and_stock` | 17 | Matches local file |
| 19 | `20261225000007` | `phase3_orders_and_production` | 25 | Matches local file |
| 20 | `20261225000008` | `phase4_crm_and_enquiries` | 25 | Matches local file |
| 21 | `20261225000009` | `phase5_analytics_bi` | 5 | Matches local file |
| 22 | `20261225000010` | `phase6_finance_receipts` | 12 | Matches local file |
| 23 | `20261225000011` | `phase7_marketing_and_abandoned_carts` | 40 | Matches local file |
| 24 | `20261225000012` | `phase8_procurement` | 21 | Matches local file |

> **Critical Safety Warning (Recorded Migrations):** Migrations `20261221000004` (`DROP TABLE` on `orders`, `order_items`, `order_status_history`, `crm_enquiries`, `crm_enquiry_followups`) and `20261223000001` (`DROP TABLE` on `product_variants`, `themes`, `legacy_catalog_items`) are **already recorded** and therefore safely skipped by `supabase db push`. **NEVER** run `supabase db reset` or delete rows `1–24` from `schema_migrations`.

---

## 3. Forensic Verification of All 30 Unrecorded Migrations

Legend:
- **APPLIED — UNRECORDED**: Every object, constraint, policy, privilege, and/or data change from the file is directly verified present in production.
- **SUPERSEDED BY LATER APPLIED**: Intermediate `CREATE OR REPLACE FUNCTION` / `DROP FUNCTION` version whose function exists live in a newer version that preserves its cumulative behavior. (Note: exact intermediate execution timestamp cannot be proven from current `pg_proc` alone, only that the latest live definition supersedes it.)

| # | Version & File | Key SQL Operations | Live Production Verification Evidence | Classification | Re-Run Risk |
|---:|---|---|---|---|---|
| 25 | `20261226000001_divine_combo_pricing_rules.sql` | CREATE `bundle_pricing_rules`, `compute_bundle_discount`; ALTER `orders` (`combo_discount`, `combo_summary`); seed 10 rules; trigger & policies | Table exists (`10` divine rules), both `orders` cols exist, trigger `trg_bundle_pricing_rules_updated_at` & policy `Public read active bundle_pricing_rules` exist, `compute_bundle_discount` live | **APPLIED — UNRECORDED** | Low (mostly idempotent; overwrites `compute_bundle_discount` w/ older version!) |
| 26 | `20261229000001_profile_mobile_monthly_limit.sql` | CREATE `customer_profiles`; `get_my_profile`, `update_my_profile_mobile`; RLS policies | Table exists (`2` rows), both RPCs exist, policy `Users read own customer profile` exists | **APPLIED — UNRECORDED** | Medium (reverts `get_my_profile` return signature!) |
| 27 | `20261229000002_fix_order_items_item_kind_charts.sql` | DROP/ADD `order_items_item_kind_check` regex | Live constraint is `CHECK ((item_kind ~ '^[a-z0-9][a-z0-9_-]{0,63}$'::text))` | **APPLIED — UNRECORDED** | Low |
| 28 | `20261229000003_revoke_lookup_bee_points.sql` | `REVOKE` `lookup_bee_points` from `PUBLIC, anon, authenticated` | Live `anon_exec = false`, `auth_exec = false`, `service_exec = true` | **APPLIED — UNRECORDED** | Low |
| 29 | `20261229000004_fix_admin_update_order_integrity.sql` | `CREATE OR REPLACE admin_update_order` | Live `admin_update_order` includes coupon reversal & `stock_deducted` restore logic (later updated by `20270101000006`) | **SUPERSEDED BY LATER APPLIED** (`20270101000006`) | Medium (reverts `admin_update_order` if run alone!) |
| 30 | `20261229000005_fix_create_store_order_stock_and_coupon.sql` | `CREATE OR REPLACE create_store_order` | Live `create_store_order` includes `product_variations` stock & `coupon_usages` locking (later updated by `0010`, `0016`, `20270101000002`, `20270102000002`) | **SUPERSEDED BY LATER APPLIED** (`20270102000002`) | **High** (removes later coupon/rate-limit security fixes!) |
| 31 | `20261229000006_fix_dashboard_metrics_statuses.sql` | `CREATE OR REPLACE get_v2_dashboard_summary`, `get_daily_business_metrics` | Both RPCs live verbatim: `get_v2_dashboard_summary` counts `order_received`/`payment_confirmed`..`delivered`; both exclude `('cancelled','refunded')` | **APPLIED — UNRECORDED** | Low |
| 32 | `20261229000007_fix_admin_customer_profile_sync.sql` | CREATE `admin_list_customer_profiles`, `admin_update_customer_profile` | Both RPCs live (`auth_exec=true`, `anon_exec=false`); extended later by `0013`, `0015`, `0016` | **SUPERSEDED BY LATER APPLIED** (`20261229000016`) | Medium (signature conflict w/ newer overload!) |
| 33 | `20261229000008_fix_bi_analytics_rpc.sql` | `CREATE OR REPLACE get_v2_bi_analytics` | Live `get_v2_bi_analytics` (`anon_exec=false`) excludes `cancelled` & `refunded` | **APPLIED — UNRECORDED** | Low |
| 34 | `20261229000009_fix_p2_points_coupons_combos.sql` | `CREATE OR REPLACE record_bee_points_transaction`, `validate_coupon`, `compute_bundle_discount` | All 3 exist; `validate_coupon` later wrapped by `20270102000001`, `compute_bundle_discount` replaced by `20270101000001` | **SUPERSEDED BY LATER APPLIED** (`20270101000001`, `20270102000001`) | **High** (removes rate limit on `validate_coupon` & BUG-001 combo fix!) |
| 35 | `20261229000010_fix_coupon_scope_create_store_order.sql` | `CREATE OR REPLACE create_store_order` (coupon scope) | Live `create_store_order` checks `category_slug` & `product_id` scope | **SUPERSEDED BY LATER APPLIED** (`20270102000002`) | **High** (removes later Tier-1 & rate-limit fixes!) |
| 36 | `20261229000011_fix_p2_wave_b_security_and_cleanup.sql` | `DROP FUNCTION get_v2_admin_overview`; tighten `customer_reviews` INSERT & catalog `is_archived` RLS; scope `customer_profiles` `TO authenticated`; update `is_storage_path_referenced` | All 5 forensic assertions **PASS**: `get_v2_admin_overview` absent; `_thumb` + `order_items` checked; `moderated_by IS NULL` policy live; `is_archived = false` live; `TO authenticated` live | **APPLIED — UNRECORDED** | Low (`DROP FUNCTION` is `IF EXISTS`) |
| 37 | `20261229000012_p3_p4_hardening_and_drift.sql` | Auth guard in `record_analytics_event`; reject delta 0 in `admin_record_material_movement`; pin `search_path` on `set_updated_at`; update `loyalty_rules.redemption_channel` & `activity` `sort_order=11` | All 4 assertions **PASS** (`Authentication required for` live; `Adjustment quantity cannot be 0` live; `search_path=public` live; `redemption_channel='Cart Checkout'` & `activity sort_order=11` live) | **APPLIED — UNRECORDED** | Low |
| 38 | `20261229000013_fix_profile_sync_name_email.sql` | `DROP FUNCTION` old `get_my_profile` & `admin_update_customer_profile(3 args)`; ALTER `customer_profiles` (`full_name`, `email`); recreate RPCs | `customer_profiles.full_name` & `email` exist; `admin_list_customer_profiles` returns `full_name` | **SUPERSEDED BY LATER APPLIED** (`20261229000015`, `0016`) | **High** (`DROP FUNCTION` breaks newer signature!) |
| 39 | `20261229000014_product_recommendations_rpc.sql` | CREATE `get_recommended_products` | Live (`anon_exec=true`, `auth_exec=true`) | **APPLIED — UNRECORDED** | Low |
| 40 | `20261229000015_bill_of_supply_address_and_manual_orders.sql` | `DROP FUNCTION` profile RPCs; ALTER `customer_profiles.address` & `orders` (`billing_address`, `packing_amount`, `manual_discount`, `payment_method`, `order_source`); CREATE `update_my_profile_address`, `admin_create_manual_order` | **All 8 assertions PASS** (`address`, all 5 `orders` cols, both RPCs exist) | **APPLIED — UNRECORDED** *(RPCs later updated by `0016`, `20270101000008`)* | **High** (drops/reverts `admin_create_manual_order` stock deduction!) |
| 41 | `20261229000016_fix_create_store_order_coupons_and_crm_clear.sql` | `DROP FUNCTION admin_list_customer_profiles()`; update `admin_update_customer_profile` (`p_address`, `p_full_name`) & `create_store_order` (`coupon_warning`) | Live `admin_update_customer_profile` has `p_address` & `p_full_name`; live `create_store_order` has `coupon_warning` | **SUPERSEDED BY LATER APPLIED** (`20270102000002` for `create_store_order`; `admin_update_customer_profile` **APPLIED**) | **High** (reverts `create_store_order`!) |
| 42 | `20270101000001_fix_bug001_compute_bundle_discount.sql` | `CREATE OR REPLACE compute_bundle_discount` | Live function checks `edition_type` & `combo_price` | **APPLIED — UNRECORDED** | Low |
| 43 | `20270101000002_fix_create_store_order_tier1.sql` | `CREATE OR REPLACE create_store_order` (`min_order_qty`, combo, stock) | Live `create_store_order` checks `min_order_qty` & `compute_bundle_discount` | **SUPERSEDED BY LATER APPLIED** (`20270102000002`) | **High** (removes rate limit!) |
| 44 | `20270101000003_fix_bug005_email_verified.sql` | CREATE `is_auth_email_verified()`; update customer RLS policies on `orders`, `order_items`, `notification_logs` | Function exists; `order_items` & `notification_logs` policies use `is_auth_email_verified()` | **APPLIED — UNRECORDED** *(note `orders` policy later dropped by `20270101000005`)* | Medium (re-creates `Customer reads own orders` policy!) |
| 45 | `20270101000004_fix_bug013_orders_user_id.sql` | ALTER `orders.user_id`; CREATE `idx_orders_user_id`, `set_order_user_id()`, trigger `trg_orders_set_user_id` | All 4 exist; `0` orders have `user_id IS NULL` | **APPLIED — UNRECORDED** | Low |
| 46 | `20270101000005_fix_bug020_orders_column_rpc.sql` | DROP policy `Customer reads own orders` on `orders`; CREATE `get_my_orders()` | Policy confirmed dropped; `get_my_orders()` exists (`anon_exec=false`, `auth_exec=true`) & uses `user_id` | **APPLIED — UNRECORDED** | Low |
| 47 | `20270101000006_fix_bug021_admin_update_order.sql` | `CREATE OR REPLACE admin_update_order` | Live function handles `refunded`, `points_redeemed`, `bee_points_awarded` | **APPLIED — UNRECORDED** | Low |
| 48 | `20270101000007_fix_bug024_analytics_cart_hardening.sql` | CREATE `trg_fn_orders_emit_analytics` & `trg_orders_emit_analytics`; harden `record_analytics_event` & `upsert_abandoned_cart` | Trigger & function live; hardened RPCs live | **APPLIED — UNRECORDED** | Low |
| 49 | `20270101000008_fix_bug026_manual_order_stock.sql` | `CREATE OR REPLACE admin_create_manual_order` (stock deduction + `inventory_adjustments`) | Live function checks `stock_qty`, `stock_deducted`, inserts `inventory_adjustments` | **APPLIED — UNRECORDED** | Low |
| 50 | `20270101000009_fix_bug058_db_hygiene.sql` | 11 `CREATE INDEX IF NOT EXISTS`; `ESCAPE` wildcards in `is_storage_path_referenced()`; min-1-owner guard in `admin_manage_allowlist()` | **All 13 assertions PASS** (all 11 indexes exist, `ESCAPE` live, `last active store owner` guard live). *(`DELETE FROM admin_allowlist` is inside RPC `'remove'` branch only.)* | **APPLIED — UNRECORDED** | Low |
| 51 | `20270101000010_catalog_seed_baseline.sql` | Idempotent `INSERT ... ON CONFLICT DO NOTHING` snapshot (18 `charts`, 14 `divine_stories`, 4 Murugan specials) | All `18` charts, `18` active divine stories, and all `4` Murugan specials exist | **APPLIED — UNRECORDED** | Low (`ON CONFLICT DO NOTHING`) |
| 52 | `20270101000011_sync_local_webp_paths.sql` | `UPDATE` local `.png`/`.jpg` paths → `.webp` (excludes `logo.png` & Supabase URLs) | `0` non-WebP local paths remain in `products`, `product_images`, or `site_content` | **APPLIED — UNRECORDED** | Low (no-op when 0 match) |
| 53 | `20270102000001_rate_limiting_and_data_cleanup.sql` *(untracked in git!)* | CREATE `api_rate_limits`, `get_client_ip()`, `check_rate_limit()`; rate-limit `validate_coupon` & `submit_website_enquiry`; deactivate 6 legacy categories; strip `formsubmit.co` from `store_profile` | **All 8 assertions PASS** (`api_rate_limits` exists with `2` rows; both RPCs call `check_rate_limit`; 6 legacy cats inactive; `formsubmit` removed). *(`DELETE FROM api_rate_limits` is inside `check_rate_limit` cleanup branch only.)* | **APPLIED — UNRECORDED** | Low |
| 54 | `20270102000002_rate_limit_create_store_order.sql` *(untracked in git!)* | `CREATE OR REPLACE create_store_order` (rate limit + non-oracle coupon warning) | Both assertions **PASS** (`check_rate_limit` & `'is not eligible for this order'` present live) | **APPLIED — UNRECORDED** | Low |

**32 / 32 automated forensic assertions passed.**

---

## 4. Destructive Operations & Re-Execution Risk Summary

### Within the 30 Unrecorded Migrations
- **`DROP TABLE`:** None (0).
- **`DROP COLUMN`:** None (0).
- **`TRUNCATE`:** None (0).
- **Top-level `DELETE`:** None (0). (Two `DELETE` statements exist **only inside PL/pgSQL functions**: `admin_manage_allowlist` `'remove'` action and `check_rate_limit` expired-window pruning.)
- **`DROP FUNCTION IF EXISTS`:** 4 migrations (`20261229000011`, `0013`, `0015`, `0016`) — safe when applied in order historically, **unsafe to re-run out of order** because of return-signature changes.
- **`DROP POLICY IF EXISTS`:** 4 migrations (`20261226000001`, `20261229000001`, `0011`, `20270101000003`, `0005`) — **unsafe to re-run `20270101000003` alone** because it re-creates the `Customer reads own orders` policy intentionally dropped by `20270101000005`.
- **`CREATE OR REPLACE FUNCTION` regression risk:** Running `supabase db push` *without* repairing history would replay older versions of `create_store_order`, `admin_update_order`, `validate_coupon`, `compute_bundle_discount`, and `admin_create_manual_order` in sequence; if any single migration failed mid-stream, production could be left with **downgraded security, missing rate limits, or broken RPC signatures**.

---

## 5. Dependency Chain (Key Ordering Groups)

```text
20261226000001 (bundle_pricing_rules)
  └─► 20261229000009 (compute_bundle_discount DP)
        └─► 20270101000001 (BUG-001 fix)
              └─► 20270101000002 (create_store_order Tier-1)
                    └─► 20270102000002 (rate-limited create_store_order)

20261229000001 (customer_profiles)
  └─► 20261229000007 (admin profile RPCs)
        └─► 20261229000013 (full_name, email; DROP/recreate)
              └─► 20261229000015 (address, orders billing/manual cols; DROP/recreate)
                    └─► 20261229000016 (CRM clear + coupon_warning)
                          └─► 20270101000008 (manual order stock deduction)

20270101000003 (is_auth_email_verified + orders/order_items/notif RLS)
  └─► 20270101000004 (orders.user_id + trigger)
        └─► 20270101000005 (DROP orders SELECT policy + get_my_orders RPC)

20270102000001 (api_rate_limits + check_rate_limit + validate_coupon/enquiry)
  └─► 20270102000002 (create_store_order rate limit)
```

---

## 6. Recommended Reconciliation Plan & Exact Commands

**DO NOT run `supabase db push` before repairing history.**  
**DO NOT execute any of the commands below until you explicitly approve.**

### Step 1 — Pre-Repair Backup (Safety First)
Save a schema-only snapshot (and optionally a data backup via Supabase Dashboard or `pg_dump`):
```bash
cd /home/bpsurya96/projects/honeybee_learning_store
npx supabase db dump --remote --schema public -f /tmp/hbl_prod_schema_before_repair.sql
```
*(Keep any data dump strictly outside git and delete/secure it appropriately.)*

### Step 2 — Commit or Stage the Two Already-Live Local Migrations First
Notice `20270102000001_rate_limiting_and_data_cleanup.sql` and `20270102000002_rate_limit_create_store_order.sql` are **untracked** in git right now even though both are live in production. Commit them (after reviewing your pending QA_Audit_V3 diff) so future checkouts match `schema_migrations`.

### Step 3 — Mark All 30 Unrecorded Migrations as `applied` (Metadata-Only!)
`supabase migration repair --remote --status applied` **only inserts rows into `supabase_migrations.schema_migrations`** — it does **NOT** execute any SQL from those files and does **NOT** touch any table, function, or data row.

```bash
cd /home/bpsurya96/projects/honeybee_learning_store
npx supabase migration repair --remote --status applied \
  20261226000001 \
  20261229000001 \
  20261229000002 \
  20261229000003 \
  20261229000004 \
  20261229000005 \
  20261229000006 \
  20261229000007 \
  20261229000008 \
  20261229000009 \
  20261229000010 \
  20261229000011 \
  20261229000012 \
  20261229000013 \
  20261229000014 \
  20261229000015 \
  20261229000016 \
  20270101000001 \
  20270101000002 \
  20270101000003 \
  20270101000004 \
  20270101000005 \
  20270101000006 \
  20270101000007 \
  20270101000008 \
  20270101000009 \
  20270101000010 \
  20270101000011 \
  20270102000001 \
  20270102000002
```

*(Note: `--linked` is deprecated in Supabase CLI v3.8.0; `--remote` is the current flag.)*

### Step 4 — Verify Full Sync (Read-Only)
```bash
npx supabase migration list --remote
```
Expected result: **54 Local | 54 Remote** with zero blank entries on either side.

---

## 7. Rollback Considerations

Because `migration repair` modifies **only** `supabase_migrations.schema_migrations` (no DDL/DML on application tables):
- Rollback is instantaneous and lossless — mark the exact same 30 versions back to `reverted`:
  ```bash
  npx supabase migration repair --remote --status reverted \
    20261226000001 20261229000001 20261229000002 20261229000003 \
    20261229000004 20261229000005 20261229000006 20261229000007 \
    20261229000008 20261229000009 20261229000010 20261229000011 \
    20261229000012 20261229000013 20261229000014 20261229000015 \
    20261229000016 20270101000001 20270101000002 20270101000003 \
    20270101000004 20270101000005 20270101000006 20270101000007 \
    20270101000008 20270101000009 20270101000010 20270101000011 \
    20270102000001 20270102000002
  ```
- **Do NOT** mark migrations `20261221000001`–`20261225000012` as `reverted`.

---

## 8. Post-Reconciliation Next Step (Separate Approval)

Only after `migration list --remote` shows 54/54 synced:
1. Create a **fresh schema migration** (`20270102000003_...`) for the approved hardening/cleanup items from [DATABASE_CLEANUP_PLAN.md](file:///home/bpsurya96/projects/honeybee_learning_store/docs/database/DATABASE_CLEANUP_PLAN.md) (revoke `EXECUTE` on trigger functions, validate 3 `NOT VALID` CHECK constraints, drop 3 unused RPCs, fix 14 duplicate permissive policies + 4 `auth_rls_initplan` warnings, remove 6 inactive zero-product categories, and optionally drop the 3 empty legacy `order_items` columns).
2. Test in a non-production environment first, then apply cleanly via `supabase db push --remote`.
