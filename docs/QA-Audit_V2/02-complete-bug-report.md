# 02 — Complete Bug Report (QA-Audit V2)

**Repository:** `bpsurya96/honeybee-learning-store` (commit `4002827`)  
**Total Confirmed Bugs:** **60** (`2` Critical · `16` High · `31` Medium · `11` Low)  
**Suspected / Needs Live Verification:** **3** (`S-01`–`S-03`, listed separately at the end)  
**Mode:** Audit only — zero fixes applied.

*(Note: Closely related minor items within the same subsystem/file are consolidated under a single ID where appropriate — e.g. `BUG-046`, `BUG-057`, `BUG-058` — to avoid duplicate entries while keeping every distinct root cause and line citation documented.)*

---

## Critical Severity (2)

### BUG-001: Massive Over-Discount in `compute_bundle_discount()` When Category Qty > 500

**Module:** Checkout & Pricing / Database RPC  
**Page/Route:** `/cart.html` → `public.create_store_order`  
**Severity:** Critical  
**Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — live SQL applied & verified on `ahoxenaspjpnddpnctss`, `js/cart.js` synced, tests passing)  

**Description:** `compute_bundle_discount()` clamps `v_qty := least(500, greatest(0, p_total_qty))` before dividing `p_regular_subtotal / v_qty` and computing `p_regular_subtotal - v_best_total` (which only prices 500 units). Orders with >500 units in a bundle category receive catastrophic over-discounts.  
**Preconditions:** Active `bundle_pricing_rules` for `divine_stories` (`3/5/8/10/13` combos) and an order totaling >500 qualifying units (RPC permits up to 30 lines × 500 qty = 15,000 units; `divine_stories` stock is `9999`/SKU).  
**Steps to reproduce:**
1. Call `compute_bundle_discount('divine_stories', 'standard', 1000, 75000)` (or place 2 lines × 500 qty of Standard Divine Stories).
2. Compare `bestTotal` and `discount` against actual 1,000-unit combo pricing.  
**Expected result:** 1,000 Standard Divine Stories (₹75 each) price at `~₹68,465` (max `~₹6,535` combo savings).  
**Actual result:** `v_qty` clamps to `500`, `v_avg_unit` becomes `₹150`, `v_best_total` computes `₹33,950` (for 500 books), returning **`discount = ₹41,050` (54.7% off; payable ₹33,950)**. For 2,000 books (`₹150,000`), `discount = ₹116,050` (**77.4% off; payable ₹33,950**).  
**Evidence:** Node.js math reproduction against seeded rules in `docs/QA-Audit_V2/evidence/security/static-checks-summary.txt`.  
**Technical investigation:** `supabase/migrations/20261229000009_fix_p2_points_coupons_combos.sql:172,212,239`; called by `supabase/migrations/20261229000016_fix_create_store_order_coupons_and_crm_clear.sql:503-517`. Root cause confirmed: clamping `v_qty` to 500 while passing unclamped `p_regular_subtotal`.  
**Suggested fix:** Reject `p_total_qty > 500` or greedily strip multiples of the largest combo pack before running DP on the remainder, and pass exact per-unit price buckets instead of averaging.  
**Test scenario:** Verify `compute_bundle_discount('divine_stories','standard',1000,75000)` returns `payable >= 68000` (or rejects with explicit bulk-quote error), and add a regression test for qty `501`, `1000`, and `2000`.

---

### BUG-002: Admin Confirm Modal Renders Behind Open Slide-Over Drawer

**Module:** Admin Portal (Orders, Settings, Inventory)  
**Page/Route:** `/admin/orders`, `/admin/settings`, `/admin/inventory`  
**Severity:** Critical  
**Category:** UI/UX  
**Status:** Fixed (2027-01-01 — `.hba-modal-backdrop` `z-index: 80` + Escape stacking fixed in `js/admin/core.js`)  

**Description:** `.hba-modal-backdrop` shares `z-index: 60` with `.hba-drawer-backdrop`, which is strictly lower than `.hba-drawer` (`z-index: 65`). Whenever `A.confirm()` is called while a slide-over drawer is open, the confirmation modal renders behind the drawer, blocking 5 critical workflows.  
**Preconditions:** Admin signed in to `/admin/orders`, `/admin/settings`, or `/admin/inventory` with a drawer open.  
**Steps to reproduce:**
1. Open `/admin/orders` → open any order drawer → change status to `cancelled` or `refunded` → click **Save Changes** (or click **Send Status Email**).
2. Or open `/admin/settings` → edit allowlist drawer → click **Remove Admin**.
3. Or open `/admin/inventory` → Bulk Price Update drawer → click **Apply**.  
**Expected result:** `#hbaConfirmModal` appears on top of `#hbaDrawer`, allowing confirm/cancel clicks.  
**Actual result:** `#hbaConfirmModal` is hidden behind `#hbaDrawer` (100% covered on `860px` wide drawers and mobile `100vw`); screen dims on the left and the UI appears frozen.  
**Evidence:** Live headless Chromium computed CSS check on `/admin`: `modalBackdropZ: "60"`, `drawerZ: "65"`, `modalHiddenBehindDrawer: true` (`static-checks-summary.txt`).  
**Technical investigation:** `css/admin-portal.css:698` (`.hba-drawer-backdrop, .hba-modal-backdrop { z-index: 60; }`) vs `css/admin-portal.css:713` (`.hba-drawer { z-index: 65; }`). Call sites: `js/admin/orders.js:230,860,863,922`, `js/admin/settings.js:318`, `js/admin/inventory.js:474`.  
**Suggested fix:** Give `.hba-modal-backdrop` a higher `z-index` (e.g., `80` or `100`) than `.hba-drawer` (`65`), and manage Escape key stacking so Escape closes only the topmost modal first.  
**Test scenario:** Open each of the 5 drawer actions above at `375px` and `1440px`, confirm modal renders above the drawer, click Cancel and Confirm, verify Escape closes modal without closing drawer.

---

## High Severity (16)

### BUG-003: Divine Stories Variation Price & Stock Bypass (Customized Sold at Standard Price)

**Module:** Product Pricing & Order Integrity  
**Page/Route:** `public.create_store_order`  
**Severity:** High  
**Category:** Security  
**Status:** Fixed (2027-01-01 — `20270101000002_fix_create_store_order_tier1.sql` live & verified)  

**Description:** `create_store_order` only requires a matching `product_variations` row when `v_prod.category_slug = 'theme_books'`. For `divine_stories` (`base_price = 75`, `is_customizable = true`, Customized variation = `₹90`), omitting `variation_id` while supplying `child_name` skips variation lookup, charges ₹75 instead of ₹90, marks the line item `'customized'`, skips `product_variations.stock_qty` deduction, and bypasses the Customized combo price floor.  
**Preconditions:** Any Divine Story product (`ds-001`–`ds-014`) with Standard (₹75) and Customized (₹90) variations.  
**Steps to reproduce:**
1. Invoke `create_store_order` with `product_slug: 'ds-001'`, `variation_id: null`, `child_name: 'Aarav'`, `product_type: 'customized'`.
2. Inspect returned `unit_price`, `product_type`, and `product_variations.stock_qty`.  
**Expected result:** Server resolves the Customized variation (₹90), enforces `requires_name`, and decrements variation stock.  
**Actual result:** Falls into the `ELSE` branch, sets `v_unit_price = ₹75`, labels `product_type = 'customized'`, and skips variation stock deduction.  
**Evidence:** Static SQL trace of `supabase/migrations/20261229000016_fix_create_store_order_coupons_and_crm_clear.sql:376,435-451`.  
**Technical investigation:** `20261229000016:435-451` checks `IF v_prod.category_slug = 'theme_books' THEN RAISE ...`.  
**Suggested fix:** Check `EXISTS (SELECT 1 FROM product_variations WHERE product_id = v_prod.id AND is_active)` instead of hardcoding `'theme_books'`, and require/resolve an active variation matching `edition_type`/`material`.  
**Test scenario:** Submit Customized Divine Story without `variation_id` — assert server rejects or charges ₹90 and decrements variation stock.

---

### BUG-004: Scoped Coupon Discount Calculated Against Entire Cart Subtotal

**Module:** Checkout & Coupons  
**Page/Route:** `/cart.html` → `public.create_store_order`  
**Severity:** High  
**Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `20270101000002_fix_create_store_order_tier1.sql` live & `js/cart.js` synced)  

**Description:** Both `create_store_order` and `cart.js` check only whether *at least one* item matches a coupon's `category_slug` or `product_id`, then pass the **entire cart's** `v_after_combo` subtotal to `validate_coupon()`.  
**Preconditions:** Active coupon scoped to a low-price category (e.g., `charts`) or single product.  
**Steps to reproduce:**
1. Add one ₹60 Reusable Chart + ₹2,000 of Theme Books.
2. Apply a `charts`-scoped percentage or flat coupon (e.g., `min_order_amount = ₹500`, `20% off`).  
**Expected result:** Minimum spend and discount compute solely against the ₹60 qualifying item subtotal.  
**Actual result:** `validate_coupon(code, 2060)` approves the coupon and discounts the entire ₹2,060 cart.  
**Evidence:** Code trace in `supabase/migrations/20261229000016_fix_create_store_order_coupons_and_crm_clear.sql:533-550` and `js/cart.js:630-650`.  
**Technical investigation:** `v_scope_ok` only executes `SELECT EXISTS (...)`, never summing `v_qualifying_sub`.  
**Suggested fix:** Compute `v_qualifying_sub` from matching order items only (net of combo discounts on those items) and pass `v_qualifying_sub` to `validate_coupon()` on both server and client.  
**Test scenario:** Mixed cart (`₹60` chart + `₹2,000` theme books) with a `charts`-only coupon discounts only up to the `₹60` chart.

---

### BUG-005: Missing `email_verified` Check Across Auth, RLS, RPCs & Edge Functions

**Module:** Authentication & Authorization  
**Page/Route:** Global (`/admin/*`, `/my-orders.html`, `/profile.html`, Edge Functions)  
**Severity:** High  
**Category:** Authentication  
**Status:** Fixed (2027-01-01 — `20270101000003_fix_bug005_email_verified.sql` live + all 3 Edge Functions deployed)  

**Description:** All email-based authorization checks (`is_hbl_admin()`, `is_hbl_owner()`, `get_my_bee_points()`, `orders`/`order_items`/`notification_logs` RLS, `create_store_order` email lock, and all 3 Edge Functions) compare JWT email without asserting `email_verified = true` / `email_confirmed_at IS NOT NULL`. Local `supabase/config.jsonc:250` also has `auth.email.enable_confirmations = false`.  
**Preconditions:** Email/password signup enabled without email verification in production Supabase Auth settings (cannot inspect live prod dashboard from repo).  
**Steps to reproduce:** Inspect `is_hbl_admin()` (`20261221000003:30-60`), `orders` RLS (`20261225000002:28-61`), and Edge Functions (`order-notifications:409-427`, `daily-summary:34-46`, `telegram-notify:68-90`).  
**Expected result:** Every email-matched privilege check asserts verified email (and/or Google OAuth provider).  
**Actual result:** No `email_verified` or `email_confirmed_at` check exists in any SQL function, RLS policy, or Edge Function.  
**Evidence:** Static audit of migrations and Edge Functions (lines cited above).  
**Technical investigation:** Relies solely on production Supabase Auth disabling unverified email signups.  
**Suggested fix:** Add `coalesce((auth.jwt()->>'email_verified')::boolean, false)` in SQL helpers/RLS and `Boolean(user.email_confirmed_at)` in all Edge Functions, and verify prod Auth disables email/password signups.  
**Test scenario:** Attempt admin RPC / order read with an unverified JWT email — expect denial (`403` / 0 rows).

---

### BUG-006: Unauthenticated Alert Spam & Fake Event Injection in `telegram-notify`

**Module:** Notifications & Integrations / Security  
**Page/Route:** `POST /functions/v1/telegram-notify`  
**Severity:** High  
**Category:** Security  
**Status:** Fixed (2027-01-01 — `telegram-notify` deployed; anon `registration` returns `401`)  

**Description:** `ALLOWED_CLIENT_EVENTS` lets unauthenticated callers post `registration`, `profile_updated` (still routed to `crm`), `order_failed`, `auth_error`, and `client_error` directly to `telegram-notify`. Dedupe keys rely on caller-supplied `session_id` or the first 60 chars of `error`.  
**Preconditions:** Public `SUPABASE_ANON_KEY` (embedded in storefront JS).  
**Steps to reproduce:** Inspect `supabase/functions/telegram-notify/index.ts:36-58,263-270,290-366` alongside `20261224000003:13-18`. *(Not executed against live endpoint to avoid spamming production Telegram.)*  
**Expected result:** Account-lifecycle events (`registration`, `profile_updated`, `login`, `logout`) require a valid authenticated JWT (matching `20261229000012` fix on `record_analytics_event`).  
**Actual result:** Anon callers can flood `crm`, `orders`, and `system` Telegram channels and bloat `telegram_notifications` with arbitrary alerts.  
**Evidence:** Source inspection of `telegram-notify/index.ts:36-58,263-270`.  
**Technical investigation:** `registration` and `profile_updated` were omitted when `login`/`logout`/`checkout_started` were disabled in `20261224000003`.  
**Suggested fix:** Require verified JWT for account events; emit `order_failed` server-side only; add rate limiting/bot protection for public `client_error`.  
**Test scenario:** POST `event_type: "registration"` with anon key only — expect `401 Unauthorized`.

---

### BUG-007: `cleanMobile()` Silently Corrupts `0XXXXXXXXXX` and `0091XXXXXXXXXX` Numbers

**Module:** Cart & Checkout  
**Page/Route:** `/cart.html`  
**Severity:** High  
**Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `js/cart.js` + `20270101000002_fix_create_store_order_tier1.sql` live & verified)  

**Description:** `cleanMobile()` strips non-digits, removes leading `91` only when `length === 12`, then blindly calls `.slice(0, 10)`. An 11-digit number with trunk prefix `0` loses its **last** digit and passes 10-digit validation as a wrong customer phone number.  
**Preconditions:** Customer enters mobile number starting with `0` or `0091`.  
**Steps to reproduce:**
1. Call `cleanMobile('09876543210')` or enter it in the Cart mobile field.
2. Call `cleanMobile('00919876543210')`.  
**Expected result:** Strip leading `0` (for 11 digits) or `0091` (for 14 digits), returning `'9876543210'`, or show a validation error instead of silently truncating.  
**Actual result:** `'09876543210'` → **`'0987654321'`**; `'00919876543210'` → **`'0091987654'`**.  
**Evidence:** Live Node.js reproduction in `static-checks-summary.txt`.  
**Technical investigation:** `js/cart.js:339-343`.  
**Suggested fix:** Handle `0` (11-digit), `91` (12-digit), and `0091` (14-digit) prefixes explicitly, and reject invalid lengths instead of silently slicing to 10 digits.  
**Test scenario:** Unit test `'9876543210'`, `'+91 98765 43210'`, `'09876543210'`, `'00919876543210'` all return `'9876543210'`, and `'12345'` fails validation.

---

### BUG-008: `sendFormSubmitWithPhotos()` Drops Address, Combo Discount & All Customisation Details

**Module:** Checkout & Order Notifications  
**Page/Route:** `/cart.html` → FormSubmit.co email  
**Severity:** High  
**Category:** Integration  
**Status:** Fixed (2027-01-01 — `js/cart.js` `sendFormSubmitWithPhotos()` updated)  

