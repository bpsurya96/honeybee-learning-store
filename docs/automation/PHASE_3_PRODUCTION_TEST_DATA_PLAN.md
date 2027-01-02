# HoneyBee Learning Store — Phase 3 Production Test-Data Creation & Cleanup Plan

> **Status:** **PLANNING ONLY — ZERO RECORDS CREATED, ZERO LIVE CALLS EXECUTED**  
> **Target Project:** `ahoxenaspjpnddpnctss` (single shared Supabase project; no staging DB exists)  
> **Unique Run Identifier:** `PH3_TEST_20270102_<RUN_ID>` (lowercase slug form: `ph3-test-20270102-<run_id>`)  
> **Prerequisite Docs:** [PHASE_3_READINESS_AUDIT.md](./PHASE_3_READINESS_AUDIT.md) · [PHASE_3_TEST_ISOLATION_MATRIX.md](./PHASE_3_TEST_ISOLATION_MATRIX.md) · [PRODUCTION_DATA_SAFETY.md](./PRODUCTION_DATA_SAFETY.md)

---

## 1. Proposed Minimum Synthetic Accounts & Records

Only create what is strictly required for **T40–T44** (keep **T41**, **T43**, and **T44** zero-mutation where possible).

| Key | Type | Required For | Unique Marker / Identifier | Notes |
|---|---|---|---|---|
| **ACCT-A** | Auth user (`auth.users`) | T42, optional T43 auth'd probe | Dedicated Google account (Test Customer A) | Manually provisioned; **never** an admin or real customer email |
| **ACCT-B** | Auth user (`auth.users`) | T42 | Dedicated Google account (Test Customer B) | Manually provisioned; **never** an admin or real customer email |
| **ACCT-ADM** | Auth user + `admin_allowlist` row | T40 Part 2 (mutate→verify→restore) | Dedicated Google account (`role = 'admin'`, `display_name = '[PH3_TEST_20270102_<RUN_ID>] Test Admin'`) | Non-owner only (`is_hbl_owner() = false`); omit if Gate C1 / C2 is deferred |
| **PROD-1** | `public.products` | T40 Part 2 | `slug = 'e2e-test-ph3-20270102-<run_id>'`, `name = '[PH3_TEST_20270102_<RUN_ID>] Sync Test Book'` | **Default: stays `is_active = false`, `is_archived = false` at ALL times** (no public storefront exposure; brief `is_active = true` requires separate **Gate C2** approval) |
| **VAR-1** | `public.product_variations` | T40 Part 2 | `sku = 'E2E-PH3-20270102-<RUN_ID>-V1'` | Linked to `PROD-1`; `price_inr = 199`, `stock_qty = 10` |
| **IMG-1** | `storage.product-images` + `public.product_images` | T40 Part 2 | `storage_path = 'e2e-test/ph3-test-20270102-<run_id>/cover-v1.png'` (and temp `cover-v2.png`) | Tiny synthetic PNG (`< 10 KB`) uploaded only inside `e2e-test/` prefix |
| **ORD-A** | `public.orders` + `public.order_items` | T42 | `order_number = 'PH3-TEST-20270102-<RUN_ID>-A'`, `user_id = ACCT-A.id` | Inserted directly with custom `order_number` (**does not increment `order_daily_counters`**) |
| **ORD-B** | `public.orders` + `public.order_items` | T42 | `order_number = 'PH3-TEST-20270102-<RUN_ID>-B'`, `user_id = ACCT-B.id` | Same; `order_status = 'cancelled'`, `payment_status = 'unpaid'` so revenue KPIs stay unaffected |
| **PHO-A** | `storage.child-photos` | T42 | `<ACCT-A.id>/ph3-test-20270102-<run_id>/sample.png` | Private bucket; path prefix matches RLS `(storage.foldername(name))[1] = auth.uid()::text` |
| **PHO-B** | `storage.child-photos` | T42 | `<ACCT-B.id>/ph3-test-20270102-<run_id>/sample.png` | Same; used to prove Customer A cannot sign Customer B's photo |

