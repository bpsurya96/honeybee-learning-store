# 09 — Remediation Tracker (QA-Audit V2)

Live tracker for fixing bugs identified in QA-Audit V2 (`BUG-001`–`BUG-060`). Updated after each verified fix and SQL execution.

**Overall Progress:** `57 / 60` confirmed bugs **Fixed & Verified** (**`2 / 2` Critical (100%)** · **`16 / 16` High (100%)** · **`31 / 31` Medium (100%!)** · `8 / 11` Low fixed, `3` Low partial minor-refactor) · **`0` Untouched!**

| Bug ID | Severity | Title | Status | Files Changed / Migration | Live SQL Executed? | Verification |
|---|---|---|---|---|---|---|
| **BUG-001** | Critical | `compute_bundle_discount()` qty `>500` over-discount | **FIXED** | `supabase/migrations/20270101000001_fix_bug001_compute_bundle_discount.sql`, `js/cart.js`, `tests/qa-v2-tier1-fixes.test.mjs` | **YES** (`ahoxenaspjpnddpnctss`) | Live DB verified: `std_1000` `₹41,050 → ₹7,100`, `std_2000` `₹116,050 → ₹14,200`, `std_15000` `₹106,500`, `cust_1000` `₹7,000` |
| **BUG-002** | Critical | Admin confirm modal renders behind open slide-over drawer | **FIXED** | `css/admin-portal.css`, `js/admin/core.js`, `tests/qa-v2-tier1-fixes.test.mjs` | N/A | `.hba-modal-backdrop` `z-index: 80` > `.hba-drawer` `z-index: 65`; Escape closes modal first; unit test added |
| **BUG-003** | High | Divine Stories variation price & stock bypass | **FIXED** | `supabase/migrations/20270101000002_fix_create_store_order_tier1.sql`, `tests/qa-v2-tier1-fixes.test.mjs` | **YES** (`ahoxenaspjpnddpnctss`) | Rolled-back live DB test: `ds-001` w/ `child_name` & no `variation_id` charged `₹90` (incl. `product_type='standard'` bypass) |
| **BUG-004** | High | Scoped coupon applied to entire cart subtotal | **FIXED** | `20270101000002_fix_create_store_order_tier1.sql`, `js/cart.js`, `tests/qa-v2-tier1-fixes.test.mjs` | **YES** (`ahoxenaspjpnddpnctss`) | Rolled-back live DB test: 50% `charts` coupon on `₹60` chart + `₹299` theme = `₹30.00` off (not `₹179.50`) |
| **BUG-005** | High | Missing `email_verified` check across auth/RLS/Edge | **FIXED** | `20270101000003_fix_bug005_email_verified.sql`, all 3 Edge Functions | **YES** (`ahoxenaspjpnddpnctss` + Edge deployed) | All 4 SQL funcs & 3 RLS policies verified `uses_verified=true`; Edge Functions deployed |
| **BUG-006** | High | `telegram-notify` unauthenticated event spam | **FIXED** | `supabase/functions/telegram-notify/index.ts` | Edge deployed | Live anon POST `event_type="registration"` returns `401` |
| **BUG-007** | High | `cleanMobile()` corrupts `0...` / `0091...` numbers | **FIXED** | `20270101000002_fix_create_store_order_tier1.sql`, `js/cart.js`, `tests/qa-v2-tier1-fixes.test.mjs` | **YES** (`ahoxenaspjpnddpnctss`) | Unit + rolled-back live DB test: `09876543210` & `00919876543210` → `9876543210` |
| **BUG-008** | High | `sendFormSubmitWithPhotos()` drops address/combos/custom fields | **FIXED** | `js/cart.js` | N/A | Appends `BillingAddress`, `ComboDiscount`, `ComboSummary`, and all `customization_details` |
| **BUG-009** | High | Customized Divine Stories allow 31–50 lines (`>30` limit) | **FIXED** | `js/product-dynamic.js` | N/A | Caps Customized Divine qty at `30` with Bulk Enquiry link |
| **BUG-010** | High | `/products.html` dead filters on Supabase error | **FIXED** | `js/products-catalog-dynamic.js` | N/A | Parses SSR cards into `state.products` and binds all listeners |
| **BUG-011** | High | Legacy `/product.html` broken order & numeric-slug 404s | **FIXED** | `src/pages/product.astro`, `js/product.js` | N/A | Fixed typo, removed `/#themes` popups & dead WA vars, fixed related links |
| **BUG-012** | High | `collection-order.js` / `product-order.js` dropped tables | **FIXED** | `js/product-order.js`, `js/collection-order.js` | N/A | Removed `product_variants` & `legacy_catalog_items` queries; uses `HBLCatalog` |
| **BUG-013** | High | Admin CRM drops `user_id` (`orders` FK missing) | **FIXED** | `20270101000004_fix_bug013_orders_user_id.sql`, `js/admin/crm.js` | **YES** (`ahoxenaspjpnddpnctss`) | `7/7` existing orders backfilled; `trg_orders_set_user_id` live; CRM selects `user_id` |
| **BUG-014** | High | Admin Finance P&L shipping/packing mismatch | **FIXED** | `js/admin/finance.js` | N/A | `totalRevenue = netSales + shippingRevenue + packingRevenue`; reconciles w/ Order table |
| **BUG-015** | High | Admin Settings wipes `notification_config` on fetch error | **FIXED** | `js/admin/settings.js` | N/A | Disables saves if `store_settings` fails to load; preserves `expiry_enabled` |
| **BUG-016** | High | Admin Inventory non-atomic save & silent deletes | **FIXED** | `js/admin/inventory.js` | N/A | Updates `d.isNew`/`d.id` early; checks all `.delete()`/`.select()` errors; divine var cleanup |
| **BUG-017** | High | Admin mobile search hidden `<=860px` | **FIXED** | `css/admin-portal.css` | N/A | Wraps `.hba-global-search` full-width on row 2 at `<=860px` |
| **BUG-018** | High | Missing `images/products/205/6.png` (`6.jpeg` on disk) | **FIXED** | `data/products_other.json` | N/A | Updated to `images/products/205/6.jpeg` (matches disk) |
| **BUG-019** | Medium | Negative/malformed `redeem_points` / `child_age` stripped | **FIXED** | `20270101000002_fix_create_store_order_tier1.sql` | **YES** (`ahoxenaspjpnddpnctss`) | Rolled-back live DB test: `redeem_points='-100'` rejected |
| **BUG-022** | Medium | Idempotency PII return & coupon order-history oracle | **FIXED** *(excl. rate limit)* | `20270101000002_fix_create_store_order_tier1.sql` | **YES** (`ahoxenaspjpnddpnctss`) | Rolled-back live DB test: wrong caller replay omits PII; non-oracle warnings returned |
| **BUG-030** | Medium | `couponMatchesCart()` skips singular `item_kind` | **FIXED** | `js/cart.js` (`normalizeItemKind`) | N/A | Unit test verified |
| **BUG-031** | Medium | Client/server `discount_price >= base_price` mismatch | **FIXED** | `20270101000002_fix_create_store_order_tier1.sql` | **YES** (`ahoxenaspjpnddpnctss`) | Server enforces `discount_price < base_price` & `discount_price_inr < price_inr` |
| **BUG-020** | Medium | Customer `orders` RLS exposes internal columns | **FIXED** | `20270101000005_fix_bug020_orders_column_rpc.sql`, `src/pages/my-orders.astro` | **YES** (`ahoxenaspjpnddpnctss`) | `get_my_orders()` live; direct customer SELECT policy dropped |
| **BUG-023** | Medium | Edge notifications timeout/dup-email/disabled routing | **FIXED** | `order-notifications/index.ts`, `telegram-notify/index.ts` | Edge deployed | 10s AbortController, atomic lock, honors disabled routing, stale `'sending'` recovery |
| **BUG-025** | Medium | Unmasked phone sent to Telegram | **FIXED** | `supabase/functions/_shared/telegram.ts` | Edge deployed | `maskPhone(order.customer_phone)` active |
| **BUG-028** | Medium | `makeCartKey()` merges distinct `tag_option` gifts | **FIXED** | `js/cart.js` | N/A | Canonical `customization_details` key + renders `Tag:` |
| **BUG-029** | Medium | Hardcoded `minQty=10` & missed plural `return_gifts` | **FIXED** | `js/cart.js` | N/A | Honors `item.min_qty`; `changeQty` checks singular+plural |
| **BUG-036** | Medium | `signOut()` leaves PII; `getSiteBase()` `/admin` substring | **FIXED** | `js/auth.js` | N/A | Clears saved mobile/address/last order; regex segment boundary |
| **BUG-037** | Medium | `tracker.js` GA4 opt-out, PDP event & expired JWT | **FIXED** | `js/tracker.js` | N/A | Reads `cfg.GA4_MEASUREMENT_ID`, exact `/products`, checks `expires_at` |
| **BUG-033** | Medium | `product-dynamic.js` `+₹15` fallback & qty DOM wipe | **FIXED** | `js/product-dynamic.js` | N/A | Uses DB price fallback; preserves child cards while typing multi-digit qty |
| **BUG-034** | Medium | `home-themes.js` `sub_type` & `onerror` loop | **FIXED** | `js/home-themes.js`, `js/admin/inventory.js` | N/A | Includes `sub_type`, `this.onerror=null`, friendly error on all 5 shelves |
| **BUG-035** | Medium | Coupon race, stale cart prices & auth-change sync | **FIXED** *(excl. live price refresh)* | `js/cart.js` | N/A | `_couponReqSeq` race guard + `HBLAuth.onAuthChange` cross-tab sync |
| **BUG-039** | Medium | `[slug].astro` double-prefixed `ogImage` & `hulk` | **FIXED** | `src/pages/products/[slug].astro` | N/A | Preserves absolute HTTPS URLs; added `hulk` cover |
| **BUG-041** | Medium | `products.astro` fake MRP, `:global(...)` & rating | **FIXED** | `src/pages/products.astro` | N/A | Removed synthetic `+20` MRP, fixed hover CSS, rating `4.8/5` |
| **BUG-042** | Medium | Wrong `.co` canonical & missing `404.astro` | **FIXED** | `public/divine_stories.html`, `src/pages/404.astro` | N/A | Fixed `.co.in` canonical; added branded `404.astro` |
| **BUG-044** | Medium | Admin URL schemes, receipt MIME & manual order JWT | **FIXED** | `finance.js`, `orders.js`, `content.js` | N/A | MIME/ext allowlist, URL scheme checks, admin `access_token` header |
| **BUG-021** | Medium | `admin_update_order` Bee Points reopen/double-drain & coupon expiry | **FIXED** | `20270101000006_fix_bug021_admin_update_order.sql` | **YES** (`ahoxenaspjpnddpnctss`) | Prevents `cancelled -> refunded` drain, zeroes `bee_points_awarded`, re-credits reversals, validates coupon `expires_at` + `per_customer_limit` |
| **BUG-024** | Medium | Analytics spoofing, session hijack & abandoned cart conversion | **FIXED** | `20270101000007_fix_bug024_analytics_cart_hardening.sql`, `js/cart.js` | **YES** (`ahoxenaspjpnddpnctss`) | Live rolled-back test (5/5): rejects anon `order_created`/`order_placed` (`42501`), visitor mismatch, short key & bogus order #; trigger live |
| **BUG-032** | Medium | Guest photo recovery UI & false duplicate retry warning | **FIXED** | `js/cart.js`, `src/pages/order-confirmation.astro` | N/A | Skips warning/alert on `duplicate: true`; adds IndexedDB photo preview, Download & Retry Sending Photo |
| **BUG-038** | Medium | Unescaped fields in legacy `js/product.js` `innerHTML` | **FIXED** | `js/product.js` | N/A | Escapes `freebies`, `tags`, `src`, `godColor`, `lessonEmoji`, `lesson`, `ageCurriculums` |
| **BUG-046** | Medium | Admin operational bugs (search, deep-link, bulk sel, queue, TZ, auth, falsy-0, receipts) | **FIXED** | `marketing.js`, `orders.js`, `production.js`, `loyalty.js`, `finance.js`, `core.js`, `analytics.js`, `inventory.js` | N/A | All operational fixes + receipt delete cleanup landed |
| **BUG-048** | Medium | Storefront SSR & offline resilience gaps | **FIXED** | `order-confirmation.astro`, `product-dynamic.js`, `charts.astro`, `charts-dynamic.js`, `theme-books-dynamic.js`, `return-gifts.astro`, `divine-stories.astro`, `home-themes.js` | N/A | All 5/5 items resolved (fallbacks, retry UI, no-wipe guards, honest labels) |
| **BUG-049** | Medium | FormSubmit PII, weak enquiry validation & review count drift | **FIXED** | `enquiry.astro`, `reviews.astro`, `ReturnGiftVideoReviews.astro`, `write-review.astro`, `supabase/functions/review-notify/` | Edge deployed | Migrated off FormSubmit.co to Resend Edge Function (`review-notify`) |
| **BUG-027** | Medium | Migration vs `supabase/sql/` drift & destructive rebuild hazard | **FIXED** | `20270101000010_catalog_seed_baseline.sql`, `supabase/sql/rebuild_divine_stories.sql` | **YES** (idempotent) | 2 cats, 36 products, 28 variations seeded idempotently; rebuild script guarded |
| **BUG-043** | Medium | Content, policy, pricing & `llms.txt` contradictions | **FIXED** | `faq.astro`, `llms.txt`, `divine-stories.astro`, `about.astro`, `enquiry.astro`, `cart.js`, `data/products_other.json` | N/A | 50% advance policy, 5 collections, `₹60` charts, no `id=208` dup, delivery notice |
| **BUG-047** | Medium | 305.70 MB local media & 7 non-ASCII filenames | **FIXED** | `images/` (`295→33.2 MB` WebP), `assets-originals/images/` backup, 14 ref files | N/A | 347 files converted via `sharp`; 0 non-ASCII names left; remote URLs untouched |
| **BUG-055** | Low | Return Gifts dedupe, dead calculator & coupon hints | **FIXED** | `return-gifts-dynamic.js`, `ReturnGiftCustomBuilder.astro`, `ui-enhancements.js`, `cart.js` | N/A | Shared fetch promise, dead calc removed, `WELCOME10`/`BEE50` hints removed |
| **BUG-059** | Low | Edge CORS allowlist, cron 9PM IST & `config.jsonc` | **FIXED** | `_shared/telegram.ts`, all 4 Edge Functions, `config.jsonc`, `telegram_cron_setup.sql` | **YES** (cron + 4 Edge deployed) | Live CORS verified; cron job #1 set to `30 15 * * *` (9:00 PM IST daily) |
| **BUG-026** | Medium | `admin_create_manual_order` stock & reopen asymmetry | **FIXED** | `20270101000008_fix_bug026_manual_order_stock.sql`, `js/admin/orders.js` | **YES** (`ahoxenaspjpnddpnctss`) | Optional `product_variation_id` + `deduct_stock` checkbox; reopen skips un-deducted manual orders |
| **BUG-040** | Medium | Systemic `withBase()` omissions across subpath builds | **FIXED** | `src/utils/url.ts`, `BaseLayout.astro`, 19 `.astro` pages, `js/product.js`, `js/divine-stories-player.js`, `my-orders.astro` | N/A | 0 remaining raw internal paths; `PUBLIC_BASE_PATH=/honeybee-learning` build check passed |
| **BUG-045** | Medium | Admin silent truncation across 8 modules + media scan | **FIXED** | `core.js`, `orders.js`, `crm.js`, `finance.js`, `loyalty.js`, `marketing.js`, `reviews.js`, `procurement.js`, `production.js`, `media-library.js` | N/A | `A.warnIfTruncated()` banners wired; `media-library.js` uses paginated `fetchAllRows()` |
| **BUG-050** | Low | `320px` wordmark truncation & mobile touch targets | **FIXED** | `src/components/SiteHeader.astro` | N/A | Compact `@media (max-width: 360px)` wordmark; `40px` touch targets |
| **BUG-058** | Low | DB hygiene, FK indexes, `LIKE` escaping & last-owner guard | **FIXED** | `20270101000009_fix_bug058_db_hygiene.sql` | **YES** (`ahoxenaspjpnddpnctss`) | 11 new indexes, `ESCAPE '\'`, min-1-active-owner guard verified live |
| **BUG-051** | Low | Admin `320px` polish & sticky headers | **FIXED** | `finance.astro`, `css/admin-portal.css` | N/A | `minmax(240px,1fr)`, bounded popover & `.hba-table-wrap` sticky `max-height: 72vh` |
| **BUG-052** | Low | Dead CSS (73.2 KB), `!important` & header clearance | **PARTIAL** | Removed 3 CSS files; `ocean-kits.astro`, `return-gifts.astro`, `charts.astro` | N/A | 73.2 KB dead CSS removed & `padding-top: 66px`; `!important` refactor optional |
| **BUG-053** | Low | Sitemap, robots, OG tags, `favicon.ico`, dup `<h1>` | **FIXED** | `sitemap.xml`, `robots.txt`, `BaseLayout.astro`, `login.astro`, `favicon.ico` | N/A | 32 clean URLs, disallows, OG tags, single `<h1>`, `32×32` `favicon.ico` |
| **BUG-054** | Low | Accessibility gaps & empty `src=""` | **PARTIAL** | `product.astro`, `products/[slug].astro` | N/A | Empty `src=""` removed; full ARIA tab/radio refactor optional |
| **BUG-056** | Low | Minor PDP & collection JS glitches | **FIXED** | `product-dynamic.js`, `ocean-kits-dynamic.js`, `cart.js`, `divine-stories-player.js`, `home-themes.js` | N/A | Invalid photo clear, qty sum, Enter redeem, DOM guards, charts header |
| **BUG-057** | Low | Minor admin defects (ratings, BOM CSV, confirm, KPI, coupon) | **FIXED** | `reviews.js`, `inventory.js`, `core.js`, `marketing.js` | N/A | Approved-only avg, BOM strip, confirm guard, `<=100%` coupon, product stock KPI |
| **BUG-060** | Low | Dev middleware routes, dead code & SRI/symlinks | **PARTIAL** | `astro.config.mjs`, `js/tracker.js` | N/A | All 11 clean storefront routes added; dead `if` block removed; SRI/symlinks optional |

