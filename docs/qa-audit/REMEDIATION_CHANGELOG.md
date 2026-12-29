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

---

## P2 Wave A Remediation (`BUG-016`–`BUG-022`)
- **Added SQL:** `supabase/migrations/20261229000009_fix_p2_points_coupons_combos.sql` (`BUG-016`, `BUG-017` metadata, `BUG-018` DP `compute_bundle_discount`) and `supabase/migrations/20261229000010_fix_coupon_scope_create_store_order.sql` (`BUG-017` checkout scope enforcement).
- **Modified JS/Astro/Edge:** `js/cart.js` (`BUG-018` DP), `js/admin/crm.js` (`BUG-022`), `js/admin/inventory.js` & `src/pages/admin/inventory.astro` (`BUG-019`, `BUG-020`), `js/admin/media-library.js` & `src/pages/admin/media.astro` (`BUG-019`), `js/admin/marketing.js` (`BUG-019`), `supabase/functions/order-notifications/index.ts` (`BUG-021`).
- **Added Test:** `tests/qa-p2-wave-a.test.mjs` (6 tests, including live JS DP math check).

---

## P2 Wave B Remediation (`BUG-023`–`BUG-029`)

### Added SQL Migration
- **`supabase/migrations/20261229000011_fix_p2_wave_b_security_and_cleanup.sql`** *(not yet applied)*:
  - **BUG-023:** `is_storage_path_referenced()` maps `_thumb(\.[^./]+)$` to its base path and checks `products.default_image_url`/`default_thumbnail_url` and `order_items.selected_image_url`.
  - **BUG-026:** Drops and replaces exact existing policies: `"Public insert pending review"` on `customer_reviews` (locks `status='pending'`, `is_featured=false`, `is_visible=true`, `moderated_by/at IS NULL`, `^https?://` `media_link`), and `"Public read active product_age_groups"`, `"Public read active product_variations"`, `"Public read active product_images"`, `"Public read active product_included_items"` (adds `AND p.is_archived = false`, scoped `TO anon, authenticated`).
  - **BUG-029:** Drops `public.get_v2_admin_overview(INTEGER)` and scopes both `customer_profiles` SELECT policies `TO authenticated`.

### Modified JS & Edge Functions
- **`js/admin/media-library.js` (`BUG-023`):** Selects `default_thumbnail_url` and protects paired `_thumb$1` siblings.
- **`js/admin/settings.js` (`BUG-024`):** Merges Telegram routing updates via `Object.assign({}, existing.telegram_event_routing || {})`.
- **`js/cart.js` & `js/product-dynamic.js` (`BUG-025`):** Resets `_photoDbPromise = null` on IDB error/blocked, alerts when `idbPutPhoto()` returns `false` on `addItem` and `data-rephoto`; `syncDivineControls(truncateChildren)` preserves `divineChildren` on transient empty `input` while truncating on `change`/edition click.
- **`supabase/functions/telegram-notify/index.ts` & `supabase/functions/_shared/telegram.ts` (`BUG-027`):** Escapes `row.label` with `escHtml(sanitizeText(...))`, adds 5-min `dedupeKey` for `profile_updated`, recovers stale `'sending'` rows (>5 min via `updated_at`), uses atomic `ignoreDuplicates: true` for new claims, and uses conditional `.eq("status", ...).eq("updated_at", ...)` updates when reclaiming failed/stale rows so concurrent workers cannot double-send.
- **`js/admin/reviews.js`, `js/home-themes.js`, `js/product-order.js`, `js/admin/core.js` (`BUG-028`):** Enforces `/^https?:\/\//i` + `rel="noopener noreferrer"` in reviews, `safeCtaUrl` (blocks non-http(s)/non-relative and `//`) in home themes, local `escAttr` in `syncDynamicGallery`, and CSV formula-injection neutralization (`'` prefix for `/^[=+\-@\t\r]/`) in `csvExport`.

### Added Test
- **`tests/qa-p2-wave-b.test.mjs`:** 6 regression tests covering `BUG-023`–`BUG-029`, including exact RLS policy drop names and optimistic concurrency reclaim check in `_shared/telegram.ts`.

---

## P3 & P4 Remediation (`BUG-030`–`BUG-038`)

### Added SQL Migration
- **`supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql`** *(not yet applied)*:
  - **BUG-033:** Requires `auth.uid() IS NOT NULL` for `login`, `logout`, `registration`, and `profile_updated` in `record_analytics_event()`.
  - **BUG-034:** Rejects `0` and negative-stock raw material adjustments in `admin_record_material_movement()`.
  - **BUG-035:** Pins `SET search_path = public` on `public.set_updated_at()`.
  - **BUG-038:** Updates `store_settings.loyalty_rules.redemption_channel` to `'Cart Checkout'` and bumps `product_categories.sort_order` for `'activity'` to `11`.