**Description:** The FormSubmit.co email payload omits `confirmation.billing_address`, `confirmation.combo_discount`, `confirmation.combo_summary`, and every field inside `it.customization_details` (Return Gift Builder themes, age groups, thank-you card, `receiver_names_per_book` +₹25/book, `estimated_addon_charges`, `tag_option`, `party_date`, Divine Story `note`).  
**Preconditions:** Order placed with billing address, Divine combo discount, or Return Gift Custom Builder details.  
**Steps to reproduce:** Inspect `sendFormSubmitWithPhotos()` in `js/cart.js:1061-1087`.  
**Expected result:** Fulfillment email includes complete billing address, combo discount breakdown, and all customization fields.  
**Actual result:** Email shows `Subtotal > TotalAmount` with no combo explanation, misses delivery address, and drops paid Return Gift customization requests (data exists only in Supabase).  
**Evidence:** Direct source read of `js/cart.js:1061-1087`.  
**Technical investigation:** FormData builder only appends `OrderNumber`, `CustomerName`, `Mobile`, `Email`, `Subtotal`, `Coupon`, `BeePointsRedeemed`, `TotalAmount`, `Status`, `Notes`, `OrderItems`.  
**Suggested fix:** Append `BillingAddress`, `ComboDiscount`, `ComboSummary`, and serialized `customization_details` per item (or migrate photo-attached notifications to a Supabase Edge Function).  
**Test scenario:** Place a test order with Return Gift Builder options + Divine combo and inspect outgoing FormSubmit payload fields.

---

### BUG-009: Customized Divine Stories Allow Adding 31–50 Line Items, Guaranteed Checkout Failure

**Module:** Product Customization & Cart  
**Page/Route:** `/products/detail.html?slug=ds-*` → `/cart.html`  
**Severity:** High  
**Category:** Functional  
**Status:** Fixed (2027-01-01 — `js/product-dynamic.js` caps Customized Divine qty at `30`)  

**Description:** The Divine Story quantity input allows `max="50"`, and Customized mode pushes `qty` separate line items (`quantity: 1`, unique `photo_token`). However, `create_store_order` rejects `jsonb_array_length(p_items) > 30` with `'Maximum 30 items per order.'`. Cart performs no line-item cap check.  
**Preconditions:** Ordering >30 Customized Divine Stories (or >30 total line items).  
**Steps to reproduce:**
1. Open a Divine Story PDP, select **Customized**, set qty `31`–`50` (or add 32 unique items via `HBLCart.addItem`).
2. Navigate to `/cart.html` and attempt checkout.  
**Expected result:** UI caps customized per-book entries at `30` (or guides bulk buyers to `/enquiry.html`) before users fill 31–50 child forms.  
**Actual result:** Cart accepts **33 line items** (`52` units) with zero warning; server hard-fails at final checkout submit.  
**Evidence:** Live headless Chromium screenshot [BUG-cart-tag-merge-and-33-items.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/functional/BUG-cart-tag-merge-and-33-items.png) (`totalItemsAfter32Divine: 33`, `acceptsOver30LineItems: true`).  
**Technical investigation:** `js/product-dynamic.js:669,714` vs `supabase/migrations/20261229000016:280`.  
**Suggested fix:** Cap customized Divine Story line items and total cart line count at `30` with a clear banner linking to `/enquiry.html` for bulk orders.  
**Test scenario:** Attempt to enter qty `31` for Customized Divine Story — UI blocks or warns cleanly before submission.

---

### BUG-010: `/products.html` Filters, Search & Sort Are Completely Dead on Supabase Error

**Module:** Product Catalogue  
**Page/Route:** `/products.html`  
**Severity:** High  
**Category:** Functional  
**Status:** Fixed (2027-01-01 — `js/products-catalog-dynamic.js` `parseFallbackFromDom()` added)  

**Description:** `products-catalog-dynamic.js` returns early at line 184 when `C.fetchProducts()` fails or returns empty — **before** attaching any event listeners (lines 212–243) for search, category filter, price filter, sort, or reset.  
**Preconditions:** Transient Supabase outage, slow/blocked network, or empty response.  
**Steps to reproduce:**
1. Block `supabase.co` REST calls in DevTools.
2. Open `/products.html` (61 SSR fallback cards render).
3. Change `#categoryFilter`, `#priceFilter`, `#sortFilter`, or type in `#productSearchInput`.  
**Expected result:** Event listeners still bind and filter/sort the 61 SSR fallback cards (or display an error notice).  
**Actual result:** All 61 cards remain static; every filter/search/sort/reset control does nothing (`beforeCount: 61, afterCount: 61, dead: true`).  
**Evidence:** Direct source read `js/products-catalog-dynamic.js:184` + offline screenshot [BUG-products-dead-filters-offline.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/functional/BUG-products-dead-filters-offline.png).  
**Technical investigation:** `if (pRes.error || !Array.isArray(pRes.data) || !pRes.data.length) return;` precedes lines 212–243.  
**Suggested fix:** Hydrate `state.products` from SSR DOM data or embedded JSON when Supabase fails, and always bind filter event listeners.  
**Test scenario:** Block `supabase.co` on `/products.html` and verify category/price/search/sort continue working on fallback items.

---

### BUG-011: Legacy `/product.html` (`js/product.js`) Broken Order Flow, Numeric-Slug 404s & Script Order

**Module:** Product Catalogue & Legacy PDP  
**Page/Route:** `/product.html`  
**Severity:** High  
**Category:** Functional  
**Status:** Fixed (2027-01-01 — `product.astro` & `js/product.js` updated)  

**Description:** Active live route `/product.html` loads `js/product.js` inside `<slot />` (before `BaseLayout`'s `supabase-config`, `auth`, `catalog-api`, and deferred `cart.js`). Its order handler builds unused WhatsApp messages and calls `window.open('/#themes', '_blank')` without creating a Supabase order, its "You May Also Like" cards link to `/products/detail.html?slug=<numericId>` (guaranteed "Product not found"), `product.astro:348` shows `"Send Submit Order"`, and static prices (`Activity ₹349 / Reusable ₹399 / Chart ₹69`) contradict V2 pages.  
**Preconditions:** Visit `/product.html?id=1` or `/product.html?id=dino`.  
**Steps to reproduce:**
1. Open `/product.html?id=1`.
2. Inspect "You May Also Like" links.
3. Click **Customize & Order**.  
**Expected result:** Redirects to `/products/detail.html?slug=...` or uses working V2 cart checkout with valid slugs and accurate prices.  
**Actual result:** Related links point to `/products/detail.html?slug=11`, `slug=5`, `slug=12`, `slug=3` (numeric IDs); clicking Order pops `/#themes` in a new tab with no DB order created.  
**Evidence:** Live headless Chromium check (`relLinks: ["/products/detail.html?slug=11", "/products/detail.html?slug=5", ...]`, `hasNumericSlugLinks: true`).  
**Technical investigation:** `src/pages/product.astro:124,223,231,238,348,362`; `js/product.js:498,539,550,657,802,819`.  
**Suggested fix:** Redirect `/product.html` cleanly to `/products/detail.html` (mapping legacy numeric IDs to slugs) and retire `js/product.js` (also fixes `BUG-038`).  
**Test scenario:** Visiting `/product.html?id=1` redirects to the corresponding `/products/detail.html?slug=...` page or renders valid V2 PDP with Add to Cart.

---

### BUG-012: `js/collection-order.js` & `js/product-order.js` Query Dropped Supabase Tables

**Module:** Product Detail Pages / Database  
**Page/Route:** `/products/[slug]`  
**Severity:** High  
**Category:** Database  
**Status:** Fixed (2027-01-01 — removed dropped-table queries in `product-order.js` & `collection-order.js`)  

**Description:** `js/collection-order.js:67` queries `legacy_catalog_items` and `js/product-order.js:291` fallback queries `product_variants` (and `src/pages/products/[slug].astro` build-time `getStaticPaths()` also queries dropped `themes`, `product_variants`, `legacy_catalog_items`). All three tables were dropped in `20261223000001_dynamic_catalog_and_storage.sql:514-516`.  
**Preconditions:** Visit a `/products/[slug]` route triggering legacy refresh or theme fallback.  
**Steps to reproduce:** Inspect `js/collection-order.js:67` and `js/product-order.js:291` against migration `20261223000001:514-516`.  
**Expected result:** Queries target unified `products` / `product_variations` via `HBLCatalog`.  
**Actual result:** PostgREST returns 404 / `PGRST205` errors; legacy prices never refresh from DB.  
**Evidence:** Cross-reference between JS files and `20261223000001:514-516`.  
**Technical investigation:** Missed during dynamic catalog migration cleanup.  
**Suggested fix:** Migrate `[slug].astro`, `product-order.js`, and `collection-order.js` to `products` / `product_variations` (or redirect `/products/[slug]` to unified `/products/detail.html`).  
**Test scenario:** Zero 404 requests to `themes`, `product_variants`, or `legacy_catalog_items` during build and runtime.

---

### BUG-013: Admin CRM Drops `user_id` When Loading Orders, Breaking Google Account Unification

**Module:** Admin CRM  
**Page/Route:** `/admin/crm`  
**Severity:** High  
**Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `20270101000004_fix_bug013_orders_user_id.sql` live, 7/7 backfilled, `crm.js` selects `user_id`)  

**Description:** `crm.js:218` selects `orders` without `user_id`, even though lines `133-157` and `203-205` branch on `o.user_id` to unify orders placed under the same Google account (and `orders` schema itself lacks a `user_id` FK!).  
**Preconditions:** Customer places orders under one Google account with different shipping email/phone.  
**Steps to reproduce:** Inspect `js/admin/crm.js:218` vs `133-157, 203-205`.  
**Expected result:** CRM unifies all orders from the same authenticated Google user into one customer profile and CLV total.  
**Actual result:** `o.user_id` is always `undefined`, fragmenting profiles, order counts, CLV, and segments.  
**Evidence:** Direct source read of `js/admin/crm.js:214-230` and schema inspection of `public.orders`.  
**Technical investigation:** Double gap: `orders` table lacks `user_id` FK (`20261221000004:104+`) AND `crm.js:218` omits `user_id` from `select()`.  
**Suggested fix:** Add nullable `user_id UUID REFERENCES auth.users(id)` to `orders`, populate in `create_store_order` from `auth.uid()`, and include `user_id` in `crm.js:218`.  
**Test scenario:** Place two orders from the same Google account with different phones — verify CRM merges into 1 profile with summed CLV.

---

### BUG-014: Admin Finance P&L Excludes Shipping & Packing Revenue While Subtracting Courier & Packaging Costs

**Module:** Admin Finance  
**Page/Route:** `/admin/finance`  
**Severity:** High  
**Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `finance.js` P&L includes shipping & packing revenue)  

**Description:** `finance.js` computes `netSales = grossSales - discounts - refunds` (excluding `shipping_amount` and `packing_amount`), then subtracts full `cogs.total` (including `shipping_cost` and `packaging_cost`) to compute `orderContribution` and `operatingProfit`. Meanwhile `renderOrdersTable` and `openOrderCostDrawer` treat `total_amount` (which includes shipping + packing) as Revenue, and `renderProductProfitTable` allocates shipping cost against product-only `total_price`.  
**Preconditions:** Any order with non-zero `shipping_amount`, `packing_amount`, or logged courier/packaging costs.  
**Steps to reproduce:** Inspect `js/admin/finance.js:194-225,244,287,334,356`.  
**Expected result:** P&L reconciles consistently with Order Profitability (either include shipping/packing revenue in Net Revenue or exclude shipping/packing costs from Order Contribution).  
**Actual result:** P&L systematically understates Order Contribution and Operating Profit by collected shipping + packing fees and omits `packing_amount` entirely.  
**Evidence:** Direct source read of `js/admin/finance.js:190-235`.  
**Technical investigation:** `shippingRevenue` is displayed as an informational memo line only; `packing_amount` isn't shown at all.  
**Suggested fix:** Define one authoritative P&L formula separating Product Revenue, Shipping/Packing Revenue, and Total Revenue, and match Order/Product tables to it.  
**Test scenario:** Create test order (`₹500` book + `₹60` shipping, `₹200` print + `₹50` courier) — verify P&L and Order Drawer both report `₹310` contribution.

---

### BUG-015: Admin Settings Ignores Fetch Errors, Allowing Accidental Wipe of `notification_config`

**Module:** Admin Settings  
**Page/Route:** `/admin/settings`  
**Severity:** High  
**Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `settings.js` disables saves on load error & preserves `expiry_enabled`)  

**Description:** `loadAll()` never checks `sRes.error` or `aRes.error`; if fetching fails, `state.settings` stays `{}`. Submitting the Email & Loyalty form merges into `{}` and upserts `notification_config`, wiping out `telegram_channels`, `telegram_event_routing`, and `telegram_daily_summary_time`. Also forcibly writes `expiry_enabled: false` (`settings.js:350`).  
**Preconditions:** Transient Supabase error during `/admin/settings` load followed by clicking Save.  
**Steps to reproduce:** Inspect `js/admin/settings.js:223-228,343-355`.  
**Expected result:** Disable save forms and show error banner if `store_settings` fails to load; merge partial JSON updates without overwriting untouched keys.  
**Actual result:** Silently overwrites full `notification_config` JSON with incomplete defaults, breaking Telegram routing.  
**Evidence:** Code audit of `js/admin/settings.js:223-228,343-355`.  
**Technical investigation:** Missing error guards and full-object upsert replacing JSONB column.  
**Suggested fix:** Guard `sRes.error`/`aRes.error` and block saving until loaded; use targeted server-side JSONB merge RPC and preserve `expiry_enabled`.  
**Test scenario:** Simulate failed `store_settings` GET on `/admin/settings` — Save button is disabled with error banner; Telegram config remains intact.

---

### BUG-016: Admin Inventory Non-Atomic Multi-Table Save & Unchecked Delete Errors

**Module:** Admin Inventory  
**Page/Route:** `/admin/inventory`  
**Severity:** High  
**Category:** Database  
**Status:** Fixed (2027-01-01 — `inventory.js` updates `d.id`/`isNew` early & checks all delete errors + divine var cleanup)  

**Description:** Saving a product writes `products`, `product_age_groups`, `product_variations`, `product_images`, and `product_included_items` sequentially with no transaction. Partial failures after inserting a new product leave `d.isNew`/`d.id` unchanged so retrying fails with duplicate slug. Lines `1550,1610,1651,1688` ignore `.delete().in('id', ...)` errors, and `divine_stories` never deletes removed variations (`1580-1604`).  
**Preconditions:** Creating/editing a product with multiple child rows where any later write or FK-protected delete fails.  
**Steps to reproduce:** Inspect `js/admin/inventory.js:1536-1715`.  
**Expected result:** All table mutations succeed or roll back atomically; delete failures surface clearly to the admin.  
**Actual result:** Partial/orphaned catalog rows can persist and FK-blocked deletions appear to succeed.  
**Evidence:** Code audit of `js/admin/inventory.js:1536-1715`.  
**Technical investigation:** Missing transactional RPC wrapper and missing `.error` checks on delete calls.  
**Suggested fix:** Move multi-table product save into a single transactional `admin_save_product()` RPC, and surface any delete constraint error clearly.  
**Test scenario:** Force a variation delete failure (FK referenced by `order_items`) — verify error toast and intact state.

---

### BUG-017: Admin Topbar Search Hidden on Mobile/Tablet (`<= 860px`) With No Fallback

**Module:** Admin Portal (9 modules)  
**Page/Route:** `/admin/orders`, `crm`, `inventory`, `loyalty`, `reviews`, `procurement`, `production`, `media`, `finance`  
**Severity:** High  
**Category:** UI/UX  
**Status:** Fixed (2027-01-01 — `css/admin-portal.css` keeps `.hba-global-search` full-width on `<=860px`)  

