# HoneyBee Learning Store — Phase 3 Stage 7
# Final Remediation Scope & Change-Window Readiness (READ-ONLY)

> **Status:** **READ-ONLY FINAL SCOPE — NOT APPROVED FOR EXECUTION**  
> **Repository:** `bpsurya96/honeybee-learning-store` · **Branch:** `main`  
> **Commit Inspected:** `f45a9a1936930b1162fea2228b13fba90b623f2d` (`main...origin/main`, clean tree prior to Stage 7 files)  
> **Target Supabase Project:** `ahoxenaspjpnddpnctss`  
> **Companion Deliverables:**  
> - Draft SQL (Review Only — Do NOT Execute): [PHASE_3_STAGE_7_REMEDIATION_SQL_DRAFT.sql](./PHASE_3_STAGE_7_REMEDIATION_SQL_DRAFT.sql)  
> - Rollback Plan: [PHASE_3_STAGE_7_ROLLBACK_PLAN.md](./PHASE_3_STAGE_7_ROLLBACK_PLAN.md)  
> - Static Test: [phase3-stage7-remediation-scope.test.mjs](../../tests/phase3-stage7-remediation-scope.test.mjs)

---

## 1. Reconciliation of Live Stage 6 Evidence (`S6-1`–`S6-6`)