### Modified Storefront, Admin & Edge Function Files
- **`src/pages/profile.astro` & `js/cart.js` (`BUG-030`, `BUG-031`, `BUG-036`):** Raised mobile `maxlength` (`14` / `15`, `inputmode="tel"`), preserved focus/caret across `renderPage()`, debounced opted-in abandoned-cart sync on form edits, added `this.onerror=null` loop guard, and cleared `inp.value` on invalid rephoto selection.
- **`src/pages/login.astro`, `src/pages/divine-stories.astro`, `js/charts-dynamic.js` (`BUG-032`):** Fixed dead `#book-builder` link, updated hardcoded `₹86` CTA to `From ₹75`, and removed internal SQL filename leak.
- **`js/tracker.js` (`BUG-033`):** Forwarded `product_view`/`theme_view` and `order_created`/`order_placed` in `forwardToThirdParty()`.
- **`js/admin/production.js`, `js/admin/finance.js`, `js/admin/loyalty.js` (`BUG-034`):** Fetched newest 500 active orders then sorted oldest-first in JS, converted Finance dates in `Asia/Kolkata` (IST), surfaced `tRes.error`, updated `'refund'` option label to `Refund (+)`, and defaulted `redemption_channel` fallback to `'Cart Checkout'`.
- **`supabase/functions/telegram-notify/index.ts`, `js/auth.js`, `js/admin/orders.js`, `js/product-dynamic.js`, `js/product-order.js`, `src/components/ReturnGiftCustomBuilder.astro` (`BUG-035`):** Added constant-time `safeEqual` for `CRON_SECRET`, hardened `sanitizeReturnPath` against backslashes/control chars/all URI schemes, set `w.opener = null` on invoice popups, and added random suffixes to `photo_token`.
- **`js/product-dynamic.js`, `src/pages/write-review.astro`, `js/admin/orders.js`, `src/pages/admin/index.astro`, `src/pages/admin/production.astro` (`BUG-036`):** Distinct `>500` qty error message, `CSS.escape` selector guard, `'refunded'` confirmation modal, `combo_discount` invoice row, and `withBase()` links in admin pages.
- **`src/pages/product.astro`, `js/product.js`, `css/product.css`, `js/return-gifts-dynamic.js` (`BUG-037`):** Corrected `"Your Email number"` / `"10-digit Email number"` copy, renamed `order-btn--wa` → `order-btn--order`, and removed unused `bindCalculator()`.

### Added Test
- **`tests/qa-p3-p4.test.mjs`:** 7 regression tests covering `BUG-030`–`BUG-038`.

---

## Follow-Up Fix — Profile Sync (`name`/`email`/`mobile`) & Cart Checkout Rules
- **Added SQL:** `supabase/migrations/20261229000013_fix_profile_sync_name_email.sql` *(pending apply)*
  - Adds nullable `customer_profiles.full_name`.
  - Drops/recreates `get_my_profile()` to return `email` and `full_name` in addition to mobile/cooldown fields.
  - Preserves Admin-set `customer_profiles.email` when `update_my_profile_mobile()` runs.
  - Updates `admin_list_customer_profiles()` to prefer `cp.full_name` over Google OAuth metadata.
  - Replaces 3-arg `admin_update_customer_profile` with 4-arg version accepting `p_full_name DEFAULT NULL`.
- **Modified `js/admin/crm.js`:** Always displays `#cepName` in the edit drawer and passes `p_full_name` to `admin_update_customer_profile`.
- **Modified `src/pages/profile.astro`:** Renders `full_name` from `get_my_profile()`, displays Admin-updated `Contact email` below Google login email when different, and clears stale `localStorage` mobile keys when cleared by Admin.
- **Modified `js/cart.js`:** Locks `#hbcPageEmail` (`readonly`, styled & enforced in `captureDraftFromPage`/`handlePlaceOrder`) to signed-in Google email; adds dedicated mandatory `#hbcPageAddress` (`min 10 chars`, saved cleanly into `notes` as `Delivery Address: ...` alongside optional `#hbcPageNotes`); syncs cleared mobile & prefills `full_name` from `get_my_profile()`.
- **Added Test:** `tests/qa-profile-cart-sync.test.mjs` (2 tests; full suite **76 / 76 passed**). Updated `BUG-031` regex in `tests/qa-p3-p4.test.mjs` to include `'hbcPageAddress'`.