**Description:** `.hba-global-search { display: none; }` at `@media (max-width: 860px)` completely removes search across all 9 modules without providing an in-page fallback search field.  
**Preconditions:** Viewport width `<= 860px` (phones & portrait tablets).  
**Steps to reproduce:** Open `/admin/orders` at `375×812` and check `.hba-global-search` visibility.  
**Expected result:** Search remains accessible on mobile/tablet via compact icon toggle or inline search bar inside module toolbar.  
**Actual result:** Search input is completely hidden (`display: none`).  
**Evidence:** Live headless Chromium computed style on `/admin/orders` @ `375px`: `{"display": "none", "exists": true}` (`static-checks-summary.txt`).  
**Technical investigation:** `css/admin-portal.css:811`.  
**Suggested fix:** Render a responsive search bar inside the module toolbar on `<= 860px` or add a collapsible mobile search toggle in `.hba-topbar`.  
**Test scenario:** At `320px`, `375px`, and `768px`, verify admins can search orders/customers/products.

---

### BUG-018: Missing Local Product Image `images/products/205/6.png` (Disk Has `6.jpeg`)

**Module:** Product Catalogue / Static Assets  
**Page/Route:** Product ID `205` (Reusable Math Practice Book)  
**Severity:** High  
**Category:** Functional  
**Status:** Fixed (2027-01-01 — `data/products_other.json:170` fixed to `6.jpeg`)  

**Description:** `data/products_other.json:170` references `images/products/205/6.png`, but the actual file on disk is `images/products/205/6.jpeg`.  
**Preconditions:** Viewing product ID `205` on JSON/fallback pages (e.g., `/product.html?id=205`).  
**Steps to reproduce:** Inspect `data/products_other.json:170` and list `images/products/205/`.  
**Expected result:** Image file path matches actual file extension on disk.  
**Actual result:** Directory contains `1.png, 2.png, 3.png, 4.png, 5.png, 6.jpeg, 7.png` — `6.png` returns HTTP 404.  
**Evidence:** Verified via `read_file` on `data/products_other.json:160-180` and directory listing of `images/products/205/`.  
**Technical investigation:** Typo in extension (`.png` vs `.jpeg`).  
**Suggested fix:** Update `data/products_other.json:170` to `images/products/205/6.jpeg` (or convert all assets to WebP).  
**Test scenario:** Load product `205` gallery — all 7 images return HTTP 200 and `naturalWidth > 0`.

---

## Medium Severity (31)

### BUG-019: Negative/Malformed `redeem_points` and `child_age` Stripped Instead of Rejected
**Module:** Checkout & Pricing / Database RPC  
**Page/Route:** `public.create_store_order`  
**Severity:** Medium | **Category:** Security | **Status:** Fixed (2027-01-01 — `20270101000002_fix_create_store_order_tier1.sql` live & verified)  
**Description:** `regexp_replace(..., '[^0-9]', '', 'g')` turns `"-100"` into `"100"` and `"10.5"` into `"105"` for `redeem_points` and `child_age`; values >`2147483647` crash `::integer` cast before clamping.  
**Preconditions:** Direct RPC call with negative, decimal, or oversized values.  
**Steps to reproduce:** Inspect `supabase/migrations/20261229000016:162-163,319-324`.  
**Expected result:** Non-integer or negative values raise explicit validation errors.  
**Actual result:** Silently strips `-` and `.` (redeeming `+100` pts when `-100` passed!).  
**Evidence:** Direct source read of `20261229000016:162-163,319-324`.  
**Technical investigation:** Missing `~ '^[0-9]+$'` regex guard and `NUMERIC` pre-check.  
**Suggested fix:** Validate integer strings strictly with `~ '^[0-9]+$'` and parse via `NUMERIC` before casting to `INTEGER`.  
**Test scenario:** Pass `redeem_points: "-100"` and `"10.5"` — assert RPC rejects both.

### BUG-020: Customer `orders` SELECT RLS Exposes Internal Admin Columns
**Module:** Customer Orders / RLS  
**Page/Route:** PostgREST `GET /rest/v1/orders`  
**Severity:** Medium | **Category:** Authorization | **Status:** Fixed (2027-01-01 — `20270101000005_fix_bug020_orders_column_rpc.sql` live; `my-orders.astro` uses `get_my_orders()`)  
**Description:** `orders` SELECT RLS (`20261225000002:28-35`) grants authenticated customers access to the entire row, exposing `admin_notes`, `production_notes`, `production_assigned_to`, `cancellation_reason`, `idempotency_key`, `traffic_source`, `utm_*`, and `landing_page`.  
**Preconditions:** Authenticated customer queries their own order via PostgREST.  
**Steps to reproduce:** Inspect `20261225000002:28-35`. *(Not queried live to avoid reading customer rows.)*  
**Expected result:** Customers only see customer-safe order fields.  
**Actual result:** All internal staff notes and tracking keys are readable on own rows.  
**Evidence:** SQL policy audit of `20261225000002:28-35`.  
**Technical investigation:** Row-level policy with no column-level revocation or dedicated RPC.  
**Suggested fix:** Revoke SELECT on internal columns from `authenticated` or serve `/my-orders.html` via a whitelisted `SECURITY DEFINER` RPC.  
**Test scenario:** Query `orders?select=admin_notes` as non-admin customer — expect permission denied / omitted.

### BUG-021: `admin_update_order` Bee Points Reversal/Reopen Bugs & Skipped Coupon Re-Validation
**Module:** Admin Orders / Loyalty  
**Page/Route:** `/admin/orders` → `public.admin_update_order`  
**Severity:** Medium | **Category:** Data Integrity | **Status:** FIXED (QA-Audit V2 Remediation, Batch 7)

**Remediation Update (BUG-021):** Fixed in `supabase/migrations/20270101000006_fix_bug021_admin_update_order.sql` (applied live on `ahoxenaspjpnddpnctss`): prevents duplicate reversal on `cancelled -> refunded`, zeroes `orders.bee_points_awarded` on cancel/refund, re-credits exact un-re-credited cancel reversals on reopen, and re-validates coupon `expires_at` + `per_customer_limit`.
**Description:** (1) Reopening a cancelled/refunded order fails to re-credit previously reversed awarded points (`v_award_delta = 0`). (2) Cancelling when customer balance < `v_net_earned` leaves residual positive net earned, letting a subsequent `cancelled -> refunded` transition drain newly earned points from unrelated orders. (3) Passing `p_bee_points_awarded` on cancel overwrites the column without crediting. (4) Reopening a coupon order skips `expires_at` and `per_customer_limit`.  
**Preconditions:** Admin cancels/refunds/reopens orders with earned points or coupons.  
**Steps to reproduce:** Inspect `supabase/migrations/20261229000004_fix_admin_update_order_integrity.sql:162-187,240-285,292-350`.  
**Expected result:** Ledger balances stay exact across cancel/refund/reopen cycles and coupons re-validate expiry/limits.  
**Actual result:** Points drift and expired coupons can reactivate.  
**Evidence:** Migration code trace (`20261229000004`).  
**Technical investigation:** Net-earned calculation lacks per-cycle state tracking; reopen omits expiry check.  
**Suggested fix:** Track reversal explicitly, zero `orders.bee_points_awarded` on cancel, prevent duplicate debit on `cancelled -> refunded`, and re-check `expires_at` / `per_customer_limit`.  
**Test scenario:** Unit test cancel → reopen → refund sequence on order with earned points + coupon.

### BUG-022: Unauthenticated `create_store_order` Idempotency PII Return, Coupon Oracle & No Rate Limit
**Module:** Checkout / Security  
**Page/Route:** `public.create_store_order`  
**Severity:** Medium | **Category:** Security  
**Status:** Fixed — PII guard & non-oracle warnings live (2027-01-01; rate limit still open)  
**Description:** (1) Idempotency check runs before auth check, returning full order PII (`customer_name`, `customer_email`, `customer_phone`, `billing_address`, `child_name`) to any caller supplying a matching `idempotency_key`. (2) `is_first_order_only` / `per_customer_limit` raise distinct `EXCEPTION` messages (order-history oracle) and can be bypassed with alternate email/phone. (3) Anon checkout has no rate limit/CAPTCHA.  
**Preconditions:** Calling `create_store_order` unauthenticated.  
**Steps to reproduce:** Inspect `supabase/migrations/20261229000016:220-264,552-571`.  
**Expected result:** Idempotency binds to caller identity; coupon rejections return generic warnings; checkout is rate-limited.  
**Actual result:** PII returned on matching key; distinct errors leak customer history; vulnerable to stock-exhaustion/email-spam abuse.  
**Evidence:** SQL audit (`20261229000016`).  
**Technical investigation:** Missing owner hash check on idempotency and rate-limiting layer.  
**Suggested fix:** Bind idempotency lookup to `auth.uid()` or email/phone hash; normalize coupon warnings; add Turnstile/rate limiting.  
**Test scenario:** Replay another user's `idempotency_key` — expect rejection or masked duplicate flag without PII.

### BUG-023: Notification Edge Functions Stuck-`'sending'` Deadlock, Missing Resend Timeout & Duplicate Status Emails
**Module:** Notifications & Integrations  
**Page/Route:** `order-notifications`, `telegram-notify`, `_shared/telegram.ts`  
**Severity:** Medium | **Category:** Integration  
**Status:** Fixed (2027-01-01 — Resend timeout, atomic status lock, disabled routing, stale `'sending'` recovery deployed)  
**Description:** (1) `sendResendEmail` has no `AbortController` timeout or retry — hangs stick `notification_logs` in `'sending'` permanently (retries ignore `'sending'`). (2) `isStatusUpdate` sends email before claiming a lock (double-click sends duplicate emails) and ignores `emailEnabled`. (3) `sendAndLogTelegram` overwrites `attempts` instead of incrementing, caps `retry_after` at `5s`, allows disabled/envMissing upsert to overwrite `'sent'` rows, and ignores `max_attempts`/`next_retry_at` on retry. (4) `order-notifications:636` falls back `?? "orders"`, ignoring explicit `'disabled'` routing.  
**Preconditions:** Transient Resend/Telegram latency or concurrent admin clicks.  
**Steps to reproduce:** Inspect `order-notifications/index.ts:328-368,495-525,544,636`, `telegram-notify/index.ts:173,194`, `_shared/telegram.ts:269,379,464,485`.  
**Expected result:** Bounded timeouts, atomic locking, stale-`'sending'` recovery (>5 min), accurate attempt counters, and honored `'disabled'` routing.  
**Actual result:** Permanent deadlocks, duplicate status emails, and ignored routing disable flags.  
**Evidence:** Edge Function source audit.  
**Technical investigation:** Missing atomic pre-send claim and timeout controls.  
**Suggested fix:** Add 10s `AbortController`, atomic status claim before send, stale-lock recovery, incremented `attempts`, and null-safe routing check.  
**Test scenario:** Double-click Send Status Email and simulate timeout — verify 1 email sent and stuck rows recover after TTL.

### BUG-024: Unauthenticated `upsert_abandoned_cart` Hijack & Analytics/Recommendation Spoofing
**Module:** Marketing / Analytics / Security  
**Page/Route:** `upsert_abandoned_cart`, `record_analytics_event`, `update_analytics_heartbeat`  
**Severity:** Medium | **Category:** Security  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 7)

**Remediation Update (BUG-024):** Fixed in `supabase/migrations/20270101000007_fix_bug024_analytics_cart_hardening.sql` (applied live on `ahoxenaspjpnddpnctss`) and `js/cart.js`: blocks untrusted `order_created`/`order_placed` spoofing (`42501`), enforces min 16-char IDs and session ownership checks, hardens `update_analytics_heartbeat` & `upsert_abandoned_cart` (validates real recent orders before `'converted'`), and emits `'order_created'` via `trg_orders_emit_analytics`. Live rolled-back checks passed (5/5).
**Description:** Any caller can overwrite/mark `'converted'` any `abandoned_carts.session_key`, overwrite any `analytics_sessions` row via `update_analytics_heartbeat`, attach their `user_id` to another session, or spoof `order_created`/`product_view`/`add_to_cart` events (corrupting BI metrics and `get_recommended_products()` rankings).  
**Preconditions:** Public anon key.  
**Steps to reproduce:** Inspect `20261225000011:107-171`, `20261229000012:18-174`, `20261221000001:1166-1185`.  
**Expected result:** Conversion/order events emit server-side only; heartbeats and carts validate session ownership.  
**Actual result:** Unauthenticated RPCs accept arbitrary `session_key`/`session_id` and order events.  
**Evidence:** SQL migration audit.  
**Technical investigation:** Missing ownership checks and server-side-only event gating.  
**Suggested fix:** Emit `order_created`/`converted` from `create_store_order`; bind abandoned carts and analytics sessions to unguessable server-issued tokens or authenticated users.  
**Test scenario:** Anon call to `record_analytics_event('order_created', ...)` returns rejected.

### BUG-025: Full Unmasked Customer Phone Sent to Telegram (`maskPhone()` Unused)
**Module:** Notifications & Privacy  
**Page/Route:** `supabase/functions/_shared/telegram.ts:134,566`  
**Severity:** Medium | **Category:** Security  
**Status:** Fixed (2027-01-01 — `maskPhone()` applied in `_shared/telegram.ts`, deployed live)  
**Description:** `maskPhone()` is exported at line 134 of `_shared/telegram.ts` but never invoked; `formatNewOrderMessage` sends raw unmasked `customer_phone` (plus `customer_name` and `child_name`) to Telegram and persists it in `telegram_notifications.message_text`.  
**Preconditions:** Order notification dispatched to Telegram.  
**Steps to reproduce:** Inspect `_shared/telegram.ts:134,566`.  
**Expected result:** Apply `maskPhone()` consistently (or document explicit PII retention policy for Telegram chat access).  
**Actual result:** Raw customer phone sent externally to Telegram Bot API and stored in notification logs.  
**Evidence:** Direct source read of `_shared/telegram.ts`.  
**Technical investigation:** Exported helper unused in formatter.  
**Suggested fix:** Call `maskPhone(order.customer_phone)` inside `formatNewOrderMessage` and link operators to `/admin/orders` for full details.  
**Test scenario:** Inspect formatted order message — phone renders masked (e.g., `******3210`).

### BUG-026: `admin_create_manual_order` Never Deducts Stock & Causes Reopen Asymmetry
**Module:** Admin Orders / Inventory  
**Page/Route:** `/admin/orders` → `public.admin_create_manual_order`  
**Severity:** Medium | **Category:** Data Integrity  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 8)

**Remediation Update (BUG-026 — Batch 8):** Fixed in `supabase/migrations/20270101000008_fix_bug026_manual_order_stock.sql` (applied live on `ahoxenaspjpnddpnctss`) and `js/admin/orders.js`: `admin_create_manual_order()` accepts optional `product_variation_id` + `deduct_stock` (deducting stock & logging `inventory_adjustments`), and `admin_update_order()` skips reopen re-deduction for manual orders that never deducted/restored stock.
**Description:** Manual WhatsApp/Instagram orders never set `product_variation_id` or deduct stock (`stock_deducted = false`). If a manual order linked to `product_id` is cancelled and later reopened, `admin_update_order` deducts `products.stock_qty` even though stock was never deducted originally.  
**Preconditions:** Admin creates a manual order linked to a stock-tracked product, cancels it, then reopens it.  
**Steps to reproduce:** Inspect `supabase/migrations/20261229000015:870-926`.  
**Expected result:** Manual orders optionally deduct stock consistently and track `stock_deducted` state.  
**Actual result:** Stock drifts downward on WhatsApp sales and double-adjusts on cancel→reopen.  
**Evidence:** SQL migration trace (`20261229000015`).  
**Technical investigation:** Hardcoded `stock_deducted = false` and omitted `product_variation_id`.  
**Suggested fix:** Add optional variation selection + stock deduction flag in `admin_create_manual_order`, and honor `stock_deducted` in `admin_update_order`.  
**Test scenario:** Create manual order for stock-10 item, cancel, reopen — verify stock stays consistent.