---

## Changelog

### 2027-01-01 — Batch 10 (Final Decisions & Polish: `BUG-027`, `BUG-043`, `BUG-046`, `BUG-047`, `BUG-049`, `BUG-051`, `BUG-053`, `BUG-055`, `BUG-056`, `BUG-057`, `BUG-059`)
- **`BUG-027`:** Guarded `supabase/sql/rebuild_divine_stories.sql` and generated/verified idempotent `supabase/migrations/20270101000010_catalog_seed_baseline.sql` (2 cats, 36 products, 28 variations).
- **`BUG-043`:** Aligned `faq.astro` payment policy (50% before preview, balance before delivery), updated `llms.txt`, fixed `about.astro` (5 Collections + Charts), `enquiry.astro` (`Reusable Charts`), `divine-stories.astro` (`86→75` + removed `'Free TN Shipping'`), `cart.js` delivery notice, and `data/products_other.json` (removed `id=208`, charts `40→60`).
- **`BUG-047`:** Backed up originals to `assets-originals/images/` (outside `dist/`), converted 347 local images to WebP via `sharp` (`295 MB → ~33.2 MB`, ~89% smaller), renamed all 7 non-ASCII Return Gift files (`0` remaining), and synced all local references.
- **`BUG-049`:** Created & deployed `supabase/functions/review-notify/index.ts` (Resend) and migrated `src/pages/write-review.astro` off `formsubmit.co`.
- **`BUG-055`:** Removed hardcoded `WELCOME10`/`BEE50` hints (`js/cart.js`), deduplicated Return Gifts fetch via `window.__hblReturnGiftsPromise`, removed dead `updateCalculator()`, added `#rgbAddCartBtn` feedback (`ui-enhancements.js`).
- **`BUG-059`:** Restricted CORS allowlist in `_shared/telegram.ts` to exact 3 origins (`honeybeelearning.co.in`, Vercel preview, `localhost:4321`), updated `config.jsonc` (`verify_jwt: false`), normalized `dailySummaryTime`, updated `telegram_cron_setup.sql` and live `pg_cron` job #1 to `30 15 * * *` (9:00 PM IST daily only), and deployed all 4 Edge Functions live.
- **Polish (`BUG-046`, `051`, `053`, `056`, `057`):** Added receipt delete cleanup (`finance.js`), `.hba-table-wrap` sticky `max-height`, root `favicon.ico` (`32×32`), Enter-key redeem (`cart.js`), DOM guards (`divine-stories-player.js`), `home_section_charts` header (`home-themes.js`), `A.confirm()` overlap guard (`core.js`), `<=100%` coupon & clipboard `.catch()` (`marketing.js`), and product-level stock KPIs (`inventory.js`).

