# HoneyBee Learning Store — Phase 3 Stage 5
# Anonymous Privilege Remediation Assessment & Migration Audit

> **Status:** **ASSESSMENT & PROPOSAL ONLY — ZERO DATABASE OR PRODUCTION CHANGES MADE**  
> **Repository:** `bpsurya96/honeybee-learning-store` · **Branch:** `main`  
> **Commit Inspected:** `b707adf2621a3e3e73a0dbb15b6ac9961c4b1c4e` (`main...origin/main`, clean tree prior to Stage 5 files)  
> **Target Supabase Project:** `ahoxenaspjpnddpnctss`  
> **Proposed SQL (Documentation Only — Do NOT Execute):** [PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql](./PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql)

---

## 1. Repository Synchronization Status

- **Local path:** `/home/bpsurya96/projects/honeybee_learning_store`
- **Remote URL:** `git@github.com:bpsurya96/honeybee-learning-store.git`
- **Branch:** `main` (tracking `origin/main`)
- **Pre-stage HEAD:** `b707adf2621a3e3e73a0dbb15b6ac9961c4b1c4e`
- **Remote `origin/main`:** `b707adf2621a3e3e73a0dbb15b6ac9961c4b1c4e`
- **`git pull --ff-only origin main`:** `Already up to date.` (clean working tree before creating Stage 5 docs/tests)
- **Previous commit `b707adf` contents:** `PHASE_3_GATE_A2_SQL_EXECUTION_CHECKLIST.md` (`+1/-1`) and `e2e/regression/local-image-health.spec.ts` (`+190`).

---

## 2. Scope & Authorization Boundaries

- **Authorized:** Repository inspection, static migration/code analysis, remediation SQL proposal (documentation only), local-only static SQL security test, and this assessment report.
- **NOT authorized / NOT executed:** Gate A2 Phase A/B, Gate B, Gate C1, Gate C2, any live Supabase REST/RPC/SQL/Edge Function/Storage call, any DDL/DML/`GRANT`/`REVOKE`, env/config changes, deployment, or comparison with `https://honeybeelearning.co.in/`.

---

## 3. Summary of Supplied Live Read-Only Evidence (Baseline)