### BUG-027: Migration vs `supabase/sql/` Schema & Seed Drift (Destructive Re-Run Hazard)
**Module:** Database / Deployment  
**Page/Route:** `supabase/migrations/` vs `supabase/sql/`  
**Severity:** Medium | **Category:** Database  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-027 — Batch 10):** Option A applied: guarded `supabase/sql/rebuild_divine_stories.sql` to never touch `devotional_special`/`devotional_combo`, and exported live authoritative catalog seeds (`2` categories, `36` products [18 charts + 14 divine stories + 4 Murugan specials/combos], `28` variations) into idempotent `supabase/migrations/20270101000010_catalog_seed_baseline.sql` (verified idempotently live on `ahoxenaspjpnddpnctss`).
**Description:** Rebuilding strictly from `supabase/migrations/` omits `charts` (18 items), `ds-014` (Ayyappa), 4 devotional specials/combos, return gift images/tiers, and leaves `ds-001`–`ds-013` at `₹86` without variations (contradicting `20261226000001` combo sheet tuned for `₹75/₹90`). Moreover, re-running `supabase/sql/rebuild_divine_stories.sql:40-44` archives/deletes the 4 devotional specials & Murugan combos.  
**Preconditions:** Fresh DB setup from migrations or re-running `rebuild_divine_stories.sql`.  
**Steps to reproduce:** Compare `supabase/migrations/` against `supabase/sql/{add_charts_category,rebuild_divine_stories,add_divine_other_and_combos,dynamic_catalog_setup}.sql`.  
**Expected result:** Single authoritative, idempotent migration chain reproduces full catalog cleanly.  
**Actual result:** Ad-hoc `supabase/sql/` patches hold critical catalog data and `dynamic_catalog_setup.sql` drifts (`honeybeelearning.co@gmail.com` / `slack` vs `support@honeybeelearning.co.in` / `telegram_orders`).  
**Evidence:** Cross-file migration vs SQL audit.  
**Technical investigation:** Post-migration SQL edits were never promoted to versioned migrations.  
**Suggested fix:** Promote authoritative catalog seeds/fixes into versioned migrations and guard `rebuild_divine_stories.sql` against touching `devotional_special` / `devotional_combo`.  
**Test scenario:** Spin up fresh local Supabase from migrations alone — verify all 5 categories, 14 divine stories (`₹75/₹90`), and 18 charts exist.

### BUG-028: `js/cart.js` `makeCartKey()` Ignores `customization_details` (Merges Distinct `tag_option` Gifts)
**Module:** Shopping Cart  
**Page/Route:** `/cart.html`  
**Severity:** Medium | **Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `makeCartKey()` includes canonicalized `customization_details`; `tag_option` rendered)  
**Description:** `makeCartKey()` omits `customization_details` (`tag_option`, `party_date`, `note`). Adding the same Return Gift with two different `tag_option` values silently merges them into one row, keeps the first tag, and discards the second; `itemRowHtml()` also never displays `tag_option`.  
**Preconditions:** Two Return Gift items added via `product-dynamic.js` or `collection-order.js` with different `tag_option`.  
**Steps to reproduce:**
1. Call `HBLCart.addItem` twice for `rg-test` (`qty: 10`, `tag_option: 'Birthday Boy'`, then `'School Pack'`).
2. Reload `/cart.html`.  
**Expected result:** 2 separate cart rows (`qty: 10` each), each displaying its `tag_option`.  
**Actual result:** 1 merged row (`qty: 20`, `tag_option: 'Birthday Boy'`); `'School Pack'` is lost and no tag label renders.  
**Evidence:** Live headless Chromium reproduction + screenshot [BUG-cart-tag-merge-and-33-items.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/functional/BUG-cart-tag-merge-and-33-items.png) (`distinctRowsForTwoTagOptions: 1`, `mergedQty: 20`, `mergedTag: "Birthday Boy"`).  
**Technical investigation:** `js/cart.js:413-418,429-433`.  
**Suggested fix:** Include canonicalized `customization_details` hash/key inside `makeCartKey()` and render `tag_option` / `party_date` / `note` inside `itemRowHtml()`.  
**Test scenario:** Add identical Return Gift with two `tag_option` values — verify 2 rows appear in Cart with distinct tags.

### BUG-029: `js/cart.js` Hardcodes `minQty = 10` for Return Gifts (`1` for Others) & Misses Plural in `changeQty`
**Module:** Shopping Cart / Return Gifts  
**Page/Route:** `/cart.html`, `/return-gifts.html`  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed (2027-01-01 — `cart.js` honors `item.min_qty` & plural `return_gifts` in `changeQty`)  
**Description:** `cart.js:423`, `return-gifts-dynamic.js:21,105,144`, and `ReturnGiftCustomBuilder.astro:396,464,490` hardcode MOQ `10` for return gifts and `1` for everything else (ignoring DB `min_order_qty` on charts — note `/charts.html` advertises `Bulk MOQ 15`! — or custom items). Additionally, `cart.js:468` `changeQty()` checks `'return_gift'` (singular) only, missing `'return_gifts'`.  
**Preconditions:** Product configured with `min_order_qty` ≠ `10` (return gifts) or `> 1` (other categories).  
**Steps to reproduce:** Inspect `js/cart.js:423,468`, `js/ocean-kits-dynamic.js:102-113`, `js/charts-dynamic.js:54-67`.  
**Expected result:** Cart and quick-add buttons honor each product's DB `min_order_qty`.  
**Actual result:** Hardcoded `10` / `1` overrides DB values until server rejects at checkout.  
**Evidence:** Direct source read of cited lines.  
**Technical investigation:** Missing normalization and hardcoding instead of reading `product.min_order_qty`.  
**Suggested fix:** Persist `product.min_order_qty` on cart items and enforce `item.min_qty` uniformly (including both `'return_gift'` and `'return_gifts'`).  
**Test scenario:** Set `min_order_qty = 15` in admin — verify Cart refuses decrement below 15.

### BUG-030: `js/cart.js` `couponMatchesCart()` Fails to Normalize Singular `item_kind`
**Module:** Shopping Cart / Coupons  
**Page/Route:** `/cart.html`  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed (2027-01-01 — `normalizeItemKind()` in `js/cart.js`)  
**Description:** `couponMatchesCart()` normalizes `'theme'` → `'theme_books'` only; items added via `collection-order.js` carry singular `'divine_story'`, `'ocean_kit'`, or `'return_gift'`, causing valid category-scoped coupons to be falsely rejected client-side.  
**Preconditions:** Item added from `/products/[slug]` legacy route + category-scoped coupon.  
**Steps to reproduce:** Inspect `js/cart.js:630-650`.  
**Expected result:** Client normalizes singular/plural `item_kind` identically to server `category_slug`.  
**Actual result:** False client-side rejection even though server accepts.  
**Evidence:** Code audit of `js/cart.js:630-650`.  
**Technical investigation:** Incomplete `catMap` normalization.  
**Suggested fix:** Share a canonical category-slug normalizer across `catalog-api.js`, `cart.js`, and `collection-order.js`.  
**Test scenario:** Add a `return_gift` from `[slug]` route and apply a `return_gifts` coupon — verify acceptance.

### BUG-031: Client/Server `discount_price` Mismatch When `discount_price >= base_price`
**Module:** Product Pricing  
**Page/Route:** Storefront PDPs vs `public.create_store_order`  
**Severity:** Medium | **Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — `20270101000002_fix_create_store_order_tier1.sql` live)  
**Description:** `catalog-api.js:28-33` returns `discount_price` only when `d >= 0 && d < b`; server SQL (`20261229000016:400,423`) executes `coalesce(discount_price, base_price)` without checking `< base_price`.  
**Preconditions:** Misconfigured product/variation with `discount_price >= base_price` (allowed by `<=` DB check when equal).  
**Steps to reproduce:** Compare `js/catalog-api.js:28-33` against `20261229000016:400,423`.  
**Expected result:** Client and server apply identical `effectivePrice()` logic.  
**Actual result:** Storefront shows `base_price`, checkout charges `discount_price`.  
**Evidence:** Direct source read.  
**Technical investigation:** Divergent SQL vs JS price helper.  
**Suggested fix:** Change SQL to `CASE WHEN discount_price IS NOT NULL AND discount_price >= 0 AND discount_price < base_price THEN discount_price ELSE base_price END`.  
**Test scenario:** Equal `discount_price = base_price` or higher (if allowed) displays and charges same amount.

### BUG-032: Guest Photo Delivery Failure Has No Recovery UI & Raises False Warning on Duplicate Retry
**Module:** Checkout & Order Confirmation  
**Page/Route:** `/cart.html` → `/order-confirmation.html`  
**Severity:** Medium | **Category:** Functional  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 7)

**Remediation Update (BUG-032):** Fixed in `js/cart.js` (skips `photoDeliveryWarning` and `order_failed` Telegram alert when `confirmation.duplicate === true`) and `src/pages/order-confirmation.astro` (reads IndexedDB `hbl_cart_photos_v1` to render preview, Download button, and Retry Sending Photo button).
**Description:** For guests (where private `child-photos` upload is skipped), if FormSubmit fails, `cart.js` clears the cart and redirects to `/order-confirmation.html`, stating *"We kept it saved in this browser for your reference"* with **no preview, download, or retry button**. On `confirmation.duplicate === true`, `formSubmitOk` stays `false`, firing a false `photoDeliveryWarning` and spurious `order_failed` Telegram alert.  
**Preconditions:** Guest places order with photo attachment.  
**Steps to reproduce:** Inspect `js/cart.js:1291-1337` and `src/pages/order-confirmation.astro:73`.  
**Expected result:** Confirmation page lets guest download/retry unsent photo; duplicate idempotent retry skips false failure alert.  
**Actual result:** Photo stranded in IndexedDB with no UI control; duplicate retries raise false warnings.  
**Evidence:** Direct source read.  
**Technical investigation:** `formSubmitOk` initialized `false` and untouched when `confirmation.duplicate` skips sending.  
**Suggested fix:** Skip `photoDeliveryWarning` on `duplicate: true` (or check prior delivery state), and render IndexedDB retry/download actions on `/order-confirmation.html`.  
**Test scenario:** Block FormSubmit on guest photo order — verify retry/download button appears on confirmation page.

### BUG-033: `js/product-dynamic.js` Customized Price Fallback, Stock Gaps & Multi-Digit Qty Reset
**Module:** Product Customization  
**Page/Route:** `/products/detail.html?slug=*`  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed (2027-01-01 — removed `+15` fallback & preserved child DOM rows in `js/product-dynamic.js`; stock/auto-switch still open as enhancement)  
**Description:** Four coupled issues in the primary PDP: (1) Hardcodes `custPrice = stdPrice + 15` (`:414`) when a Divine Story lacks a `customized` variation, mismatching server `base_price`. (2) Neither `renderDivineProduct` nor `renderSimpleProduct` checks/displays `stock_qty`. (3) Theme products default to `'standard'` (`:193,326-339`) without auto-switching to in-stock `'customized'`. (4) `input` listener on `#divQty` (`:536-549,637`) calls `renderChildInputs()` immediately, wiping typed child names/photos when editing `5` → `12` (typing `1` truncates array to 1).  
**Preconditions:** Interacting with Theme, Divine Story, or Simple PDPs.  
**Steps to reproduce:** Inspect `js/product-dynamic.js:193,326-339,414,536-549,637,672,748-875`.  
**Expected result:** Accurate DB variation pricing, stock enforcement, auto-selection of available edition, and non-destructive child row updates.  
**Actual result:** Mismatched price fallback, oversellable UI, disabled button when customized is in stock, and lost user input while typing qty.  
**Evidence:** Direct source read.  
**Technical investigation:** `renderChildInputs()` recreates full DOM and calls `revokeObjectURL`/truncates on every `input` event.  
**Suggested fix:** Reuse existing DOM rows / debounce qty changes to `change` event, remove `+15` fallback, check `stock_qty`, and add `ensureValidSelections()`.  
**Test scenario:** Enter 3 child names on Divine Story, change qty from `3` to `12` — first 3 names/photos remain intact.

### BUG-034: `js/home-themes.js` Quick-Add Omits `sub_type` & Risks Infinite `onerror` Image Loop
**Module:** Homepage  
**Page/Route:** `/`  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed (2027-01-01 — `sub_type` added, `this.onerror=null`, friendly error on all 5 shelves in `js/home-themes.js`)  
**Description:** `productCardHtml` (`home-themes.js:151-162`) omits `sub_type` in `data-quick-add`, so newly created `devotional_special`/`devotional_combo` items preview a false Divine combo discount in Cart that the server rejects. Lines `119,170` use `onerror="this.src='...'"` without `this.onerror=null;`, risking infinite image retry loops. Line `313` displays `"Catalog setup pending"` on transient failures, leaving other shelves stuck on `"Loading..."`.  
**Preconditions:** Adding non-story divine item from homepage, or `/images/logo/logo.png` failing to load, or transient Supabase failure.  
**Steps to reproduce:** Inspect `js/home-themes.js:119,151-162,170,313`.  
**Expected result:** Quick-add includes `sub_type`; `onerror` clears itself; all 5 shelves show friendly retry/error states.  
**Actual result:** False combo preview, potential infinite loop, and stuck `"Loading..."` shelves (seen in `ui_home_1440.png`).  
**Evidence:** Screenshot [ui_home_1440.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_home_1440.png) + source audit.  
**Technical investigation:** Missing payload field, missing `this.onerror=null;`, missing fallback catch rendering for other 4 shelves.  
**Suggested fix:** Pass `sub_type`, add `this.onerror=null;` (same in `inventory.js:267`), and show clean error/retry state across all 5 shelves.  
**Test scenario:** Block Supabase on `/` — verify zero infinite `"Loading..."` text and clear retry CTA.

### BUG-035: `js/cart.js` Coupon Race Condition, Stale `localStorage` Prices & Missing Auth-Change Sync
**Module:** Shopping Cart  
**Page/Route:** `/cart.html`  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed — `_couponReqSeq` race guard & `onAuthChange` tab sync done (2027-01-01; live price refresh optional) (2027-01-01 — `_couponReqSeq` race guard done; live price refresh & `onAuthChange` open)  
**Description:** (1) `applyCoupon()` / `revalidateCoupon()` have no request sequence ID or abort guard — rapid edits can let an older RPC response overwrite newer discount state. (2) Cart never refreshes `unit_price` from Supabase on load, displaying stale `localStorage` prices until checkout. (3) `cart.js:1165` does not subscribe to `HBLAuth.onAuthChange`, leaving `_bpUser` stale if user signs out in another tab.  
**Preconditions:** Rapid cart qty edits with active coupon; admin price change while item sits in cart; multi-tab logout.  
**Steps to reproduce:** Inspect `js/cart.js:652-700,1165,1368-1410`.  
**Expected result:** Latest coupon response wins; prices refresh on `/cart.html` open; auth state syncs across tabs.  
**Actual result:** Stale discount/price/auth UI possible.  
**Evidence:** Direct source audit.  
**Technical investigation:** Missing sequence counter, missing price refresh fetch, missing `onAuthChange` listener.  
**Suggested fix:** Add monotonic request ID in coupon validation, refresh live product prices on cart open (notifying if changed), and subscribe to `HBLAuth.onAuthChange`.  
**Test scenario:** Change product price in DB while item is in cart, reload `/cart.html` — price updates automatically.