**Intentionally NOT created:**
- **No** `customer_enquiries`, **no** `enquiry_followups`, **no** `customer_reviews`, **no** `coupons`, **no** `bee_points_customers` / `bee_points_transactions`, **no** `operating_expenses`, **no** `raw_materials` — none of those are required for T40–T44.
- **No** `create_store_order` RPC invocation for T42 seeding (avoids `order_daily_counters`, stock deductions, Resend emails, and Telegram alerts).

---

## 2. Exact Tables & Verified Columns (From Repository Migrations)

All columns and constraints verified directly from `supabase/migrations/` (no invented fields).

### Repository Verification vs. Live Production Schema Drift Verification
- **Completed (Static Repo Only):** Columns, constraints, FKs, RLS policies, Storage buckets, and triggers below were verified **strictly from `supabase/migrations/` in Git**.
- **NOT YET EXECUTED (Mandatory Live Prerequisite Before ANY Write Gate B / C1 / C2):** Before creating any synthetic record, a **separate read-only live schema drift check** must confirm the actual deployed `ahoxenaspjpnddpnctss` database matches repository migrations:
  1. Required tables & exact column names/types/nullability (`products`, `product_variations`, `product_images`, `inventory_adjustments`, `orders`, `order_items`, `admin_allowlist`, `customer_profiles`, `store_settings`).
  2. Foreign keys and `ON DELETE` rules (`CASCADE` vs `SET NULL`).
  3. Effective RLS policies (`pg_policies`) for `anon`, `authenticated`, and admin/owner roles.
  4. Storage bucket configuration & policies (`product-images` public, `child-photos` private, `expense-receipts` private, size/MIME limits).
  5. Active triggers & SECURITY DEFINER functions (`trg_orders_set_user_id`, `trg_orders_emit_analytics`, `admin_adjust_product_stock`, `admin_adjust_variation_stock`, `is_hbl_admin`, `is_hbl_owner`, `lookup_bee_points`).
- Any drift between migrations and live production **must halt** execution until reconciled and re-approved.

