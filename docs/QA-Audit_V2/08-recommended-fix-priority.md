# 08 — Recommended Fix Priority & Roadmap (QA-Audit V2)

**Audit-only note:** No fixes were implemented during QA-Audit V2. This document orders the **60 confirmed bugs** so each fix can be shipped and regression-tested cleanly in subsequent tasks.

---

## Recommended First Bug to Fix

> **Fix `BUG-001` (`compute_bundle_discount()` qty > 500 over-discount) FIRST**, immediately followed by **`BUG-002` (Admin confirm modal `z-index`)**.
>
> *Why `BUG-001` first?* It is a one-function SQL pricing bug directly exploitable in `create_store_order` that slashes ₹41,050 off a 1,000-book order (54.7% off) and ₹116,050 off a 2,000-book order (77.4% off) — catastrophic financial exposure with a tiny, self-contained fix and clean regression test. `BUG-002` is a 1-line CSS fix (`z-index: 60` → `80`) that immediately unblocks 5 broken admin workflows.

---

## Tier 1: Critical Security, Financial & Data Integrity (Fix Immediately)

| Order | Bug ID | Priority | Module | Business Impact | Dependencies | Regression Test Required |
|---:|---|---|---|---|---|---|
| 1 | **BUG-001** | P0 | Checkout / DB RPC | Up to 77.4%+ over-discount on bulk Divine orders | None | SQL/Node test for qty `500`, `501`, `1000`, `2000` *(FIXED 2027-01-01)* |
| 2 | **BUG-002** | P0 | Admin Portal | Blocks cancel, refund, email, admin-removal & bulk price | None | Open all 5 drawers @ `375px` & `1440px`, confirm modal clickable *(FIXED 2027-01-01)* |
| 3 | **BUG-003** | P0 | Checkout / DB RPC | Customized Divine Stories sold at ₹75 instead of ₹90, skips stock | None | RPC test omitting `variation_id` w/ `child_name` *(FIXED 2027-01-01)* |
| 4 | **BUG-004** | P0 | Checkout / Coupons | Scoped coupon discounts entire cart subtotal | None | Mixed cart test (`₹60` chart + `₹2,000` theme books) *(FIXED 2027-01-01)* |
| 5 | **BUG-005** | P0 | Auth / RLS / Edge | Admin/customer email checks lack `email_verified` | Confirm prod Auth settings | Test unverified JWT rejected by admin/RLS/Edge *(FIXED 2027-01-01)* |
| 6 | **BUG-006** | P0 | Edge (`telegram-notify`) | Anon spam & fake alerts to CRM/orders/system channels | None | Anon POST `registration`/`profile_updated` → `401` *(FIXED 2027-01-01)* |
| 7 | **BUG-019** | P1 | Checkout / DB RPC | `"-100"` parsed as `+100` `redeem_points` | Coordinate with BUG-001 migration | Negative/decimal/overflow RPC tests *(FIXED 2027-01-01)* |
| 8 | **BUG-020** | P1 | Orders RLS | Customers can read `admin_notes`, `idempotency_key`, UTMs | Update `my-orders.astro` if using RPC | Non-admin SELECT `admin_notes` denied *(FIXED 2027-01-01)* |
| 9 | **BUG-022** | P1 | Checkout / Security | Idempotency PII return, coupon oracle, no rate limit | None | Replay foreign `idempotency_key` rejected *(FIXED 2027-01-01; rate limit pending)* |
| 10 | **BUG-024** | P1 | Analytics / Marketing | Anon spoof of `order_created` & cart/session hijack | Emit server-side from `create_store_order` | Anon `record_analytics_event('order_created')` rejected | **(FIXED — Batch 7)**

---

## Tier 2: High-Priority Customer Journey Issues

