# Remediation Changelog — HoneyBee Learning Store

## Phase 1 — P0 Remediation (`fix/qa-p0-p1-remediation`)

**Base Commit:** `c88fcf5439119491b74d7f525547b5d6f97bd8d0`
**Date:** 2026-12-29

### Preparation — Bug ID Reconciliation
- **`docs/qa-audit/QA_DATABASE_INTEGRITY_REPORT.md`:** Corrected stale inline `BUG-xxx` labels to match canonical `QA_BUG_REGISTER.md` (findings unchanged).
- **`docs/qa-audit/QA_SECURITY_REPORT.md`:** Added canonical `BUG-xxx` ID cross-references alongside `SEC-01`–`SEC-14`.

### BUG-001 — Allow `charts` & Dynamic Categories in `order_items.item_kind`
- **Added:** `supabase/migrations/20261229000002_fix_order_items_item_kind_charts.sql`
  - Drops `order_items_item_kind_check` closed `IN (...)` list (which omitted `'charts'`).
  - Adds `CHECK (item_kind ~ '^[a-z0-9][a-z0-9_-]{0,63}$')`, backwards-compatible with all legacy singular aliases (`theme`, `ocean_kit`, `divine_story`, `return_gift`, `product`), current slugs (`theme_books`, `ocean_kits`, `divine_stories`, `return_gifts`, `charts`), and future dynamic category slugs.
  - Includes rollback reference comments; modifies no existing rows or policies.
- **Added Test:** `tests/qa-phase1-remediation.test.mjs` (`BUG-001` constraint validation regex test).

### BUG-002 — Fix Admin CRM Orders Query (`orders.user_id` Missing)
- **Modified:** `js/admin/crm.js`
  - Removed nonexistent `user_id` column from `.from('orders').select(...)`.
  - Added explicit `if (oRes.error)` error toast instead of silently assigning `[]`.
  - Preserved existing phone/email matching in `buildProfiles()` and `buildContacts()`.
- **Added Test:** `tests/qa-phase1-remediation.test.mjs` (`BUG-002` query & error-handling test).

### BUG-003 — Prevent Silent Loss of Guest Child Photos on Checkout Failure
- **Modified:** `js/cart.js`
  - `sendFormSubmitWithPhotos(...)` now checks `resp && resp.ok` and parses FormSubmit JSON to catch soft failures (`success: false` / `"false"`), returning `{ ok, attachCount, error }`.
  - `handlePlaceOrder(...)` computes `photoDeliveryWarning` when any photo lacks a `child-photos` Storage path AND FormSubmit did not confirm success.
  - When `photoDeliveryWarning` is `true`, `_pendingFiles` and IndexedDB (`idbClearPhotos()`) are **NOT** cleared, a `telegram-notify` alert (`order_failed`) is sent, and accurate `photo_delivery_status` (`stored` / `emailed` / `failed`) is saved to `sessionStorage.hbl_last_order`.
  - Cart is still cleared (`saveCart([])`) so the customer does not accidentally submit a duplicate order.
- **Modified:** `src/pages/order-confirmation.astro`
  - Displays an honest `role="alert"` amber banner with a `mailto:support@honeybeelearning.co.in` link referencing the order number whenever `stored.photo_delivery_warning` is `true`.
  - Renders accurate per-item `"Child Photo"` status (`Saved securely with your order`, `Sent via email attachment`, or `Action needed — please email photo`).
- **Added Test:** `tests/qa-phase1-remediation.test.mjs` (`BUG-003` static regression test) + live 3-scenario Playwright runtime test.

---

## Phase 2 — Security-Critical P1 Remediation (`fix/qa-p0-p1-remediation`)

### BUG-009 — Revoke Anonymous `lookup_bee_points` PII Oracle
- **Added:** `supabase/migrations/20261229000003_revoke_lookup_bee_points.sql`
  - Revokes `EXECUTE` on `public.lookup_bee_points(TEXT)` from `PUBLIC, anon, authenticated`; retains `service_role`.
- **Modified:** `src/pages/profile.astro`
  - Removed `fetchMobileFallback` and its `lookup_bee_points` RPC call so `/profile.html` uses verified `get_my_bee_points()` exclusively.
- **Added Test:** `tests/qa-phase2-security.test.mjs` (`BUG-009` migration + zero frontend caller check).

### BUG-015 — Secure `order-notifications` Fresh-Order Dispatch
- **Modified:** `supabase/functions/order-notifications/index.ts`
  - Added constant-time `safeEqual()` helper.
  - Non-retry / non-status-update requests now require either `x-cron-secret` matching `CRON_SECRET` OR a matching `orders.idempotency_key` (`>= 8` chars), returning `HTTP 401` if absent and uniform `HTTP 403` (`Order verification failed`) on missing order or mismatch.
- **Modified:** `js/cart.js`
  - Captured `orderIdemKey = _idempotencyKey` before rotation and sent it in `triggerEdgeNotifications(confirmation.order_number, orderIdemKey)`.
- **Deploy Sequencing Note:** Deploy updated frontend (`js/cart.js`) **before or simultaneously with** redeploying `order-notifications` Edge Function.
- **Added Test:** `tests/qa-phase2-security.test.mjs` (`BUG-015`) + Playwright check confirming `keysMatch: true`.