### `public.products` (`20261223000001_dynamic_catalog_and_storage.sql`, `20261225000006_phase2_inventory_archive_and_stock.sql`)
- Required / key columns:
  - `id` (UUID PK, default `gen_random_uuid()`)
  - `slug` (TEXT UNIQUE NOT NULL, regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`) → `'e2e-test-ph3-20270102-<run_id>'`
  - `category_slug` (TEXT NOT NULL FK → `product_categories.slug`) → `'theme_books'`
  - `name` (TEXT NOT NULL, 1..180 chars) → `'[PH3_TEST_20270102_<RUN_ID>] Sync Test Book'`
  - `base_price` (NUMERIC(10,2) NOT NULL `>= 0`) → `199.00`
  - `discount_price` (NUMERIC(10,2) nullable, `0 <= discount_price <= base_price`) → `NULL`
  - `is_active` (BOOLEAN NOT NULL) → `false` (**kept `false` throughout Gate C1; never activated automatically**)
  - `is_archived` (BOOLEAN NOT NULL) → `false`
  - `sort_order` (INTEGER NOT NULL) → `9999` (sorts last if briefly active)
  - `min_order_qty` (INTEGER NOT NULL, `1..500`) → `1`
  - `stock_qty` (INTEGER nullable `>= 0`) → `10`
  - `low_stock_threshold` (INTEGER NOT NULL `>= 0`) → `2`
  - `default_image_url`, `default_thumbnail_url`, `default_image_path` (TEXT nullable)

### `public.product_variations` (`20261223000001_dynamic_catalog_and_storage.sql`)
- `id` (UUID PK)
- `product_id` (UUID NOT NULL FK → `products.id` `ON DELETE CASCADE`)
- `sku` (TEXT UNIQUE NOT NULL) → `'E2E-PH3-20270102-<RUN_ID>-V1'`
- `material` (TEXT NOT NULL CHECK: `'standard'|'paper'|'reusable'|'bundle'`) → `'standard'`
- `edition_type` (TEXT NOT NULL CHECK: `'standard'|'customized'`) → `'standard'`
- `price_inr` (NUMERIC(10,2) NOT NULL `> 0`) → `199.00`
- `discount_price_inr` (NUMERIC(10,2) nullable, `> 0 AND <= price_inr`) → `NULL`
- `stock_qty` (INTEGER NOT NULL `>= 0`) → `10`
- `low_stock_threshold` (INTEGER NOT NULL `>= 0`) → `2`
- `is_active` (BOOLEAN NOT NULL) → `true`
- Note unique index `uq_product_variations_combo` on `(product_id, material, coalesce(age_group_id, nil), edition_type)`.

### `public.product_images` (`20261223000001_dynamic_catalog_and_storage.sql`)
- `id` (UUID PK)
- `product_id` (UUID NOT NULL FK → `products.id` `ON DELETE CASCADE`)
- `variation_id` (UUID nullable FK → `product_variations.id` `ON DELETE SET NULL`)
- `image_role` (TEXT NOT NULL CHECK: `'default'|'gallery'|...`) → `'default'`
- `storage_bucket` (TEXT NOT NULL) → `'product-images'`
- `storage_path` (TEXT NOT NULL) → `'e2e-test/ph3-test-20270102-<run_id>/cover-v1.png'`
- `public_url` (TEXT NOT NULL)
- `alt_text` (TEXT nullable) → `'[PH3_TEST_20270102_<RUN_ID>] Synthetic test cover'`
- `mime_type` (TEXT) → `'image/png'`
- `is_primary` (BOOLEAN NOT NULL) → `true`

### `public.inventory_adjustments` (`20261221000001_initial_v2_schema.sql`, `20261225000006_phase2_inventory_archive_and_stock.sql`)
- **Immutable business audit history — do NOT auto-delete during cleanup.**
- Exact records generated by a stock adjustment RPC:
  - `admin_adjust_product_stock(p_product_id, p_new_qty, p_reason)` inserts: `product_id`, `delta` (`p_new_qty - v_prev`), `previous_qty`, `new_qty`, `reason` (e.g., `'[PH3_TEST_20270102_<RUN_ID>] sync test'`), `changed_by` (caller JWT email).
  - `admin_adjust_stock` / variation adjustment inserts: `variant_id` (or `product_variation_id` per `20261223000001`), `delta`, `previous_qty`, `new_qty`, `reason`, `changed_by`.
- `product_id` FK is `ON DELETE SET NULL`, so deleting `PROD-1` preserves the audit record cleanly (`product_id` becomes `NULL` unless explicitly retained with `PROD-1`).
- **Retention policy:** Every synthetic audit row created during T40 Part 2 is **retained by default** and listed (exact row ID, `delta`, `previous_qty`, `new_qty`, `reason`, timestamp) in the final cleanup report. Deleting any `inventory_adjustments` row requires **separate explicit owner approval**.

### `public.orders` (`20261221000004_new_order_system.sql`, `20261225000007_phase3_orders_and_production.sql`, `20270101000004_fix_bug013_orders_user_id.sql`)
- `id` (UUID PK)
- `order_number` (TEXT UNIQUE NOT NULL) → `'PH3-TEST-20270102-<RUN_ID>-A'` / `-B`
- `idempotency_key` (TEXT UNIQUE nullable) → `'ph3-test-20270102-<run_id>-a'` / `-b`
- `user_id` (UUID nullable FK → `auth.users.id` `ON DELETE SET NULL`) → `ACCT-A.id` / `ACCT-B.id`
- `customer_name` (TEXT NOT NULL, 1..120 chars) → `'[PH3_TEST_20270102_<RUN_ID>] Customer A'` / `B`
- `customer_email` (TEXT NOT NULL, 3..160 chars) → `ACCT-A.email` / `ACCT-B.email`
- `customer_phone` (TEXT NOT NULL, 10..15 chars) → `'9000000001'` / `'9000000002'`
- `total_amount` (NUMERIC(10,2) NOT NULL `>= 0`) → `0.00`
- `order_status` (TEXT NOT NULL) → `'cancelled'` (excludes test orders from active production queue & revenue KPIs!)
- `payment_status` (TEXT NOT NULL) → `'unpaid'`
- `customer_notes` (TEXT nullable) → `'AUTOMATED PH3_TEST_20270102_<RUN_ID> — DO NOT FULFILL OR SHIP'`
- `stock_deducted` (BOOLEAN NOT NULL) → `false`

### `public.order_items` (`20261221000004_new_order_system.sql`, `20261223000001_dynamic_catalog_and_storage.sql`)
- `id` (UUID PK)
- `order_id` (UUID NOT NULL FK → `orders.id` `ON DELETE CASCADE`)
- `product_id` (UUID nullable FK → `products.id` `ON DELETE SET NULL`) → `NULL` (keeps T42 completely decoupled from T40!)
- `product_name_snapshot` (TEXT NOT NULL) → `'[PH3_TEST_20270102_<RUN_ID>] Synthetic Isolation Item'`
- `product_type` (TEXT NOT NULL CHECK: `'standard'|'customized'`) → `'customized'`
- `quantity` (INTEGER NOT NULL, `1..500`) → `1`
- `unit_price` (NUMERIC(10,2) NOT NULL `>= 0`) → `0.00`
- `total_price` (NUMERIC(10,2) NOT NULL `>= 0`) → `0.00`
- `customization_details` (JSONB NOT NULL) → `{ "marker": "PH3_TEST_20270102_<RUN_ID>", "photo_path": "<uid>/ph3-test-20270102-<run_id>/sample.png" }`

### `public.admin_allowlist` (`20261221000001_initial_v2_schema.sql`, `20261221000003_modular_admin_schema.sql`)
- `email` (TEXT PK), `role` (`'admin'`), `display_name` (TEXT), `is_active` (BOOLEAN `true`).

### `public.customer_profiles` (`20261229000001_profile_mobile_monthly_limit.sql`)
- Auto-created only if ACCT-A/B call profile update RPCs (not needed for T42 read-only isolation).

---

## 3. Foreign-Key Dependency Map

```text
product_categories (existing: 'theme_books')
  └── products (PROD-1)
        ├── product_age_groups (none created)
        ├── product_variations (VAR-1)  [ON DELETE CASCADE]
        │     └── product_images.variation_id  [ON DELETE SET NULL]
        ├── product_images (IMG-1)  [ON DELETE CASCADE]
        └── inventory_adjustments.product_id (if stock RPC called)  [ON DELETE SET NULL]

auth.users (ACCT-A, ACCT-B — manually provisioned)
  ├── orders (ORD-A, ORD-B)  [user_id ON DELETE SET NULL]
  │     ├── order_items  [ON DELETE CASCADE]
  │     ├── order_status_history (none created)  [ON DELETE CASCADE]
  │     ├── notification_logs (none created)  [ON DELETE CASCADE]
  │     ├── order_expenses (none created)  [ON DELETE CASCADE]
  │     ├── production_history (none created)  [ON DELETE CASCADE]
  │     ├── coupon_usages (none created)  [ON DELETE CASCADE]
  │     └── bee_points_transactions.order_id (none created)  [ON DELETE SET NULL]
  ├── customer_profiles (none required for T40–T44)  [ON DELETE CASCADE]
  └── storage.objects (child-photos/<uid>/ph3-test-20270102-<run_id>/sample.png)

admin_allowlist (ACCT-ADM — manually added by owner via /admin/settings, role='admin')
```

---

## 4. RLS & Role Requirements

| Test | Caller Identity | Required Policies / Grants |
|---|---|---|
| **T40 Part 1** | `anon` (publishable key) | `Public read active products/variations/images/categories` (`is_active = true AND is_archived = false`); `Public read product images` |
| **T40 Part 2** | `ACCT-ADM` (`role='admin'`, `is_active=true`) | `Admin full access products/variations/images`; `Admin upload/update/delete product images`; `is_hbl_admin() = true`, `is_hbl_owner() = false` |
| **T41** | `anon` (publishable key) | Zero rows / `401` / `403` on all 30 private tables; `store_settings` returns `is_public = true` only; `lookup_bee_points` revoked from `anon` (`20261229000003`) |
| **T42** | `ACCT-A` JWT & `ACCT-B` JWT | `orders` / `order_items` owner read (`user_id = auth.uid()`); `Child photo owner or admin read` (`(storage.foldername(name))[1] = auth.uid()::text`) |
| **T43** | `anon` (+ optional `ACCT-A` JWT) | Admin-only RLS blocks `INSERT`/`UPDATE`/`DELETE` on catalog, coupons, settings, allowlist, orders; `admin_*` RPCs raise authorization exception |
| **T44** | Unauthenticated (no JWT) | Internal Deno checks return `403` on `POST` admin actions and `405` on `GET` |

---

## 5. External Side-Effect Analysis & Prevention Controls

| Side Effect | Trigger / Source | Affected System | Prevention / Isolation Control |
|---|---|---|---|
| **DB trigger `trg_orders_set_user_id`** | `BEFORE INSERT ON public.orders` | Sets `orders.user_id := auth.uid()` | Explicitly pass `user_id = ACCT-A.id` / `ACCT-B.id` when seeding `ORD-A` / `ORD-B` |
| **DB trigger `trg_orders_emit_analytics`** | `AFTER INSERT ON public.orders` | Inserts `analytics_events` if `NEW.user_id` has an `analytics_sessions` row | Do **not** visit storefront with `ACCT-A`/`ACCT-B` without `hbl_tracking_optout = '1'`, so no `analytics_sessions` row exists for them (prevents trigger insert) |
| **DB triggers `trg_*_updated_at`** | `BEFORE UPDATE` on mutable tables | Updates `updated_at` timestamp | Harmless; scoped solely to `[PH3_TEST_...]` rows |
| **Sequential counter `order_daily_counters`** | `next_hb_order_number()` inside `create_store_order` | Would leave gaps in genuine customer `HB-YYYYMMDD-XXXX` numbers | **Bypassed** by inserting `ORD-A`/`ORD-B` directly with explicit `order_number = 'PH3-TEST-20270102-<RUN_ID>-A/B'` |
| **Admin KPIs & Revenue reports** | `get_v2_dashboard_summary`, Finance P&L, Production Queue | Could distort live counts/revenue | Seed `ORD-A`/`ORD-B` with `order_status = 'cancelled'`, `payment_status = 'unpaid'`, `total_amount = 0.00` (excluded from revenue, production queue, and active KPIs) |
| **Resend emails (`order-notifications`, `review-notify`)** | Checkout/manual order/review calls | Real emails to admin or customers | Never invoke `order-notifications` or `review-notify` with live payloads; keep blocked in browser via `safety-guard` during T40 |
| **Telegram alerts (`telegram-notify`, `daily-summary`)** | `client_error`, `low_stock_alert`, `login`, etc. | Real Telegram channel spam | Keep `hbl_tracking_optout = '1'`, keep `low_stock_threshold` below `stock_qty` during T40 (e.g., threshold `2`, stock `10 → 7 → 10`), and block `/functions/v1/**` in Playwright during T40 |
| **Customer-facing catalog visibility** | `products.is_active = true AND is_archived = false` | Could appear on live storefront | **Prevented by default (Gate C1):** keep `is_active = false` throughout the test and verify sync via authenticated Admin UI (`/admin/inventory`), authenticated API read-back, and local controlled rendering. Brief public activation is **only** permitted under a separate explicit **Gate C2** approval with `sort_order = 9999` and `< 30s` window. |
| **Storage bucket clutter / orphans** | `product-images`, `child-photos` | Permanent objects if cleanup fails | Isolate strictly inside `e2e-test/ph3-test-20270102-<run_id>/` and `<uid>/ph3-test-20270102-<run_id>/`; verify empty on cleanup |
| **Analytics & trackers (GA4 / Meta Pixel)** | Browser visits during T40 | Pollutes GA4/Meta metrics | Keep tracker host blocking active in Playwright (`safety-guard.ts`) |
| **Rate-limit counters (`api_rate_limits`)** | `validate_coupon`, `submit_website_enquiry`, `create_store_order`, `review-notify` | Temporarily increments IP bucket | T40–T44 do **not** call any rate-limited public write RPC |

---

## 6. Creation Sequence (Execute ONLY After Explicit Gate Approval)

1. **Gate A1 (Zero Data Creation — Read-Only / Unauth Guards):** Nothing created — covers T40 Part 1, T41, and T44.
2. **Gate A2 (Zero Data Creation — Negative Write Probes):** Separate explicit approval for **T43** only, targeting sentinel/nil UUIDs with immediate abort on any unexpected `2xx` write response.
3. **Mandatory Live Schema Drift Check (Before Any Gate B / C1 / C2 Write):** Read-only verification of live tables/columns, FKs/delete rules, RLS policies, Storage buckets/policies, and triggers/functions against repository migrations.
4. **Pre-Test Baseline Snapshot (Before Gate B / C1 / C2):**
   - Record exact timestamp (`UTC` + `IST`), row counts of `products`, `product_variations`, `product_images`, `inventory_adjustments`, `orders`, `order_items`, `admin_allowlist`, and existing `order_daily_counters` value (read-only counts only — no PII export needed!).
5. **Gate B Setup (T42):**
   - Owner manually provisions `ACCT-A` and `ACCT-B` Google accounts and captures local gitignored `.auth/customer-a.json` & `.auth/customer-b.json`.
   - Upload `PHO-A` (`<ACCT-A.id>/ph3-test-20270102-<run_id>/sample.png`) and `PHO-B` (`<ACCT-B.id>/ph3-test-20270102-<run_id>/sample.png`) using each customer's own JWT (least privilege — no `service_role` needed!).
   - Owner runs approved SQL / admin seed inserting `ORD-A` + `order_items` and `ORD-B` + `order_items` (`order_status = 'cancelled'`, `total_amount = 0.00`, `stock_deducted = false`, exact `PH3_TEST_20270102_<RUN_ID>` marker). Record exact returned UUIDs (`ORD-A.id`, `ORD-B.id`).
6. **Gate C1 Setup (T40 Part 2 — Default No-Public-Exposure Sync):**
   - Owner adds `ACCT-ADM` (`role = 'admin'`, `is_active = true`) via `/admin/settings`.
   - Using `ACCT-ADM` JWT (no `service_role`), upload `IMG-1` (`e2e-test/ph3-test-20270102-<run_id>/cover-v1.png`), insert `PROD-1` (**`is_active = false`**, `sort_order = 9999`), insert `VAR-1`, insert `product_images` row. Record exact UUIDs (`PROD-1.id`, `VAR-1.id`, `IMG-1.id`).
   - **Never** set `PROD-1.is_active = true` automatically; public activation requires separate **Gate C2**.

---

## 7. Test Execution Sequence (`workers: 1` Strictly Sequential)

1. **T41** *(Gate A1)* — Anonymous private-table RLS baseline via zero-row `HEAD` + `Prefer: count=exact` metadata probes (zero PII retrieved, never `GET ?limit=1`; response bodies never logged) & revoked `lookup_bee_points` status check. Note: `*/0` alone does not prove RLS policy strength without live `pg_policies` + Gate B T42.
2. **T44** *(Gate A1)* — Unauthenticated non-mutating Edge Function checks only: `GET` (`405`) on all 4 functions + `POST` (`403`) strictly for `telegram-notify` `{ "action": "status" }` and `daily-summary` `{ "preview": true }`. Actions `test`/`retry`/`cleanup`/`activity_digest`/`event` and `POST` to `order-notifications`/`review-notify` are prohibited or deferred.
3. **T40 Part 1** *(Gate A1)* — Read-only DB → storefront price/stock/image parity (Playwright + `safety-guard.ts`).
4. **T43** *(Gate A2 — separate approval)* — Unauthorized negative write probes on sentinel/nil UUIDs only (Node `fetch`; immediate abort if any `2xx` write succeeds).
5. **T42** *(Gate B)* — Cross-customer isolation (`ACCT-A` ↔ `ACCT-B` symmetric `orders`, `order_items`, `child-photos` signed URL probes).
6. **T40 Part 2** *(Gate C1 — default no public exposure)* — Keep `PROD-1.is_active = false` → snapshot `PROD-1`/`VAR-1`/`IMG-1` → update price (`199 → 249`), stock (`10 → 7` via stock RPC, logging immutable `inventory_adjustments` rows), image (`cover-v1.png → cover-v2.png`) → verify sync via **authenticated Admin UI (`/admin/inventory`), authenticated API read-back (`GET /rest/v1/products`, `product_variations`, `product_images`), and controlled local rendering** → restore/cleanup in `finally`.
7. **T40 Part 2 — Optional Public Activation** *(Gate C2 — separate approval ONLY if technically unavoidable)* — Explicitly toggle `PROD-1.is_active = true` for `< 30s`, verify anonymous storefront `/products/detail.html?slug=e2e-test-...`, immediately set `is_active = false` in `finally`.

---

## 8. Exact Cleanup Sequence (FK-Safe, Exact IDs Only)

Never use `TRUNCATE`, never run unqualified `DELETE`/`UPDATE`. Every statement must match both the **exact UUID** and the **run marker prefix**.

| Step | Target | Action | Verification Guard |
|---|---|---|---|
| 1 | `storage.product-images` | Delete `e2e-test/ph3-test-20270102-<run_id>/cover-v1.png` and `cover-v2.png` | `list('e2e-test/ph3-test-20270102-<run_id>')` returns `[]` |
| 2 | `public.product_images` | `DELETE WHERE id = <IMG-1.id> AND storage_path LIKE 'e2e-test/ph3-test-20270102-<run_id>/%'` | Follow-up SELECT returns `0` rows |
| 3 | `public.inventory_adjustments` | **RETAIN BY DEFAULT (do NOT auto-delete).** Immutable audit rows created by stock adjustment RPCs (`product_id`/`variant_id`, `delta`, `previous_qty`, `new_qty`, `reason`, `changed_by`). Record every retained row ID in the final cleanup report. Deleting any audit row requires **separate explicit owner approval**. | SELECT confirms `0` rows touching any non-test product |
| 4 | `public.product_variations` | `DELETE WHERE id = <VAR-1.id> AND sku LIKE 'E2E-PH3-20270102-<RUN_ID>%'` | Follow-up SELECT returns `0` rows |
| 5 | `public.products` | Set `is_active = false` first, then `DELETE WHERE id = <PROD-1.id> AND slug = 'e2e-test-ph3-20270102-<run_id>'` | Follow-up SELECT returns `0` rows |
| 6 | `storage.child-photos` | Delete `<ACCT-A.id>/ph3-test-20270102-<run_id>/sample.png` and `<ACCT-B.id>/ph3-test-20270102-<run_id>/sample.png` | `list(...)` returns `[]` for both prefixes |
| 7 | `public.order_items` | Cascaded automatically by Step 8, or explicit `DELETE WHERE order_id IN (<ORD-A.id>, <ORD-B.id>)` | Follow-up SELECT returns `0` rows |
| 8 | `public.orders` | `DELETE WHERE id IN (<ORD-A.id>, <ORD-B.id>) AND order_number LIKE 'PH3-TEST-20270102-<RUN_ID>-%'` | Follow-up SELECT returns `0` rows |
| 9 | `public.admin_allowlist` | Owner disables or removes `ACCT-ADM` in `/admin/settings` | `admin_allowlist` matches pre-test snapshot |
| 10 | Local `.auth/` | Delete `.auth/customer-a.json`, `.auth/customer-b.json`, `.auth/admin.json` when testing completes | Confirm `git status` clean and no auth files remain |

> **Genuine-data safety invariant:** Post-cleanup reconciliation compares row counts against the pre-test baseline snapshot and verifies `0` rows matching `PH3_TEST_20270102_<RUN_ID>` remain across `products`, `product_variations`, `product_images`, `orders`, `order_items`, and `analytics_events`, and `order_daily_counters` is unchanged.

---

## 9. Recovery Procedure (If Any Step Fails Mid-Run)

1. **Halt immediately** — do not start any subsequent test.
2. **If `PROD-1` is left `is_active = true`:** Immediately execute `UPDATE public.products SET is_active = false WHERE id = <PROD-1.id> AND slug = 'e2e-test-ph3-20270102-<run_id>';` to hide it from customers before diagnosing.
3. **Inspect leftovers (read-only):** Run scoped `SELECT id, ...` filtered exclusively by `PH3_TEST_20270102_<RUN_ID>` / `e2e-test/ph3-test-20270102-<run_id>/`.
4. **Log artifact IDs/paths only** (zero tokens, zero emails, zero PII).
5. **Re-run Steps 1–10** from Section 8 manually with exact IDs after owner review, then confirm post-cleanup reconciliation passes before clearing the incident.

---

## 10. Explicit Owner Approval Checklist (Required Before Any Live Execution)

- [ ] **Gate A1 Approved (Read-Only / Unauth Guards):** Execute **T40 Part 1**, **T41** (`HEAD` + `Prefer: count=exact` zero-row metadata probes, no `GET ?limit=1`), and **T44** (`GET` `405` on all 4 functions + `POST` `403` strictly for `telegram-notify` `{ "action": "status" }` and `daily-summary` `{ "preview": true }`; `test`/`retry`/`cleanup`/`activity_digest`/`order-notifications POST`/`review-notify POST` prohibited/deferred) against `ahoxenaspjpnddpnctss`. Zero accounts, zero writes.
- [ ] **Gate A2 Approved (Negative Write Probes — SEPARATE):** Execute **T43** negative write probes strictly against sentinel/nil UUIDs, with immediate abort if any probe unexpectedly returns `2xx`.
- [ ] **Live Schema Drift Check Completed (Prerequisite for B / C1 / C2):** Confirm read-only live production schema, FKs/delete rules, RLS policies, Storage buckets/policies, and triggers/functions match Git migrations.
- [ ] **Gate B Approved (T42):** Confirm `ACCT-A` and `ACCT-B` are manually provisioned, `.auth/` files saved locally (gitignored), and owner approves inserting/deleting `ORD-A`, `ORD-B`, `PHO-A`, `PHO-B` with marker `PH3_TEST_20270102_<RUN_ID>`.
- [ ] **Gate C1 Approved (T40 Part 2 — Default No Public Exposure):** Confirm `ACCT-ADM` (`role='admin'`) is provisioned, cleanup credential choice approved (Test Admin JWT preferred vs local `.env.test.local`), `PROD-1` stays `is_active = false`, sync is verified via admin UI / API read-back / local page, and synthetic `inventory_adjustments` rows are **retained** and reported.
- [ ] **Gate C2 Approved (Optional — Public Storefront Activation):** Separate explicit approval ONLY if temporary `PROD-1.is_active = true` (`< 30s`, `sort_order = 9999`) is technically unavoidable, acknowledging brief public visibility risk.
- [ ] **Audit Record Deletion Approval (Optional — Separate):** Do NOT delete `inventory_adjustments` rows without separate explicit approval.
- [ ] **Notification Policy Confirmed:** Confirm Resend/Telegram remain blocked during all T40–T44 checks.
- [ ] **Rollback Owner Confirmed:** Confirm who executes Section 9 manual recovery if any cleanup step fails.
