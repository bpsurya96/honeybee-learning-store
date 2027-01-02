# HoneyBee Learning Store — Phased Automation Implementation Plan

> **Current Status:** **Phase 1 — COMPLETE** (99 passed, 0 failed, 1 skipped, 0 flaky). **Phase 2 — COMPLETE (Mocked Only — Zero Live Writes: 147 passed, 0 failed, 0 skipped, 0 flaky across 17 specs; Stage 1 / T19: 6/6; Stage 2 / T21: 3/3; Stage 3 / T23: 3/3; Stage 4 / T26: 5/5; Stage 5 / T28: 7/7; Stage 6 / T29: 7/7; Stage 7 / T31: 9/9; Stage 8 / T32: 12/12; Stage 9 / T33–T33.2: 26/26; Stage 10 / T34: 9/9; Stage 11 / T35: 10/10; Stage 12 / T36: 13/13; Stage 13 / T37: 7/7; Stage 14 / T38: 12/12; Stage 15 / T39: 15/15).** See [PHASE_1_EXECUTION_REPORT.md](./PHASE_1_EXECUTION_REPORT.md) and portable summary [phase1-summary.json](./phase1-summary.json). **Phase 3 NOT started — awaiting explicit user approval.**

---

## Phase 0 — Approval & Prerequisites (Decision Gate)

**Actions required from owner before Phase 1 starts:**
1. Confirm approval to install `@playwright/test` as a `devDependency` (no production dependency changes).
2. Confirm whether `node`/`npm` is run via Windows Node or WSL Ubuntu (note: WSL default `PATH` did not have `node`/`npm` during inspection).
3. Decide whether to prioritize fixing the **two verified findings** discovered during inspection before or alongside testing:
   - `supabase/functions/review-notify/index.ts:95` queries `.eq("parent_name", name)` instead of column `name` on `public.customer_reviews`.
   - `js/admin/core.js:391-392` listens with `function (event, session)` whereas `js/auth.js:58` emits `(user, session)`.
4. Decide whether to refactor `js/supabase-config.js` to read env vars (optional, enables future staging DB).

---

## Phase 1 — Read-Only E2E Smoke, Security & Regression Suite (COMPLETED — Zero Writes)

**Scope:** Implemented and executed against local built `dist/` (`http://localhost:4321`) and single Supabase project (`ahoxenaspjpnddpnctss`) with `e2e/fixtures/safety-guard.ts` blocking all writes, Edge Functions, analytics RPCs, GA4, Meta Pixel, and YouTube iframe trackers.