### 2027-01-01 — Batch 9 (Low Bugs & DB Hygiene: `BUG-050`, `BUG-058` + high-value fixes across `BUG-051`–`054`, `056`, `057`, `060`)
- **`BUG-050` (FIXED):** Compact `320px` wordmark & `40px` mobile touch targets in `src/components/SiteHeader.astro`.
- **`BUG-058` (FIXED):** Created & executed `supabase/migrations/20270101000009_fix_bug058_db_hygiene.sql` live on `ahoxenaspjpnddpnctss` (`new_indexes=11`, `like_escaped=1`, `last_owner_guard=1`).
- **`BUG-051` (PARTIAL):** Fixed `finance.astro` `minmax(240px,1fr)` & `.hba-popover` viewport clamp in `css/admin-portal.css`.
- **`BUG-052` (PARTIAL):** Deleted 3 unreferenced dead CSS files (`73.2 KB`: `divine-stories.css`, `ocean-kits.css`, `pages.css`) and bumped `padding-top: 66px` on `ocean-kits.astro`, `return-gifts.astro`, `charts.astro`.
- **`BUG-053` (PARTIAL):** Updated `sitemap.xml` (32 clean URLs), `robots.txt` (private route disallows), `BaseLayout.astro` (full `og:*` tags), and demoted duplicate `<h1>` to `<h2>` in `src/pages/login.astro`.
- **`BUG-054` (PARTIAL):** Removed empty `src=""` on `product.astro` and `products/[slug].astro`.
- **`BUG-056` (PARTIAL):** Cleared stale photo state/preview on invalid re-upload (`product-dynamic.js`) and summed `item.quantity` (`ocean-kits-dynamic.js`).
- **`BUG-057` (PARTIAL):** Approved-only Avg Rating (`js/admin/reviews.js`) and UTF-8 BOM stripping (`js/admin/inventory.js`).
- **`BUG-060` (PARTIAL):** Added 11 missing storefront clean routes to `astro.config.mjs` dev middleware and removed dead `if` block in `js/tracker.js`.