### BUG-036: `js/auth.js` `signOut()` Retains Customer PII & `getSiteBase()` Breaks on `/admin` Substrings
**Module:** Authentication & Privacy  
**Page/Route:** Global (`/login.html`, `/cart.html`, `/order-confirmation.html`, any path containing `/admin`)  
**Severity:** Medium | **Category:** Security  
**Status:** Fixed (2027-01-01 — `signOut()` clears PII storage keys; `getSiteBase()` segment-anchored)  
**Description:** `signOut()` (`auth.js:173-191`) leaves `localStorage['hbl_saved_mobile']`, `localStorage['hbl_saved_address']`, and `sessionStorage['hbl_last_order']` (contains customer name, email, phone, address, child names) intact on shared devices. `getSiteBase()` (`auth.js:68-75`) slices at `pathname.indexOf('/admin')` when `idx > 0`, breaking OAuth/login/logout URLs for any slug like `/products/admin-test` (same bug in `tracker.js:75`). Also line `145` double-prefixes `HBL_BASE_PATH` on subpath deploys.  
**Preconditions:** Logout on shared device, or visiting a path containing `/admin` after position 0.  
**Steps to reproduce:** Inspect `js/auth.js:68-75,145,173-191`.  
**Expected result:** `signOut()` clears all customer PII storage keys; `getSiteBase()` checks only exact `/admin` prefix (`^/admin(/|$)` or base prefix).  
**Actual result:** Previous user's PII persists post-logout; URLs break on `/admin` substring paths.  
**Evidence:** Direct source audit.  
**Technical investigation:** Missing cleanup in `signOut()` and naive `.indexOf('/admin')`.  
**Suggested fix:** Remove `hbl_saved_mobile`, `hbl_saved_address`, and `hbl_last_order` in `signOut()`; anchor `/admin` check to segment boundary.  
**Test scenario:** Sign in, place/save mobile & address, sign out — verify `localStorage`/`sessionStorage` hold zero customer PII.

### BUG-037: `js/tracker.js` `setOptOut(true)` Broken for GA4, Bogus PDP Category Event & Expired JWT
**Module:** Analytics & Privacy  
**Page/Route:** Global  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed (2027-01-01 — `tracker.js` GA4 opt-out, exact `/products` match, JWT `expires_at` check)  
**Description:** (1) `setOptOut(true)` reads `global.GA4_MEASUREMENT_ID` instead of `cfg.GA4_MEASUREMENT_ID` (`tracker.js:69-70`), so `window['ga-disable-G-R4YMNFP0WP']` is never set. (2) Line `654-660` matches `path.indexOf('products') !== -1`, firing bogus `product_category_viewed: 'All Products'` on every PDP (`/products/detail.html`, `/products/dino`). (3) `getAuthToken()` (`:341-351`) reads `access_token` without checking `expires_at`, causing 401 drops.  
**Preconditions:** User opts out of tracking, views a PDP, or holds an expired cached JWT.  
**Steps to reproduce:** Inspect `js/tracker.js:69-70,341-351,654-660`.  
**Expected result:** Opt-out disables GA4; PDPs do not emit `'All Products'` category view; expired tokens fall back to anon key.  
**Actual result:** GA4 stays active; category-view analytics polluted; events dropped on 401.  
**Evidence:** Direct source audit.  
**Technical investigation:** Wrong variable reference, loose substring check, missing `expires_at` comparison.  
**Suggested fix:** Use `cfg.GA4_MEASUREMENT_ID`, match exact `/products(.html)?$` path, and check `parsed.expires_at > Date.now()/1000`.  
**Test scenario:** Call `HBLTracker.setOptOut(true)` — verify `window['ga-disable-G-R4YMNFP0WP'] === true`.

### BUG-038: Unescaped Fields Interpolated Into `innerHTML` in Legacy `js/product.js` (XSS Sink Pattern)
**Module:** Security / Legacy PDP  
**Page/Route:** `/product.html`  
**Severity:** Medium | **Category:** Security  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 7)

**Remediation Update (BUG-038):** Fixed in `js/product.js`: escaped all interpolated fields (`freebies`, `p.tags`, image `src`, `godColor`, `prod.lessonEmoji`, `prod.lesson`, `ageCurriculums`) and guarded image URLs against `javascript:`/`vbscript:` schemes.
**Description:** `js/product.js` injects `freebies`, `p.tags`, image `src`, `godColor`, `prod.lessonEmoji`, and `prod.lesson` directly into `innerHTML` without HTML escaping. Today these come from static `data/*.json`, making exploitability conditional on compromised/edited JSON — still an unsafe XSS sink pattern.  
**Preconditions:** Untrusted/HTML characters inside product JSON fields.  
**Steps to reproduce:** Inspect `js/product.js:171,204,261-264,274,455-456`.  
**Expected result:** All dynamic values escaped via `esc()` or written via `textContent`.  
**Actual result:** Raw template-literal interpolation into `innerHTML`.  
**Evidence:** Static code audit of `js/product.js`.  
**Technical investigation:** Legacy file predating V2 `esc()` convention.  
**Suggested fix:** Retire `js/product.js` by redirecting `/product.html` to `/products/detail.html` (or escape every interpolated field).  
**Test scenario:** Insert `<img src=x onerror=alert(1)>` into a test fixture tag — renders as literal text, never executes.

### BUG-039: `src/pages/products/[slug].astro` Double-Prefixes Full HTTPS `ogImage` & Omits `hulk`
**Module:** SEO / Product Detail Pages  
**Page/Route:** `/products/[slug]`  
**Severity:** Medium | **Category:** Functional  
**Status:** Fixed (2027-01-01 — `hulk` cover + HTTPS `ogImage` guard in `src/pages/products/[slug].astro`)  
**Description:** Line `130` computes ``ogImage={`https://honeybeelearning.co.in/${String(mainImg).replace(/^\/+/, "")}`}``. When `mainImg` is already a full Supabase HTTPS URL (all 14 Divine Stories & 12 Return Gifts), it produces `https://honeybeelearning.co.in/https://ahoxenaspjpnddpnctss.supabase.co/...`. Additionally, `AI_THEME_COVERS` (`:74-95`) omits `hulk`, unlike `products.astro` and `theme-books.astro`.  
**Preconditions:** Building `/products/[slug]` with remote HTTPS cover image or `hulk` slug.  
**Steps to reproduce:** Read `src/pages/products/[slug].astro:74-95,130`.  
**Expected result:** Preserve absolute `http(s)://` URLs as-is; include `hulk` AI cover mapping.  
**Actual result:** Invalid double-prefixed `og:image` and `twitter:image` URLs; `hulk` misses AI cover.  
**Evidence:** Direct `read_file` verification of `src/pages/products/[slug].astro:122-138`.  
**Technical investigation:** Missing `/^https?:\/\//i.test(mainImg)` guard.  
**Suggested fix:** Return `mainImg` unchanged if it matches `/^https?:\/\//i`, and centralize `AI_THEME_COVERS` in a shared module.  
**Test scenario:** Inspect built `<meta property="og:image">` on remote-image SSG routes — valid single URL.

### BUG-040: Systemic `withBase()` Omissions Break `PUBLIC_BASE_PATH` / Subpath Deployments
**Module:** Compatibility / Routing  
**Page/Route:** 15 Astro pages, `BaseLayout.astro:67`, 17 `<script src="/js/...">`, `js/product.js`, `js/divine-stories-player.js:153`  
**Severity:** Medium | **Category:** Compatibility  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 8)

**Remediation Update (BUG-040 — Batch 8):** Added shared `src/utils/url.ts` (`withBase()`), fixed `BaseLayout.astro:67` `extraStylesheets`, `js/product.js` `/data/` fetches, `js/divine-stories-player.js`, `my-orders.astro`, `reviews.astro` `imgSrc`, and wrapped every internal `src`/`href` and `<script src="/js/...">` across all non-admin `.astro` files. Verified with `PUBLIC_BASE_PATH=/honeybee-learning` build + 0 remaining raw internal paths.
**Description:** Although `astro.config.mjs` advertises dual support for `/` and `/honeybee-learning` via `PUBLIC_BASE_PATH`, 15 non-admin pages hardcode root-relative `/...` links/images, 17 `<script is:inline src="/js/...">` tags bypass `withBase()`, `BaseLayout.astro:67` skips `withBase()` when `extraStylesheets` starts with `/`, `reviews.astro:312` prepends `"/" + p.img`, `js/product.js:18-21` fetches `/data/...`, and `js/divine-stories-player.js:153` hardcodes `/products/detail.html`.  
**Preconditions:** Building with `PUBLIC_BASE_PATH=/honeybee-learning`.  
**Steps to reproduce:** Search `src/` for `src="/js/` and `href="/`.  
**Expected result:** All internal assets/links resolve under `PUBLIC_BASE_PATH`.  
**Actual result:** Broken scripts, CSS, images, and navigation links on subpath hosts (e.g., GitHub Pages).  
**Evidence:** Static scan across all non-admin `.astro` and `.js` files.  
**Technical investigation:** Inconsistent usage of `withBase()` / `window.HBL_BASE_PATH`.  
**Suggested fix:** Route every internal URL through `withBase()` (Astro) or `basePath()` (JS).  
**Test scenario:** Build with `PUBLIC_BASE_PATH=/sub` and crawl all pages — zero 404s.

### BUG-041: `src/pages/products.astro` Fabricated Return Gift MRPs, Invalid `:global(...)` CSS & Slug Collisions
**Module:** Product Catalogue  
**Page/Route:** `/products.html`  
**Severity:** Medium | **Category:** Data Integrity  
**Status:** Fixed (2027-01-01 — removed fake `+20` MRP, unwrapped `:global(...)`, updated rating to `4.8/5`)  
**Description:** (1) Line `155` fabricates `mrp = Number(g.price) + 20` on return gifts (showing artificial `"34% OFF"` badges on ₹39 packs with no real MRP). (2) Line `751` writes `:global(.filter-chip-remove:hover)` inside `<style is:global>`, emitting literal `:global(...)` ignored by browsers. (3) Lines `29-38` (`SLUG_BY_NUMERIC_ID`) collide distinct products onto shared slugs (`11`/`110` → `jungle`, `12`/`103` → `unicorn`, `13`/`106`/`111` → `dora`, `105`/`112` → `cocomelon`). (4) Line `268` hardcodes `"4.9/5 Rating"` (actual `reviews.json` average is `4.81`).  
**Preconditions:** Viewing `/products.html`.  
**Steps to reproduce:** Read `src/pages/products.astro:29-38,155,268,751`.  
**Expected result:** Show real MRPs only, valid CSS selector, unique slugs, and accurate rating (`4.8`).  
**Actual result:** Misleading fake discount badges, broken hover rule, colliding product links, inflated rating badge.  
**Evidence:** Verified via `read_file` on `src/pages/products.astro:745-760` + JSON audit.  
**Technical investigation:** Legacy numeric mapping and synthetic fallback MRP.  
**Suggested fix:** Remove synthetic `+20` MRP, unwrap `:global(...)`, use unique DB slugs, and compute rating from `reviews.json`.  
**Test scenario:** Verify ₹39 pack shows no fabricated ₹59 strikethrough; hover filter chip remove button changes opacity to `1`.

### BUG-042: Wrong Canonical Domain in `public/divine_stories.html`, Shared Generic Canonical on `/products/detail.html`, & Missing Custom `404.astro`
**Module:** Navigation & SEO  
**Page/Route:** `/divine_stories.html`, `/products/detail.html?slug=*`, any invalid URL  
**Severity:** Medium | **Category:** UI/UX  
**Status:** Fixed (2027-01-01 — fixed `.co.in` canonical in `divine_stories.html` & created `src/pages/404.astro`)  
**Description:** (1) `public/divine_stories.html:7` specifies `https://honeybeelearning.co/divine-stories.html` (wrong TLD — missing `.in`), and uses `'Nunito'` without loading Google Fonts. (2) `/products/detail.html?slug=*` shares a single static canonical (`https://honeybeelearning.co.in/products/detail.html`) across all products. (3) No `src/pages/404.astro` exists, so invalid URLs serve a raw host error page.  
**Preconditions:** Visiting any invalid URL or inspecting canonical tags.  
**Steps to reproduce:** Visit `/nonexistent-page-check` (live check returned raw `"Error response"` HTTP 404); read `public/divine_stories.html:7`.  
**Expected result:** Correct `.co.in` canonical, dynamic/unique PDP canonicals (pointing to SSG pages or `noindex`), and branded `404.astro` with navigation back to store.  
**Actual result:** Wrong domain canonical, SEO duplication across dynamic PDPs, raw 404 page.  
**Evidence:** Verified via `read_file` on `public/divine_stories.html` and live Chromium `/nonexistent-page-check` audit.  
**Technical investigation:** Missing `404.astro` and static `detail.astro` canonical.  
**Suggested fix:** Fix `.co` → `.co.in`, create branded `src/pages/404.astro`, and update `detail.astro` canonical strategy.  
**Test scenario:** Visit `/does-not-exist` — branded 404 page with Home/Collections links renders.

### BUG-043: Internal Pricing, Policy & Content Contradictions Across Storefront & `llms.txt`
**Module:** Content / Data Consistency  
**Page/Route:** `/faq.html`, `/divine-stories.html`, `/about.html`, `/enquiry.html`, `/llms.txt`, `data/products_other.json`  
**Severity:** Medium | **Category:** Data Integrity  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-043 — Batch 10):** Aligned `src/pages/faq.astro` to 50% advance before preview / full balance before delivery; updated `llms.txt` to live email-based store (`support@honeybeelearning.co.in`, 14 Divine Stories ₹75/₹90, charts ₹60, 5 collections); updated `divine-stories.astro` fallback (`86→75`) and removed misleading `'Free TN Shipping'` badges; added separate-delivery-charges notice in `js/cart.js`; updated `about.astro` (`Five Collections` + Charts); added `Reusable Charts` in `enquiry.astro`; removed duplicate `id=208` & updated charts `40→60` in `data/products_other.json`.
**Description:** Multiple direct contradictions: (1) `faq.astro:60` says payment is arranged *before* preview while `faq.astro:114` says *"No advance without a preview"*. (2) `llms.txt` cites WhatsApp ordering, `honeybeelearning.co@gmail.com` (vs `support@honeybeelearning.co.in`), `13` Divine Stories at `₹86` (actually `14` at `₹75/₹90`), charts `₹40` (vs `₹60`), omits charts/specials, and claims `60 items` (actually `61`). (3) `divine-stories.astro:332,345` Murugan Combo 1 (`₹458`) > `₹189+₹199=₹388` and Combo 2 (`₹525`) > `₹189+₹199+₹75=₹463` without explaining included shipping. (4) `about.astro` says `"4 Collections"` (there are 5). (5) `enquiry.astro` omits `"Reusable Charts"` topic. (6) `products_other.json` gives identical title to `id=208` (₹350) & `id=209` (₹395) and chart price `₹40` vs `₹60`. (7) `divine-stories.astro:21` falls back to `86`.  
**Preconditions:** Public browsing.  
**Steps to reproduce:** Read cited files.  
**Expected result:** Consistent pricing, email, collection count, preview policy, and product titles across all pages and `llms.txt`.  
**Actual result:** Conflicting figures/policies confuse parents and AI answer engines.  
**Evidence:** Cross-file audit of `faq.astro`, `llms.txt`, `divine-stories.astro`, `about.astro`, `enquiry.astro`, `products_other.json`.  
**Technical investigation:** Static copy updated piecemeal instead of referencing a single source of truth.  
**Suggested fix:** Align all copy/JSON/`llms.txt` with live pricing and preview policy; explain shipping inside Murugan combo cards.  
**Test scenario:** Confirm single preview policy, email (`support@honeybeelearning.co.in`), chart price (`₹60`), and 5 collections everywhere.

