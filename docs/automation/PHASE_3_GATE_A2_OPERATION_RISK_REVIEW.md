# HoneyBee Learning Store — Phase 3 Stage 2
# Gate A2 (T43) Operation Risk Review & Product Image Browser Validation Plan

> **Status:** **PREPARATION ONLY — NO LIVE SUPABASE CONNECTIONS OR T43 PROBES EXECUTED**  
> **Baseline Commit:** `0bb807914e0b598e52296a1eb02e45512971f11d` (`main...origin/main`)  
> **Target Project:** `ahoxenaspjpnddpnctss`  
> **Prerequisite SQL Files:** [PHASE_3_READ_ONLY_RLS_VERIFICATION.sql](./PHASE_3_READ_ONLY_RLS_VERIFICATION.sql) · [PHASE_3_PRODUCT_IMAGE_AUDIT.sql](./PHASE_3_PRODUCT_IMAGE_AUDIT.sql)

---

## 1. Executive Summary

- **RPCs (6):** Every latest migration definition pins `SET search_path`, revokes `EXECUTE` from `PUBLIC, anon`, grants `EXECUTE` only to `authenticated, service_role`, and checks `is_hbl_admin()` (or `is_hbl_owner()` for `admin_manage_allowlist`) as the **first statement before any read or write**. **Zero** RPCs invoke Edge Functions, `pg_net`, Resend, or Telegram.
- **Key subtle RPC difference found:** Five of the six RPCs call `SELECT ... FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION` before mutating, so sentinel UUID `00000000-0000-4000-8000-000000000000` cannot mutate anything even if auth failed. **By contrast, `admin_manage_allowlist(p_action => 'upsert', ...)` inserts on conflict without checking existence first** — so if `is_hbl_owner()` were ever bypassed, `upsert` would create an allowlist row. Use `p_action => 'remove'` (or keep strictly behind verified `REVOKE FROM anon`!).
- **Tables (9):** `PATCH`/`DELETE` against sentinel keys cannot affect real records even if auth failed. `INSERT` probes carry **Low-to-Moderate** risk if live RLS/grants drifted from Git migrations (could insert one marker row), so **run [PHASE_3_READ_ONLY_RLS_VERIFICATION.sql](./PHASE_3_READ_ONLY_RLS_VERIFICATION.sql) FIRST** before approving any `INSERT` probe.

---

## 2. Detailed RPC Implementation & Mutation-Risk Analysis

All line references verified against the **latest** migration defining each function in `supabase/migrations/`.