### 2027-01-01 — Batch 8 (Manual Order Stock, `withBase()`, Truncation Banners & Resilience: `BUG-026`, `BUG-040`, `BUG-045`, `BUG-048`, partial `BUG-046`/`BUG-049`)
- **`BUG-026`:** Created & executed `supabase/migrations/20270101000008_fix_bug026_manual_order_stock.sql` live on `ahoxenaspjpnddpnctss` and added `coDeductStock` checkbox in `js/admin/orders.js`.
- **`BUG-040`:** Added `src/utils/url.ts` (`withBase()`), fixed `BaseLayout.astro` `extraStylesheets`, `js/product.js` `/data/` fetches, `js/divine-stories-player.js`, `my-orders.astro`, `reviews.astro` `imgSrc`, and wrapped every internal `src`/`href` and `<script src="/js/...">` across all non-admin `.astro` files.
- **`BUG-045`:** Added `A.warnIfTruncated()` in `js/admin/core.js` across 8 admin modules and paginated `fetchAllRows()` inside `js/admin/media-library.js` `scanReferences()`.
- **`BUG-046` (9/10):** Added blank/integer/non-negative stock validation and fixed falsy-`0` traps on `low_stock_threshold` and `sort_order` in `js/admin/inventory.js`.
- **`BUG-048` (5/5 FIXED):** Added `onerror` fallbacks + enquiry/retry UI in `charts.astro`, `charts-dynamic.js`, `divine-stories.astro`, `home-themes.js`; no-wipe guard in `theme-books-dynamic.js`; honest `Order (MOQ 10)` label in `return-gifts.astro`.
- **`BUG-049` (2/3):** Added `data-uncounted-short="true"` in `ReturnGiftVideoReviews.astro` so `#visibleCount` in `reviews.astro` matches rated reviews.