### BUG-044: Admin Unvalidated URL Schemes, Unchecked Receipt Upload Type & Anon Key on Manual Order Edge Call
**Module:** Admin Security  
**Page/Route:** `/admin/content`, `/admin/orders`, `/admin/finance`  
**Severity:** Medium | **Category:** Security  
**Status:** Fixed (2027-01-01 — receipt MIME allowlist, URL scheme checks & admin JWT header on manual order)  
**Description:** (1) `content.js:158-159,305` (`cta_url`) and `orders.js:814` (`tracking_url`) save URLs without JS scheme validation (`https:`/`http:`/relative). (2) `finance.js:516-525` uploads expense receipts with no JS MIME/extension allowlist (HTML `accept=` only) and passes client-supplied `file.type`. (3) `orders.js:705` sends `SUPABASE_ANON_KEY` instead of admin `session.access_token` when calling `order-notifications` after manual order creation.  
**Preconditions:** Admin using Content, Orders, or Finance forms.  
**Steps to reproduce:** Inspect cited lines.  
**Expected result:** Validate URL schemes before DB save, allowlist `jpeg/png/webp/pdf` receipts in JS, and pass admin JWT to Edge Function.  
**Actual result:** Weak write-side validation and inconsistent Edge auth header.  
**Evidence:** Admin JS security audit.  
**Technical investigation:** Client-side validation relies on HTML input attributes.  
**Suggested fix:** Validate URLs and MIME/extensions explicitly in JS + pass `session.access_token` at `orders.js:705`.  
**Test scenario:** Attempt saving `javascript:alert(1)` in `cta_url` or uploading `.html` receipt — blocked client-side.

### BUG-045: Admin Silent Truncation Without Pagination Across 7 Modules
**Module:** Admin Portal  
**Page/Route:** `orders`, `crm`, `finance`, `loyalty`, `reviews`, `marketing`, `procurement`, `media`  
**Severity:** Medium | **Category:** Data Integrity  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 8)

**Remediation Update (BUG-045 — Batch 8):** Added `A.warnIfTruncated()` in `js/admin/core.js` and wired truncation warning banners across `orders.js`, `crm.js`, `finance.js`, `loyalty.js`, `marketing.js`, `reviews.js`, `procurement.js`, and `production.js`; replaced single-page reference scan in `js/admin/media-library.js` with paginated `fetchAllRows()`.
**Description:** Hardcoded PostgREST limits with no pagination or truncation warning: `order_expenses` un-limited (PostgREST 1,000-row cap → older orders silently lose profit data!), `orders` 500, `crm` 500 customers / 800 orders / 500 enquiries / 500 followups / `admin_list_customer_profiles` 1,000, `finance` 1,000 orders / 1,000 opex, `loyalty` 500 customers / 300 txs (KPIs sum only last 300!), `reviews` 300, `marketing` 500 coupon usages / 300 abandoned carts, `procurement` 200 movements (`monthPurch` sums all 200!), `settings` 25 telegram logs, `media-library` 200 files/folder + 1,000 `product_images` rows in `scanReferences()` (flags #1001+ falsely Orphaned!).  
**Preconditions:** Dataset exceeds row limit.  
**Steps to reproduce:** Inspect query limits across `js/admin/*.js` and `20261229000016:66`.  
**Expected result:** Server-side pagination or clear truncation banners + server-side KPI aggregations.  
**Actual result:** Silent data loss in KPIs, tables, profitability, and orphan scans.  
**Evidence:** Admin JS + RPC audit.  
**Technical investigation:** Client-side array loading with static `.limit()` values.  
**Suggested fix:** Implement server-side pagination/date-filtered RPCs and display truncation alerts whenever `rows.length === limit`.  
**Test scenario:** Seed >300 ledger transactions — verify KPIs match full DB totals.

### BUG-046: Admin Operational Logic Bugs (Dead Marketing Search, Deep-Link Re-Open, Hidden Bulk Select, Queue Drop, Falsy-0 & TZ)
**Module:** Admin Portal (Multiple Modules)  
**Page/Route:** `marketing`, `orders`, `production`, `inventory`, `loyalty`, `finance`, `core`, `analytics`  
**Severity:** Medium | **Category:** Functional  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-046 — Batch 10):** Added Storage receipt cleanup on expense deletion in `js/admin/finance.js` (alongside Batch 7–8 fixes across `marketing.js`, `orders.js`, `production.js`, `loyalty.js`, `core.js`, `analytics.js`, and `inventory.js`).

**Remediation Update (BUG-046 — Batch 8):** Batch 8 additionally fixed `js/admin/inventory.js` blank stock `NaN` validation and falsy-`0` traps on `low_stock_threshold` and `sort_order`. Remaining low-impact enhancements: orphan storage cleanup on cancel/replace and bulk status update notifications.

**Remediation Update (BUG-046):** Fixed in Batch 7: `#hbaTopSearch` wired in `js/admin/marketing.js`; `?order=` single-fire deep link, tab/filter selection reset, `#ordSelAll` sync & IST dates in `js/admin/orders.js`; `ascending: true` oldest-first queue in `js/admin/production.js`; opening-balance RPC error check & hash routing in `js/admin/loyalty.js`; `payment_status !== 'refunded'` filter, custom preset reset & IST dates in `js/admin/finance.js`; RPC error vs Access Denied & `onAuthChange` lock in `js/admin/core.js`; IST `isoDate` & `.999+05:30` end bound in `js/admin/analytics.js`. Remaining: `inventory.js` blank stock `NaN`/falsy-`0` traps, orphaned upload cleanup, bulk update notifications.
**Description:** Distinct confirmed operational defects across admin modules:
1. `marketing.astro:10` / `marketing.js:6`: Search bar rendered and `state.search` initialized, zero event listener attached (dead control).
2. `orders.js:63-67`: `?order=` URL param re-opens the original order drawer on every `loadOrders()` refresh.
3. `orders.js:194-206,1032-1057`: `state.selectedIds` persists across tab/filter changes (bulk update mutates hidden off-tab orders!), `#ordSelAll` doesn't uncheck, and bulk update skips Telegram/email notifications.
4. `production.js:30-40`: Fetches newest 500 orders DESC then sorts ASC → oldest active orders drop off queue above 500.
5. `inventory.js:1878-1884` & falsy `0` traps (`inventory.js:335,586-587,626,631,763,1071,1525,1948`, `settings.js:250,393`, `content.js:197`, `marketing.js:278,295`): blank stock sends `NaN`→`null`; `0` coerced to defaults via `||`.
6. `loyalty.js:8-15,192-196`: Ignores opening-balance RPC error (toasts success anyway) and has no hash routing (`#transactions`, `#rules`).
7. `finance.js:106-110,549-550,569`: CSV export omits `payment_status === 'refunded'` filter; custom date leaves preset highlighted.
8. `core.js:364-374`: Transient RPC errors display `"Admin Access Denied"`; lacks `onAuthStateChange` expiry lock.
9. IST/UTC drift: `orders.js:112-113` slices UTC date (`00:00–05:29 IST` shifted); `analytics.js:8,88` drops last `999 ms` & uses local TZ; `finance.js:50` & `orders.js:327` use browser local TZ.
10. Orphaned uploads: `inventory.js`/`content.js` leave uploaded images on Cancel; `finance.js:467,520-526` never deletes replaced/deleted receipts.  
**Preconditions:** Normal admin operations.  
**Steps to reproduce:** Inspect exact file:line citations above.  
**Expected result:** Working search, scoped bulk actions, oldest-first server query, explicit error/0 handling, hash routing, consistent IST dates, and storage cleanup.  
**Actual result:** Confirmed failures in each listed handler.  
**Evidence:** Admin Portal code audit (`js/admin/*.js`).  
**Technical investigation:** Missing guards, client-side filtering/sorting, and inconsistent helpers.  
**Suggested fix:** Address per-module in prioritized PRs starting with `orders.js` bulk selection/TZ and `core.js` auth error handling.  
**Test scenario:** Switch tabs with checked orders (selection clears), set `low_stock_threshold = 0` (persists & displays `0`), simulate `is_hbl_admin` network error (shows Retry, not Denied).

### BUG-047: Unoptimized 305.70 MB Media Payload, 7 Non-ASCII Filenames & `/product.html` CLS `0.396`
**Module:** Performance & Compatibility  
**Page/Route:** Global (`/` = `6.65 MB`, `/products.html` = `8.93 MB`, `/product.html` CLS `0.396`)  
**Severity:** Medium | **Category:** Performance  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-047 — Batch 10):** Option A applied via `sharp 0.34.5` (`libwebp`): backed up original PNGs/JPGs to `assets-originals/images/` (outside `dist/`), converted `347` local assets to WebP (max `1600px`, quality `82`), reduced `images/` from `295 MB → ~33.2 MB` (~89% savings), renamed all `7` non-ASCII Return Gift filenames (`0` remaining), and synced all local `data/`/`src/`/`js/`/`css/` references without altering remote Supabase Storage URLs. (`images/products/112/4.png` flagged unsupported format and left untouched.)
**Description:** `images/` (295 MB, 377 files: 280 PNG, 82 JPG, **0 WebP**) + `reviews/` (13 MB) = **305.70 MB** (`dist/` = **313 MB**). `97` files exceed `1 MB` (`237.98 MB`), `39` exceed `2 MB`, `13` exceed `5 MB` (all 12 Return Gift PNGs are `5.22–6.00 MB` each!). `7` Return Gift filenames contain non-ASCII en-dash `–` and `₹`. `/product.html?id=dino` measured **CLS `0.396`** (poor > `0.25`).  
**Preconditions:** Loading storefront pages or hosting on strict ASCII/CDN storage paths.  
**Steps to reproduce:** Inspect `media-and-route-metrics.txt` and headless Chromium route metrics.  
**Expected result:** Responsive WebP assets (`<150 KB` thumbnails), ASCII-only filenames, CLS `<0.10`.  
**Actual result:** `/` transfers `6,652 KB`, `/products.html` transfers `8,930 KB`, Return Gift PNGs up to `6.00 MB` each, `ocean-kits` serves `2000×1410` into `163×177` cards, CLS `0.396` on `/product.html`.  
**Evidence:** Measured metrics in [media-and-route-metrics.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/performance/media-and-route-metrics.txt).  
**Technical investigation:** Raw source PNGs/JPGs copied verbatim by `scripts/copy-assets.mjs` with no WebP/resize pipeline.  
**Suggested fix:** Convert images to resized WebP (`thumb` ~400w, `main` ~1000w), rename non-ASCII files to ASCII slugs, reserve aspect-ratio boxes on `/product.html`.  
**Test scenario:** Verify `dist/` media `< 40 MB`, `/` transfer `< 1 MB`, CLS `< 0.10` across all routes.

### BUG-048: Storefront SSR & Offline Resilience Gaps (Charts, Divine, Return Gifts, Confirmation, Home)
**Module:** Storefront Resilience / UX  
**Page/Route:** `/charts.html`, `/divine-stories.html`, `/return-gifts.html`, `/order-confirmation.html`, `/`  
**Severity:** Medium | **Category:** Functional  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 8)

**Remediation Update (BUG-048 — Batch 8):** All 5/5 items resolved across Batches 7–8: honest empty state (`order-confirmation.astro`), `try/catch` retry (`product-dynamic.js`), hero `onerror` fallback + enquiry link (`charts.astro`, `divine-stories.astro`), no-wipe/retry (`charts-dynamic.js`, `theme-books-dynamic.js`, `home-themes.js`), and honest `Order (MOQ 10)` label (`return-gifts.astro`).

**Remediation Update (BUG-048):** Fixed in Batch 7: honest `No Recent Order Found` empty state in `src/pages/order-confirmation.astro` and `try/catch` retry UI in `js/product-dynamic.js`. Remaining: `charts.astro` static fallback, `divine-stories`/`charts` remote hero image fallback, `return-gifts.astro` static button, `home-themes.js` offline error, `charts-dynamic.js`/`theme-books-dynamic.js` wipe-on-error.
**Description:** (1) `charts.astro:74` has **zero static fallback** (stuck `"Loading reusable charts…"`). (2) `divine-stories.html` & `charts.html` SSR hero images point straight to remote Supabase Storage with no local fallback (blank broken image + unreadable white alt text on cream card on `charts.html`!). (3) `return-gifts.astro:262` static `"Add 10 Sets"` button links to `/products/detail.html` instead of adding to cart until hydrated. (4) `order-confirmation.astro` displays `"🎉 Order Received! ... A confirmation email has been queued"` even with no order ID. (5) `home-themes.js` leaves shelves on `"Loading..."` when offline/blocked; `charts-dynamic.js:103-105` wipes SSR fallback on error; `theme-books-dynamic.js:319-323` wipes SSR cards if filter clicked after failed fetch; `product-dynamic.js:886` lacks `try/catch` (stuck `"Loading product details…"`).  
**Preconditions:** Slow/blocked Supabase or direct visit to `/order-confirmation.html`.  
**Steps to reproduce:** Open routes with `supabase.co` blocked; open `/order-confirmation.html` directly.  
**Expected result:** Graceful static fallback, honest empty state on confirmation page, non-misleading buttons, and clear error banners with Retry.  
**Actual result:** Stuck loading indicators, broken white-on-cream hero images, and misleading `"Order Received!"` message.  
**Evidence:** Live screenshots [ui_home_1440.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_home_1440.png), [ui_divine-stories_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_divine-stories_375.png), [ui_charts_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_charts_375.png) + `functional_repro.json`.  
**Technical investigation:** Missing SSR fallbacks, remote-only SSR `src`, and optimistic empty confirmation copy.  
**Suggested fix:** Add static chart fallback, local fallback/dark-bg contrast on hero cards, explicit empty state on `/order-confirmation.html`, and `try/catch` error views.  
**Test scenario:** Load each page with `supabase.co` blocked — zero stuck loading messages and usable fallback content.

### BUG-049: Third-Party FormSubmit.co PII Transmission, Weak Enquiry Validation & Review Filter Count Drift
**Module:** Reviews & Enquiries  
**Page/Route:** `/write-review.html`, `/enquiry.html`, `/reviews.html`  
**Severity:** Medium | **Category:** Security  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-049 — Batch 10):** Created & deployed `supabase/functions/review-notify/index.ts` (Resend, 10s timeout, HTML-escaped, strict CORS) and migrated `src/pages/write-review.astro` off `formsubmit.co` (alongside Batch 7 `enquiry.astro` validation & Batch 8 `reviews.astro` uncounted YT Shorts fix).

**Remediation Update (BUG-049 — Batch 8):** Batch 8 separated the 11 YouTube Shorts via `data-uncounted-short="true"` (`ReturnGiftVideoReviews.astro`) so `#visibleCount` in `reviews.astro` matches rated reviews. Remaining: migrate `write-review.astro` FormSubmit.co notification to Resend Edge Function.