| Order | Bug ID | Priority | Module | Business Impact | Dependencies | Regression Test Required |
|---:|---|---|---|---|---|---|
| 11 | **BUG-007** | P1 | Cart / Checkout | Corrupts `0...` & `0091...` phone numbers silently | None | Unit test 10/11/12/14-digit Indian numbers *(FIXED 2027-01-01)* |
| 12 | **BUG-008** | P1 | Checkout / FormSubmit | Drops address, combos & Return Gift customizations in email | None | Inspect outgoing FormSubmit payload on combo+builder order *(FIXED 2027-01-01)* |
| 13 | **BUG-009** | P1 | PDP / Cart | Allows 31–50 customized Divine lines → guaranteed checkout fail | None | Try qty `31` in Divine Story Customized mode *(FIXED 2027-01-01)* |
| 14 | **BUG-010** | P1 | Catalogue | Dead filters/search/sort on `/products.html` during DB error | None | Block `supabase.co`, verify filters work on SSR cards *(FIXED 2027-01-01)* |
| 15 | **BUG-011** | P1 | Legacy PDP | Broken `/product.html` checkout & numeric-slug 404 links | Slug map check | Verify `/product.html?id=1` redirects or works *(FIXED 2027-01-01)* |
| 16 | **BUG-012** | P1 | `[slug]` PDP | Queries dropped `legacy_catalog_items` & `product_variants` | Decide `[slug]` vs `detail.html` strategy | Zero 404s to dropped tables *(FIXED 2027-01-01)* |
| 17 | **BUG-018** | P1 | Catalogue Assets | Broken `images/products/205/6.png` (404) | None | Verify product `205` loads all 7 images *(FIXED 2027-01-01)* |
| 18 | **BUG-028** | P1 | Cart | Merges distinct `tag_option` Return Gifts & hides tag | None | Add 2 different `tag_option`s → 2 rows w/ visible tags *(FIXED 2027-01-01)* |
| 19 | **BUG-029** | P1 | Cart / Return Gifts | Hardcoded MOQ `10`/`1`, `changeQty` misses plural | None | Test `min_order_qty = 15` item in Cart *(FIXED 2027-01-01)* |
| 20 | **BUG-030** | P1 | Cart / Coupons | Rejects singular `item_kind` coupons client-side | Share normalizer | Apply `return_gifts` coupon to `[slug]` item *(FIXED 2027-01-01)* |
| 21 | **BUG-031** | P1 | Pricing | `discount_price >= base_price` mismatch client vs server | None | Test equal `discount_price = base_price` *(FIXED 2027-01-01)* |
| 22 | **BUG-032** | P1 | Confirmation | Guest photo stranded in IDB; false dup retry alert | None | Simulate FormSubmit fail + dup retry | **(FIXED — Batch 7)**
| 23 | **BUG-033** | P1 | PDP (`detail.html`) | `+₹15` fallback, stock ignored, qty typing wipes rows | None | Edit qty `3` → `12` preserves rows 1–3 *(FIXED 2027-01-01)* |
| 24 | **BUG-034** | P1 | Homepage | False combo preview on quick-add; `onerror` loop | None | Quick-add special item shows no combo discount *(FIXED 2027-01-01)* |
| 25 | **BUG-035** | P1 | Cart | Coupon race condition, stale prices, no tab auth sync | None | Change DB price, reload `/cart.html` *(FIXED 2027-01-01)* |

---

## Tier 3: High-Priority Admin & Integration Issues

| Order | Bug ID | Priority | Module | Business Impact | Dependencies | Regression Test Required |
|---:|---|---|---|---|---|---|
| 26 | **BUG-013** | P1 | Admin CRM | Breaks Google account customer unification | Migration: `orders.user_id` FK | 2 orders w/ same Google user, diff phones → 1 profile *(FIXED 2027-01-01)* |
| 27 | **BUG-014** | P1 | Admin Finance | P&L understates profit by shipping/packing revenue | Confirm accounting convention | Reconcile P&L vs Order Drawer vs Product Profit *(FIXED 2027-01-01)* |
| 28 | **BUG-015** | P1 | Admin Settings | Fetch error lets Save wipe Telegram config | None | Block `store_settings` GET → Save disabled *(FIXED 2027-01-01)* |
| 29 | **BUG-016** | P1 | Admin Inventory | Non-atomic save & silent delete failures | Create transactional RPC | Force FK delete failure → clean error toast *(FIXED 2027-01-01)* |
| 30 | **BUG-017** | P1 | Admin Mobile | Search hidden `<= 860px` across 9 modules | None | Search works at `375px` on Orders/CRM/Inventory *(FIXED 2027-01-01)* |
| 31 | **BUG-021** | P2 | Admin Orders | Bee Points reopen/double-drain & skipped coupon expiry | None | Full cancel → reopen → refund ledger test | **(FIXED — Batch 7)**
| 32 | **BUG-023** | P2 | Edge Notifications | Stuck `'sending'`, dup status emails, ignored disable | None | Double-click Send + timeout recovery test *(FIXED 2027-01-01)* |
| 33 | **BUG-025** | P2 | Telegram Privacy | Raw customer phone sent externally to Telegram | None | Inspect formatted message uses `maskPhone()` *(FIXED 2027-01-01)* |
| 34 | **BUG-026** | P2 | Manual Orders | Stock drift & reopen asymmetry | None | Manual order → cancel → reopen stock check | **(FIXED — Batch 8)**
| 35 | **BUG-027** | P2 | DB Migrations | Migrations missing charts/`ds-014`/₹75-90 pricing | Audit prod state first | Fresh DB build matches full catalog | **(FIXED — Batch 10)**
| 36 | **BUG-044** | P2 | Admin Security | URL schemes, receipt MIME allowlist, anon key header | None | Reject `javascript:` URL & `.html` receipt *(FIXED 2027-01-01)* |
| 37 | **BUG-045** | P2 | Admin Scale | Silent truncation (500/800/1000/300/200 caps) | Server-side pagination RPCs | Dataset > limit shows full KPIs & pages | **(FIXED — Batch 8)**

---

## Tier 4: Medium Functional, Security & Resilience Issues