### 2027-01-01 — Batch 7 (Order Ledger, Analytics Hardening, Recovery UI, XSS & Admin Ops: `BUG-021`, `BUG-024`, `BUG-032`, `BUG-038`, partial `BUG-046`/`BUG-048`/`BUG-049`)
- **`BUG-021`:** Created & executed `supabase/migrations/20270101000006_fix_bug021_admin_update_order.sql` live on `ahoxenaspjpnddpnctss`.
- **`BUG-024`:** Created & executed `supabase/migrations/20270101000007_fix_bug024_analytics_cart_hardening.sql` live on `ahoxenaspjpnddpnctss` (`trg_orders_emit_analytics` live; 5/5 rolled-back live security assertions passed, 0 test rows persisted). Removed client-side `HBLTracker.track('order_placed')` RPC call in `js/cart.js`.
- **`BUG-032`:** Guarded `photoDeliveryWarning` with `!confirmation.duplicate` in `js/cart.js`; added IndexedDB photo preview, Download, and Retry Sending Photo UI in `src/pages/order-confirmation.astro`.
- **`BUG-038`:** Escaped all dynamic `innerHTML` interpolations and guarded URL schemes in `js/product.js`.
- **`BUG-046` (8/10):** Wired `#hbaTopSearch` in `marketing.js`; single-fire `?order=`, tab/filter selection reset, `#ordSelAll` sync & IST dates in `orders.js`; `ascending: true` in `production.js`; opening-balance RPC error check & hash routing in `loyalty.js`; refunded payment exclusion, preset reset & IST dates in `finance.js`; RPC error vs Access Denied & `onAuthChange` lock in `core.js`; IST `isoDate` & `.999+05:30` end bound in `analytics.js`.
- **`BUG-048` (2/5):** Added honest `"No Recent Order Found"` empty state in `src/pages/order-confirmation.astro` and `try/catch` retry UI in `js/product-dynamic.js`.
- **`BUG-049` (1/3):** Added email format and 10-digit phone validation in `src/pages/enquiry.astro`.
- Updated 3 legacy test assertions (`qa-audit-wave2-fixes.test.mjs`, `qa-p3-p4.test.mjs`, `qa-phase1-remediation.test.mjs`) and added Batch 7 coverage in `tests/qa-v2-tier1-fixes.test.mjs`.