### BUG-011 — Scope `/my-orders.html` Query by Signed-In User Email
- **Modified:** `src/pages/my-orders.astro`
  - Escaped LIKE wildcards (`\`, `%`, `_`) and added `.ilike('customer_email', escapedEmail)` plus client-side exact lowercase equality filter so admin accounts only see their own orders on `/my-orders.html`.
- **Added Test:** `tests/qa-phase2-security.test.mjs` (`BUG-011`).

---

## Phase 3 — Financial & Transactional P1 Remediation (`fix/qa-p0-p1-remediation`)

### BUG-004 & BUG-008 & BUG-005 (`admin_update_order`)
- **Added:** `supabase/migrations/20261229000004_fix_admin_update_order_integrity.sql`
  - **BUG-004:** Tracks net ledger (`redeem`/`refund`) so repeated cancel/reopen cycles stay exact; on reopen, verifies balance and re-debits refunded redeemed points, and re-applies reversed `coupon_usages` (enforcing `usage_limit`).
  - **BUG-008:** Syncs `p_bee_points_awarded` deltas atomically to `bee_points_customers.points` + `bee_points_transactions` (`earn`/`reversal`), auto-creating a wallet if missing with a valid 10-digit mobile, and reverses net awarded points on cancel/refund (clamped to current balance).
  - **BUG-005:** Restores/re-deducts `products.stock_qty` on cancel/refund/reopen for variationless items (`product_variation_id IS NULL`) and logs to `inventory_adjustments(product_id, ...)`.

### BUG-005 & BUG-006 (`create_store_order` & `js/cart.js`)
- **Added:** `supabase/migrations/20261229000005_fix_create_store_order_stock_and_coupon.sql`
  - **BUG-005:** Locks `products FOR UPDATE` on variationless items, enforces & deducts non-NULL `stock_qty`, logs to `inventory_adjustments(product_id, ...)`.
  - **BUG-006:** Returns `coupon_warning` when a requested coupon is inactive or fails validation against `v_after_combo` (instead of dropping silently). Excludes `'refunded'` in `is_first_order_only` check.
- **Modified:** `js/cart.js`
  - Passes `afterCombo` (`sub - computeDivineComboDiscount(items).discount`) to `validate_coupon` in both `applyCoupon` & `revalidateCoupon`.
  - Revalidates applied coupon after `loadBundleRules()` completes.

### BUG-012 (`js/admin/finance.js`)
- **Modified:** `js/admin/finance.js`
  - Added `combo_discount` to orders query and `discounts` calculation (`Combos + Coupons + Bee Points`).
  - Separated `nonCancelledOrders` (for `grossSales` & `discounts`) from `orders` (excluding `refunded`) so subtracting `refunds` does not double-count refunded orders.

### BUG-013 (`js/admin/orders.js` & Dashboard/Daily Metrics SQL)
- **Modified:** `js/admin/orders.js`
  - Updated `renderStats()` to match `filteredOrders()` across all 7 Phase 3 stages and exclude `'refunded'` from `paidRev`.
- **Added:** `supabase/migrations/20261229000006_fix_dashboard_metrics_statuses.sql`
  - Updates `get_v2_dashboard_summary` and `get_daily_business_metrics` to map all 7 Phase 3 stages, exclude `('cancelled', 'refunded')` from revenue/order totals/popular products, and exclude archived products from product/theme counts.
- **Added Tests:** `tests/qa-phase3-financial.test.mjs` (5 tests).

---

## Phase 4 — CRM, Profile & Analytics P1 Remediation (`fix/qa-p0-p1-remediation`)

### BUG-007 — CRM Contact Email Editing & Unconditional 30-Day Cooldown Reset
- **Added:** `supabase/migrations/20261229000007_fix_admin_customer_profile_sync.sql`
  - `admin_list_customer_profiles()` returns `coalesce(nullif(lower(trim(cp.email)), ''), u.email::TEXT) AS email`.
  - `admin_update_customer_profile()` validates email format and updates `mobile_updated_at` **only** when `EXCLUDED.mobile IS DISTINCT FROM cp.mobile`.
- **Modified:** `js/admin/crm.js`
  - Always renders `#cepEmail` labelled **`Contact Email (does not change Google login email)`** whenever `canEditProfile`.
  - Reads `#cepEmail` and passes `p_email: newEmail || null` (no longer sends stale `p.email`).

### BUG-010 — Remove Silent `localStorage` Fake-Success Fallback on `/profile.html`
- **Modified:** `src/pages/profile.astro`
  - On any `update_my_profile_mobile` RPC error or thrown exception, surfaces the real error and returns early without writing to `localStorage` or displaying success.

### BUG-014 — Fix `get_v2_bi_analytics` View Event Filter & `p_source` Consistency
- **Added:** `supabase/migrations/20261229000008_fix_bi_analytics_rpc.sql`
  - Adds `'product_view'` to all 3 view-event `IN (...)` filters.
  - Applies `v_src` (`p_source`) filter consistently across all subqueries (`ai_sources`, `products_sales`, `products_viewed`, `categories`, `age_groups`, `editions`, `devices`, `browsers`).
  - Fixes `summary.conversion_rate` and `avg_order_frequency` to use `v_valid_orders` (`v_total_orders - v_cancelled_orders`).
- **Added Tests:** `tests/qa-phase4-crm-profile-analytics.test.mjs` (3 tests).