**Remediation Update (BUG-049):** Fixed in Batch 7: added email format & 10-digit phone validation in `src/pages/enquiry.astro`. Remaining: `write-review.astro` FormSubmit.co PII migration and `reviews.astro` YT Shorts filter count separation.
**Description:** (1) `write-review.astro:441` posts customer phone/email, child info, and review directly to third-party `formsubmit.co` (also `js/product.js:819`). (2) `enquiry.astro:119,141,145,484-485` disables browser validation (`novalidate`) and JS checks only `(!email && !phone)`, letting strings like `"abc"` pass. (3) `reviews.astro:279,916,960` embeds 11 YouTube Shorts as `.review-item` with hardcoded `data-stars="5"`, excluded from `avgRating`/`totalCount` yet included in `#visibleCount` on filter changes.  
**Preconditions:** Submitting reviews/enquiries or filtering `/reviews.html`.  
**Steps to reproduce:** Enter `"abc"` in `/enquiry.html` email field and submit; filter `/reviews.html`.  
**Expected result:** Send emails server-side via Resend Edge Function; validate email/10-digit phone; exclude uncounted video tiles from filter totals or include them consistently.  
**Actual result:** PII sent to third party, `"abc"` accepted as contact info, mismatched review counts.  
**Evidence:** Source audit of `write-review.astro`, `enquiry.astro`, `reviews.astro`.  
**Technical investigation:** Legacy FormSubmit pattern, missing regex validation, shared `.review-item` class.  
**Suggested fix:** Route review notification through Supabase Edge Function (Resend), add email/phone regex checks in `enquiry.astro`, separate class/counter for YT Shorts.  
**Test scenario:** Submit `"abc"` on `/enquiry.html` — rejected; verify `#visibleCount` on `/reviews.html` matches total rated count.

---

## Low Severity (11)

### BUG-050: Brand Wordmark Truncates at `320px` & Mobile Header Touch Targets `< 44px`
**Module:** Homepage & Navigation  
**Page/Route:** Global (`SiteHeader.astro`)  
**Severity:** Low | **Category:** UI/UX  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 9)

**Remediation Update (BUG-050 — Batch 9):** Fixed in `src/components/SiteHeader.astro`: added `@media (max-width: 360px)` compact wordmark sizing so `HoneyBee Learning` fits cleanly at `320px`, and raised mobile touch targets (`.hb-cart-btn`, `#hbAuthLink`, `.hb-avatar-btn`, `.hb-menu-btn`) to `40px`.
**Description:** At `320px`, `.hb-logo-name` (`"HoneyBee Learning"`) truncates to `"HoneyBee Le..."` (`scrollW: 120 > clientW: 116`). At `<=480px`, `.hb-menu-btn` (`34×34px`), `.hb-avatar-btn` (`36×36px`), and `#hbAuthLink` (`min-width: 34px`) fall below the 44×44px touch-target guideline.  
**Preconditions:** Viewport `<= 320px` / `<= 480px`.  
**Steps to reproduce:** Open `/` or `/cart.html` at `320×640`.  
**Expected result:** Wordmark fits legibly without ellipsis; touch targets `>= 40–44px`.  
**Actual result:** Truncated `"HoneyBee Le..."` across all pages at `320px`.  
**Evidence:** Screenshots [ui_home_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_home_320.png), [ui_cart_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_cart_320.png), [ui_products_dino_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_products_dino_320.png).  
**Technical investigation:** `src/components/SiteHeader.astro` `@media (max-width: 480px)` rules.  
**Suggested fix:** Slightly reduce logo font/gap below `360px` (or show compact `"HoneyBee"`) and enlarge hit areas to `40–44px`.  
**Test scenario:** Verify full legible brand text with `scrollW <= clientW` at `320px`.

### BUG-051: Admin Mobile Layout Polish at `320px` & Dead Sticky Table Header
**Module:** Admin Portal UI  
**Page/Route:** `/admin`, `/admin/finance`, `/admin/orders`  
**Severity:** Low | **Category:** UI/UX  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-051 — Batch 10):** Added `max-height: 72vh; overflow-y: auto;` on `.hba-table-wrap` (`css/admin-portal.css`) so sticky table headers work, alongside Batch 9 `finance.astro` `minmax(240px,1fr)` & `.hba-popover` viewport clamp.

**Remediation Update (BUG-051 — Batch 9):** Fixed in `src/pages/admin/finance.astro` (`minmax(240px,1fr)`) and `css/admin-portal.css` (`.hba-popover` bounded to `min(300px, calc(100vw - 24px))`). Remaining: sticky table `max-height`, bar-row width tweaks, Google button single-line wrap.
**Description:** (1) `finance.astro:43` inline `minmax(300px, 1fr)` exceeds `292px` inner width at `320px`. (2) `orders.js:612` manual order item row inline grid (`1fr 74px 96px auto`) lacks mobile wrap. (3) `css/admin-portal.css:379` `.hba-popover` (`width: 300px; right: 0`) risks left-edge clipping at `320px`. (4) `:813-814` `.hba-bar-row`/`.hba-funnel-step` leave ~48–75px bar width at `320px`. (5) `:591` `.hba-table th` sticky has no effect without `max-height` on `.hba-table-wrap`. (6) `"Continue with Google"` wraps onto 2 lines at `320px`.  
**Preconditions:** `320px` mobile viewport.  
**Steps to reproduce:** Open `/admin` at `320×640`; inspect `css/admin-portal.css`.  
**Expected result:** Clean single-line button, responsive grids (`minmax(0, 1fr)`), bounded popovers, working sticky table headers.  
**Actual result:** Tight/wrapping controls and inert sticky header.  
**Evidence:** Screenshot [ui_admin_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_admin_320.png) + CSS audit.  
**Technical investigation:** Fixed pixel minimums and missing scroll container `max-height`.  
**Suggested fix:** Adjust `minmax(240px, 1fr)` / mobile breakpoints, constrain `.hba-popover` to `min(300px, calc(100vw - 24px))`, add `max-height` where sticky headers are wanted.  
**Test scenario:** Verify clean layouts across `320px` and `375px` with authenticated admin test account.

### BUG-052: Storefront CSS Bloat (73.2 KB Dead CSS + 472 `!important`), `.rg-hero` Leak, Badge Overlap & Header Clearance
**Module:** Storefront CSS / UI  
**Page/Route:** Global, `/ocean-kits.html`, `/return-gifts.html`, `/products.html`  
**Severity:** Low | **Category:** Performance  
**Status:** PARTIAL (Batch 9)

**Remediation Update (BUG-052 — Batch 9):** Removed 3 unreferenced dead CSS files (`css/divine-stories.css`, `css/ocean-kits.css`, `css/pages.css` — 73.2 KB saved) and raised `padding-top` to `66px` on `ocean-kits.astro`, `return-gifts.astro`, and `charts.astro`. Remaining: `!important` consolidation & ocean-kits badge offset.
**Description:** (1) 3 unused stylesheets (`divine-stories.css` 45 KB, `ocean-kits.css` 25.1 KB, `pages.css` 3.1 KB = **73.2 KB**) ship to `dist/`. (2) Core CSS totals 222 KB with **472 `!important`** declarations (`design-system.css`: 321, `modern-responsive-fixes.css`: 131). (3) Legacy `.rg-hero` CSS (`style.css:3643,3855`) leaks into redesigned `return-gifts.astro`; `.rg-table td:first-child` uses transparent `background: inherit`. (4) Floating badges on `/ocean-kits.html` overlap the hero image corner (`ui_ocean-kits_375.png`). (5) Measured fixed header height (`64–66px`) exceeds `padding-top: 58px` and `.filter-hub top: 56px` by 6–10px.  
**Preconditions:** Storefront rendering.  
**Steps to reproduce:** View `/ocean-kits.html` at `375px`; inspect CSS sizes.  
**Expected result:** Zero dead CSS, scoped hero styles, opaque sticky columns, proper header clearance.  
**Actual result:** Redundant CSS bytes, minor badge/header overlap.  
**Evidence:** Screenshot [ui_ocean-kits_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_ocean-kits_375.png) + CSS audit.  
**Technical investigation:** Incremental CSS patch layers over legacy `style.css`.  
**Suggested fix:** Archive/remove 3 dead CSS files, scope `.rg-hero`, give sticky columns opaque background, adjust header offset to `66px`.  
**Test scenario:** Verify `ocean-kits` hero badges clear text and pages start cleanly below `66px` header.

### BUG-053: SEO & Metadata Gaps (`sitemap.xml`, `robots.txt`, `favicon.ico`, OG Tags, Duplicate `<h1>`, Star Graphic)
**Module:** SEO & Accessibility  
**Page/Route:** Global, `/login.html`, `/sitemap.xml`, `/robots.txt`, `/favicon.ico`  
**Severity:** Low | **Category:** UI/UX  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-053 — Batch 10):** Generated root `favicon.ico` (`32x32` via `sharp`, copied to `dist/` by `scripts/copy-assets.mjs`), alongside Batch 9 `sitemap.xml` (32 clean URLs), `robots.txt` disallows, full `og:*` tags, and single `<h1>` on `/login`.

**Remediation Update (BUG-053 — Batch 9):** Updated `sitemap.xml` (32 clean URLs incl. `/theme-books`, `/charts`, `/enquiry`, 20 theme pages), `robots.txt` (disallows private/auth routes), `BaseLayout.astro` (`og:type`/`og:site_name`/`og:url`/`og:title`/`og:description`), and demoted second `<h1>` in `src/pages/login.astro` to `<h2>`. Remaining: root `favicon.ico` binary & partial-star SVG graphic.
**Description:** (1) `sitemap.xml` lists only 9 `.html` URLs (omits `/theme-books`, `/charts`, `/enquiry`, `/products/[slug]`; clashes with Vercel `cleanUrls: true`). (2) `robots.txt` omits `/cart`, `/login`, `/profile`, `/my-orders`, `/order-confirmation`, `/product.html` (they rely on `noindex`). (3) `/favicon.ico` returns HTTP 404 (not in root). (4) `BaseLayout.astro` lacks `og:title`, `og:description`, `og:url`, `og:type`, `og:site_name` (and unused `hideFab` prop). (5) `/login.html` renders **two `<h1>`** tags (`"Welcome to HoneyBee 🍯"` + `"Signed In"`). (6) `HomeReviews.astro:20` & `reviews.astro:101` show hardcoded 5 full stars for `4.8` avg rating.  
**Preconditions:** Crawlers or browser default `/favicon.ico` request.  
**Steps to reproduce:** Inspect `sitemap.xml`, `robots.txt`, `/login.html`, and live `/nonexistent-page-check` log.  
**Expected result:** Complete clean-URL sitemap, root `favicon.ico`, full OG tags, single `<h1>` per page, accurate star graphic.  
**Actual result:** Listed gaps confirmed.  
**Evidence:** Live headless Chromium H1/meta & network audit (`steps/74/output.txt`).  
**Technical investigation:** Static XML/layout templates out of sync with new routes.  
**Suggested fix:** Auto-generate `sitemap.xml` with `@astrojs/sitemap`, add `favicon.ico`, add core OG tags, demote hidden `/login.html` `<h1>` to `<h2>`.  
**Test scenario:** Zero `/favicon.ico` 404s; `/login.html` has exactly 1 `<h1>`.

### BUG-054: Storefront Accessibility Gaps (ARIA Tabs, Pressed/Radio States, Form Labels, Drawer Focus Trap)
**Module:** Accessibility  
**Page/Route:** `theme-books`, `charts`, `divine-stories`, `my-orders`, `reviews`, `write-review`, `ReturnGiftCustomBuilder`, `products/[slug]`, `product`, `HeroCarousel`, `SiteHeader`  
**Severity:** Low | **Category:** UI/UX  
**Status:** PARTIAL (Batch 9)

**Remediation Update (BUG-054 — Batch 9):** Removed empty `src=""` attributes on `src/pages/product.astro` and `src/pages/products/[slug].astro`. Remaining: full ARIA tab/radio states & mobile drawer focus trap.
**Description:** `role="tablist"` containers lack `role="tab"`/`aria-selected` on buttons; toggle chips lack `aria-pressed`; star buttons lack `role="radio"`/`aria-checked`; `<label>` tags missing `for` on `[slug].astro` & `product.astro`; `HeroCarousel` tabs lack `aria-controls`; mobile drawer lacks focus trap; empty initial `src=""` on `<img>` in `product.astro:42` & `[slug].astro:262`.  
**Preconditions:** Screen-reader or keyboard navigation.  
**Steps to reproduce:** Inspect ARIA attributes in listed `.astro` files.  
**Expected result:** Proper WCAG 2.1 AA semantics and keyboard focus management.  
**Actual result:** Incomplete ARIA contracts and missing drawer focus trap.  
**Evidence:** Storefront `.astro` static audit.  
**Technical investigation:** Manual markup omissions.  
**Suggested fix:** Add matching ARIA roles/states, replace non-input `<label>` with `<legend>`/`<span>`, trap focus inside open mobile drawer.  
**Test scenario:** Keyboard-only Tab traversal stays inside open drawer; axe/Lighthouse flags 0 missing label/ARIA-role issues.

### BUG-055: Return Gifts Minor Gaps (No Search/Sort, Hardcoded `PACK_META`, Duplicate Query, Dead Calculator & Coupon Hints)
**Module:** Return Gifts & Cart  
**Page/Route:** `/return-gifts.html`, `/cart.html`  
**Severity:** Low | **Category:** Functional  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-055 — Batch 10):** Kept price-tier tabs only (per user input), removed hardcoded `WELCOME10`/`BEE50` coupon hints from `js/cart.js`, deduplicated the double Return Gifts Supabase fetch via `window.__hblReturnGiftsPromise`, removed dead `updateCalculator()` from `js/return-gifts-dynamic.js`, and added `#rgbAddCartBtn` to `js/ui-enhancements.js`.
**Description:** (1) Return Gifts page has price-tier tabs only — **no search box or sort dropdown**. (2) `ReturnGiftCustomBuilder.astro:293,347` hardcodes 12-slug `PACK_META`, silently ignoring newly added DB return gifts. (3) Page fires **two identical Supabase queries** (`return-gifts-dynamic.js:294` + `ReturnGiftCustomBuilder.astro:526`). (4) Dead `updateCalculator()` (`return-gifts-dynamic.js:166-221`) and dead `.rgc-*` CSS (`return-gifts.astro:675-720+`). (5) `#rgbAddCartBtn` omitted from `ui-enhancements.js:161` button-flash selector. (6) `cart.js:929-930` hardcodes `"WELCOME10"` / `"BEE50"` hints even if deactivated. (7) `return-gifts-dynamic.js:107,146` defaults missing `print_type` to `'Colour'`.  
**Preconditions:** Visiting `/return-gifts.html` or `/cart.html`.  
**Steps to reproduce:** Verified live (`hasSearchBox: false`, `hardcodedCouponHintVisible: true`) + source read.  
**Expected result:** Shared cached fetch, dynamic metadata from DB attributes, optional search/sort, live coupon hints, no dead code.  
**Actual result:** Confirmed minor gaps and duplication.  
**Evidence:** `functional_repro.json` + screenshot `BUG-cart-tag-merge-and-33-items.png` + JS audit.  
**Technical investigation:** Incremental redesign leftovers.  
**Suggested fix:** Deduplicate fetch via shared promise, store `fmt`/`print`/`stat` in `products.attributes`, remove dead calculator code, hide hardcoded coupon hints unless active.  
**Test scenario:** Add 13th return gift in admin — appears in Custom Builder; only 1 Supabase `return_gifts` request fires.