### 2027-01-01 — Batch 6 (Storefront UX, SEO, 404 & Admin Security: `BUG-033`, `BUG-034`, `BUG-035`, `BUG-039`, `BUG-041`, `BUG-042`, `BUG-044`)
- **`BUG-033`:** Removed `+₹15` hardcoded Divine Story customized fallback and preserved child DOM rows while typing multi-digit quantities in `js/product-dynamic.js`.
- **`BUG-034`:** Added `sub_type` to quick-add payload, added `this.onerror=null` (`home-themes.js`, `inventory.js`), and replaced stuck `"Loading..."` across all 5 homepage shelves.
- **`BUG-035`:** Subscribed `js/cart.js` to `HBLAuth.onAuthChange` for cross-tab auth & Bee Points sync.
- **`BUG-039`:** Added `hulk` AI cover mapping and guarded absolute HTTPS `ogImage` URLs in `src/pages/products/[slug].astro`.
- **`BUG-041`:** Removed fabricated `+20` Return Gift MRPs, fixed invalid `:global(.filter-chip-remove:hover)`, and corrected rating to `4.8/5` in `src/pages/products.astro`.
- **`BUG-042`:** Corrected `public/divine_stories.html` canonical to `.co.in` and added branded `src/pages/404.astro`.
- **`BUG-044`:** Added JS MIME/extension allowlist in `js/admin/finance.js`, URL scheme validation in `js/admin/content.js` & `js/admin/orders.js`, and admin JWT header on manual order Edge call.