| Order | Bug ID | Priority | Module | Business Impact | Dependencies | Regression Test Required |
|---:|---|---|---|---|---|---|
| 38 | **BUG-036** | P2 | Auth / Privacy | PII left after logout; `/admin` substring URL bug | None | Verify storage cleared on `signOut()` *(FIXED 2027-01-01)* |
| 39 | **BUG-037** | P2 | Analytics | GA4 opt-out broken; bogus PDP events; expired JWT | None | `setOptOut(true)` sets `ga-disable-*` *(FIXED 2027-01-01)* |
| 40 | **BUG-038** | P2 | Legacy PDP XSS | Unescaped JSON fields into `innerHTML` | Resolved if `BUG-011` retires `product.js` | Tag `<img onerror>` renders as text | **(FIXED — Batch 7)**
| 41 | **BUG-039** | P2 | `[slug]` SEO | Double-prefixed HTTPS `og:image`; missing `hulk` | None | Inspect built `og:image` meta tag *(FIXED 2027-01-01)* |
| 42 | **BUG-040** | P2 | Portability | `withBase()` omitted in 15 pages / 17 scripts | None | Build w/ `PUBLIC_BASE_PATH=/sub`, 0 404s | **(FIXED — Batch 8)**
| 43 | **BUG-041** | P2 | Catalogue | Fake MRPs, invalid `:global(...)`, colliding slugs | None | Check ₹39 card & unique slug links *(FIXED 2027-01-01)* |
| 44 | **BUG-042** | P2 | SEO / 404 | Wrong `.co` canonical, generic PDP canonical, no 404 | None | Visit `/nonexistent` → branded 404 *(FIXED 2027-01-01)* |
| 45 | **BUG-043** | P2 | Content Trust | Contradictory FAQ, `llms.txt`, Murugan combo pricing | Business owner confirms copy | Align FAQ, `llms.txt`, About, Enquiry | **(FIXED — Batch 10)**
| 46 | **BUG-046** | P2 | Admin Ops | Dead marketing search, hidden bulk select, TZ, `|| 0` | None | Tab switch clears selection; IST dates match | **(PARTIAL — Batch 7)** **(FIXED — Batch 10)**
| 47 | **BUG-048** | P2 | Offline UX | Missing chart fallback, misleading confirmation & CTA | None | Offline sweep shows clean fallbacks | **(PARTIAL — Batch 7)** **(FIXED — Batch 8)**
| 48 | **BUG-049** | P2 | Reviews/Enquiry | FormSubmit PII, weak validation, YT Shorts count | Resend Edge Function | Invalid enquiry blocked; counts match | **(PARTIAL — Batch 7)** **(FIXED — Batch 10)**

---

## Tier 5: Performance, UI/UX & Maintainability Improvements

| Order | Bug ID | Priority | Module | Business Impact | Dependencies | Regression Test Required |
|---:|---|---|---|---|---|---|
| 49 | **BUG-047** | P2 | Performance | 305.7 MB media, 0 WebP, 7 non-ASCII names, CLS `0.396` | Update refs after rename | `dist/` media `< 40 MB`, `/` `< 1 MB`, CLS `< 0.1` | **(FIXED — Batch 10)**
| 50 | **BUG-050** | P3 | Mobile Header | `"HoneyBee Le..."` at `320px`; `<44px` hit areas | None | Full legible header at `320px` | **(FIXED — Batch 9)**
| 51 | **BUG-051** | P3 | Admin `320px` UI | Grid overflow, popover clip, wrap button, sticky th | None | Visual check at `320px` / `375px` | **(FIXED — Batch 10)**
| 52 | **BUG-052** | P3 | CSS Cleanup | 73.2 KB dead CSS, 472 `!important`, badge/header overlap | None | Remove unused CSS; check `ocean-kits` @ `375px` |
| 53 | **BUG-053** | P3 | SEO / A11y | Sitemap, robots, `favicon.ico`, OG tags, dup `<h1>` | None | 0 favicon 404; 1 `<h1>` on `/login.html` | **(FIXED — Batch 10)**
| 54 | **BUG-054** | P3 | Accessibility | ARIA tabs/radios, form labels, drawer focus trap | None | Keyboard/Lighthouse accessibility check |
| 55 | **BUG-055** | P3 | Return Gifts | Search/sort, dynamic `PACK_META`, single fetch, dead calc | None | 13th pack in builder; 1 Supabase request | **(FIXED — Batch 10)**
| 56 | **BUG-056** | P3 | Storefront UX | Minor PDP/cart/player validation & debounce items | None | Invalid file clears preview; Enter applies pts | **(FIXED — Batch 10)**
| 57 | **BUG-057** | P3 | Admin Polish | Settings-driven invoice, CSV BOM, CRUD gaps | None | Invoice reads `store_profile`; BOM CSV imports | **(FIXED — Batch 10)**
| 58 | **BUG-058** | P3 | DB Hygiene | Missing FK indexes, `NOT VALID` checks, stale RPCs | None | `EXPLAIN` index check; owner guard test | **(FIXED — Batch 9)**
| 59 | **BUG-059** | P3 | DevOps / Edge | `config.jsonc` `verify_jwt`, CORS, cron docs, scripts | None | Deploy w/o extra CLI flags | **(FIXED — Batch 10)**
| 60 | **BUG-060** | P3 | Code Quality | SRI hash, dead code, helper dedup, tracker backoff, symlinks | None | Shared utils + SRI check + offline queue cap |