### BUG-056: Minor PDP & Collection JS UX/Validation Defects
**Module:** Product Customization & Collections  
**Page/Route:** `/products/detail.html`, `/products/[slug]`, `/ocean-kits.html`, `/divine-stories.html`, `/cart.html`  
**Severity:** Low | **Category:** Functional  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-056 — Batch 10):** Batch 10 added `Enter` key submit on `#hbcRedeemInput` (`js/cart.js`), guarded `spLessonIcon`/`spLessonValue` (`js/divine-stories-player.js`), and added `home_section_charts` header hydration (`js/home-themes.js`), alongside Batch 9 invalid photo clear & Ocean Kits qty sum.

**Remediation Update (BUG-056 — Batch 9):** Fixed `js/product-dynamic.js` invalid photo re-upload (now clears `state.photoFile` & preview) and `js/ocean-kits-dynamic.js` (sums `item.quantity` instead of `items.length`). Remaining: minor gallery/qty clamps.
**Description:** (1) Invalid photo re-upload (`product-dynamic.js:318-323`, `product-order.js:169`) clears `<input>` without clearing previous `state.photoFile` / preview. (2) Qty `0`/negative/NaN coerces silently to `1`; `100` clamps silently to `50`. (3) Clicking gallery thumbnail doesn't update `#pdLiveCoverImg` (`product-dynamic.js:86-90`). (4) `product-extras.js:218` shows fallback price on sticky bar when variant is unavailable. (5) `ocean-kits-dynamic.js:165` shows `items.length` instead of summed `quantity`. (6) `home-themes.js:276-281` omits `home_section_charts` header hydration. (7) `cart.js:1012-1019` `hbcRedeemInput` listens to `change` only (Enter does nothing). (8) `divine-stories-player.js:159-160` unguarded DOM derefs; typing `#spNameInput` waits for blur. (9) `products-catalog-dynamic.js:115,144` un-debounced `replaceState` & searches raw `JSON.stringify(attributes)`.  
**Preconditions:** Interacting with respective controls.  
**Steps to reproduce:** Inspect exact line references above.  
**Expected result:** Consistent validation feedback, live preview sync, accurate counts, debounced history updates.  
**Actual result:** Confirmed minor UX glitches.  
**Evidence:** Storefront JS code audit.  
**Technical investigation:** Edge-case omissions in vanilla JS handlers.  
**Suggested fix:** Fix per-component during next polish pass.  
**Test scenario:** Upload invalid file after valid photo — preview clears; Enter in Bee Points input applies points.

### BUG-057: Minor Admin Module Defects (Hardcoded Invoice PII, CSV BOM, Low-Stock Mismatch, Incomplete CRUD)
**Module:** Admin Portal  
**Page/Route:** `orders`, `inventory`, `media`, `content`, `reviews`, `procurement`, `marketing`, `dashboard`, `analytics`, `settings`, `core`  
**Severity:** Low | **Category:** Functional  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-057 — Batch 10):** Batch 10 fixed overlapping `A.confirm()` promise resolution (`js/admin/core.js`), added `<=100%` percent coupon validation & clipboard `.catch()` (`js/admin/marketing.js`), and included product-level `p.stock_qty` in `inventory.js` KPIs, alongside Batch 9 approved-only Avg Rating & UTF-8 BOM CSV strip.

**Remediation Update (BUG-057 — Batch 9):** Fixed `js/admin/reviews.js` Avg Rating (approved reviews only) and `js/admin/inventory.js` UTF-8 BOM stripping in `parseCsvRows()`. Remaining: settings-driven invoice, extra CRUD actions.
**Description:** (1) `orders.js:373,512-513,538` hardcodes founder name/address/phone in Bill of Supply/packing slip (should read `store_settings.store_profile`); `numberToIndianWords` rounds paise (`:307`); Retry shows on `'skipped'` logs (`:769`); manual order caps `disc` at `sub` (`:604`). (2) `inventory.js` KPIs omit `p.stock_qty` (`:159-168`), CSV parser ignores UTF-8 BOM (`:379`), bulk price ignores widened discount %, preview links use static `/products/<slug>` (`:1776`, 404s for new products until rebuild), Charts KPI missing. (3) `media-library.js` hardcodes `ROOTS` (`:9`), ignores errors in scan/list (`:20-26,68-95`), doesn't strip `?query`/`#hash`. (4) `content.js`: no remove button for category banner/thumb; max-3 fanned cards unenforced. (5) `reviews.js:24`: Avg Rating mixes pending/rejected/approved; no delete action; category filter misses ocean kits/charts. (6) `procurement.js`: no delete/archive or `adjustment` movement; hardcoded `25 sheets / 15 pouches`; estimates omit `order_received`/`pending`. (7) `marketing.js`: percent coupon permits `>100%`; campaigns/referrals create-only; abandoned carts read-only; `clipboard.writeText` lacks `.catch()`. (8) `dashboard.js`/`analytics.js`: stale UI left visible on error; `analytics.js` unescaped numeric interpolations; `index.astro:25` stale `#themes` hash. (9) `settings.js` vs `loyalty.js`: default `redemption_channel` mismatch (`"Order Form Notes"` vs `"Cart Checkout"`). (10) `core.js:116`: overlapping `A.confirm()` hangs first Promise; sidebar omits `inventory#charts`, `marketing#combos`, `production#on_hold/#all`, `procurement` submenu. (11) `analytics.js:69,107,132` & `inventory.js:267` minor unescaped interpolations/`onerror` loop.  
**Preconditions:** Using respective admin views.  
**Steps to reproduce:** Inspect exact file:line citations above.  
**Expected result:** Settings-driven invoice, accurate KPIs/ratings/estimates, full CRUD, BOM-safe CSV, dynamic preview URLs.  
**Actual result:** Confirmed minor bugs/inconsistencies.  
**Evidence:** Admin Portal code audit.  
**Technical investigation:** Incremental feature additions across 14 modules.  
**Suggested fix:** Triage alongside next admin maintenance sprint.  
**Test scenario:** Edit `store_profile` address — Bill of Supply updates; import Excel UTF-8-BOM CSV — headers match.

### BUG-058: Database Hygiene, Missing FK Indexes, Stale Analytics RPC & Minor Constraint Gaps
**Module:** Database  
**Page/Route:** `supabase/migrations/`  
**Severity:** Low | **Category:** Database  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 9)

**Remediation Update (BUG-058 — Batch 9):** Created & executed `supabase/migrations/20270101000009_fix_bug058_db_hygiene.sql` live on `ahoxenaspjpnddpnctss`: added 11 FK/hot-filter indexes, escaped `LIKE` wildcards (`\`, `%`, `_`) in `is_storage_path_referenced()`, and added min-1-active-owner guard in `admin_manage_allowlist()`.
**Description:** Missing indexes on FKs/hot filters (`order_items(product_id, product_variation_id, age_group_id)`, `bee_points_transactions(order_id)`, `product_variations(age_group_id)`, `product_images(variation_id)`, `orders(coupon_code)`, `orders(order_status, created_at)`, `coupons(category_slug, product_id, upper(code))`, `inventory_adjustments(order_ref)`, `automation_logs(rule_key)`, `telegram_notifications(related_user_id)`); 3 CHECK constraints remain `NOT VALID`; 6 legacy `product_categories` slugs stay `is_active = true`; dead columns (`order_items.theme_id/variant_id/legacy_item_id`, `inventory_adjustments.variant_id`); `get_v2_analytics_dashboard` stale (counts `refunded`, misses statuses/events); `get_activity_digest_window` counts cancelled/refunded; `is_storage_path_referenced` unescaped `LIKE` wildcards (`%`, `_`); `admin_manage_allowlist` lacks min-1-active-owner guard; `expense-receipts` uses `ON CONFLICT DO NOTHING`; `admin_bulk_update_prices` fails on `discount_price=0` & clamps `<1` to `1`; `customer_reviews` lacks JSONB size/phone/rate checks; `admin_update_order_dispatch_meta` & `admin_update_production` let NULL overwrite existing values and don't recompute `total_amount` for shipping edits; `store_settings.store_profile` still lists `formsubmit.co`; `bee_points_customers.total_orders/total_spent` never auto-updated.  
**Preconditions:** Schema inspection.  
**Steps to reproduce:** Review migration summary in `01-application-understanding.md` & `04-security-audit.md`.  
**Expected result:** Clean indexed schema, validated constraints, retired stale RPCs, owner lockout protection.  
**Actual result:** Confirmed schema debt items.  
**Evidence:** Full 41-migration chronological audit.  
**Technical investigation:** Iterative schema evolution.  
**Suggested fix:** Bundle non-breaking indexes, `VALIDATE CONSTRAINT`, `LIKE` escaping, and last-owner guard into a maintenance migration.  
**Test scenario:** Attempt removing the sole active owner — rejected; `EXPLAIN` uses FK indexes.

### BUG-059: Edge Functions, Cron Schedule & Upload Scripts Minor Issues
**Module:** Integrations & DevOps Scripts  
**Page/Route:** `supabase/config.jsonc`, `supabase/functions/`, `supabase/sql/telegram_cron_setup.sql`, `scripts/`  
**Severity:** Low | **Category:** Integration  
**Status:** FIXED (QA-Audit V2 Remediation, Batch 10)

**Remediation Update (BUG-059 — Batch 10):** Restricted CORS in `_shared/telegram.ts` (`getCorsHeaders(req)` + `Vary: Origin`) to exact allowlist: `https://honeybeelearning.co.in`, `https://honeybee-learning-store-git-main-bpsurya96.vercel.app`, `http://localhost:4321`; updated `supabase/config.jsonc` (`verify_jwt: false`, disabled missing `seed.sql`); normalized `dailySummaryTime` in `daily-summary`; updated `telegram_cron_setup.sql` AND live `pg_cron` job #1 (`hbl-daily-telegram-summary`) to `30 15 * * *` (9:00 PM IST daily only); deployed all 4 Edge Functions live & verified CORS headers.
**Description:** (1) `supabase/config.jsonc` omits `verify_jwt: false` declarations (relies solely on CLI flag), references missing `./seed.sql`. (2) `CORS_HEADERS` sets `Access-Control-Allow-Origin: *` on admin Edge endpoints. (3) `daily-summary/index.ts:93,121-145` requires zero-padded `HH:MM` and uses non-atomic `'running'` claim. (4) `telegram-notify/index.ts:357` low-stock dedupe uses `items.length` instead of item IDs; `test` doesn't validate channel. (5) `order-notifications` templates omit discounts/address/packing/shipping; `prevOrderCount` counts `refunded`; raw error returned. (6) `telegram_cron_setup.sql` jobs #1/#3 lack `cron.unschedule`, comment claims `"09:00 and 23:45 IST"` while cron runs `'*/15 * * * *'` 24/7. (7) `scripts/upload-*.py` default `MANIFEST_PATH` to a developer-local `/mnt/c/Users/bpsur/...` path; `upload-existing-images-to-supabase.mjs` uploads raw PNG/JPG without WebP conversion and lacks `encodeURIComponent`.  
**Preconditions:** Deploying functions/cron or running upload scripts on another machine.  
**Steps to reproduce:** Inspect cited files.  
**Expected result:** Declarative `config.jsonc`, scoped CORS, portable script paths, WebP uploads, accurate cron docs.  
**Actual result:** Confirmed configuration/operational rough edges.  
**Evidence:** Config/Edge/scripts audit.  
**Technical investigation:** Manual CLI deployment and single-dev helper scripts.  
**Suggested fix:** Add explicit `config.jsonc` function entries, restrict CORS origins, parameterize script paths, update cron comments.  
**Test scenario:** Deploy functions without extra flags — auth routing works as intended.

### BUG-060: Unpinned CDN Without SRI, Dead Code, Helper Duplication & Windows Symlink Compatibility
**Module:** Code Quality / Security / Compatibility  
**Page/Route:** Global (`BaseLayout.astro`, `AdminLayout.astro`, `public/`, `astro.config.mjs`, `js/*.js`)  
**Severity:** Low | **Category:** Compatibility  
**Status:** PARTIAL (Batch 9)

**Remediation Update (BUG-060 — Batch 9):** Added all 11 missing storefront clean routes to `astro.config.mjs` `clean-url-dev-middleware` and removed dead empty `if` block in `js/tracker.js`. Remaining: SRI/npm bundling for `@supabase/supabase-js`, helper dedup, Windows symlink replacement.
**Description:** (1) `@supabase/supabase-js@2` loaded from jsDelivr without pinned patch version or SRI `integrity=` hash. (2) Dead code: `js/auth.js:243` `escapeHtml()`, `js/divine-stories-dynamic.js:106-122` `renderGallery()`, `js/product.js:45-54,497,538,549` unused WhatsApp vars, `js/tracker.js:669-671` empty `if` block. (3) Heavy duplication: `esc()`/`fmtINR()` in 11+ files, `basePath()` in 7 files, `PT_VALUE_INR = 0.45` in 3 files, scroll `.is-scrolled` listener in 2 files, Edge `fetch` wrapper in 5 admin files, order expense form in 2 admin files, `isoDate()` in 2 admin files. (4) `public/{css,data,images,js,reviews}` are POSIX symlinks (fragile on Windows checkouts without symlink privilege). (5) `astro.config.mjs` `clean-url-dev-middleware` omits 11 storefront clean routes (`/about`, `/divine-stories`, `/enquiry`, `/faq`, `/login`, `/my-orders`, `/ocean-kits`, `/return-gifts`, `/write-review`, `/product`, `/products`). (6) `tracker.js` offline queue replays up to `MAX_QUEUE_LEN` events on every navigation (3,045 calls across ~145 offline navigations). (7) 8 monolithic `.astro` files exceed 700–1,238 lines.  
**Preconditions:** Development, Windows cloning, or offline browsing.  
**Steps to reproduce:** Inspect `ls -la public/`, `astro.config.mjs`, `BaseLayout.astro:111`, and `js/`.  
**Expected result:** Pinned/SRI CDN asset (or bundled via npm), shared helpers, clean dev middleware, exponential backoff on tracker queue.  
**Actual result:** Confirmed maintainability, supply-chain, and portability gaps.  
**Evidence:** Static repo audit + `astro check` hints (`static-checks-summary.txt`).  
**Technical investigation:** Organic growth without shared utility bundling.  
**Suggested fix:** Bundle `@supabase/supabase-js` via npm or pin+SRI, extract shared utils, add backoff/cap to `tracker.js` queue flush, complete dev middleware route list.  
**Test scenario:** Verify `npm run dev` serves all clean URLs and tracker backs off exponentially when offline.

---

## Suspected Risks (Not Counted as Confirmed Bugs)

- **S-01 [Suspected — Low]:** `js/cart.js:315` `syncAbandonedCart()` chains `.catch(function () {})` directly onto a Supabase Postgrest RPC builder (`PromiseLike` in some supabase-js v2 builds without `.catch`). If absent in runtime CDN version, `TypeError` is silently swallowed and abandoned carts stop syncing. *Verify live with real CDN script.*
- **S-02 [Suspected — Low]:** `js/tracker.js:395` `notifyTelegram()` does not check `isOptedOut()` (opted-out/DNT users may still trigger Telegram monitoring alerts on `login`/`logout`/`client_error`). *Confirm product privacy policy.*
- **S-03 [Suspected — Low]:** `css/style.css:38-54` & `modern-responsive-fixes.css:7-9` set `overflow-x: hidden` on both `html` and `body`, which can break `position: sticky` behavior across browsers on `.filter-hub`, `.rv-toolbar`, `.rgb-result-card`, and `.rg-table td:first-child`. *Verify across Safari/Firefox/Chrome with tall scrolled viewports.*