**Implemented Files:**
- `e2e/playwright.config.ts` (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`, `workers: 1`, HTML/JSON reports, screenshots/traces on failure)
- `e2e/fixtures/safety-guard.ts`, `e2e/helpers/console-monitor.ts`, `e2e/helpers/network-monitor.ts`, `e2e/helpers/storage-utils.ts`
- `e2e/security/safety-guard.spec.ts` (**3/3 passed**)
- `e2e/customer/navigation.spec.ts`, `e2e/customer/catalog.spec.ts`, `e2e/customer/cart.spec.ts` (**16/17 passed, 1 skipped**)
- `e2e/database/parity.spec.ts` (**1/1 passed** after `product_categories.label` fix)
- `e2e/database/failure-fallback.spec.ts` (**2/8 passed, 6 honest findings**: 1 new app bug on `js/product-dynamic.js:930` returning `"Product not found"` on HTTP 500 + 5 confirmed silent-fallback pages)
- `e2e/security/auth-and-boundaries.spec.ts` (**5/5 passed**)
- `e2e/regression/responsive.spec.ts` (**43/43 passed**)
- Existing checks: `npm test` (**114/114 passed**), `npm run check` (**0 errors, 0 warnings**), `npm run build` (**54 pages built**)

**Full Results & Report:** [PHASE_1_EXECUTION_REPORT.md](./PHASE_1_EXECUTION_REPORT.md) · [phase1-summary.json](./phase1-summary.json)

**Final Verified Phase 1 Results (after Stage 1 & Stage 2):**
- `npm test`: **114 / 114 passed**
- `npm run check`: **0 errors, 0 warnings**
- `npm run build`: **54 pages**
- Targeted failure-fallback tests (`e2e/database/failure-fallback.spec.ts`): **31 / 31 passed**
- Full Playwright suite (`workers: 1`): **99 passed, 0 failed, 1 skipped, 0 flaky** (1 skip: desktop-only header dropdown test on mobile viewport)

**Historical Progression (Preserved):**
- **Initial Phase 1 Baseline:** 70 passed, 6 failed, 1 skipped (77 tests; full run before `parity.spec.ts` `label` fix was 69 passed, 7 failed, 1 skipped).
- **Stage 1 Fix (2027-01-02):** Fixed dynamic product detail DB failure handling in `js/product-dynamic.js` (`res.error` separated from genuine missing product, network/server error messages + in-page Retry). Full suite improved to **74 pass / 5 fail / 1 skip** (80 tests).
- **Stage 2 Fix (2027-01-02):** Removed silent static-fallback masking on HTTP 500/network failures across `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, and `/return-gifts.html` (including clearing cached `window.__hblReturnGiftsPromise` on failure/Retry). Expanded `failure-fallback.spec.ts` to 31 tests. Full suite reached **99 pass / 0 fail / 1 skip / 0 flaky** (100 tests).

**Findings Status:**
- **Resolved:** Stage 1 (`js/product-dynamic.js` HTTP 500 `"Product not found"` bug) and Stage 2 (5 catalog pages silent fallback masking).
- **Unresolved (explicitly tracked — NOT fixed in Phase 1 / Stage 3):**
  1. `supabase/functions/review-notify/index.ts:95` — incorrect `parent_name` column reference (actual column on `public.customer_reviews` is `name`).
  2. `js/admin/core.js:391-392` — authentication callback parameter mismatch with `js/auth.js:58` (`(event, session)` vs `(user, session)`).

**Awaiting explicit approval before starting Phase 2.**

---

## Phase 2 — Mocked Write-Path E2E Suite (COMPLETE — Zero Live Mutations)

**Scope:** Full end-to-end validation of every write workflow by intercepting Supabase REST/RPC/Edge Function calls with Playwright `page.route()` and deterministic fixtures (`e2e/fixtures/mock-data.ts`).

**Stage 1 Completed (2027-01-02) — T19 Coupon Validation (`e2e/customer/coupon-validation.spec.ts`):**
- **Status:** **6 / 6 passed** (`safety-guard.spec.ts` **3 / 3 passed**, `npm test` **114 / 114**, `npm run check` **0 errors / 0 warnings**, `npm run build` **54 pages**).
- **Fixture:** Added `e2e/fixtures/mock-data.ts` (synthetic cart item & `validate_coupon` response builders; zero real coupons or customer data).
- **Verified Contract (`POST /rest/v1/rpc/validate_coupon`):**
  - Request body: strictly `{ p_code: string, p_subtotal: number }` (uppercased/trimmed, zero customer PII; blank input never calls RPC).
  - Success (`200`): `{ valid: true, code, description, discount_type, discount_value, discount_amount, category_slug, product_id }`.
  - Invalid (`200`): `{ valid: false, message }`.
  - Actual SQL rate limit (`20270102000001_rate_limiting_and_data_cleanup.sql:135-136`): HTTP `200` `{ valid: false, message: "Too many coupon checks. Please wait a few minutes and try again." }`. Also verified HTTP `429` error handling.
- **Scenarios Covered:** A. valid coupon + discount + remove; B. invalid coupon; C1. SQL rate-limit contract (`200`); C2. HTTP `429` rate limit; D. strict payload/no-PII contract + blank client-side check; E. transient HTTP `500` retry recovery (`attempts: 1 → 2`).
- **Safety Verification:** `safety-guard.ts` remained active and unmodified; every `validate_coupon` call was intercepted locally via LIFO `page.route()`; `unexpectedWrites === []`; zero Edge Function invocations; zero DB/Storage writes.

**Stage 2 Completed (2027-01-02) — T21 Mocked Checkout & Order Placement (`e2e/customer/checkout-order.spec.ts`):**
- **Status:** **3 / 3 passed** (`safety-guard.spec.ts` **3 / 3**, T19 **6 / 6** — 12/12 in 30.8s; `npm test`, `npm run check`, `npm run build` verified).
- **Fixtures:** Extended `e2e/fixtures/mock-data.ts` with `MOCK_CHECKOUT_CUSTOMER`, `MOCK_ORDER_NUMBER`, and `mockOrderConfirmation()` (reusing `MOCK_CART_ITEM` / `MOCK_CART_SUBTOTAL`).
- **Verified Contract (`POST /rest/v1/rpc/create_store_order`):**
  - Request JSON: `{ p_idempotency_key: "cart-<uuid>", p_customer: { name, email, phone, billing_address, notes, coupon_code, redeem_points }, p_items: [...], p_attribution: { traffic_source, utm_source, utm_medium, utm_campaign, landing_page } }`. Client sends **no** prices, discounts, or totals (server-authoritative).
  - Response JSON (`200`): `{ duplicate, order_number, order_status, payment_status, subtotal_amount, combo_discount, combo_summary, coupon_code, coupon_discount, coupon_warning, points_redeemed, points_discount, total_amount, customer_name, customer_email, customer_phone, billing_address, customer_notes, created_at, items }`.
  - Side-effect calls isolated locally: `POST /functions/v1/order-notifications` (`{ order_number, idempotency_key }`), `POST /rest/v1/rpc/upsert_abandoned_cart` (`p_consent: false`, null PII, `p_converted_order_number`), and `POST /functions/v1/telegram-notify` (on checkout failure only).
- **Idempotency Behavior:** `_idempotencyKey` (`cart-<uuid>`) is generated on page load, reset only on cart/coupon/points change or **after order success**. Double-submit while in flight is blocked by `_submitting` + disabled button (`Placing order…`). Retry after transient HTTP `500` **reuses the exact same `p_idempotency_key`**.
- **Scenarios Covered:** A/B/E/F. successful checkout + exact SQL RPC contract + Edge Function/abandoned-cart isolation + cart clear + `/order-confirmation?order=...` redirect + reload safety; C1. duplicate submit while pending ignored; C2/D. HTTP `500` error preserves cart, blocks redirect, intercepts `telegram-notify`, and retry reuses same idempotency key.
- **Safety Verification:** Every write endpoint (`create_store_order`, `upsert_abandoned_cart`, `order-notifications`, `telegram-notify`) was explicitly intercepted locally via `page.route()` (never `route.continue()`); `safety-guard.ts` stayed active and unmodified; `unexpectedWrites === []`; zero live DB/Storage/Edge calls.

**Stage 3 Completed (2027-01-02) — T23 Mocked Order Photo Delivery & Retry (`e2e/customer/order-photo-retry.spec.ts`):**
- **Status:** **3 / 3 passed** independently (14.4s) and **15 / 15 passed** combined with `safety-guard` (3), T19 (6), and T21 (3) in 39.6s (`npm test` **114 / 114**, `npm run check` **0 errors / 0 warnings**, `npm run build` **54 pages**).
- **Fixtures:** Extended `e2e/fixtures/mock-data.ts` with `SYNTHETIC_CHILD_PNG_BUFFER`, `MOCK_CUSTOMIZED_PHOTO_ITEM`, `MOCK_PHOTO_ORDER_NUMBER`, and `mockPhotoOrderConfirmation()`.
- **Verified Photo & Retry Contract (`POST /functions/v1/order-notifications`, `multipart/form-data`):**
  - Checkout-time delivery (`js/cart.js:1161-1200`): `action="send_order_photos"`, `order_number`, `idempotency_key` (same as `create_store_order`), `photo_1` (synthetic PNG `File`).
  - Confirmation-page retry (`src/pages/order-confirmation.astro:121-196`): adds `is_retry="1"`, sends same `order_number`, `photo_retry_key` (as `idempotency_key`), and `photo_1` blob hydrated from IndexedDB.
- **IndexedDB & Cleanup Behavior (`hbl_cart_photos_v1`, store `files`, keyed by `cart_key`):**
  - Persists `{ name, type, lastModified, blob }` across navigation and reload; hydrated via `hydratePendingPhotos()`.
  - Missing required photo blocks checkout before `create_store_order` with exact validation message.
  - Photo delivery failure keeps the order successful, clears `localStorage.hbl_v3_cart`, retains IndexedDB photo + `photo_delivery_warning: true`, `photo_delivery_status: 'failed'`, and `photo_retry_key` in `sessionStorage.hbl_last_order`.
  - Failed manual retry keeps `#ocRetryPhotosBtn` enabled, preserves IndexedDB, and creates zero duplicate orders.
  - Successful manual retry clears IndexedDB `files`, removes `photo_retry_key`, sets `photo_delivery_warning: false` / `photo_delivery_status: 'emailed'`, hides retry button, and creates zero duplicate orders.
- **Uncovered Case (Phase 3):** Private `child-photos` Storage upload (`js/cart.js:1278`) executes only for authenticated Google OAuth sessions (`authUser && authUser.id`); deferred to Phase 3 with dedicated test accounts.
- **Safety Verification:** Every write-capable endpoint (`create_store_order`, `upsert_abandoned_cart`, `order-notifications` JSON + multipart, `telegram-notify`) intercepted locally via `page.route()`; `safety-guard.ts` untouched; `unexpectedWrites === []`; zero live DB/Storage/Edge calls.

**Stage 4 Completed (2027-01-02) — T26 Mocked Customer Profile Update & Monthly Limit (`e2e/customer/profile-update.spec.ts`):**
- **Status:** **5 / 5 passed** independently (13.0s) and **20 / 20 passed** combined with `safety-guard` (3), T19 (6), T21 (3), and T23 (3) in 51.0s (`npm test` **114 / 114**, `npm run check` **0 errors / 0 warnings**, `npm run build` **54 pages**).
- **Fixtures:** Extended `e2e/fixtures/mock-data.ts` with synthetic non-JWT `mockSupabaseSession()`, `mockGetMyProfileRow()`, `mockGetMyBeePointsRow()`, `mockUpdateMobileSuccess()`, `MOCK_MOBILE_MONTHLY_LIMIT_ERROR`, and `mockUpdateAddressSuccess()`.
- **Verified Contracts (SQL migrations + `src/pages/profile.astro`):**
  - `POST /rest/v1/rpc/get_my_profile` (`20261229000015_bill_of_supply_address_and_manual_orders.sql:50-98`): `{}` → `[{ mobile, mobile_updated_at, next_edit_at, can_edit_mobile, email, full_name, address }]`.
  - `POST /rest/v1/rpc/update_my_profile_mobile` (`20261229000013_fix_profile_sync_name_email.sql:70-126`): `{ p_mobile: "<10 digits>" }` → `[{ mobile, mobile_updated_at, next_edit_at, can_edit_mobile: false }]`. Monthly limit raises PostgreSQL `P0001` (HTTP `400`): `"Mobile number can only be edited once per month. Next edit available after <DD Mon YYYY>."`.
  - `POST /rest/v1/rpc/update_my_profile_address` (`20261229000015_bill_of_supply_address_and_manual_orders.sql:104-137`): `{ p_address: "<10..1000 chars>" }` → `[{ address, updated_at }]`.
  - Side effect on mobile save: `POST /functions/v1/telegram-notify` (`profile_updated`) — explicitly mocked locally.
- **Monthly-Limit Verification:** Tested both client lock (`can_edit_mobile: false` disables `#profEditMobileBtn` and blocks forced submit with `0` RPC calls) and server `P0001` rejection (`is-err` displayed, UI & `localStorage` unchanged, unsaved input preserved).
- **Deferred to Phase 3:** Real Google OAuth authentication & live Postgres `FOR UPDATE` 30-day lock enforcement on `customer_profiles`.
- **Safety Verification:** Every RPC (`get_my_profile`, `get_my_bee_points`, `update_my_profile_mobile`, `update_my_profile_address`), `/auth/v1/**`, and `telegram-notify` intercepted locally via `page.route()`; `safety-guard.ts` untouched; `unexpectedWrites === []`; zero live DB/auth/Edge calls.

**Stage 5 Completed (2027-01-02) — T28 Mocked Customer Reviews & Review Notification (`e2e/customer/customer-review.spec.ts`):**
- **Status:** **7 / 7 passed** independently (23.5s) and **27 / 27 passed** combined with `safety-guard` (3), T19 (6), T21 (3), T23 (3), and T26 (5) in 1m25s (`npm test` **114 / 114**, `npm run check` **0 errors / 0 warnings**, `npm run build` **54 pages**).
- **Fixtures:** Extended `e2e/fixtures/mock-data.ts` with `MOCK_REVIEW_INPUT`, `MOCK_REVIEW_VALIDATION_ERROR`, and `MOCK_REVIEW_NOTIFY_403`.
- **Verified Contracts (`src/pages/write-review.astro` + `supabase/functions/review-notify/index.ts`):**
  - `POST /rest/v1/customer_reviews`: `{ name, location, phone, child_info, category, product_name, overall_rating, ratings_json, choices_json, open_feedback, parent_quote, media_link, status: 'pending' }` → `201 Created` (`return=minimal`).
  - `POST /functions/v1/review-notify`: `{ name, location, contact, child_info, category (human label), product, overall_rating, aspect_ratings, highlights, review, suggestions, media_link, website }` → `200 { ok: true }` (non-blocking: review stays saved if notification returns `403`/`500`/`502`).
- **Known Application Findings (Confirmed & NOT Fixed in T28):**
  1. `supabase/functions/review-notify/index.ts:95` **still** queries `.eq("parent_name", name)`, whereas `public.customer_reviews` column is **`name`** (`write-review.astro:612` inserts `{ name }`), causing production review email notifications to fail with HTTP `403` (`"Matching pending review not found."`).
  2. `src/pages/write-review.astro:606-607` disables `#wrSubmitBtn` while pending (blocking UI double-clicks), but lacks an explicit JS `_submitting` guard in the `submit` handler against programmatic duplicate dispatches.
- **Deferred / Not Applicable:** No email format regex exists on the optional `"Mobile / Email"` text field (`#revPhone`); live RLS INSERT enforcement (`status='pending'`, `media_link` regex) and real Resend delivery belong to Phase 3.
- **Safety Verification:** Both `/rest/v1/customer_reviews` and `/functions/v1/review-notify` explicitly intercepted locally via `page.route()`; `safety-guard.ts` untouched; `unexpectedWrites === []`; zero live DB/Edge/email calls.

**Stage 6 Completed (2027-01-02) — T29 Mocked Website Enquiry Submission (`e2e/customer/website-enquiry.spec.ts`):**
- **Status:** **7 / 7 passed** independently (26.7s, wall-clock 29s) and **34 / 34 passed** combined with `safety-guard` (3), T19 (6), T21 (3), T23 (3), T26 (5), and T28 (7) in 1.6m (`workers: 1`).
- **Existing Checks:** `npm test` **114 / 114 passed** (167.47ms), `npm run check` **0 errors, 0 warnings, 30 hints** (110 files), `npm run build` **54 pages built in 3.04s** (+ `copy-assets.mjs` asset/route check passed), secret scan **0 hits**.
- **Files Created / Modified:** Created `e2e/customer/website-enquiry.spec.ts`; extended `e2e/fixtures/mock-data.ts` with synthetic `MOCK_ENQUIRY_INPUT`, `MOCK_ENQUIRY_ID`, `mockEnquirySuccess()`, `MOCK_ENQUIRY_VALIDATION_ERROR`, and `MOCK_ENQUIRY_RATE_LIMIT_ERROR`. Existing T19/T21/T23/T26/T28 fixtures and `e2e/fixtures/safety-guard.ts` untouched.
- **Verified Contract (`POST /rest/v1/rpc/submit_website_enquiry` — `src/pages/enquiry.astro:510` & `supabase/migrations/20270102000001_rate_limiting_and_data_cleanup.sql:188-246`):**
  - Request JSON (7 exact SQL params): `{ p_name, p_email, p_phone, p_subject, p_product_interest, p_message, p_attribution: { utm_source, utm_campaign, landing_page } }` (optional fields `null` when empty; `landing_page` defaults to `'/enquiry.html'`).
  - Success (`200`): `{ "ok": true, "enquiry_id": "<uuid>" }`. Resets form & char counter (`0 / 2500`), hides `#enqFormWrap`, displays `#enqSuccessView` (`Enquiry Received!`), exposes `#enqResetBtn`.
  - Validation error (`400`, PostgreSQL `P0001`): e.g. `{ code: "P0001", details: null, hint: null, message: "Please enter a valid email address." }` (also validates name, email/phone required, and message required).
  - Rate-limit error (`400`, PostgreSQL `P0001` — 5 / 10 min per IP & contact): `"Too many enquiries submitted. Please wait a few minutes and try again."` (or contact-specific variant `"Too many enquiries submitted for this contact. Please wait a few minutes and try again."`).
  - Anti-spam / consent / notifications: No honeypot field, no consent checkbox, and **no** Edge Function, email, or Telegram notification invoked from `/enquiry.html`.
- **Scenarios Covered:** A & H. successful enquiry + exact 7-param RPC payload + form reset + zero Edge Function/notification calls; B. client-side validation (empty, missing email/phone, invalid email, short phone `< 10` digits, missing message) with `0` RPC calls; C. UI duplicate-click guard while pending (`#enqSubmit` disabled, `Sending…`, `1` call); D. server-side validation error (`400 P0001`) preserves input & hides success; E. rate-limit error (`400 P0001`) shows guidance & hides success; F. backend HTTP `500` preserves data & succeeds on retry (`2` calls); G. network failure (`abort('failed')`) shows error, preserves data & recovers on retry (`2` calls).
- **Discovered Application Findings (Documented Only — NOT Fixed in T29):**
  1. `src/pages/enquiry.astro:510`: `client.rpc('submit_website_enquiry', ...)` has no `try/catch` wrapper (currently `@supabase/supabase-js` v2 resolves network aborts as `{ error }`, so retry works cleanly, but an unexpected thrown exception would leave `#enqSubmit` disabled).
  2. `src/pages/enquiry.astro:506-507`: Duplicate submission relies on `btn.disabled = true; btn.textContent = 'Sending…';` with no JS `_submitting` flag guarding against programmatic duplicate `submit` events.
  3. Minor mismatch: frontend accepts phone strings with `>= 10` digits (`src/pages/enquiry.astro:491`), whereas SQL truncates digits to `left(v_phone_raw, 15)` (`20270102000001_rate_limiting_and_data_cleanup.sql:206`).
  4. Legacy `/product.html` (`js/product.js:820`) also calls `submit_website_enquiry` (T29 covers canonical `/enquiry.html`).
- **Pre-existing Unresolved Findings (Still Open, Untouched):** `supabase/functions/review-notify/index.ts:95` (`parent_name` vs `name` column mismatch), `js/admin/core.js:391-392` (`onAuthChange` parameter mismatch with `js/auth.js:58`), and `src/pages/write-review.astro:606-607` (no JS `_submitting` guard).
- **Deferred to Phase 3:** Real server-side `check_rate_limit` enforcement against `api_rate_limits` (5 / 10 min per IP & contact), live `customer_enquiries` INSERT verification, and legacy `/product.html` enquiry path (`js/product.js:820`).
- **Safety Verification:** Every `submit_website_enquiry` call was intercepted locally via `page.route()` (never `route.continue()`); `safety-guard.ts` remained active and unmodified; `blocked_edge_function === []`; `unexpectedWrites === []`; zero live DB/Storage/Edge/email/Telegram calls.

**Stage 7 Completed (2027-01-02) — T31 Admin Executive Dashboard (`e2e/admin/dashboard.spec.ts`):**
- **Status:** **9 / 9 passed** independently (`10.8s`, wall-clock `13s`) and **43 / 43 passed** combined with `safety-guard` (3), T19 (6), T21 (3), T23 (3), T26 (5), T28 (7), and T29 (7) in `1.7m` (`workers: 1`).
- **Existing Checks:** `npm test` **114 / 114 passed** (`163.88ms`), `npm run check` **0 errors, 0 warnings, 30 hints** (110 files), `npm run build` **54 pages built in `2.75s`** (+ `copy-assets.mjs` asset/route verification).
- **Files Created / Modified:** Created `e2e/admin/dashboard.spec.ts`; extended `e2e/fixtures/mock-data.ts` with synthetic `MOCK_ADMIN_USER`, `mockAdminSession()`, `mockAdminAllowlistRows()`, `mockDashboardSummary()` (all 26 SQL keys), `mockEmptyDashboardSummary()`, `MOCK_DASHBOARD_RPC_ERROR`, `MOCK_ADMIN_AUTH_RPC_ERROR`, and `mockInjectionDashboardSummary()`. All T19–T29 fixtures and `e2e/fixtures/safety-guard.ts` untouched.
- **Verified Contracts (`js/admin/core.js`, `js/admin/dashboard.js`, `supabase/migrations/20261229000006_fix_dashboard_metrics_statuses.sql`, `20270101000003_fix_bug005_email_verified.sql`, `20261221000003_modular_admin_schema.sql`):**
  - Auth/session: `localStorage` key `sb-ahoxenaspjpnddpnctss-auth-token` + `https://ahoxenaspjpnddpnctss.supabase.co/auth/v1/**` (mocked locally).
  - Admin check: `POST /rest/v1/rpc/is_hbl_admin` (`{}`) → `boolean`.
  - Owner check: `POST /rest/v1/rpc/is_hbl_owner` (`{}`) → `boolean`.
  - Directory read: `GET /rest/v1/admin_allowlist?select=email%2Crole%2Cdisplay_name%2Cis_active&order=role.desc` → `[{ email, role, display_name, is_active }]`.
  - Summary RPC: `POST /rest/v1/rpc/get_v2_dashboard_summary` (`{ p_days: 7 | 30 | 90 | 365 }`) → 26-key JSONB (`days`, order/revenue/notification/customer/theme/product/variant/review/session/event counts, plus `recent_orders`, `popular_themes`, `top_sources` arrays).
  - Boot & refresh call frequency: initial `/admin` load fires **2** `get_v2_dashboard_summary` calls (both `p_days: 30` — one from `core.js:loadNotifications()`, one from `dashboard.js:loadDashboard()`); changing `#dashDays` fires **1** call with the selected `p_days` (notifications do NOT re-fetch); clicking `#dashRefresh` fires **2** calls (selected `p_days` for dashboard + `p_days: 30` for notifications).
- **Scenarios Covered:** A. authorized render (all 8 KPIs, profile, recent orders, popular themes, traffic, inventory, exact contracts); B. date-range selector (`7/30/90/365`, exact `p_days`, 1 call per change); C. refresh (`p_days: 7` + independent `p_days: 30` notification refresh); D. empty zero-data states & zero `pageerror`s; E. RPC HTTP `500` error display, KPI clear, & refresh recovery; F. notification popover badge (`12`), 4 exact links (`/admin/orders#pending`, `/admin/settings#telegram`, `/admin/reviews`, `/admin/inventory#stock`), & empty-alert state; G. authorization denial (`is_hbl_admin = false`) blocks dashboard/owner/allowlist fetches; H. authorization RPC error shows denied/error gate & blocks dashboard fetches; I. HTML/script injection escaping (`window.__hblXssHit === false`, `0` injected DOM nodes).
- **Application Findings Observed (Documented Only — NOT Fixed in T31):**
  1. `js/admin/dashboard.js:11-17`: On `res.error`, `#dashKpis` is cleared, whereas `#dashRecentOrders`, `#dashPopularThemes`, `#dashTraffic`, and `#dashInventory` are **not** cleared (so a failure after a prior successful load would retain stale cards beneath the error banner).
  2. `js/admin/core.js:391-392`: Pre-existing `HBLAuth.onAuthChange` callback signature mismatch `(event, session)` vs `js/auth.js:58` `(user, session)` remains unresolved.
  3. `js/admin/core.js:209` + `js/admin/dashboard.js:84`: On initial load with default `30` days, `get_v2_dashboard_summary({ p_days: 30 })` is intentionally called twice (once by `loadNotifications()`, once by `loadDashboard()`); not a bug, documented for contract accuracy.
- **Deferred to Phase 3:** Live Google OAuth sign-in, real `is_hbl_admin()` / `is_hbl_owner()` / `auth.users.email_confirmed_at` enforcement, and live `get_v2_dashboard_summary` SQL aggregation parity against real orders/analytics.
- **Safety Verification:** Test-level LIFO `page.route()` mocks intercepted `/auth/v1/**`, `is_hbl_admin`, `is_hbl_owner`, `admin_allowlist*`, and `get_v2_dashboard_summary` locally (never `route.continue()`); `safety-guard.ts` remained active and unmodified; `allowedSupabaseReads === []`, `blocked_edge_function === []`, `unexpectedWrites === []` across all 9 tests.

**Stage 8 Completed (2027-01-02) — T32 Admin Analytics & Business Intelligence (`e2e/admin/analytics.spec.ts`):**
- **Status:** **12 / 12 passed** independently (`14.5s`, wall-clock `16s`), standalone `safety-guard.spec.ts` **3 / 3 passed** (`3.0s`), and **55 / 55 passed** combined with `safety-guard` (3), T19 (6), T21 (3), T23 (3), T26 (5), T28 (7), T29 (7), and T31 (9) in `1.9m` (`workers: 1`).
- **Existing Checks:** `npm test` **114 / 114 passed** (`158.73ms`), `npm run check` **0 errors, 0 warnings, 30 hints** (110 files), `npm run build` **54 pages built in `2.86s`** (+ `copy-assets.mjs` asset/route verification).
- **Files Created / Modified:** Created `e2e/admin/analytics.spec.ts`; extended `e2e/fixtures/mock-data.ts` with `mockAnalyticsSummary()`, `mockBiAnalyticsResponse()`, `mockEmptyBiAnalyticsResponse()`, `mockIncompleteBiAnalyticsResponse()`, `mockInjectionBiAnalyticsResponse()`, `mockCsvSafetyBiAnalyticsResponse()`, and `MOCK_ANALYTICS_RPC_ERROR` (reusing T31 admin session/allowlist fixtures). `e2e/fixtures/safety-guard.ts` and all T19–T31 specs untouched.
- **Verified Contract (`POST /rest/v1/rpc/get_v2_bi_analytics` — latest definition `supabase/migrations/20261229000008_fix_bi_analytics_rpc.sql`, superseding `20261225000009_phase5_analytics_bi.sql`):**
  - Request JSON: `{ p_from: "<YYYY-MM-DD>T00:00:00.000+05:30" | null, p_to: "<YYYY-MM-DD>T23:59:59.999+05:30" | null, p_source: string | null }` (`'all'` mapped to `null`).
  - Response JSONB (12 top-level keys): `summary` (19 keys: `visitors`, `sessions`, `returning_sessions`, `product_views`, `add_to_cart`, `checkout_started`, `total_orders`, `completed_orders`, `pending_orders`, `cancelled_orders`, `revenue`, `revenue_paid`, `aov`, `unique_buyers`, `new_buyers`, `repeat_buyers`, `repeat_pct`, `conversion_rate`, `avg_order_frequency`), `funnel`, `sources`, `ai_sources`, `products_sales`, `products_viewed`, `categories`, `age_groups`, `editions`, `daily`, `devices`, `browsers`.
  - Filtering note: `20261229000008_fix_bi_analytics_rpc.sql` applies `v_src` (`p_source`) across all subqueries (`ai_sources`, `products_sales`, `products_viewed`, `categories`, `age_groups`, `editions`, `devices`, `browsers`) and counts `'product_view'`, while `prior_buyers` intentionally checks all prior orders regardless of source.
- **Scenarios Covered (A–L):** A. authorized load & 6 KPI cards; B. all 6 selectable date presets (`today`, `yesterday`, `last_7`, `this_month`, `prev_month`, `last_30`) with exact IST timestamps; C. custom `#anFrom`/`#anTo` switching preset to `custom` (no extra call on re-selecting `custom`); D. all 13 traffic source options (`all` → `null`); E. all 5 tabs, hash sync, direct hash load, browser back/forward, invalid hash fallback; F. complete rendering across Overview/Funnel/SVG chart, Traffic & AI, Products/Categories/Age/Editions, Customers KPIs, Devices & Browsers; G. empty response zero KPIs & empty states (`0` `pageerror`s); H. HTTP `500` error banner, retained stale data, and recovery; I. network failure (`abort('failed')`) & recovery; J. malformed/incomplete response (`summary: null`, missing arrays/fields) without uncaught crash; K. HTML/script injection escaping across all sections (`__hblXssHit === false`, `0` injected DOM nodes; `renderBars()` normalizes `_` → ` ` before `A.esc()`); L. CSV export (`honeybee-traffic-attribution.csv`) escaping commas/quotes/newlines, neutralizing leading `=`/`+`/`-`/`@`, empty header-only export, `0` extra network calls.
- **Application Bugs Discovered (Documented Only — NOT Fixed in T32):**
  1. `js/admin/analytics.js:100-104`: On `res.error`, `#anError` displays a hardcoded message instructing to apply `20261225000009_phase5_analytics_bi.sql` (outdated; latest is `20261229000008_fix_bi_analytics_rpc.sql`) even on transient HTTP `500`/network errors, and does **not** clear prior KPIs, tables, charts, or `state.data`.
  2. `js/admin/analytics.js:111,114,134`: Missing null/undefined fallbacks cause literal `"undefined completed · undefined pending"`, `"undefined / undefined buyers"`, and `"undefined%"` when `summary` is `null` or `conv_rate` is omitted.
  3. `js/admin/analytics.js:16-39`: `applyPreset()` computes calendar math in browser local timezone before formatting in `Asia/Kolkata` (`Intl.DateTimeFormat`), which can drift by a day for non-IST browser timezones around midnight.
  4. `js/admin/analytics.js:186-187`: No client-side validation prevents selecting an inverted custom date range (`p_from > p_to`).
  5. `js/admin/analytics.js:121-126`: Empty `funnel` array renders an empty `<div class="hba-funnel"></div>` with no empty-state message.
  6. `js/admin/analytics.js:73-74`: SVG `<title>` interpolates `r.sessions` without `A.esc()` (safe when numeric).
- **Incomplete / Deferred Coverage:** Live SQL aggregation parity (`get_v2_bi_analytics`), real Google OAuth admin auth, and `prior_buyers` cross-source logic verification against live data are deferred to Phase 3.
- **Safety Verification:** Test-level LIFO `page.route()` mocks intercepted `/auth/v1/**`, `is_hbl_admin`, `is_hbl_owner`, `admin_allowlist*`, `get_v2_dashboard_summary`, and `get_v2_bi_analytics` locally (never `route.continue()`); `safety-guard.ts` remained active and unmodified; `allowedSupabaseReads === []`, `blocked_edge_function === []`, `unexpectedWrites === []` across all 12 tests.

**Stage 9 Completed (2027-01-02) — T33 Admin Inventory Management (`e2e/admin/inventory.spec.ts`):**
- **Status:** **18 / 18 passed** independently (`27.9s`, wall-clock `31s`), standalone `safety-guard.spec.ts` **3 / 3 passed** (`2.6s`), and **73 / 73 passed** combined with `safety-guard` (3), T19 (6), T21 (3), T23 (3), T26 (5), T28 (7), T29 (7), T31 (9), and T32 (12) in `2.4m` (`workers: 1`).
- **Existing Checks:** `npm test` **114 / 114 passed** (`181.32ms`), `npm run check` **0 errors, 0 warnings, 30 hints** (110 files), `npm run build` **54 pages built in `2.33s`** (+ `copy-assets.mjs` asset/route verification).
- **Files Created / Modified:** Created `e2e/admin/inventory.spec.ts`; extended `e2e/fixtures/mock-data.ts` with `MOCK_INV_IDS`, `mockInventoryCategories()`, `mockInventoryProducts()`, `mockInventoryAdjustments()`, `mockInventoryWithManyVariations()`, `mockInventoryInjectionFixtures()`, `MOCK_INVENTORY_ERROR`, and `MOCK_DELETE_BLOCKED_ERROR` (reusing T31 admin session/allowlist fixtures). `e2e/fixtures/safety-guard.ts` and all T19–T32 specs untouched.
- **Verified Contracts (`js/admin/inventory.js`, `src/pages/admin/inventory.astro`, `20261223000001_dynamic_catalog_and_storage.sql`, `20261225000006_phase2_inventory_archive_and_stock.sql`):**
  - Initial reads: `GET /rest/v1/products?select=*,product_age_groups(*),product_variations(*),product_images(*),product_included_items(*)...`, `GET /rest/v1/product_categories?select=*&order=sort_order.asc`, `GET /rest/v1/inventory_adjustments?select=*&order=created_at.desc&limit=100`, plus `get_v2_dashboard_summary({ p_days: 30 })` for header notifications.
  - Table writes: `POST`/`PATCH /rest/v1/products`, `POST`/`PATCH`/`DELETE /rest/v1/product_age_groups`, `product_variations`, `product_images`, `product_included_items`, and `POST`/`PATCH /rest/v1/product_categories`.
  - `POST /rest/v1/rpc/admin_duplicate_product` (`{ p_product_id }`, `20261225000006:106`) → `{ ok, product_id, slug, name }`.
  - `POST /rest/v1/rpc/admin_delete_product_safe` (`{ p_product_id }`, `20261223000001:566`) → `{ deleted, product_id, product_name, unreferenced_storage_paths }` (raises `P0001` if referenced in `order_items`).
  - `POST /rest/v1/rpc/admin_bulk_update_prices` (`{ p_updates: [{ kind, id, price, discount_price }] }`, `20261225000006:234`) → `{ ok, updated }`.
  - `POST /rest/v1/rpc/admin_adjust_variation_stock` (`{ p_variation_id, p_new_qty, p_reason }`, `20261223000001:636`) → `{ variation_id, previous_qty, new_qty, delta }`.
  - `POST /rest/v1/rpc/admin_adjust_product_stock` (`{ p_product_id, p_new_qty, p_reason }`, `20261225000006:49`) → `{ product_id, previous_qty, new_qty, delta }`.
  - Edge Function (isolated locally): `POST /functions/v1/telegram-notify` (`{ action: 'event', event_type: 'low_stock_alert', metadata: { items } }`).
- **Scenarios Covered (A–S):** A. admin auth denial; B & C. initial load, 6 KPIs, Theme Books tab & exact read contracts; D/E/F. Ocean Kits, Divine Stories (`Std`/`Cust`), Return Gifts (`MOQ`), Charts tabs; G. Theme Book Standard/Customized/Age-wise image steps & live Storefront Preview switching; H. product creation validation (empty name, discount > price, duplicate slug) & exact POST contracts; I. product editing (slug readonly), active toggle, reorder ▲/▼, archive, & duplicate RPC; J. safe delete cancel safeguard, order-referenced block error toast, & safe delete RPC; K. variation & product-level price/stock validation & RPCs; L. bulk price drawer percent/flat preview & `admin_bulk_update_prices` payload (note: bulk stock update is not implemented); M. search, status filter (`archived`/`featured`), Stock matrix filters, & variation pagination (`PAGE_SIZE = 24`); M2. Categories CRUD drawer & Stock Audit Log tab; N. empty states with `0` `pageerror`s; O. `products` GET `500` migration warning banner; P. HTML/script injection escaping (`__hblXssHit === false`, `0` injected DOM nodes); Q. duplicate submit guard (`#edSaveBtn` disabled/`Saving…` → `1` POST); R1. CSV import validation (missing name, duplicate slug) & draft insert; R2. CSV exports (`honeybee-theme_books.csv`, `honeybee-variations.csv`) formula neutralization & `0` network calls; S. low-stock Telegram alert mocked locally.
- **Application Bugs Discovered (Documented Only — NOT Fixed in T33):**
  1. `js/admin/inventory.js:173-179`: `renderStats()` omits a `Charts` KPI card (even though `charts` is in `PRODUCT_TABS`) and counts **archived** products inside category KPI counts (`byCat()`).
  2. `js/admin/inventory.js:126`: If `product_categories` or `inventory_adjustments` fails while `products` succeeds, the error is silently swallowed (`cRes.data || []`, `aRes.data || []`).
  3. `js/admin/inventory.js:654-659`: Product-level stock Save always sends `PATCH /rest/v1/products` for `low_stock_threshold` even when unchanged, calls `admin_adjust_product_stock` even if `rawQty` equals existing `stock_qty`, and lacks an in-flight disabled guard.
  4. `js/admin/inventory.js:349-350,367,483,676,1919-1923,1994-1997`: Move, duplicate, bulk-apply, delete, variation-save, and category-submit buttons lack disabled/in-flight guards against rapid double clicks.
  5. `js/admin/inventory.js:440-445`: Bulk price preview allows variations to clamp down to `₹0`, whereas SQL `admin_bulk_update_prices` clamps variations to `greatest(1, v_price)`.
  6. `js/admin/inventory.js:234`: `detailColHtml()` renders `'—'` for the `charts` tab.
  7. `js/admin/inventory.js:560`: CSV import does not validate that `category_slug` matches an existing category before inserting.
- **Unsupported / Deferred Coverage:** Bulk **stock** adjustment UI is not implemented in `inventory.js`. Real image compression/upload to Supabase Storage (`product-images` bucket) and `safeRemoveStoragePaths` deletion, live SQL RLS enforcement, and live Telegram alert delivery are deferred to Phase 3.
- **Safety Verification:** Test-level LIFO `page.route()` mocks intercepted `/auth/v1/**`, `/storage/v1/**`, `/functions/v1/telegram-notify`, all RPCs, and all PostgREST endpoints locally (never `route.continue()`); `safety-guard.ts` remained active and unmodified; `allowedSupabaseReads === []`, `blocked_edge_function === []`, `unexpectedWrites === []` across all 18 tests.

- **T33.1 Defect Remediation Completed (2027-01-02) — All 7 T33 Inventory Defects Fixed (`js/admin/inventory.js` + `e2e/admin/inventory.spec.ts`):**
  - **Status:** **25 / 25 passed** independently (`42.4s`, wall-clock `45s`), standalone `safety-guard.spec.ts` **3 / 3 passed** (`2.6s`), and **80 / 80 passed** combined across all Phase 2 suites (`2.6m`, `workers: 1`).
  - **Existing Checks:** `npm test` **114 / 114 passed** (`160.41ms`), `npm run check` **0 errors, 0 warnings, 30 hints** (110 files), `npm run build` **54 pages built in `2.03s`**.
  - **7 Defects Resolved in `js/admin/inventory.js`:**
    1. **KPI calculations (`renderStats()`):** Added missing `Charts` KPI card (now 7 KPIs) and excluded `is_archived` products from `byCat()` counts while preserving low-stock & out-of-stock formulas.
    2. **Independent loading failures (`loadAll()`):** Tracked `state.errors.{products,categories,adjustments}` and `state.loaded.categories` independently; per-tab error alerts with in-page `Retry` buttons (`[data-inv-retry]`) prevent silent empty arrays and never hide healthy tabs/data.
    3. **Product-level stock Save (`renderProductStockTable()`):** Compares `thr !== curThr` and `newQty !== curQty` before issuing `PATCH /rest/v1/products` or `admin_adjust_product_stock` (unchanged Save sends 0 requests), disables Save (`Saving…`), prevents double clicks, and restores original input values on error.
    4. **Mutation in-flight guards (`_inFlight` + button disable):** Added immediate disable + `try/finally` restoration across product move up/down, duplicate, bulk price apply, delete, variation save, and category create/edit submit buttons.
    5. **Bulk price minimum (`openBulkPriceDrawer()`):** Parameterized `computeNewPrice(base, minFloor)` so variations preview and submit with floor `₹1` (matching SQL `greatest(1, v_price)`), while simple products retain floor `₹0`.
    6. **Charts details column (`detailColHtml()`):** Implemented Charts rendering using real storefront attributes (`attrs.subject`, `attrs.topic`, `attrs.age_group`, image count, `stock_qty`), falling back safely to `'Chart'` when omitted, escaped via `A.esc()`.
    7. **CSV category validation (`openCsvImportDrawer()`):** Validates `category_slug` against loaded `state.categories` (rejecting unknown categories with row-specific error `Unknown category "..."`), handles empty CSVs, and blocks import when categories failed to load.
  - **New Regression Tests Added (`T33.1-1` to `T33.1-7`):** Zero/mixed/archived KPIs + Charts KPI; independent category/audit load errors + Retry recovery; unchanged/threshold-only/qty-only/error-restore/double-click product stock Save; in-flight guards across all 6 mutations; bulk price `₹1` variation / `₹0` product bounds; rich/minimal/XSS Charts details; mixed/empty/unloaded-categories CSV import. Updated `B & C.` KPI assertions from 6 → 7 cards and Theme Books count from 3 → 2.
  - **Remaining Limitations (Not Changed in T33.1):** Omitted optional `discount_price` / `stock_qty` CSV columns (where header itself is absent) still evaluate `undefined !== ''` as `true` in `openCsvImportDrawer` *(resolved in T33.2 below)*; bulk **stock** adjustment UI remains unimplemented; real Storage WebP uploads/deletes and live Telegram delivery remain deferred to Phase 3.
- **T33.2 CSV Import Hardening Completed (2027-01-02) (`js/admin/inventory.js` + `e2e/admin/inventory.spec.ts`):**
  - **Root Cause:** In `openCsvImportDrawer()`, `obj.discount_price !== ''` and `obj.stock_qty !== ''` evaluated `undefined !== ''` as `true` when those optional headers were absent from the CSV, producing `NaN` for `discount_price` and coercing missing/invalid `stock_qty` to `0`. `Number('')` also let empty `base_price` become `0`.
  - **Fix Implemented (`js/admin/inventory.js:606-650`):** Detected header presence (`hasBaseCol`, `hasDiscountCol`, `hasStockCol`), initialized missing cells to `''`, treated absent/empty `discount_price` and `stock_qty` as `null`, required non-empty numeric `base_price >= 0`, allowed explicit valid `0` values (`base_price: 0`, `discount_price: 0`, `stock_qty: 0`), and rejected non-integer/negative/non-numeric `stock_qty` with `'Invalid stock_qty'`. Preserved category validation and all existing CSV import behavior.
  - **Regression Test Added (`T33.2`, cases A–H):** Standard full-template CSV, absent `discount_price` (`null`), absent `stock_qty` (`null`), absent both (`null`, `null`, Return Gift MOQ `10`), explicit empty optionals (`null`), valid `0` values (`0`), invalid numerics (`base_price` empty/`abc`, `discount_price` `xyz`/`>base`, `stock_qty` `ten`/`-2`/`2.5`), and unknown category (`bogus`/`nonexistent_cat`), asserting exact `POST /rest/v1/products` payloads.
  - **Results:** Independent T33 suite **26 / 26 passed** (`45.1s`, `T33.2` `2.9s`); standalone `safety-guard.spec.ts` **3 / 3 passed** (`3.3s`); combined Phase 2 suite **81 / 81 passed** (`2.6m`, `workers: 1`); `npm test` **114 / 114 passed** (`159.64ms`); `npm run check` **0 errors, 0 warnings, 30 hints** (110 files); `npm run build` **54 pages built in `2.60s`** (pre-build `2.34s`).

**Stage 10 Completed (2027-01-02) — T34 Admin Media Library (`e2e/admin/media-library.spec.ts` + Defect Remediation):**
- **Status:** **9 / 9 passed** independently (`15.0s`), standalone `safety-guard.spec.ts` **3 / 3 passed** (`2.5s`), and **90 / 90 passed** combined across all Phase 2 suites (`2.8m`, `workers: 1`).
- **Existing Checks:** `npm test` **114 / 114 passed** (`161.09ms`), `npm run check` **0 errors, 0 warnings, 31 hints** (110 files), `npm run build` **54 pages built in `2.08s`** (pre-build `3.36s`).
- **Files Created / Modified:** Created `e2e/admin/media-library.spec.ts`; extended `e2e/fixtures/mock-data.ts` with `mockStorageFolderMap()`, `mockMediaRefTables()`, and `MOCK_STORAGE_ERROR`; fixed verified defects in `js/admin/media.js` and `js/admin/media-library.js`. `e2e/fixtures/safety-guard.ts` and all T19–T33.2 specs untouched.
- **Verified Storage & RPC Contracts (`js/admin/media.js`, `js/admin/media-library.js`, `supabase/migrations/20270101000009_fix_bug058_db_hygiene.sql`):**
  - Bucket: `product-images` (public read, admin-only write; 7 root folders scanned recursively: `theme-based`, `ocean-kits`, `divine-stories`, `return-gifts`, `charts`, `homepage`, `categories`).
  - List: `POST /storage/v1/object/list/product-images` (`{ prefix, limit: 200, sortBy }`).
  - Upload: `POST /storage/v1/object/product-images/<folder>/<ts>-<rnd>.webp` + paired `_thumb.webp` (auto-converted via Canvas WebP, max 20 MB input, max 5 MB output; PDF/unsupported MIME rejected client-side).
  - Delete: `POST /rest/v1/rpc/is_storage_path_referenced` (`{ p_bucket, p_path }`) → `DELETE /storage/v1/object/product-images` (`{ prefixes: [...] }`) only when unreferenced.
  - Upload-failure alert (isolated locally): `POST /functions/v1/telegram-notify` (`{ action: 'event', event_type: 'image_upload_failed', ... }`).
  - Reference scan tables: `products`, `product_images`, `product_included_items`, `site_content`, `product_categories`.
- **Verified Defects Fixed:**
  1. `js/admin/media-library.js`: `listFolderRecursive()` silently swallowed Storage list errors (rendering empty state instead of error). Now records `state.loadErrors`, renders explicit error/warning banner with working `Retry` button, and preserves healthy folders.
  2. `js/admin/media.js:304-325` + `media-library.js`: `safeRemoveStoragePaths()` treated `is_storage_path_referenced` RPC errors identically to `refRes.data === true` (`skipped++`), causing UI to falsely claim `"image is still referenced"`. Now fails closed and returns `{ removed, skipped, errors, error }`, surfacing the real RPC error.
  3. `js/admin/media-library.js`: Upload dropzone and delete buttons lacked in-flight guards; failed uploads previously clobbered error status and needlessly called `loadFiles()`. Now guards concurrent upload/delete/load/scan operations, disables file input/buttons while pending, preserves error messages, and only reloads after at least 1 upload succeeds.
  4. `js/admin/media-library.js`: `navigator.clipboard.writeText()` lacked `.catch()`, risking unhandled promise rejections when clipboard access is denied. Now falls back to displaying the URL toast.
- **Scenarios Covered (A–N):** A. admin auth denial (`0` Storage calls); B. existing records, KPIs, folder/search filters, preview drawer & clipboard fallback; C/G/M. valid PNG → WebP + `_thumb.webp` upload path contract; D/E. PDF, GIF, and `> 20 MB` rejection (`0` uploads); H. upload failure error, `telegram-notify` isolation, grid preserved & retry recovery; I/N. cancel safeguard, referenced-file protection & orphan delete; J. ref-check RPC `500` & Storage `DELETE 500` preserve records and show real errors; K. upload & delete in-flight guards; L. full/partial Storage list failures + `Retry`, empty state, & `Check References` (`_thumb.webp` pairing + ref filtering).
- **Not Implemented / Deferred to Phase 3:** No `media_assets` metadata table, multi-select bulk delete, or alt-text/rename/move UI exists in `/admin/media`. `scanReferences()` checks the 5 catalog/content tables (backend `is_storage_path_referenced` additionally checks `order_items.selected_image_url`, so safe delete protects historical orders). Real Storage uploads/deletes, real WebP byte size verification against bucket limits, and live Telegram failure alerts are deferred to Phase 3.
- **Safety Verification:** Test-level LIFO `page.route()` mocks intercepted `/auth/v1/**`, `/functions/v1/telegram-notify`, `/storage/v1/**`, RPCs, and reference tables locally (never `route.continue()`); `safety-guard.ts` untouched; `allowedSupabaseReads === []`, `blocked_edge_function === []`, `unexpectedWrites === []` across all 9 tests.

**Stage 11 Completed (2027-01-02) — T35 Admin Orders Management (`e2e/admin/orders.spec.ts` + Defect Remediation):**
- **Status:** **10 / 10 passed** independently (`19.3s`), standalone `safety-guard.spec.ts` **3 / 3 passed** (`2.5s`), and **100 / 100 passed** combined across all Phase 2 suites (`3.1m`, `workers: 1`).
- **Existing Checks:** `npm test` **114 / 114 passed** (`168.90ms`), `npm run check` **0 errors, 0 warnings, 31 hints** (110 files), `npm run build` **54 pages built in `2.05s`** (pre-build `3.15s`).
- **Files Created / Modified:** Created `e2e/admin/orders.spec.ts`; extended `e2e/fixtures/mock-data.ts` with `MOCK_ORD_IDS`, `mockAdminOrders()`, `mockAdminOrdersMany()`, `mockOrderExpenses()`, `mockManualOrderProducts()`, `mockOrderStatusHistory()`, and `mockManualOrderCreatedResponse()`; fixed verified defects in `js/admin/orders.js`. `e2e/fixtures/safety-guard.ts` and all T19–T34 specs untouched.
- **Verified Contracts (`js/admin/orders.js`, `src/pages/admin/orders.astro`, `20270101000008_fix_bug026_manual_order_stock.sql`, `20261225000007_phase3_orders_and_production.sql`):**
  - Reads: `GET /rest/v1/orders?select=*,order_items(*),notification_logs(*)&order=created_at.desc&limit=500`, `GET /rest/v1/order_expenses?select=*`, `GET /rest/v1/order_status_history?select=*&order_id=eq.<id>&order=changed_at.desc`, `GET /rest/v1/products?select=id,name,category_slug,base_price,discount_price&is_archived=eq.false...` (manual order quick-pick).
  - Manual order creation: `POST /rest/v1/rpc/admin_create_manual_order` (`{ p_payload }`) — server computes `subtotal_amount`, clamps `manual_discount <= subtotal`, computes `total_amount`, optionally deducts stock.
  - Status & payment update (9-arg): `POST /rest/v1/rpc/admin_update_order` (`{ p_order_id, p_order_status, p_payment_status, p_admin_notes, p_status_note, p_courier_name, p_tracking_number, p_tracking_url, p_bee_points_awarded }`). Supported statuses: 14 `STATUSES`, 4 `PAY_STATUSES` (`unpaid`, `pending`, `paid`, `refunded`).
  - Dispatch meta: `POST /rest/v1/rpc/admin_update_order_dispatch_meta` (`{ p_order_id, p_estimated_dispatch_date, p_cancellation_reason }`).
  - Bulk status update: `POST /rest/v1/rpc/admin_bulk_update_order_status` (`{ p_order_ids, p_order_status, p_note }`).
  - Private costs upsert: `POST /rest/v1/order_expenses?on_conflict=order_id`.
  - Edge Functions (isolated locally): `POST /functions/v1/order-notifications` and `POST /functions/v1/telegram-notify`.
- **Verified Defects Fixed in `js/admin/orders.js`:**
  1. **Missing Retry & silent `order_expenses` error (`loadOrders()`):** Added `Retry` button on orders load failure and visible error toast when `order_expenses` fails to load (without hiding healthy orders).
  2. **Dispatch-meta error toast overwritten (`#ordUpdateForm` submit):** Previously `A.toast('Order updated', 'ok')` immediately overwrote `A.toast('Order saved, but dispatch/cancellation details failed: ...', 'err')`. Now preserves the warning toast when `metaRes.error` occurs.
  3. **Stale status-history race (`openOrderDrawer()`):** Rapidly switching from Order A (slow history) to Order B could overwrite Order B's `#odHistory`. Added `_activeDrawerOrderId` guard.
  4. **Missing mutation in-flight guards (`_inFlight` + button disable):** Added guards across `#coForm` (manual create), `#ordUpdateForm` (status/payment save), `#ordBulkApplyBtn` (bulk update), and `#ordExpenseForm` (private costs save).
  5. **Manual order client validation (`#coForm`):** Added trimmed checks for name, normalized 10–15 digit phone, email format, billing address, non-empty item name, integer qty `1..500`, and unit price `>= 0` before calling RPC.
  6. **Malformed print-doc safety (`openPrintDoc()`):** Guarded `Array.isArray(o.order_items)` and `o.order_status || '—'` / `o.payment_status || '—'`.
- **Scenarios Covered (A–G):** A1. auth denial (`0` reads); A2. listing KPIs, inline profit, tabs, filters, Reset, search & pagination (`PAGE_SIZE = 15`); A3. empty state, orders GET `500` + Retry, & expenses GET `500` notice; B. full order details breakdown & stale-history race protection; C1/C2. manual order validation, live totals/words, exact RPC + `order-notifications` isolation, HTTP `500` retry & double-click guard; D/E. 9-arg `admin_update_order`, isolated order/payment status, tracking URL validation, double-click guard, dispatch-meta error toast preservation, `telegram-notify` isolation & cancel confirm; D2. bulk status cancel & RPC payload; F. Bill of Supply invoice & Packing Slip popups (`@media print`, Indian words, zero cross-customer leakage); G. HTML/script escaping (`__hblXssHit === false`) & private `order_expenses` upsert.
- **Not Implemented / Remaining Observations / Deferred to Phase 3:** No customer autocomplete picker, no hard-delete order UI (cancel/refund only), no server-side pagination, and no separate payment-only RPC exist. Manual-order `#coStatus` dropdown includes `cancelled`/`refunded` even though SQL resets them to `order_received` on create (documented, not changed). Live `admin_create_manual_order` / `admin_update_order` stock & Bee Points reversals, live signed child-photo URLs, and live email/Telegram delivery are deferred to Phase 3.
- **Safety Verification:** Test-level LIFO `page.route()` mocks intercepted `/auth/v1/**`, `/functions/v1/order-notifications`, `/functions/v1/telegram-notify`, all RPCs, and all PostgREST tables locally (never `route.continue()`); `safety-guard.ts` untouched; `allowedSupabaseReads === []`, `blocked_edge_function === []`, `unexpectedWrites === []` across all 10 tests.

**Stage 12 Completed (2027-01-02) — T36 Admin Production & Procurement (`e2e/admin/production.spec.ts`, `e2e/admin/procurement.spec.ts`):**
- **Status:** Production **6 / 6 passed** independently (10.5s); Procurement **7 / 7 passed** independently (13.0s); standalone `safety-guard.spec.ts` **3 / 3 passed** (3.7s); combined Phase 2 suite (14 specs, `--workers=1`) **113 / 113 passed** (3.9m, 0 failed, 0 skipped, 0 flaky); `npm test` **114 / 114 passed**; `npm run check` **0 errors, 0 warnings, 31 hints** (110 files); `npm run build` **54 page(s) built** (2.59s).
- **Fixtures:** Appended synthetic T36 fixtures (`MOCK_PROD_IDS`, `mockProductionOrders`, `mockProductionHistory`, `MOCK_PRC_IDS`, `mockRawMaterials`, `mockMaterialMovements`, `mockProcurementActiveOrders`) to `e2e/fixtures/mock-data.ts` without altering T19–T35 fixtures.
- **Verified Production Contracts (`src/pages/admin/production.astro`, `js/admin/production.js`, `20261225000007_phase3_orders_and_production.sql`):**
  - Queue read: `GET /rest/v1/orders?select=id,order_number,customer_name,order_status,payment_status,production_stage,production_assigned_to,production_started_at,production_completed_at,estimated_completion_date,production_notes,created_at,order_items(product_name_snapshot,product_type,age_band,child_name,quantity)&not.order_status=in.(cancelled,refunded)&order=created_at.asc&limit=500`.
  - History read: `GET /rest/v1/production_history?select=*&order_id=eq.<id>&order=changed_at.desc`.
  - Stage update RPC (6-arg): `POST /rest/v1/rpc/admin_update_production` (`{ p_order_id, p_stage, p_assigned_to, p_estimated_completion_date, p_notes, p_history_note }`) → `{ ok, order_id, production_stage, production_started_at, production_completed_at }`. Enforces `is_hbl_admin()` and keeps `payment_status` strictly separate.
- **Verified Defects Fixed in `js/admin/production.js`:**
  1. `loadQueue()`: Added `_inFlight.load` guard, disabled `#prodRefreshBtn` while refreshing, cleared stale `#prodStats` / `state.orders` on error, tracked `state.error` so tab switches do not overwrite the error state, and added a working `#prodRetryBtn`.
  2. `openProductionDrawer()` `#prodForm` submit: Added `_inFlight.save` guard and disabled submit button (`Saving…`) with `try/finally`; form inputs remain preserved on RPC error.
  3. `openProductionDrawer()` `production_history` fetch: Added `_activeOrderId` guard to prevent stale responses from overwriting a newly opened drawer, replaced silent `hRes.error` fallback (`"No production history yet."`) with an explicit error alert and `#prodHistRetryBtn`.
- **Production Scenarios Covered (A–F):** A. auth denial (`0` reads); B. SELECT contract, 6 KPIs, 7 tabs + hash sync, staff filter, search & Refresh; C. empty state & `orders` GET `500` + Retry recovery; D. 6-arg RPC payload, separate `payment_status`, form preservation on error & double-click guard; E. stale `production_history` race protection & visible history error + Retry; F. HTML/script escaping (`__hblXssHit === false`).
- **Verified Procurement Contracts (`src/pages/admin/procurement.astro`, `js/admin/procurement.js`, `20261225000012_phase8_procurement.sql`):**
  - Reads: `GET /rest/v1/raw_materials?select=*&order=category.asc,name.asc`, `GET /rest/v1/raw_material_movements?select=*&order=created_at.desc&limit=200`, `GET /rest/v1/orders?select=order_number,order_status,order_items(item_kind,quantity,material)&order_status=in.(confirmed,payment_confirmed,processing,production_started,quality_check,packed,ready)`.
  - Material CRUD: `POST /rest/v1/raw_materials`, `PATCH /rest/v1/raw_materials?id=eq.<id>`.
  - Stock movement RPC: `POST /rest/v1/rpc/admin_record_material_movement` (`{ p_material_id, p_movement_type: 'purchase'|'consumption'|'adjustment', p_qty, p_unit_cost, p_vendor, p_reference, p_note }`) → `{ ok, material_id, previous_qty, new_qty, delta }`.
  - Low-stock alert Edge Function (isolated locally): `POST /functions/v1/telegram-notify` (`action: 'event'`, `event_type: 'low_stock_alert'`, active low-stock items only).
- **Verified Defects Fixed in `js/admin/procurement.js`:**
  1. `loadAll()`: Replaced silent `mvRes.error` / `oRes.error` empty-array swallowing and early return on `mRes.error` with independent `state.errors` per tab, `—` placeholders for failed KPIs, explicit error alerts with `[data-prc-retry]` buttons, and `_inFlight.load` guard.
  2. `openMaterialDrawer()` `#rmForm`: Added trimmed non-empty validation for `name` and `unit`, finite non-negative checks for `min_stock_level`/`unit_cost`, and `_inFlight.material` + disabled submit button (`Saving…`) guard.
  3. `openMovementDrawer()` `#mvForm`: Added finite `p_qty > 0` and `p_unit_cost >= 0` checks and `_inFlight.movement` + disabled submit button (`Saving…`) guard.
  4. `sendLowStockAlert()`: Added `_inFlight.alert` + disabled `#prcAlertBtn` (`Sending…`) guard.
- **Procurement Scenarios Covered (A–G):** A. auth denial (`0` reads); B. KPIs (excluding inactive low-stock items), filters, search, 3 tabs + hash sync, movements & active-order estimates (`*25` sheets, `*15` pouches, sleeves); C. independent GET `500` errors per tab with Retry without hiding healthy tabs; D. whitespace validation, exact `POST`/`PATCH` payloads, form preservation on error & double-click guard; E. invalid qty/cost checks, exact movement RPC payload, insufficient stock error & double-click guard; F. `telegram-notify` isolation (inactive excluded) & double-click guard; G. HTML/script escaping (`__hblXssHit === false`).
- **Missing / Unsupported Features (Documented, Not Invented):** Production has no standalone batch creation, delete, task checklist, or server-side pagination (`.limit(500)`). Procurement has no standalone Suppliers table/CRUD, no Purchase Orders/tax/goods-receipt workflow, no `adjustment` UI button, no material delete button, and no pagination.
- **Safety Verification:** Every `/auth/v1/**`, `/functions/v1/**`, RPC, and PostgREST request was intercepted locally via LIFO `page.route()` (never `route.continue()`); `safety-guard.ts` untouched; `unexpectedWrites === []`, `blocked_edge_function === []`, `allowedSupabaseReads === []` across all 13 T36 tests.

**Stage 13 Completed (2027-01-02) — T37 Admin CRM & Customer Enquiries (`e2e/admin/crm.spec.ts`):**
- **Status:** Independent CRM **7 / 7 passed** (15.9s); standalone `safety-guard.spec.ts` **3 / 3 passed** (3.1s); combined Phase 2 suite (15 specs, `--workers=1`) **120 / 120 passed** (4.1m, 0 failed, 0 skipped, 0 flaky); `npm test` **114 / 114 passed**; `npm run check` **0 errors, 0 warnings, 31 hints** (110 files); `npm run build` **54 page(s) built** (2.32s).
- **Fixtures:** Appended synthetic T37 fixtures (`MOCK_CRM_IDS`, `mockCrmAuthProfiles`, `mockCrmBeePointsCustomers`, `mockCrmOrders`, `mockCrmEnquiries`, `mockCrmFollowups`, `mockCrmSegmentationRules`) to `e2e/fixtures/mock-data.ts` without modifying T19–T36 fixtures.
- **Verified Contracts (`src/pages/admin/crm.astro`, `js/admin/crm.js`, `20261229000016_fix_create_store_order_coupons_and_crm_clear.sql`, `20261225000008_phase4_crm_and_enquiries.sql`, `20261221000001_initial_v2_schema.sql`):**
  - `POST /rest/v1/rpc/admin_list_customer_profiles` (no args; returns `auth_user_id`, `email`, `auth_email`, `full_name`, `mobile`, `address`, `mobile_updated_at`, `created_at`, `last_sign_in_at`).
  - `POST /rest/v1/rpc/admin_update_customer_profile` (`{ p_auth_user_id, p_mobile, p_email, p_full_name, p_address }`). Note: SQL explicitly allows `''` to clear optional fields on auth profiles; `NULL` preserves.
  - `GET/POST/PATCH /rest/v1/bee_points_customers` (`?id=eq.<id>` for edit).
  - `GET /rest/v1/orders?select=order_number,user_id,customer_name,customer_email,customer_phone,customer_notes,total_amount,order_status,payment_status,traffic_source,created_at,order_items(item_kind,quantity)&order=created_at.desc&limit=800`.
  - `GET/POST/PATCH /rest/v1/customer_enquiries` (`?id=eq.<id>` for edit; statuses: `new`, `contacted`, `interested`, `follow_up`, `converted`, `lost`).
  - `GET/POST/PATCH /rest/v1/enquiry_followups` (`?id=eq.<id>` for `status: 'done'`).
  - `GET/POST /rest/v1/store_settings` (`key: 'crm_segmentation_rules'`).
- **Verified Defects Fixed in `js/admin/crm.js`:**
  1. `loadAll()` / `renderStats()` / tab renderers: Replaced silent swallowing of 5 of 6 read errors (`bee_points_customers`, `admin_list_customer_profiles`, `customer_enquiries`, `enquiry_followups`, `store_settings`) and missing Retry buttons with independent `state.errors`, `—` KPI placeholders, per-tab error alerts with `[data-crm-retry]`, and `_inFlight.load` guard.
  2. `normalizeMobile()`: Fixed `.slice(0, 10)` silent truncation of 11+ digit numbers (now strips leading `91` only for 12-digit inputs and rejects invalid lengths cleanly).
  3. Validation across forms: Rejected whitespace-only name for Bee Points-only edit and Add Customer (`#ncForm`), whitespace-only `name`/`message` and invalid `email`/`next_followup_at` on enquiries (`#enqManageForm`), and whitespace-only `note` or invalid date on follow-ups (`#fuAddForm`).
  4. In-flight / double-submit guards: Added `_inFlight` guards + disabled button labels (`Saving…`) on `#crmEditProfForm`, `#segRuleForm`, `#enqManageForm`, `#fuAddForm`, `#ncForm`, and per-ID `_fuDoneInFlight` on `[data-fu-done]`.
- **Scenarios Covered (A–G):** A. auth denial (`0` CRM reads); B. unified Google account grouping, KPIs excluding cancelled orders, search, 5 tabs + hash sync, Segmentation rules upsert & Order Contacts; C. independent GET `500` errors with `—` KPIs & Retry recovery to empty states; D. profile drawer details, mobile/email/name validation, exact 5-arg RPC & `bee_points_customers` PATCH, error preservation, double-click guard & Add Customer POST; E. enquiry status filter, validations, exact `POST`/`PATCH`, error preservation & double-click guard; F. follow-up validation, exact `POST` (`400` retry recovery), double-click guard on create & `Mark Done`; G. HTML/script escaping across all 5 views + drawer (`__hblXssHit === false`).
- **Missing / Unsupported Features (Documented, Not Invented):** No pagination (`.limit(500)`/`.limit(800)`), no delete customer/enquiry or cancel follow-up UI, no follow-up history list inside the Manage Enquiry drawer (shown in Follow-ups tab only), no enquiry-to-customer linking, no bulk enquiry actions, and no separate status-only RPC. Live `customer_profiles` sync to `/profile` & `/cart` is deferred to Phase 3.
- **Numbering Reconciled:** `TEST_COVERAGE_MATRIX.md` aligned so `T36` = Admin Production & Procurement, `T37` = Admin CRM & Enquiries, and `T38`–`T39` remain pending.
- **Safety Verification:** Every `/auth/v1/**`, `/functions/v1/**`, RPC, and PostgREST request was intercepted locally via LIFO `page.route()` (never `route.continue()`); `safety-guard.ts` untouched; `unexpectedWrites === []`, `blocked_edge_function === []`, `allowedSupabaseReads === []` across all 7 T37 tests.

**Stage 14 Completed (2027-01-02) — T38 Admin Marketing, Loyalty & Reviews (`e2e/admin/marketing-loyalty-reviews.spec.ts`):**
- **Status:** Independent T38 **12 / 12 passed** (25.1s); standalone `safety-guard.spec.ts` **3 / 3 passed** (3.5s); combined Phase 2 suite (16 specs, `--workers=1`) **132 / 132 passed** (4.2m, 0 failed, 0 skipped, 0 flaky); `npm test` **114 / 114 passed**; `npm run check` **0 errors, 0 warnings, 31 hints** (110 files); `npm run build` **54 page(s) built** (2.49s).
- **Fixtures:** Appended synthetic T38 fixtures (`MOCK_T38_IDS`, `mockAdminCoupons`, `mockAdminCouponUsages`, `mockAdminBundleRules`, `mockLoyaltyCustomers`, `mockLoyaltyTransactions`, `mockAdminReviews`) to `e2e/fixtures/mock-data.ts` without modifying T19–T37 fixtures.
- **Verified Contracts:**
  - Coupons (`20261222000002_coupons_and_points_checkout.sql`): `GET/POST/PATCH /rest/v1/coupons` (`?code=eq.<code>`), `GET /rest/v1/coupon_usages` (`.limit(500)`). Checkout `validate_coupon` contract untouched.
  - Bundle Pricing (`20261226000001_divine_combo_pricing_rules.sql`, `20261229000009_fix_p2_points_coupons_combos.sql`): `GET/POST/PATCH/DELETE /rest/v1/bundle_pricing_rules` (`?id=eq.<id>`), `UNIQUE (category_slug, edition_type, min_qty)`, `min_qty` 2..100, `combo_price >= 0`. Storefront DP `compute_bundle_discount` untouched.
  - Bee Points (`20261221000001_initial_v2_schema.sql`, `20261229000009_fix_p2_points_coupons_combos.sql`): `GET/POST /rest/v1/bee_points_customers`, `GET /rest/v1/bee_points_transactions`, `GET /rest/v1/store_settings?key=eq.loyalty_rules`, `POST /rest/v1/rpc/record_bee_points_transaction` (`{ p_customer_id, p_tx_type, p_points_delta, p_order_amount, p_order_ref, p_notes }` — rejects `0` delta & negative balance).
  - Reviews (`20261221000001_initial_v2_schema.sql`): `GET/PATCH /rest/v1/customer_reviews` (`?id=eq.<id>`; statuses `pending`, `approved`, `rejected`; writes `moderated_by`, `moderated_at`).
- **Verified Defects Fixed:**
  1. `js/admin/marketing.js`: Added `state.errors` across all 8 reads with `—` KPI placeholders, `[data-mkt-retry]` error alerts, and `_inFlight.load` guard; fixed `#cpForm` silent coercion (`Math.max(1, ...)`), whitespace/duplicate code rejection, finite range checks, and `_inFlight.coupon` guard; fixed `#cbForm` whitespace label, `min_qty` 2..100, price/savings checks, duplicate `(category_slug, edition_type, min_qty)` guard, `_inFlight.combo` guard, and `_cbDelInFlight` delete guard.
  2. `js/admin/loyalty.js`: Replaced early return on `cRes.error` and silent `tRes.error`/`rRes.error` fallbacks with independent `state.errors`, `—` KPI placeholders, `[data-bp-retry]` alerts, and `_inFlight.load` guard; added `#bpTxForm` non-zero integer/amount/notes validation + `_inFlight.tx` double-submit guard; added `#bpNewCustForm` whitespace/10-digit mobile/email/opening-points validation + `_inFlight.addCustomer` guard.
  3. `js/admin/reviews.js`: Added `_inFlight.load` guard, cleared stale `#revStats` + added `#revRetryBtn` on load failure, added per-ID `_reviewInFlight` double-click guard in `updateReview()`, guarded missing `A.getState().user`, and added `safeRating()` to prevent `NaN / 5`.
- **Known Finding Preserved (NOT modified):** `supabase/functions/review-notify/index.ts:95` still queries `.eq("parent_name", name)` instead of column `name` on `public.customer_reviews` (affects customer submission email notifications only; does not affect Admin `/admin/reviews` moderation). Requires separate approval to fix.
- **Unsupported / Remaining Gaps:** No coupon delete UI (deactivate via `is_active: false`), no coupon `product_id` selector in admin drawer, no pagination on coupons/combos/loyalty/reviews (capped with `warnIfTruncated`), no dedicated review-text edit drawer. Campaigns/Referrals/Abandoned Carts/Automation write flows remain light-covered (load errors tracked independently).
- **Safety Verification:** Every `/auth/v1/**`, `/functions/v1/**`, RPC, and PostgREST request was intercepted locally via LIFO `page.route()` (never `route.continue()`); `safety-guard.ts` untouched; `unexpectedWrites === []`, `blocked_edge_function === []`, `allowedSupabaseReads === []` across all 12 T38 tests.

**Stage 15 Completed (2027-01-02) — T39 Admin Finance, Content & Settings (`e2e/admin/finance-content-settings.spec.ts`):**
- **Status:** Independent T39 **15 / 15 passed** (31.3s); standalone `safety-guard.spec.ts` **3 / 3 passed** (2.9s); combined Phase 2 suite (17 specs, `--workers=1`) **147 / 147 passed** (4.4m, 0 failed, 0 skipped, 0 flaky); `npm test` **114 / 114 passed**; `npm run check` **0 errors, 0 warnings, 31 hints** (110 files); `npm run build` **54 page(s) built** (2.17s).
- **Fixtures:** Appended synthetic T39 fixtures (`MOCK_T39_IDS`, `mockFinanceOrders`, `mockFinanceOrderExpenses`, `mockOperatingExpenses`, `mockSiteContentRows`, `mockContentCategories`, `mockStoreSettingsRows`, `mockAllowlistDirectory`) to `e2e/fixtures/mock-data.ts` without altering T19–T38 fixtures.
- **Verified Contracts:**
  - Finance (`20261225000003_admin_finance_and_expenses.sql`, `20261225000010_phase6_finance_receipts.sql`): `GET /rest/v1/orders`, `GET/POST /rest/v1/order_expenses?on_conflict=order_id`, `GET/POST/PATCH/DELETE /rest/v1/operating_expenses`, private Storage bucket `expense-receipts` (`POST`, `createSignedUrl` 180s, `DELETE`).
  - Content (`20261223000001_dynamic_catalog_and_storage.sql`): `GET/POST/PATCH/DELETE /rest/v1/site_content` (hero slides, promo banner, section headers), `GET/PATCH /rest/v1/product_categories`.
  - Settings & Owner Allowlist (`20261221000003_modular_admin_schema.sql`, `20270101000009_fix_bug058_db_hygiene.sql`): `GET/POST /rest/v1/store_settings`, `GET /rest/v1/admin_allowlist`, `POST /rest/v1/rpc/admin_manage_allowlist` (`p_action: 'upsert'|'remove'`, enforces `is_hbl_owner()` + min-1-active-owner guard).
- **Verified Defects Fixed:**
  1. `js/admin/finance.js`: Added `state.errors` across `orders`, `orderExpenses`, `opex` with `—` KPI placeholders, `[data-fin-retry]` alerts, and `_inFlight.load` guard; added valid `YYYY-MM-DD` date, non-negative finite amount, and whitespace description validation on `#finOpexForm`; added `_inFlight.opex`, `_inFlight.orderCost`, and `_delInFlight` guards; added `!r.data.signedUrl` guard on receipt preview.
  2. `js/admin/content.js`: Replaced silent `cRes.error` and retry-less `sRes.error` with independent `state.errors`, `[data-cnt-retry]` alerts, and `_inFlight.load` guard; added `_inFlight.heroSave`, `_heroDelInFlight`, `_inFlight.promo`, `_secInFlight`, `_catInFlight` guards, `1..20` card-limit validation, and safe `userEmail()`.
  3. `js/admin/settings.js`: Added `state.settingsLoaded` enforcement inside `#setStoreForm` and `#setProdForm`, in-flight guards across all 4 settings forms plus `#admPermForm`/`#apRemove`, explicit email/URL/integer validation, `if (!A.getState().isOwner)` defensive check in `openAdminDrawer()`, and explicit `#admRetryBtn` error alert on `admin_allowlist` load failure.
- **Safety Verification:** Every `/auth/v1/**`, `/functions/v1/**`, `/storage/v1/**`, RPC, and PostgREST request was intercepted locally via LIFO `page.route()` (never `route.continue()`, zero `unrouteAll()`); `safety-guard.ts` untouched; `unexpectedWrites === []`, `blocked_edge_function === []`, `allowedSupabaseReads === []` across all 15 T39 tests.

**Phase 2 Summary:**
- All planned customer mocked workflows (**T19, T21, T23, T26, T28, T29**) and all planned admin mocked workflows (**T31, T32, T33–T33.2, T34, T35, T36, T37, T38, T39**) are **COMPLETE** (**147 / 147 passed, 0 failed, 0 skipped, 0 flaky**).
- **Phase 3 has NOT been started** — awaiting explicit owner approval before any live isolated write testing.

**Exit Criteria:**
- Exact request payloads verified against SQL migration signatures (prevents regressions like missing columns or renamed RPC parameters).
- Zero live DB writes, zero emails, zero Telegram alerts.

---

## Phase 3 — Controlled Write, Live Sync & Authenticated RLS Suite (Explicit Approval Required)

**Gate:** Must be explicitly approved **after** Phase 1 & 2 are green and dedicated test accounts/prefixes (`PRODUCTION_DATA_SAFETY.md` §4) are provisioned.

**Prerequisites:**
- Provision dedicated Test Customer A, Test Customer B, and non-owner Test Admin Google accounts.
- Confirm exact cleanup script/checklist (no service-role key ever enters browser/traces/reports).
- Confirm test notification recipient (or keep Edge Function email/Telegram calls mocked during DB tests).

**Deliverables:**
- Live authenticated read-only checks: T27 (`/my-orders`), T30 (non-admin denied), T31/T35 (real admin dashboards & invoice preview), T42 (cross-customer RLS isolation).
- Sequential (`workers: 1`) isolated write checks with `try/finally` cleanup: T22 (checkout on dedicated `[E2E TEST]` SKU), T25 (login/logout), T26 (test profile edit), T32/T33/T34/T36/T38/T39 (selected critical CRUD + DB→website sync verification).
- Post-run reconciliation check verifying zero leftover `[E2E TEST]` rows or `e2e-test/` storage objects.

---

## Phase 4 — CI Automation & Optional Staging Project (Optional)

**Deliverables:**
- Separate GitHub Actions workflow `.github/workflows/e2e.yml` running **Phase 1 + Phase 2 only** (`safety-guard.ts` enforced) against built `dist/` on PRs and pushes to `main`.
- Upload Playwright HTML report + failure traces as CI artifacts (7–14 day retention).
- **Recommended follow-up:** Provision a separate `honeybee-learning-staging` Supabase project so Phase 3 can run safely on demand or nightly without touching live data.

---

## 5. Summary Timeline & Effort Estimate

| Phase | Dependency | Writes to Supabase? | Focus |
|---|---|---|---|
| **Phase 0** | User review | No | Approve Playwright devDep, Node environment, and next steps |
| **Phase 1** | Phase 0 | **No** | Read-only smoke, security, parity, mobile/desktop regression |
| **Phase 2** | Phase 1 | **No** (mocked) | Customer & Admin write-path payload & UI tests |
| **Phase 3** | Explicit approval + test accounts | **Yes** (isolated, cleaned up) | Live checkout, DB sync, auth session, cross-user RLS |
| **Phase 4** | Phase 1 & 2 proven | **No** (CI runs 1 & 2) | GitHub Actions E2E + optional staging DB |