| Check | Supplied Live Finding (Verified by Owner) |
|---|---|
| **RLS-1** | RLS enabled on every audited table; `FORCE ROW LEVEL SECURITY` is `false` on all; `api_rate_limits` and `order_daily_counters` have `0` policies. |
| **RLS-2 & RLS-3** | All 7 privileges (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`) granted to `anon` on **17 tables**: `admin_allowlist`, `analytics_events`, `analytics_sessions`, `bee_points_customers`, `bee_points_transactions`, `coupons`, `customer_profiles`, `customer_reviews`, `daily_summary_runs`, `inventory_adjustments`, `notification_logs`, `order_daily_counters`, `order_items`, `order_status_history`, `orders`, `store_settings`, `telegram_notifications`. `api_rate_limits` has no effective `anon` or `authenticated` privileges. *(Note: `has_table_privilege()` reports PostgreSQL table privileges, **not** whether RLS allows reading/modifying rows.)* |
| **RLS-4** | Intentional public policies confirmed: `SELECT` on active non-archived `products`, active `product_variations`, active `bundle_pricing_rules`, `store_settings` (`is_public = true`); `INSERT` on `customer_reviews` (`status = 'pending'`). Customer-scoped policies protect own orders/items/profile/notifications. |
| **RLS-5** | Two zero-policy tables: `api_rate_limits` (intentional default-deny, `service_role` only) and `order_daily_counters` (accessed only via `SECURITY DEFINER` `next_hb_order_number()` — intentional default-deny). |
| **RLS-6** | All 9 inspected `SECURITY DEFINER` functions have `search_path=public` and `anon_can_execute = false` live (including `admin_manage_allowlist`, `admin_adjust_product_stock`, `admin_record_material_movement`, `admin_update_order`, `admin_update_production`, `record_bee_points_transaction`, `lookup_bee_points`). |
| **Image Audit** | `115` total `product_images` records: `95` Supabase public Storage URLs with populated `storage_path`, `20` relative `.webp` paths with empty `storage_path`, `0` external HTTPS URLs, `0` null/empty URLs. *(Resolves Finding A — valid local `.webp` assets per `20270101000011_sync_local_webp_paths.sql` and `js/catalog-api.js:61`.)* |

---

## 4. Migration Grant Inventory & Root Cause (Verified Findings)

### 4.1 Verified Root Cause
- **Zero** migrations in `supabase/migrations/` and **zero** files in `supabase/sql/` explicitly grant `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, or `TRIGGER` to `anon` or `PUBLIC` on any of the 17 tables.
- **Zero** `ALTER DEFAULT PRIVILEGES` statements exist anywhere in the repository.
- **Exact 14-for-14 correlation:** Every single one of the **14 tables that returned HTTP `401` in Gate A1** explicitly ran `REVOKE ALL ON public.<table> FROM PUBLIC, anon;` in its migration:
  - `20261225000003_admin_finance_and_expenses.sql:28,70` (`order_expenses`, `operating_expenses`)
  - `20261225000005_phase1_security_and_integrity.sql:76` (`coupon_usages`)
  - `20261225000007_phase3_orders_and_production.sql:74` (`production_history`)
  - `20261225000008_phase4_crm_and_enquiries.sql:52,79` (`customer_enquiries`, `enquiry_followups`)
  - `20261225000011_phase7_marketing_and_abandoned_carts.sql:44,67,102,188,221` (`marketing_campaigns`, `referral_codes`, `abandoned_carts`, `automation_rules`, `automation_logs`)
  - `20261225000012_phase8_procurement.sql:41,66` (`raw_materials`, `raw_material_movements`)
  - `20270102000001_rate_limiting_and_data_cleanup.sql:34` (`api_rate_limits` — also revoked `authenticated`)
- **Inference (requires live `pg_default_acl` confirmation):** The 17 tables carrying all 7 `anon` privileges omitted `REVOKE ALL` and therefore inherited **Supabase's platform-default privileges** (`GRANT ALL ON TABLES TO anon, authenticated, service_role` in schema `public`).

### 4.2 Explicit Table-Level `GRANT` to `anon` in Migrations
Only **one** migration contains an explicit table-level `GRANT` to `anon`:
- `supabase/migrations/20261226000001_divine_combo_pricing_rules.sql:63` — `GRANT SELECT ON public.bundle_pricing_rules TO anon, authenticated;` *(Note: omitted preceding `REVOKE ALL`, so live `bundle_pricing_rules` likely also retains excess inherited privileges — marked `INVESTIGATION_REQUIRED`.)*

### 4.3 Explicit Function `EXECUTE` Grants to `anon` (Storefront RPCs)
Verified intentional public RPC grants (`GRANT EXECUTE ... TO anon, authenticated, service_role`):
- `create_store_order` (`20270102000002:683`), `validate_coupon` (`20270102000001:185`), `submit_website_enquiry` (`20270102000001:244`), `compute_bundle_discount` (`20270101000001:171`), `update_analytics_heartbeat` (`20270101000007:406`), `upsert_abandoned_cart` (`20270101000007:407`), `get_approved_reviews` (`20261221000003:579`), `get_recommended_products` (`20261229000014:142`).
- **Flagged for review (`INVESTIGATION_REQUIRED`):** `get_bee_points_leaderboard()` (`20261221000001_initial_v2_schema.sql:133,271`) is granted `EXECUTE TO anon` with **zero** references in `js/`, `src/`, or `supabase/functions/`.
- **Confirmed revoked:** `lookup_bee_points(TEXT)` (`20261229000003_revoke_lookup_bee_points.sql:21` revokes from `PUBLIC, anon, authenticated`; confirmed `anon_can_execute = false` live).

### 4.4 Separate Assessment of `TRUNCATE`, `TRIGGER`, and `REFERENCES`
- **Zero** verified application or PostgREST requirements exist for `TRUNCATE`, `TRIGGER`, or `REFERENCES` on **any** table for the `anon` role.
- **High-impact note:** `TRUNCATE` **bypasses PostgreSQL Row Level Security completely**! Although PostgREST does not expose `TRUNCATE`, DDL triggers, or foreign-key creation over HTTP, leaving those grants on `anon` violates defense-in-depth and least privilege.

---

## 5. Table-by-Table Privilege Classification Matrix

*(Note: `ALL 7` = `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER`. Authenticated grants shown per repository migrations / expected baseline; verify exact `authenticated` grants on the 17 tables against saved `RLS-2`/`RLS-3` outputs.)*

| Table | Data Sensitivity | RLS Enabled | Anonymous Grants (Live Baseline) | Authenticated Grants | Anonymous Policies | Application Dependency (Verified) | Required Public Access | Proposed Anon Privileges | Risk | Evidence | Decision |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `admin_allowlist` | Administrative | Yes | `ALL 7` | `SELECT` (own/admin dir) | None | `js/admin/core.js:404`, `settings.js:233` (`authenticated`); Edge Fns (`service_role`) | None | None | **Critical** | `20261221000001:34`, `20261221000003:67` | **Reduce** |
| `orders` | Customer / Operational | Yes | `ALL 7` | Own `SELECT`; admin `ALL` | None | `js/admin/*` (`authenticated`); checkout uses `create_store_order` RPC; Edge Fns (`service_role`) | None | None | **Critical** | `20261221000004:177-179` | **Reduce** |
| `order_items` | Customer / Operational | Yes | `ALL 7` | Own `SELECT`; admin `ALL` | None | `order-notifications/index.ts:624` (`service_role`); customer reads via `get_my_orders` | None | None | **High** | `20261221000004:204-206` | **Reduce** |
| `order_status_history` | Customer / Operational | Yes | `ALL 7` | Own `SELECT`; admin `ALL` | None | `js/admin/orders.js:1101` (`authenticated`); Edge Fn (`service_role`) | None | None | **High** | `20261221000004:223-225` | **Reduce** |
| `order_daily_counters` | Operational (Internal) | Yes | `ALL 7` | Inherited (0 policies) | None (`0` policies) | Zero direct refs; `next_hb_order_number()` (`SECURITY DEFINER`) only | None | None | **High** | `20261221000004:111-116` | **Reduce** (`auth` → **Investigate**) |
| `customer_profiles` | Customer (PII) | Yes | `ALL 7` | Via `get_my_profile` / admin RPCs | None | Zero direct `.from()` refs; `SECURITY DEFINER` RPCs only | None | None | **Critical** | `20261229000001:15` | **Reduce** |
| `bee_points_customers` | Customer (PII/Loyalty) | Yes | `ALL 7` | Admin `ALL` | None | `js/admin/crm.js:236,400,674`, `loyalty.js:45,260` (`authenticated`) | None | None | **Critical** | `20261221000001:99-102` | **Reduce** |
| `bee_points_transactions` | Customer (Loyalty Ledger) | Yes | `ALL 7` | Admin `ALL` | None | `js/admin/loyalty.js:46` (`authenticated`) | None | None | **High** | `20261221000001:124-127` | **Reduce** |
| `coupons` | Operational / Pricing | Yes | `ALL 7` | Admin `ALL` | None | `js/admin/marketing.js:41,190-191` (`authenticated`); storefront uses `validate_coupon` RPC | None | None | **High** | `20261222000002:31-34` | **Reduce** |
| `inventory_adjustments` | Operational (Audit) | Yes | `ALL 7` | Admin `ALL` | None | `js/admin/inventory.js:134` (`authenticated`); stock RPCs | None | None | **High** | `20261221000001:404-407` | **Reduce** |
| `analytics_sessions` | Operational | Yes | `ALL 7` | Admin `SELECT` | None | Zero direct `.from()` refs; `SECURITY DEFINER` RPCs only | None | None | **Medium** | `20261221000001:985-988` | **Reduce** |
| `analytics_events` | Operational | Yes | `ALL 7` | Admin `SELECT` | None | Zero direct `.from()` refs; `SECURITY DEFINER` RPCs only | None | None | **Medium** | `20261221000001:1014-1017` | **Reduce** |
| `notification_logs` | Operational / PII | Yes | `ALL 7` | Admin `ALL` | None | `order-notifications/index.ts:658-845` (`service_role`) | None | None | **High** | `20261221000004:252-254` | **Reduce** |
| `telegram_notifications` | Administrative / Ops | Yes | `ALL 7` | Admin `SELECT`/`UPDATE` | None | `js/admin/settings.js:179` (`authenticated`); Edge Fns (`service_role`) | None | None | **High** | `20261224000001:101-109` | **Reduce** |
| `daily_summary_runs` | Administrative / Ops | Yes | `ALL 7` | Admin `SELECT` | None | `daily-summary/index.ts:111-156` (`service_role`) | None | None | **Medium** | `20261224000001:132-135` | **Reduce** |
| `store_settings` | Public subset + Private cfg | Yes | `ALL 7` | Admin `ALL`; public `SELECT` (`is_public=true`) | `SELECT` where `is_public = true` | `js/product-extras.js:169` (`anon` `SELECT`); admin (`authenticated`); Edge Fns (`service_role`) | `SELECT` only | `SELECT` only | **High** (excess 6 privs) | `20261221000003:602-610` | **Reduce** (keep `SELECT`) |
| `customer_reviews` | Customer (Public Write) | Yes | `ALL 7` | Admin `ALL`; public `INSERT` (`pending`) | `INSERT` where `status = 'pending'` | `src/pages/write-review.astro:633,641` (`anon` `INSERT`); display via `get_approved_reviews()` | `INSERT` only | `INSERT` only | **High** (excess 6 privs) | `20261221000001:1248-1256` | **Reduce** (keep `INSERT`) |
| `api_rate_limits` | Operational (Internal) | Yes | None (`401`) | None | None (`0` policies) | Zero direct refs; `check_rate_limit()` (`service_role` / `SECURITY DEFINER`) | None | None | **Low** | `20270102000001:34-35` | **Keep** |
| `bundle_pricing_rules` | Public (Read) / Admin | Yes | *Verify live* (likely `ALL 7`) | `SELECT`/`INSERT`/`UPDATE`/`DELETE` | `SELECT` active | `js/cart.js:292`, `divine-stories-dynamic.js:280` (`anon` `SELECT`) | `SELECT` only | `SELECT` only (after live check) | **Medium** | `20261226000001:53-64` | **Investigate** |
| `products` / `product_variations` | Public (Read) / Admin | Yes | *Verify live* | Admin `ALL`; public `SELECT` active | `SELECT` active/non-archived | `js/catalog-api.js:137,151`, `[slug].astro:19-20` (`anon` `SELECT`) | `SELECT` only | `SELECT` only (after live check) | **Medium** | `20261223000001:222-335` | **Investigate** |
| 13 other private tables (`coupon_usages`, `production_history`, `customer_enquiries`, `enquiry_followups`, `abandoned_carts`, `marketing_campaigns`, `referral_codes`, `automation_rules`, `automation_logs`, `raw_materials`, `raw_material_movements`, `order_expenses`, `operating_expenses`) | Operational / Customer / Admin | Yes | None (`401`) | `SELECT, INSERT, UPDATE, DELETE` (admin RLS) | None | Admin UI (`authenticated`) / Edge Fns (`service_role`) | None | None | **Low** | Migrations `20261225*` | **Keep** |

---

## 6. Intentional Public-Access Exceptions (Must Preserve)

1. **`store_settings`:** `anon` **`SELECT` only** (`js/product-extras.js:169` reads `loyalty_rules`; RLS restricts to `is_public = true`).
2. **`customer_reviews`:** `anon` **`INSERT` only** (`src/pages/write-review.astro:633,641`; RLS restricts to `status = 'pending'`).
3. **Catalog tables (`products`, `product_categories`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `bundle_pricing_rules`):** `anon` **`SELECT` only**.
4. **Storefront public RPCs:** `create_store_order`, `validate_coupon`, `submit_website_enquiry`, `compute_bundle_discount`, `update_analytics_heartbeat`, `upsert_abandoned_cart`, `get_approved_reviews`, `get_recommended_products`.

---

## 7. Verified Findings vs. Inferences vs. Items Requiring Live Confirmation

- **Verified from repo & supplied evidence:** Exact 14-for-14 match between `REVOKE ALL` migrations and Gate A1 `401` tables; zero explicit `anon` DML/DDL table grants in migrations; exact `.from()` dependencies across `js/`, `src/`, and `supabase/functions/`; Finding A resolved (`95` Supabase URLs + `20` relative `.webp` assets); zero anon `EXECUTE` on the 9 audited `SECURITY DEFINER` functions.
- **Inferences:** The 17 tables inherited all 7 `anon` privileges from Supabase's platform-default `ALTER DEFAULT PRIVILEGES` (not from repo SQL).
- **Requires live confirmation before remediation:**
  1. Live `pg_default_acl` entries for role `postgres` in schema `public`.
  2. Live `anon` privileges on `bundle_pricing_rules` and the 7 catalog tables (`products`, `product_variations`, etc.).
  3. Whether `authenticated` privileges on `order_daily_counters` should also be revoked.
  4. Whether `get_bee_points_leaderboard()` (`20261221000001:271`) is still used externally or can be revoked from `anon`.
  5. Sequence-level privileges (`pg_sequences` / `information_schema.role_usage_grants`) for `anon`.

---

## 8. Deliverables & Static Verification Results

- **Proposed SQL (doc only, NOT executed):** [PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql](file:////wsl.localhost/Ubuntu-24.04/home/bpsurya96/projects/honeybee_learning_store/docs/automation/PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql)
- **Local-only static SQL security test:** [phase3-static-sql-security.test.mjs](file:////wsl.localhost/Ubuntu-24.04/home/bpsurya96/projects/honeybee_learning_store/tests/phase3-static-sql-security.test.mjs) (verifies zero unintended `anon` table DML/DDL grants, intentional public policies, admin-only policies, pinned `search_path`, no `anon` `EXECUTE` on admin RPCs, no `ALTER DEFAULT PRIVILEGES`, no blanket `GRANT`/`REVOKE` in proposal, plus a skipped placeholder test documenting live `pg_default_acl` verification requires separate approval).
- **Assessment Report:** This document ([PHASE_3_STAGE_5_ANON_PRIVILEGE_REMEDIATION_ASSESSMENT.md](file:////wsl.localhost/Ubuntu-24.04/home/bpsurya96/projects/honeybee_learning_store/docs/automation/PHASE_3_STAGE_5_ANON_PRIVILEGE_REMEDIATION_ASSESSMENT.md)).

---

## 9. Recommended Next Stage

1. Owner reviews [PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql](file:////wsl.localhost/Ubuntu-24.04/home/bpsurya96/projects/honeybee_learning_store/docs/automation/PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql) and decides priority order:
   - **Priority 1 (Critical/High):** `admin_allowlist`, `orders`, `order_items`, `order_status_history`, `order_daily_counters`, `customer_profiles`, `bee_points_customers`, `bee_points_transactions`, `coupons`, `inventory_adjustments`, `notification_logs`, `telegram_notifications`, `daily_summary_runs`, `analytics_sessions`, `analytics_events` → revoke `PUBLIC, anon`.
   - **Priority 2 (High — reduce excess 6 privileges):** `store_settings` (keep `SELECT` only) and `customer_reviews` (keep `INSERT` only).
   - **Priority 3 (Investigate):** live read-only check on `pg_default_acl`, `bundle_pricing_rules`, catalog tables, `order_daily_counters` (`authenticated`), and `get_bee_points_leaderboard()`.
2. Only **after** explicit owner approval, test the remediation SQL in a disposable backup/branch environment or controlled change window, verify storefront workflows (`store_settings` loyalty rule display, `write-review` submission, catalog browsing, checkout), and **then** re-evaluate **Gate A2** readiness.