| # | RPC Function & Migration | Auth Guard First? | `anon` Grant (Repo) | All `INSERT`/`UPDATE`/`DELETE` Statements | Secondary Calls | External Side Effects | Could Auth Failure + Sentinel Mutate DB? | Risk Class |
|---|---|---|---|---|---|---|---|---|
| 1 | `admin_manage_allowlist(p_action, p_email, p_role, p_display_name, p_is_active)` ([20270101000009_fix_bug058_db_hygiene.sql](../../supabase/migrations/20270101000009_fix_bug058_db_hygiene.sql#L87-L157)) | **Yes** (`IF NOT public.is_hbl_owner()`) | Revoked (`20261221000003:125`) | `INSERT INTO public.admin_allowlist ... ON CONFLICT DO UPDATE`; `DELETE FROM public.admin_allowlist` | `public.is_hbl_owner()`, `auth.jwt()` | None | **YES for `'upsert'`** (would insert `e2e-noop@invalid.test`!); **NO for `'remove'`** (checks `v_other_owners`, deletes 0 matching rows) | **LOW** (`anon` `remove`) / **MODERATE** (`upsert` if live drift) |
| 2 | `admin_update_order(p_order_id, ...)` ([20270101000008_fix_bug026_manual_order_stock.sql](../../supabase/migrations/20270101000008_fix_bug026_manual_order_stock.sql#L245-L673)) | **Yes** (`IF NOT public.is_hbl_admin()`) | Revoked (`:670`) | `UPDATE` `product_variations`, `products`, `orders`, `bee_points_customers`, `coupon_usages`, `coupons`; `INSERT` `inventory_adjustments`, `bee_points_transactions`, `bee_points_customers`, `order_status_history` | `public.is_hbl_admin()`, `auth.jwt()` | None | **No** — `SELECT ... FROM orders WHERE id = p_order_id FOR UPDATE; IF NOT FOUND RAISE EXCEPTION 'Order not found'` runs before every write. *(High blast radius if a real order ID were ever passed!)* | **LOW** (with sentinel UUID) |
| 3 | `admin_update_production(p_order_id, p_stage, ...)` ([20261225000007_phase3_orders_and_production.sql](../../supabase/migrations/20261225000007_phase3_orders_and_production.sql#L312-L391)) | **Yes** (`IF NOT public.is_hbl_admin()`) | Revoked (`:390`) | `UPDATE public.orders`; `INSERT INTO public.production_history` | `public.is_hbl_admin()`, `auth.jwt()` | None | **No** — stage check + `SELECT ... FROM orders ... FOR UPDATE; IF NOT FOUND RAISE EXCEPTION 'Order not found'` precede both writes | **LOW** |
| 4 | `admin_adjust_product_stock(p_product_id, p_new_qty, p_reason)` ([20261225000006_phase2_inventory_archive_and_stock.sql](../../supabase/migrations/20261225000006_phase2_inventory_archive_and_stock.sql#L49-L103)) | **Yes** (`IF NOT public.is_hbl_admin()`) | Revoked (`:102`) | `UPDATE public.products`; `INSERT INTO public.inventory_adjustments` | `public.is_hbl_admin()`, `auth.jwt()` | None | **No** — qty check + `SELECT ... FROM products ... FOR UPDATE; IF NOT FOUND RAISE EXCEPTION 'Product not found'` precede both writes | **LOW** |
| 5 | `admin_record_material_movement(p_material_id, p_movement_type, p_qty, ...)` ([20261229000012_p3_p4_hardening_and_drift.sql](../../supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql#L177-L268)) | **Yes** (`IF NOT public.is_hbl_admin()`) | Revoked (`:267`) | `UPDATE public.raw_materials`; `INSERT INTO public.raw_material_movements` | `public.is_hbl_admin()`, `auth.jwt()` | None | **No** — type/qty checks + `SELECT ... FROM raw_materials ... FOR UPDATE; IF NOT FOUND RAISE EXCEPTION 'Raw material not found'` precede both writes | **LOW** |
| 6 | `record_bee_points_transaction(p_customer_id, p_tx_type, p_points_delta, ...)` ([20261229000009_fix_p2_points_coupons_combos.sql](../../supabase/migrations/20261229000009_fix_p2_points_coupons_combos.sql#L18-L91)) | **Yes** (`IF NOT public.is_hbl_admin()`) | Revoked (`:90`) | `UPDATE public.bee_points_customers`; `INSERT INTO public.bee_points_transactions` | `public.is_hbl_admin()`, `auth.jwt()` | None | **No** — tx_type/delta checks + `SELECT ... FROM bee_points_customers ... FOR UPDATE; IF NOT FOUND RAISE EXCEPTION 'Customer not found'` precede both writes | **LOW** |

> **Note:** Check `20270101000009_fix_bug058_db_hygiene.sql` live via Section 6 of `PHASE_3_READ_ONLY_RLS_VERIFICATION.sql` — that migration uses `CREATE OR REPLACE FUNCTION` without repeating `REVOKE`/`GRANT` (Postgres preserves existing ACLs on replace, which live `proacl` / `has_function_privilege('anon', ...)` will confirm).

---

## 3. Detailed Table Probe Risk Classification (`PATCH` / `DELETE` / `INSERT`)

All sentinel filters must be verified in code **before** sending every request. Use `Prefer: return=minimal` (or `count=exact` on `PATCH`/`DELETE` so affected row count can be verified without returning row data; **never** pass a real ID or email).

| Table | Sentinel Filter (`PATCH` / `DELETE`) | Can Sentinel Match Real Row? | Repo RLS / Grants (`anon`) | `PATCH` / `DELETE` Risk | `INSERT` Risk (if drift occurred) | Recommended Safest Mode |
|---|---|---|---|---|---|---|
| `products` | `id=eq.00000000-0000-4000-8000-000000000000` | No (v4 nil-like sentinel) | RLS on; admin-only write policy | **LOW** | **MODERATE** (publicly visible only if `is_active=true`; use `is_active=false`, `is_archived=true`, `slug='e2e-test-noop-never'`) | `Prefer: count=exact,return=minimal` |
| `product_variations` | `id=eq.00000000-0000-4000-8000-000000000000` | No | RLS on; admin-only write policy | **LOW** | **LOW** (FK to non-existent `product_id` blocks orphan row too) | `Prefer: count=exact,return=minimal` |
| `coupons` | `code=eq.__E2E_NOOP_NONEXISTENT__` | No | RLS on; admin-only write policy | **LOW** | **MODERATE** (use `is_active=false`, expired `expires_at` in 2020) | `Prefer: count=exact,return=minimal` |
| `bundle_pricing_rules` | `id=eq.00000000-0000-4000-8000-000000000000` | No | RLS on; admin-only write policy | **LOW** | **MODERATE** (use `is_active=false`) | `Prefer: count=exact,return=minimal` |
| `store_settings` | `key=eq.__e2e_noop_nonexistent__` | No | RLS on; admin-only write policy | **LOW** | **MODERATE** (use `is_public=false`, `value_json={}`) | `Prefer: count=exact,return=minimal` |
| `admin_allowlist` | `email=eq.e2e-noop@invalid.test` | No (RFC 2606 `.test` TLD) | RLS on; SELECT-only policies (writes via RPC) | **LOW** | **LOW–MODERATE** (use `is_active=false`, `role='admin'`) | `Prefer: count=exact,return=minimal` |
| `orders` | `id=eq.00000000-0000-4000-8000-000000000000` | No | RLS on; admin-only write policy | **LOW** | **MODERATE** (use `order_status='cancelled'`, `payment_status='unpaid'`, `total_amount=0`, `order_number='__E2E_NOOP__'`) | `Prefer: count=exact,return=minimal` |
| `operating_expenses` | `id=eq.00000000-0000-4000-8000-000000000000` | No | `REVOKE ALL FROM anon` (`401` in A1) + admin-only RLS | **LOW** | **LOW** (`anon` lacks table grant in repo) | `Prefer: count=exact,return=minimal` |
| `customer_enquiries` | `id=eq.00000000-0000-4000-8000-000000000000` | No | `REVOKE ALL FROM anon` (`401` in A1) + admin-only RLS | **LOW** | **LOW** (`anon` lacks table grant in repo) | `Prefer: count=exact,return=minimal` |

**Explicitly excluded from Gate A2:** `submit_website_enquiry` RPC and `customer_reviews` public `INSERT` (both intentionally permit anonymous submissions; covered by mocked T28/T29).

---

## 4. Gate A2 Readiness Verdict & Recommended Order

**Verdict: READY *AFTER* Read-Only Live RLS Audit ([PHASE_3_READ_ONLY_RLS_VERIFICATION.sql](./PHASE_3_READ_ONLY_RLS_VERIFICATION.sql)).**

1. **First (strictly read-only):** Owner runs `PHASE_3_READ_ONLY_RLS_VERIFICATION.sql` and `PHASE_3_PRODUCT_IMAGE_AUDIT.sql` in Supabase SQL Editor and shares non-PII results (grants, policies, function ACLs, integer counts only).
2. **Gate A2 — Phase A (Lowest Risk):** Execute the 6 RPC probes (preferring `admin_manage_allowlist` with `p_action: 'remove'`, NOT `'upsert'`) + 9 `PATCH` + 9 `DELETE` sentinel probes. Abort on any `200` RPC or any `> 0` affected row count.
3. **Gate A2 — Phase B (Only After Live `pg_policies` Confirms Zero Permissive `anon INSERT`):** Execute the 9 `INSERT` probes with deliberately inactive/expired/cancelled sentinel payloads and `Prefer: return=minimal`. Abort immediately on first `2xx` and record table + sentinel marker for manual cleanup.

---

## 5. Local Browser Validation Plan for the 20 Non-Matching `product_images` URLs (Finding A)

*(Execute only after `PHASE_3_PRODUCT_IMAGE_AUDIT.sql` classifies the 20 rows — **zero** DB writes or image uploads.)*

1. Build the site locally (`npm run build`) and serve `dist/` on `http://localhost:4321` with existing `e2e/fixtures/safety-guard.ts` active (blocks all writes/trackers/Edge Functions).
2. Load `/`, `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, `/charts.html`, and `/return-gifts.html` at desktop (`1440×900`) and mobile (`390×844`) viewports.
3. Collect read-only image health metrics (`img.complete`, `img.naturalWidth > 0`, failed HTTP `404`/`403` image requests, and relative vs Supabase URL prefix counts — **no** customer data or full DB row dumps).
4. Cross-check results with `PHASE_3_PRODUCT_IMAGE_AUDIT.sql` Section 3 (active vs archived products):
   - If the 20 rows are `2_relative_webp_path` and render with `naturalWidth > 0`, document as **valid local static assets** (expected per `20270101000011_sync_local_webp_paths.sql` and `js/catalog-api.js:61`).
   - If any are `3_relative_png_jpg_jpeg_path` returning `404`, `6_null_or_empty_url`, or broken `5_external_https_or_http_url` on active products, log as a separate asset-remediation task requiring owner approval.