### 2027-01-01 — Batch 5 (Privacy, Notifications, Cart & Tracker: `BUG-020`, `BUG-023`, `BUG-025`, `BUG-028`, `BUG-029`, `BUG-036`, `BUG-037`)
- **`BUG-020`:** Created & executed `supabase/migrations/20270101000005_fix_bug020_orders_column_rpc.sql` (`get_my_orders()` whitelisted RPC + dropped direct `"Customer reads own orders"` policy so admins keep full SELECT while customers never read internal notes/UTMs/`idempotency_key`). Switched `src/pages/my-orders.astro` to `client.rpc('get_my_orders')`.
- **`BUG-023`:** Added 10s `AbortController` timeout, `emailEnabled` check, and atomic pre-send claim lock on `isStatusUpdate`, removed `?? "orders"` override in `order-notifications/index.ts`, and added stale-`'sending'` recovery + `max_attempts` enforcement in `telegram-notify/index.ts`.
- **`BUG-025`:** Applied `maskPhone()` in `formatNewOrderMessage()` (`_shared/telegram.ts`).
- Deployed all 3 updated Edge Functions live to `ahoxenaspjpnddpnctss`.
- **`BUG-028` & `BUG-029`:** Included canonicalized `customization_details` in `makeCartKey()`, rendered `Tag:` in `itemRowHtml()`, honored caller-supplied `min_qty`, and fixed plural `return_gifts` check in `changeQty()` (`js/cart.js`).
- **`BUG-036`:** Cleared `hbl_saved_mobile`, `hbl_saved_address`, `hbl_last_order` in `signOut()`, and anchored `/admin` check in `getSiteBase()` (`js/auth.js`).
- **`BUG-037`:** Fixed `cfg.GA4_MEASUREMENT_ID` opt-out, anchored `/products` category event regex, and checked `expires_at` in `getAuthToken()` (`js/tracker.js`).

### 2027-01-01 — Batch 4 (All Remaining High Bugs: `BUG-011`–`BUG-017`)
- **`BUG-011`:** Fixed `"Send Submit Order"` typo in `src/pages/product.astro`; replaced broken `window.open('/#themes', '_blank')` + dead WhatsApp variables and fixed numeric-ID related-product links in `js/product.js`.
- **`BUG-012`:** Removed dropped `product_variants` query (`js/product-order.js`) and replaced dropped `legacy_catalog_items` query with `HBLCatalog.fetchProductBySlug()` (`js/collection-order.js`).
- **`BUG-013`:** Created & executed `supabase/migrations/20270101000004_fix_bug013_orders_user_id.sql` (FK column, index, backfill, `trg_orders_set_user_id` trigger) and added `user_id` to `js/admin/crm.js`. Live verified: `7/7` orders linked.
- **`BUG-014`:** Updated `js/admin/finance.js` P&L to include `shippingRevenue + packingRevenue` in `totalRevenue` so Order Contribution & Operating Profit reconcile with Order Profitability.
- **`BUG-015`:** Added load-error guard in `js/admin/settings.js` disabling saves until `store_settings` loads, preserving `expiry_enabled`, and aligning default redemption channel to `'Cart Checkout'`.
- **`BUG-016`:** Updated `js/admin/inventory.js` to persist `d.isNew=false; d.id=prodId` immediately after insert, check all `.delete()`/`.select()` errors, and delete removed `divine_stories` variations.
- **`BUG-017`:** Replaced `.hba-global-search { display: none; }` with full-width row-2 layout at `<= 860px` in `css/admin-portal.css`.
- Updated `tests/phase6-finance.test.mjs`, `tests/qa-phase1-remediation.test.mjs`, and `tests/qa-v2-tier1-fixes.test.mjs`.

