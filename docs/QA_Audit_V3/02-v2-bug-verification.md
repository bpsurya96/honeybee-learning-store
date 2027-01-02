# 02 — Complete V2 Bug Verification Matrix (`BUG-001`–`BUG-060`)

Every bug from `docs/QA-Audit_V2/02-complete-bug-report.md` was independently verified against current source code, SQL migrations, Edge Functions, automated tests, and/or live headless Chromium `1260` behavior. V2 tracker statuses were **not** trusted without verification.

**Totals:** `60` V2 bugs reviewed → **`50` `VERIFIED FIXED`** · **`10` `PARTIALLY FIXED`** · **`0` `NOT FIXED`** · **`0` `FALSE POSITIVE`** *(note: `BUG-050` initially failed regression in V3 and was fixed during V3; `BUG-035` had a new strict-mode `ReferenceError` regression fixed during V3)*.

| Bug ID | Sev | V2 Tracker | V3 Status | Verification Basis & Evidence |
|---|---|---|---|---|
| BUG-001 | Critical | FIXED | **VERIFIED FIXED** | `20270101000001_fix_bug001_compute_bundle_discount.sql` uses exact peeling + bounded DP (`v_dp_cap := 500`, `v_dp_target := 400`); synced w/ `js/cart.js`; unit tests pass. |
| BUG-002 | Critical | FIXED | **VERIFIED FIXED** | Chromium CSS check confirms `.hba-modal-backdrop` `z-index: 80` > `.hba-drawer` `z-index: 65`; Escape closes modal first in `js/admin/core.js`. |
| BUG-003 | High | FIXED | **VERIFIED FIXED** | `20270101000002_fix_create_store_order_tier1.sql` forces variation lookup when `v_has_active_vars` and overrides `standard` → `customized` when `v_child_name IS NOT NULL`. |
| BUG-004 | High | FIXED | **VERIFIED FIXED** | `20270101000002` computes `v_qualifying_sub` net of proportional combo discount; `js/cart.js` `couponScopeSubtotal()` matches. |
| BUG-005 | High | FIXED | **VERIFIED FIXED** | `20270101000003` defines `is_auth_email_verified()` checking `auth.users.email_confirmed_at IS NOT NULL`; Edge Functions enforce `email_confirmed_at`. |
| BUG-006 | High | FIXED | **VERIFIED FIXED** | `telegram-notify/index.ts:61,285` enforces `AUTH_REQUIRED_EVENTS` (`login`, `logout`, `registration`, `profile_updated`) w/ verified email JWT. |
| BUG-007 | High | FIXED | **VERIFIED FIXED** | `js/cart.js` `cleanMobile()` and `20270101000002` normalize `0091+10`, `91+10`, `0+10` formats; unit test passes. |
| BUG-008 | High | FIXED | **VERIFIED FIXED** | `js/cart.js:1169-1202` appends `BillingAddress`, `ComboDiscount`, `ComboSummary`, and serialized `customization_details` (note: relies on `confirmation.billing_address` from RPC). |
| BUG-009 | High | FIXED | **VERIFIED FIXED** | `js/product-dynamic.js:569,660` caps Customized Divine Stories qty at `30`. |
| BUG-010 | High | FIXED | **VERIFIED FIXED** | Live Chromium offline test (Supabase blocked): `60` SSR cards visible; search `'dino'` → `1`; `categoryFilter` → `25`. |
| BUG-011 | High | FIXED | **VERIFIED FIXED** | `src/pages/product.astro` & `js/product.js` typo/links updated; `tests/qa-v2-tier1-fixes.test.mjs` passes. |
| BUG-012 | High | FIXED | **PARTIALLY FIXED** | `js/product-order.js` & `js/collection-order.js` cleaned, **but** `src/pages/products/[slug].astro:18-19` still fetches dropped `product_variants` and `legacy_catalog_items` tables at build time. |
| BUG-013 | High | FIXED | **VERIFIED FIXED** | `20270101000004_fix_bug013_orders_user_id.sql` adds FK + trigger + backfill; `js/admin/crm.js` unifies via `uid:`. |
| BUG-014 | High | FIXED | **VERIFIED FIXED** | `js/admin/finance.js:203-212` sets `totalRevenue = netSales + shippingRevenue + packingRevenue`. |
| BUG-015 | High | FIXED | **VERIFIED FIXED** | `js/admin/settings.js:228-235` disables saves on load error. **V3 hardened** `setTelegramForm` with explicit `if (!state.settingsLoaded)` guard (`js/admin/settings.js:373`). |
| BUG-016 | High | FIXED | **VERIFIED FIXED** | `js/admin/inventory.js` persists `d.isNew`/`d.id` early and checks delete/select errors; unit test passes. |
| BUG-017 | High | FIXED | **VERIFIED FIXED** | Chromium CSS rule check confirms `.hba-global-search` uses `width: 100%` at `<=860px` instead of `display: none`. |
| BUG-018 | High | FIXED | **VERIFIED FIXED** | `data/products_other.json:170` points to `images/products/205/6.webp` (0 remaining refs to `205/6.png`). **V3 also removed** broken 0-byte `images/products/112/4.png` ref. |
| BUG-019 | Medium | FIXED | **VERIFIED FIXED** | `20270101000002` rejects non-`^[0-9]+$` `redeem_points` and `child_age` (`1..14`). |
| BUG-020 | Medium | FIXED | **VERIFIED FIXED** | `20270101000005` adds `get_my_orders()` whitelisted RPC; `src/pages/my-orders.astro:641` uses it. |
| BUG-021 | Medium | FIXED | **VERIFIED FIXED** | `20270101000006_fix_bug021_admin_update_order.sql` fixes reopen/double-drain & coupon expiry; unit tests pass. |
| BUG-022 | Medium | FIXED (excl. rate limit) | **PARTIALLY FIXED** | Idempotency PII guard & non-oracle coupon warnings verified in `20270101000002`. **Rate limiting remains absent** across RPCs, forms & Edge Functions (see `05-excluded-bug-investigation.md`). |
| BUG-023 | Medium | FIXED | **VERIFIED FIXED** | `order-notifications/index.ts` & `telegram-notify/index.ts` implement 10s timeout, atomic claim lock, stale `'sending'` recovery & `max_attempts`. |
| BUG-024 | Medium | FIXED | **VERIFIED FIXED** | `20270101000007` adds hardening + `trg_orders_emit_analytics`; client `js/cart.js` no longer calls `order_placed` analytics RPC (only `gtag`). |
| BUG-025 | Medium | FIXED | **VERIFIED FIXED** | `supabase/functions/_shared/telegram.ts:581` calls `maskPhone(order.customer_phone || "")`. |
| BUG-026 | Medium | FIXED | **VERIFIED FIXED** | `20270101000008` + `js/admin/orders.js` `coDeductStock` verified by unit test. |
| BUG-027 | Medium | FIXED | **VERIFIED FIXED** | `20270101000010_catalog_seed_baseline.sql` exists and `rebuild_divine_stories.sql` is guarded. |
| BUG-028 | Medium | FIXED | **VERIFIED FIXED** | `js/cart.js:455-465` canonicalizes `customization_details` in cart key. |
| BUG-029 | Medium | FIXED | **VERIFIED FIXED** | `js/cart.js` honors `item.min_qty` and checks singular+plural `return_gifts`. |
| BUG-030 | Medium | FIXED | **VERIFIED FIXED** | `normalizeItemKind()` present and tested in `js/cart.js` *(note: dead wrapper `couponMatchesCart()` remains at line 712)*. |
| BUG-031 | Medium | FIXED | **VERIFIED FIXED** | `20270101000002` checks `discount_price < base_price` & `discount_price_inr < price_inr`. |
| BUG-032 | Medium | FIXED | **VERIFIED FIXED** | `js/cart.js:1411` guards `photoDeliveryWarning` with `!confirmation.duplicate`; `order-confirmation.astro:77` has Retry Sending Photo UI. |
| BUG-033 | Medium | FIXED | **VERIFIED FIXED** | `js/product-dynamic.js:447` removed `+₹15` fallback and preserves child cards on multi-digit qty input. |
| BUG-034 | Medium | FIXED | **VERIFIED FIXED** | `js/home-themes.js:119,154,171` includes `sub_type` and `this.onerror=null`. |
| BUG-035 | Medium | FIXED (excl. price refresh) | **PARTIALLY FIXED** | `_couponReqSeq` race guard verified. **V3 caught & fixed** strict-mode `ReferenceError` (`_bpBalance`/`_bpPointsLoaded` → `_bpCustomer = null`) in `onAuthChange()`. **Live cart price refresh remains unimplemented** (backend price validation confirmed safe). |
| BUG-036 | Medium | FIXED | **VERIFIED FIXED** | `js/auth.js:186-190` clears `hbl_saved_mobile`, `hbl_saved_address`, `hbl_last_order`; `getSiteBase()` anchored. |
| BUG-037 | Medium | FIXED | **VERIFIED FIXED** | `js/tracker.js:71-73,349` reads `cfg.GA4_MEASUREMENT_ID`, sets `ga-disable-*`, checks JWT `expires_at`. |
| BUG-038 | Medium | FIXED | **VERIFIED FIXED** | `js/product.js` escapes dynamic interpolations; unit tests pass. |
| BUG-039 | Medium | FIXED | **VERIFIED FIXED** | `src/pages/products/[slug].astro:86,131` maps `hulk` and guards absolute HTTPS `ogImage`. |
| BUG-040 | Medium | FIXED | **VERIFIED FIXED** | `src/utils/url.ts` `withBase()` wired across pages and `BaseLayout.astro`. |
| BUG-041 | Medium | FIXED | **VERIFIED FIXED** | `src/pages/products.astro:269` shows `4.8/5 Rating`; fake `+20` MRP & `:global(...)` removed. |
| BUG-042 | Medium | FIXED | **VERIFIED FIXED** | `public/divine_stories.html:7` canonical uses `.co.in`; HTTP `404` serves `dist/404.html`. |
| BUG-043 | Medium | FIXED | **VERIFIED FIXED** | Copy/pricing alignment checked via `tests/qa-v2-tier1-fixes.test.mjs` (`111/111 PASS`). |
| BUG-044 | Medium | FIXED | **VERIFIED FIXED** | Receipt MIME allowlist, URL scheme checks & admin JWT header verified by unit tests. |
| BUG-045 | Medium | FIXED | **VERIFIED FIXED** | `js/admin/core.js:433` `A.warnIfTruncated()` wired; `media-library.js:67` uses `fetchAllRows()`. |
| BUG-046 | Medium | FIXED | **VERIFIED FIXED** | Verified `marketing.js:337` `#hbaTopSearch` & core fixes. **V3 fixed** remaining falsy-`0` trap on `low_stock_default_threshold` in `js/admin/settings.js:260,405`. |
| BUG-047 | Medium | PARTIAL→FIXED (V2) | **PARTIALLY FIXED** | `dist/` `313 MB → 53 MB`, `0` non-ASCII names, dead `112/4.png` ref removed in V3. **Open:** `/product.html?id=dino` **CLS `0.3961`**, `/` `2.69 MB`, `/products.html` `2.20 MB`, `11` small referenced PNGs unconverted. |
| BUG-048 | Medium | FIXED | **VERIFIED FIXED** | Offline fallbacks, retry UI & honest empty confirmation state verified in source. *(Note: if `cdn.jsdelivr.net` itself fails, `home-themes.js:257` returns early on `!HBLAuth.getClient()`, leaving `"Loading themes..."` — minor note.)* |
| BUG-049 | Medium | FIXED | **PARTIALLY FIXED** | `write-review.astro` uses `review-notify` Edge Function; `enquiry.astro` validation & `reviews.astro` YT Shorts count fixed. **Open:** `js/product.js:827` still posts custom enquiries to `formsubmit.co`, and `js/cart.js:19` / `order-confirmation.astro:173` still use `formsubmit.co` for order photo emails. |
| BUG-050 | Low | FIXED | **VERIFIED FIXED** | **Failed initial V3 check** (`"HoneyBee Lear..."` @ `320px`, `"HoneyBee Learni..."` @ `375px`). **Fixed in V3** (`sw=cw=116` @ `320px`, `146` @ `375px`; visually verified in `postfix_home_320.png` & `postfix_home_375.png`). |
| BUG-051 | Low | FIXED | **PARTIALLY FIXED** | `finance.astro:44` `minmax(240px,1fr)`, `.hba-popover` clamp & `.hba-table-wrap` `max-height: 72vh` verified. **Open minor:** `"Continue with Google"` wraps to 2 lines at `320px` (`admin_320.png`). |
| BUG-052 | Low | PARTIAL | **PARTIALLY FIXED** | 3 dead CSS files removed (`73.2 KB`); `padding-top: 66px`; **V3 fixed** `.filter-hub top: 66px`, `ocean-kits` mobile chips, & opaque `.rg-table td:first-child`. **Open:** `527` `!important` declarations & `.rg-hero` CSS scoping. |
| BUG-053 | Low | FIXED | **VERIFIED FIXED** | Live HTTP `/favicon.ico` returns `200`; `/login.html` & all storefront routes have `h1Count: 1`. *(Hidden auth gates give `/admin.html` `h1Count: 4` in DOM.)* |
| BUG-054 | Low | PARTIAL | **PARTIALLY FIXED** | Empty `src=""` removed; **V3 added** mobile drawer focus trap & focus restore (`hbDrawerClose` / `hbMenuBtn`). **Open:** incomplete ARIA tab/chip/radio states across remaining storefront pages. |
| BUG-055 | Low | FIXED | **VERIFIED FIXED** | `__hblReturnGiftsPromise` dedupe verified in `return-gifts-dynamic.js:236` & `ReturnGiftCustomBuilder.astro:528`; `WELCOME10`/`BEE50` & `updateCalculator()` removed. |
| BUG-056 | Low | FIXED | **VERIFIED FIXED** | `product-dynamic.js:312-324` clears `state.photoFile`; `home-themes.js:282` hydrates `home_section_charts`; Enter redeem & guards tested. |
| BUG-057 | Low | FIXED | **PARTIALLY FIXED** | Approved-only avg (`reviews.js:22-26`), `A.confirm()` overlap guard (`core.js:110`), `>100%` coupon & clipboard `.catch()` (`marketing.js:118,155`), product stock KPIs (`inventory.js:160-168`). **V3 aligned** `settings.js:256` default `redemption_channel` to `'Cart Checkout'`. **Open minor:** hardcoded founder PII in `orders.js` invoice & `media-library.js` hardcoded `ROOTS`. |
| BUG-058 | Low | FIXED | **VERIFIED FIXED** | `20270101000009_fix_bug058_db_hygiene.sql` defines 11 indexes, `ESCAPE '\'` in `is_storage_path_referenced()`, and min-1-active-owner guard. |
| BUG-059 | Low | FIXED | **VERIFIED FIXED** | `_shared/telegram.ts:35` enforces origin allowlist (`Vary: Origin`), `config.jsonc` & cron schedule updated; verified by unit tests. |
| BUG-060 | Low | PARTIAL | **PARTIALLY FIXED** | Dev middleware lists 16 clean routes (`astro.config.mjs`) & dead `if` removed in `tracker.js`. **Open:** unpinned `@supabase/supabase-js@2` without SRI, `public/` POSIX symlinks, dead helper functions, tracker offline queue backoff. |

> **Verification Transparency Note:** Live authenticated database writes (e.g., placing real orders, issuing refunds, sending Telegram alerts, deleting products) were intentionally **not** re-executed against production Supabase (`ahoxenaspjpnddpnctss`) per audit safety rules. SQL/RPC bugs were independently verified by full source inspection of the migration files in `supabase/migrations/` and cross-checking frontend callers.