| Metric (`S6-6`) | Live Result | Reconciliation Against Individual Queries & Repo | Status |
|---|---|---|---|
| `1_public_tables_with_excess_anon_write_or_ddl` | **`25`** | Exact match: **`17`** Stage 5 tables (including `customer_reviews`, which still carries excess privileges beyond `INSERT`) + **`8`** Stage 6 catalog tables (`S6-2`) = **`25`**. | **Reconciled** |
| `2_catalog_tables_with_anon_select` | **`8 / 8`** | Matches `S6-2`: all 8 catalog tables exist, RLS enabled, `anon` has `SELECT` (plus excess write/DDL). | **Reconciled** |
| `3_store_settings_anon_select_and_excess` | `select=true, excess_other=true` | Matches Stage 5 `RLS-2`/`RLS-3`. Required: `SELECT` only (`js/product-extras.js:169`; RLS `is_public = true`). | **Reconciled** |
| `4_customer_reviews_anon_insert_and_excess` | `insert=true, excess_other=true` | Matches Stage 5 `RLS-2`/`RLS-3`. Required: `INSERT` only (`src/pages/write-review.astro:633,641`; RLS `status = 'pending'`). | **Reconciled** |
| `5_anon_exec_unexpected_or_review_functions` | **`5`** | Repo scan identifies **4** non-allowlisted functions not explicitly revoked from `anon`: `get_bee_points_leaderboard` (granted to `anon`, zero callers), `record_analytics_event` (active tracker RPC in `js/tracker.js:447,544` — omitted from `S6-6`'s 10-name exclusion list!), `set_order_user_id` (trigger), and `set_updated_at` (trigger). **1 additional live function** could not be identified statically — must be listed via read-only pre-change query (Section 9 of Draft SQL) before any function change. | **Partially Reconciled (1 pending live list)** |
| `6_public_sequences_with_anon_priv` | **`0`** | Matches `S6-5`: zero current public sequences have `anon` privileges. However, `S6-1` confirms default ACLs expose **future** sequences to `anon`. | **Reconciled** |
| `7_order_daily_counters_auth_any_priv` | **`true`** | Matches `S6-3`: `0` policies, RLS enabled, `anon` and `authenticated` both hold all 7 checked privileges; `next_hb_order_number()` is `SECURITY DEFINER` and revoked from `anon, authenticated`. | **Reconciled** |
| `8_default_acl_rows_granting_anon_in_public` | **`24`** | Matches `S6-1`: `postgres` + `supabase_admin` both grant `anon` extensive defaults on future tables (incl. PG17 `MAINTAIN`), future sequences (`USAGE`, `SELECT`, `UPDATE`), and future functions (`EXECUTE`). **Storage schema defaults are separate and OUT OF SCOPE.** | **Reconciled** |

> **PostgreSQL 17 `MAINTAIN` note:** `S6-1` surfaced `MAINTAIN` (introduced in PostgreSQL 17) on future tables alongside the 7 classic privileges checked in `S6-2`/`RLS-3`. `REVOKE ALL ON TABLE ...` removes `MAINTAIN` as well.

---

## 2. Workstream 1 — Existing Public Table Grants (`25` Tables)

| # | Table | Live `anon` Privs | RLS / Policies | Verified App Dependency | Intended `anon` Privs | Proposed Change | Risk | Owner Confirmation |
|---:|---|---|---|---|---|---|---|---|
| 1 | `admin_allowlist` | ALL 7 (+ `MAINTAIN`?) | On; admin read | `js/admin/core.js:404`, `settings.js:233` (`authenticated`); Edge Fns (`service_role`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Critical** | Approve window |
| 2 | `orders` | ALL 7 | On; own `SELECT`, admin `ALL` | `js/admin/*`; checkout uses `create_store_order` RPC | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Critical** | Approve window |
| 3 | `order_items` | ALL 7 | On; own `SELECT`, admin `ALL` | Edge Fn (`service_role`); `get_my_orders` RPC | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 4 | `order_status_history` | ALL 7 | On; own `SELECT`, admin `ALL` | `js/admin/orders.js:1101`; Edge Fn (`service_role`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 5 | `customer_profiles` | ALL 7 | On; RPC-based | Zero direct `.from()` refs; `get_my_profile` / update RPCs | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Critical** | Approve window |
| 6 | `bee_points_customers` | ALL 7 | On; admin `ALL` | `js/admin/crm.js`, `loyalty.js` (`authenticated`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Critical** | Approve window |
| 7 | `bee_points_transactions` | ALL 7 | On; admin `ALL` | `js/admin/loyalty.js:46` (`authenticated`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 8 | `coupons` | ALL 7 | On; admin `ALL` | `js/admin/marketing.js`; storefront uses `validate_coupon` RPC | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 9 | `inventory_adjustments` | ALL 7 | On; admin `ALL` | `js/admin/inventory.js:134`; stock RPCs | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 10 | `analytics_sessions` | ALL 7 | On; admin `SELECT` | `SECURITY DEFINER` RPCs only | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Medium** | Approve window |
| 11 | `analytics_events` | ALL 7 | On; admin `SELECT` | `SECURITY DEFINER` RPCs only | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Medium** | Approve window |
| 12 | `notification_logs` | ALL 7 | On; admin `ALL` | `order-notifications/index.ts` (`service_role`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 13 | `telegram_notifications` | ALL 7 | On; admin `SELECT`/`UPDATE` | `js/admin/settings.js:179`; Edge Fns (`service_role`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **High** | Approve window |
| 14 | `daily_summary_runs` | ALL 7 | On; admin `SELECT` | `daily-summary/index.ts` (`service_role`) | None | `REVOKE ALL ... FROM PUBLIC, anon` | **Medium** | Approve window |
| 15 | `order_daily_counters` | ALL 7 (`anon` + `auth`) | On; **`0` policies** | **See Section 7** (`next_hb_order_number()` only) | None (`anon` & `auth`) | `REVOKE ALL ... FROM PUBLIC, anon, authenticated` | **High** | Approve window |
| 16 | `store_settings` | ALL 7 | On; public `SELECT` (`is_public=true`) | `js/product-extras.js:169` (`anon` `SELECT`) | **`SELECT` only** | Revoke excess 6 (+ `MAINTAIN`); keep `SELECT` | **High** | Approve window |
| 17 | `customer_reviews` | ALL 7 | On; public `INSERT` (`pending`) | `src/pages/write-review.astro:633,641` (`anon` `INSERT`); display via `get_approved_reviews()` | **`INSERT` only** | Revoke excess 6 (+ `MAINTAIN`); keep `INSERT` | **High** | Approve window |
| 18 | `products` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` active | `js/catalog-api.js:137,151`, `[slug].astro:19`; admin writes (`js/admin/inventory.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 19 | `product_categories` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` active | `js/catalog-api.js`; admin writes (`js/admin/content.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 20 | `product_age_groups` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` active | Embedded `js/catalog-api.js`, `[slug].astro:21`; admin writes (`js/admin/inventory.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 21 | `product_variations` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` active | `js/catalog-api.js`, `[slug].astro:20`; admin writes (`js/admin/inventory.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 22 | `product_images` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` | `js/catalog-api.js`, `[slug].astro:22`; admin writes (`js/admin/inventory.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 23 | `product_included_items` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` | Embedded `js/catalog-api.js:138,152`; admin writes (`js/admin/inventory.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 24 | `site_content` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` | Storefront CMS reads; admin writes (`js/admin/content.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |
| 25 | `bundle_pricing_rules` | ALL 7 (`anon`/`auth`/`svc`) | On; public `SELECT` active | `js/cart.js:292`, `js/divine-stories-dynamic.js:280`; admin writes (`js/admin/marketing.js`) | **`SELECT` only** | Revoke excess write/DDL (+ `MAINTAIN`) from `PUBLIC, anon` | **Medium** | Approve window |

*(`authenticated` on the 8 catalog tables: keep `SELECT, INSERT, UPDATE, DELETE` — admin UI depends on them, protected by `is_hbl_admin()` RLS; `TRUNCATE`/`REFERENCES`/`TRIGGER`/`MAINTAIN` are unnecessary for `authenticated` too, left out of this `anon`-focused change window to minimize blast radius.)*

---

## 3. Workstream 2 — Default Privileges for `postgres` (Future Objects Only)

- **Live finding (`S6-1`):** `postgres` owns default ACLs in schema `public` granting `anon`:
  - Future **tables**: `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE`
  - Future **sequences**: `USAGE, SELECT, UPDATE`
  - Future **functions**: `EXECUTE`
- **Important:** Changing default privileges does **NOT** fix any existing table, sequence, or function. It protects **future** migrations created by `postgres`.
- **Recommendation:** Narrow `postgres` defaults in `public` to revoke `anon` defaults on future tables, sequences, and functions (requires updating future migrations creating public catalog tables or public RPCs to include **explicit** `GRANT SELECT` / `GRANT EXECUTE`). **Risk: Medium** (a future migration forgetting an explicit `GRANT` would fail closed rather than leaking access — safer default!).

## 4. Workstream 3 — Default Privileges for `supabase_admin` (Future Objects Only)

- **Live finding (`S6-1`):** `supabase_admin` holds parallel default ACLs in `public` granting `anon` broad defaults on future tables, sequences, and functions.
- **Managed-platform constraint:** On Supabase, the standard SQL Editor role (`postgres`) normally **cannot** execute `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin ...` (raises `permission denied` unless run by `supabase_admin` / Supabase support).
- **Recommendation:** Do **NOT** fail a `postgres` remediation transaction by mixing `supabase_admin` statements into it. Confirm privilege ownership separately and treat `supabase_admin` defaults as a **Supabase support / platform configuration ticket** (or rely on explicit `REVOKE ALL` inside every migration).

---

## 5. Workstream 4 — Existing Function `EXECUTE` Grants

### 5.1 Preserved Public Storefront RPCs (ALL 8 Confirmed — Keep `anon` `EXECUTE`)
| Function | Verified Caller(s) | Migration Grant | Decision |
|---|---|---|---|
| `create_store_order` | `js/cart.js:1337` | `20270102000002:683` | **Keep** |
| `validate_coupon` | `js/cart.js:733,747,783` | `20270102000001:185` | **Keep** |
| `submit_website_enquiry` | `js/product.js:820`, `src/pages/enquiry.astro:510` | `20270102000001:244` | **Keep** |
| `compute_bundle_discount` | Called inside `create_store_order` (`20261229000010:357,366`) | `20270101000001:171` | **Keep** |
| `update_analytics_heartbeat` | `js/tracker.js:573` | `20270101000007:406` | **Keep** |
| `upsert_abandoned_cart` | `js/cart.js:337` | `20270101000007:407` | **Keep** |
| `get_approved_reviews` | `HomeReviews.astro:78`, `reviews.astro:1065` | `20261221000003:579` | **Keep** |
| `get_recommended_products` | `js/product-recommendations.js:112` | `20261229000014:142` | **Keep** |

### 5.2 Other `anon`-Executable Functions (Reconciling `S6-6` Metric 5 = `5`)
| Function | Internal Callers | Decision |
|---|---|---|
| `record_analytics_event` | `js/tracker.js:447,544` (**active storefront RPC**) | **Keep** (add to future allowlist!) |
| `get_bee_points_leaderboard` | Zero internal callers (**external consumers unknown**) | **Section 8 — DO NOT REVOKE YET** |
| `set_order_user_id` | Trigger function | **Hold for owner review** (no HTTP exposure needed) |
| `set_updated_at` | Trigger function | **Hold for owner review** (no HTTP exposure needed) |
| *5th live function (unidentified statically)* | Unknown | **Identify read-only before any change** |

---

## 6. Workstream 5 — Sequence Privileges

- **Existing sequences (`S6-5`):** **`0`** public sequences currently grant `USAGE`, `SELECT`, or `UPDATE` to `anon`. **No immediate remediation needed for existing sequences.**
- **Future sequences (`S6-1`):** Default ACLs grant `USAGE, SELECT, UPDATE` to `anon` on future sequences in `public` — covered solely under **Workstreams 2 & 3** (`ALTER DEFAULT PRIVILEGES ... ON SEQUENCES`).

## 7. Workstream 6 — `order_daily_counters`

- **Verified architecture:** Created in `20261221000004_new_order_system.sql:111-139` with RLS enabled and `0` policies. Accessed **solely** by `next_hb_order_number()` (`SECURITY DEFINER`, `REVOKE ALL FROM PUBLIC, anon, authenticated`), which itself is called **solely** inside `SECURITY DEFINER` RPCs (`create_store_order` and `admin_create_manual_order`).
- **Assessment:** Strictly internal (`service_role` / function-owner only). Neither `anon` nor `authenticated` needs any table privilege — revoking `PUBLIC, anon, authenticated` will **NOT** break order-number generation.
- **Proposed change:** `REVOKE ALL ON TABLE public.order_daily_counters FROM PUBLIC, anon, authenticated;` (matches `api_rate_limits`).

## 8. Workstream 7 — `get_bee_points_leaderboard`

- **Live finding (`S6-4`):** Exists, `SECURITY DEFINER`, `search_path=public`, executable by `anon`/`authenticated`/`service_role`, **no** auth/admin/owner check, returns top 5 `(masked_name, points, total_orders)` from `public.bee_points_customers` (no phone/email).
- **Exposure classification:** **Low-to-Medium (unintended public data disclosure of masked loyalty leaderboard)**. Zero internal callers exist in `js/`, `src/`, or `supabase/functions/`, **but external consumers are unknown**.
- **Safe decision:** **DEFER — excluded from Stage 7 draft SQL execution statements.** Requires explicit owner confirmation on whether any external consumer/bookmark/integration uses this RPC before deciding to keep, restrict to `authenticated`, or revoke from `PUBLIC, anon`.

## 9. Workstream 8 — Storage Schema (SEPARATE ASSESSMENT ONLY — NO REMEDIATION PROPOSAL)

- `S6-1` surfaced broad default ACLs in the `storage` schema.
- **Status:** **OUT OF SCOPE for Stage 7 public-schema remediation.** Storage is Supabase-managed (`storage.objects`, `storage.buckets`, RLS policies on `product-images`, `child-photos`, `expense-receipts`). **Zero** Storage SQL statements are included in the draft SQL. Evaluate Storage policies separately in a dedicated read-only Storage audit if desired.

---

## 10. Outstanding Owner Decisions Before Any Execution Window

1. **Approve change window** for **Workstream 1** (`25` existing public tables + `order_daily_counters` `authenticated` revoke) — ideally rehearsed on a disposable restore/branch first.
2. **Decide on `postgres` default ACLs** (Workstream 2) — confirm team readiness to add explicit `GRANT`s in future public migrations.
3. **Decide on `supabase_admin` default ACLs** (Workstream 3) — track separately via Supabase platform/support check vs explicit `REVOKE ALL` convention per migration.
4. **Confirm external consumers of `get_bee_points_leaderboard`** (Workstream 7) before deciding keep vs revoke.
5. **Run pre-change read-only query** (Draft SQL Section 0) to capture exact pre-change ACL snapshot and identify the 5th live `anon`-executable function in `S6-6` #5.
6. **Confirm whether to keep `authenticated` DML untouched on catalog tables** (recommended for minimal blast radius in this window).