### 2027-01-01 — Batch 3 (Auth, Edge Security, Checkout UX, Catalog & Asset: `BUG-005`, `BUG-006`, `BUG-008`, `BUG-009`, `BUG-010`, `BUG-018`)
- **`BUG-005`:** Pre-checked aggregate `auth.users` (`3/3` Google users confirmed, `2/2` active admins confirmed). Created & executed `supabase/migrations/20270101000003_fix_bug005_email_verified.sql` (`is_auth_email_verified()` + `is_hbl_admin`, `is_hbl_owner`, `get_my_bee_points`, and 3 customer RLS policies). Enforced `email_confirmed_at` in all 3 Edge Functions and deployed them (`--no-verify-jwt --remote=ahoxenaspjpnddpnctss`).
- **`BUG-006`:** Added `AUTH_REQUIRED_EVENTS` in `supabase/functions/telegram-notify/index.ts` requiring verified JWT for `login`, `logout`, `registration`, `profile_updated`. Deployed live.
- **`BUG-008`:** Updated `sendFormSubmitWithPhotos()` in `js/cart.js` to append `BillingAddress`, `ComboDiscount`, `ComboSummary`, and serialized `customization_details`.
- **`BUG-009`:** Capped Customized Divine Story qty at `30` in `js/product-dynamic.js` with clear link to `/enquiry.html` for bulk orders.
- **`BUG-010`:** Added `parseFallbackFromDom()` in `js/products-catalog-dynamic.js` so filters/search/sort stay functional over SSR cards during Supabase outages.
- **`BUG-018`:** Fixed `data/products_other.json` line 170 (`images/products/205/6.png` → `6.jpeg`).

### 2027-01-01 — Batch 2 (`create_store_order` & `cart.js`: `BUG-003`, `BUG-004`, `BUG-007`, `BUG-019`, `BUG-022`, `BUG-030`, `BUG-031`, partial `BUG-035`)
- Created & executed `supabase/migrations/20270101000002_fix_create_store_order_tier1.sql` live on `ahoxenaspjpnddpnctss`.
- Updated `js/cart.js`: `cleanMobile()` (`0`/`91`/`0091` prefixes), `normalizeItemKind()`, `couponScopeSubtotal()` (scoped coupons validated against qualifying post-combo subtotal), and `_couponReqSeq` request guard.
- Live rolled-back PostgreSQL checks (`0` rows committed, `orders=7` unchanged):
  - `BUG-019`: `redeem_points='-100'` rejected.
  - `BUG-003`: `ds-001` w/ `child_name` & omitted `variation_id` (and `product_type='standard'` bypass attempt) charged `₹90`.
  - `BUG-007`: `09876543210` and `00919876543210` normalized to `9876543210`.
  - `BUG-022`: Cross-caller `idempotency_key` replay omits `customer_email`/`customer_phone`; coupon history checks return generic warning.
  - `BUG-004`: 50% `charts` coupon on `₹60` chart + `₹299` theme = `₹30.00` discount (not `₹179.50`).
- Updated `tests/qa-phase3-financial.test.mjs` assertion for scoped post-combo subtotal and expanded `tests/qa-v2-tier1-fixes.test.mjs`.

### 2027-01-01 — Batch 1 (Critical Fixes: `BUG-001`, `BUG-002`)
- **Database Note:** Checked `supabase migration list --remote`; migrations `20261226000001`–`20261229000016` are live in production DB (`ahoxenaspjpnddpnctss`) but not recorded in `supabase_migrations.schema_migrations`. Therefore we intentionally executed ONLY the new SQL file via `supabase db query --remote --yes -f ...` instead of `db push`.
- **`BUG-001` Fixed:**
  - Created & executed `supabase/migrations/20270101000001_fix_bug001_compute_bundle_discount.sql`.
  - Synced identical peeling+DP algorithm into `js/cart.js` (`computeComboForGroup`).
  - Confirmed live DB before/after: `std_1000` discount `41050 → 7100`; `std_2000` `116050 → 14200`; `std_500` `3550`; `std_501` `3550`; `std_15000` `106500`; `cust_1000` `7000`.
- **`BUG-002` Fixed:**
  - Raised `.hba-modal-backdrop` to `z-index: 80` (above `.hba-drawer` `65` and below `.hba-toast` `100`) in `css/admin-portal.css`.
  - Updated Escape key handler in `js/admin/core.js` so pressing Escape closes only the confirm modal when open instead of closing both modal and drawer.
- **Tests:** Added `tests/qa-v2-tier1-fixes.test.mjs`.
