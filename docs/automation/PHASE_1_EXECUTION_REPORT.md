# HoneyBee Learning Store — Phase 1 Read-Only E2E Execution Report

> **Status:** **Phase 1 — COMPLETE** (Final verified: `npm test` 114/114, `npm run check` 0 errors / 0 warnings, `npm run build` 54 pages, targeted failure-fallback 31/31, full Playwright 99 passed / 0 failed / 1 skipped / 0 flaky)  
> **Portable Summary:** [phase1-summary.json](./phase1-summary.json)  
> **Date:** 2027-01-02  
> **Branch / Commit Base:** `main` (`1ed49b7` baseline; Stage 3 cleanup at `d3845d8`)  
> **Supabase Project:** `ahoxenaspjpnddpnctss` (single shared project — zero staging DB)  
> **Scope:** Phase 1 Read-Only E2E Automation + Stage 1/2 failure-handling fixes + Stage 3 documentation/report cleanup. Zero DB/Storage writes, zero real notifications.

---

## 1. Test Environment

- **OS / Runtime:** WSL2 Ubuntu-24.04 (`Linux 6.18.58.1-microsoft-standard-WSL2`) accessed from Windows host.
- **Node.js / npm:** `v20.20.2` / `10.8.2` (managed via `nvm`; note: Node/npm is not on Windows host `PATH` or default non-login WSL `PATH` — run `source ~/.nvm/nvm.sh`).
- **Package Manager & Lockfile:** `npm` (`package-lock.json`).
- **Added Dependency:** `@playwright/test` `^1.66.1` in `devDependencies` **only** (existing `astro` `^5.7.0`, `@astrojs/check` `^0.9.4`, and `typescript` `^5.7.3` unchanged).
- **Config Change:** Added `"e2e"` to `exclude` in `tsconfig.json` (matching `"supabase/functions"`) so `astro check` does not require `@types/node`.
- **Browser Binaries:** Playwright Chromium (`chromium-1248`, `chromium-1260` present in `~/.cache/ms-playwright/`).

---

## 2. Playwright Configuration (`e2e/playwright.config.ts`)

- **Target Server:** Local built static site (`dist/`) served via `node ./node_modules/astro/astro.js preview --host 127.0.0.1 --port 4321` (`baseURL: http://localhost:4321`). Never hits the deployed public site.
- **Execution:** Sequential (`workers: 1`, `fullyParallel: false`, `retries: 0`).
- **Projects / Viewports:**
  - `safety` — Desktop `1440×900` (`e2e/security/safety-guard.spec.ts`)
  - `desktop` — Desktop `1440×900` (all suites except `safety-guard.spec.ts`)
  - `tablet` — `768×1024` (`e2e/regression/*.spec.ts`)
  - `mobile` — `390×844` Pixel 7 (`e2e/regression/*.spec.ts`, `e2e/customer/navigation.spec.ts`)
- **Diagnostics:** HTML reporter (`e2e/reports/html/`), JSON reporter (`e2e/reports/results.json`), `screenshot: 'only-on-failure'`, `trace: 'retain-on-failure'`.

---

## 3. Database Safety Guard Validation (`e2e/fixtures/safety-guard.ts`)

Active automatically via Playwright auto-fixture before any application script executes (`addInitScript` sets `hbl_tracking_optout = '1'`). Cannot be disabled by tests.

- **Permitted public tables (`GET`/`HEAD`/`OPTIONS` only):** `products`, `product_categories`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `bundle_pricing_rules`, `store_settings` (RLS enforces `is_public = true`).
- **Permitted SQL-reviewed read-only RPCs:**
  - `get_approved_reviews` (`20261221000003_modular_admin_schema.sql:555-577`, `LANGUAGE sql STABLE`, `SELECT` only)
  - `get_recommended_products` (`20261229000014_product_recommendations_rpc.sql`, `LANGUAGE sql STABLE`, `SELECT` only)
  - `is_hbl_admin` (`20270101000003_fix_bug005_email_verified.sql`, `LANGUAGE sql STABLE`, revoked from `anon` → returns HTTP `401`)
- **Permitted public Storage:** `GET`/`HEAD` on `/storage/v1/object/public/product-images/**` and `/storage/v1/render/image/public/product-images/**`.
- **Hard-blocked (`abort('blockedbyclient')` + immediate test failure):** All write RPCs (`create_store_order`, `validate_coupon`, `submit_website_enquiry`, `upsert_abandoned_cart`, all `admin_*`, `lookup_bee_points`, unknown RPCs), all table mutations (`POST`/`PATCH`/`PUT`/`DELETE`), all private table `GET`s, all Storage uploads/deletes/private buckets (`child-photos`, `expense-receipts`), all Edge Functions (`/functions/v1/*`), and unexpected third-party hosts.
- **Blocked telemetry/embeds (recorded in diagnostics):** `record_analytics_event`, `update_analytics_heartbeat` (fulfilled with empty 200 stub), GA4 (`googletagmanager.com`, `google-analytics.com`), Meta Pixel (`connect.facebook.net`, `facebook.com`), and `youtube-nocookie.com/embed/` iframes (stubbed with inert local HTML so `/reviews.html` does not pull `www.google.com` scripts). Static read-only YouTube thumbnails (`i.ytimg.com`) permitted.
- **Self-validation (`e2e/security/safety-guard.spec.ts`):** **3/3 PASSED** — verified decision engine AND live browser `fetch()` blocking for `create_store_order`, `validate_coupon`, `admin_update_order`, Storage upload/delete, `order-notifications`, GA4, and Meta Pixel, plus permitted live catalog GET returning HTTP `200`.

---

## 4. Test Execution Summary

| Suite / Command | Total | Passed | Failed | Skipped | Notes |
|---|---:|---:|---:|---:|---|
| **Existing `npm test` (`node --test tests/*.test.mjs`)** | 114 | **114** | 0 | 0 | Static source/SQL invariant suite |
| **Existing `npm run check` (`astro check`)** | 110 files | **0 errors** | 0 | 0 | 0 warnings, 29 pre-existing hints |
| **Existing `npm run build` (`astro build && copy-assets.mjs`)** | 54 pages | **54 built** | 0 | 0 | Completed in 2.66s |
| **Playwright: `safety`** (`safety-guard.spec.ts`) | 3 | **3** | 0 | 0 | Verified before running any other suite |
| **Playwright: `customer`** (`navigation`, `catalog`, `cart`) | 17 | **16** | 0 | 1 | Mobile skips desktop-only dropdown test |
| **Playwright: `database/parity`** (`parity.spec.ts`)* | 1 | **1** | 0 | 0 | Re-run after fixing `product_categories.label` |
| **Playwright: `database/failure-fallback`** | 8 | **2** | **6** | 0 | 1 app bug + 5 known silent-fallback findings |
| **Playwright: `security`** (`auth-and-boundaries.spec.ts`) | 5 | **5** | 0 | 0 | All 14 admin gates, sanitizer, RLS, Edge auth |
| **Playwright: `regression`** (`responsive.spec.ts` — 3 viewports) | 43 | **43** | 0 | 0 | 13 routes × 3 viewports + homepage link crawl |
| **Combined Effective Playwright Total** | **77** | **70** | **6** | **1** | Full run: 69 pass / 7 fail / 1 skip; `parity.spec.ts` re-run: 1 pass |

> \* In the full 77-test run (`3.3m`), `parity.spec.ts` initially returned HTTP `400` because it queried `product_categories.name` instead of the actual column `product_categories.label`. Fixing that test query and re-running `parity.spec.ts` passed cleanly (`10.6s`). Note that Playwright cleared `e2e/reports/test-results/` during that targeted re-run; re-running `npx playwright test -c e2e/playwright.config.ts` regenerates screenshots/traces for the 6 documented findings in `e2e/reports/test-results/` and `e2e/reports/html/`.

---

## 5. Failure Classification & Verified Findings

Every remaining failure (6 total) represents a **real application defect or known silent-fallback behavior** — zero test hacks or app fixes were applied.

### A. Application Bug (1)
| Test | Classification | Evidence |
|---|---|---|
| `[desktop] database/failure-fallback.spec.ts` — *dynamic product detail shows explicit error + Retry on HTTP 500* | **Application bug** | `js/product-dynamic.js:930` checks `if (res.error || !res.data)` and renders **`"Product not found"`** with **no Retry button**. Because `@supabase/supabase-js` v2 resolves HTTP 500 as `{ data: null, error }` rather than throwing, the `catch` error UI at lines 925–928 is bypassed during database outages. |

### B. Existing Known Fallback Behaviour (5)
| Test | Classification | Evidence |
|---|---|---|
| `/products.html` on HTTP 500 | **Existing known fallback behaviour** | Silently keeps SSR DOM built from 5 local JSON files (`parseFallbackFromDom()`) instead of showing error + Retry UI. |
| `/theme-books.html` on HTTP 500 | **Existing known fallback behaviour** | Silently keeps hardcoded 20-item `fallbackThemes` instead of showing error + Retry UI. |
| `/divine-stories.html` on HTTP 500 | **Existing known fallback behaviour** | Silently keeps hardcoded pricing tables & `data/products_stories.json` instead of showing error + Retry UI. |
| `/ocean-kits.html` on HTTP 500 | **Existing known fallback behaviour** | Silently keeps hardcoded 4-kit `fallbackKits` instead of showing error + Retry UI. |
| `/return-gifts.html` on HTTP 500 | **Existing known fallback behaviour** | Silently keeps `data/return-gifts.json` + hardcoded `PACK_META` instead of showing error + Retry UI. |

*(Pages that **passed** HTTP 500 error-handling strictly: `/` homepage shelves and `/charts.html` — both display explicit error messages + Retry buttons with zero fake fallback products.)*

### C. Test Implementation Issues Fixed During Phase 1
- `e2e/playwright.config.ts`: Astro binary path `node_modules/astro/bin/astro.mjs` → `node_modules/astro/astro.js`.
- `e2e/customer/cart.spec.ts`: Add-to-cart button selector updated to `#pdAddBtn, #pdDivineAddBtn, #pdSimpleForm button[type="submit"]`.
- `e2e/customer/catalog.spec.ts`: Clicked the Customized combo tab (`role="tab"`) before asserting `#dsComboTableCust` visibility.
- `e2e/database/parity.spec.ts`: Corrected schema column names (`stock_qty` on `products`/`product_variations`, `label` on `product_categories`).
- `e2e/security/auth-and-boundaries.spec.ts`: Updated `is_hbl_admin` anon check to accept HTTP `401`/`403` (stronger than `200 false`; revoked from `anon` in `20270101000003_fix_bug005_email_verified.sql`).
- `e2e/fixtures/safety-guard.ts`: Allowed read-only `i.ytimg.com` review thumbnails and stubbed `youtube-nocookie.com/embed/` iframes so `/reviews.html` doesn't pull external `www.google.com` scripts.

---

## 6. Database Parity, Console, Responsive & Security Findings

- **Read-Only Database Parity (`parity.spec.ts`):** **PASSED** — verified live `products`, `product_categories`, and `product_variations` rows match rendered names, active prices, and reachable public `product-images` URLs across `theme_books`, `divine_stories`, `ocean_kits`, `charts`, and `return_gifts`, with zero orphaned `category_slug` values. *(Note: Phase 1 verifies read consistency only, not mutation propagation.)*
- **Browser-Only Cart & `IndexedDB` (`cart.spec.ts`):** **PASSED** — added a live `theme_books` item with age/edition/child name customization and a synthetic 1×1 PNG stored **locally** in `IndexedDB` (`hbl_cart_photos_v1`), confirmed qty `+`/`-`, reload persistence, cross-page badge persistence, and clean removal. Zero cart/coupon/checkout RPCs reached Supabase.
- **Responsive & Regression (`responsive.spec.ts`):** **43/43 PASSED** across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) for all 13 public routes + homepage internal link crawl — zero horizontal overflow, zero broken visible images, zero uncaught JS exceptions, zero unexpected console errors, zero unexpected failed network requests, zero broken internal links.
- **Security Boundaries (`auth-and-boundaries.spec.ts`):** **5/5 PASSED**
  - All 14 `/admin*` routes display `#hbaLoginGate` and keep `#hbaApp` hidden for unauthenticated visitors.
  - `HBLAuth.consumeReturnPath()` rejects `https://evil.example/phish`, `//evil.example/phish`, `javascript:alert(1)`, `data:text/html,...`, and `/\evil.example`, while preserving safe relative `cart.html`.
  - `is_hbl_admin()` returns HTTP `401` to unauthenticated `anon` caller (explicitly revoked).
  - Read-only `anon` GETs returned **0 PII rows** across all 20 checked private/admin tables; `child-photos` and `expense-receipts` private Storage buckets rejected `anon` access; revoked `lookup_bee_points` rejected `anon`.
  - `daily-summary` and `telegram-notify` (`action: 'status'`) rejected unauthenticated requests with `401`/`403` without sending alerts.

---

## 7. Blocked Network Requests & Safety Confirmations

During test execution, `safety-guard.ts` automatically intercepted and blocked:
- First-party analytics RPCs (`record_analytics_event`, `update_analytics_heartbeat`) — fulfilled locally with empty stub; zero rows written.
- Third-party trackers (`googletagmanager.com`, `google-analytics.com`, `connect.facebook.net`, `facebook.com`) — aborted before leaving Chromium.
- `youtube-nocookie.com/embed/` iframe players on `/reviews.html` — stubbed with inert local HTML (prevented `www.google.com/js/th/...` loads).
- Self-test synthetic requests (`create_store_order`, `validate_coupon`, `admin_update_order`, Storage upload/delete, `order-notifications`) — aborted client-side.

### Safety Confirmations
- **Zero Supabase database writes occurred.**
- **Zero Supabase Storage uploads, replacements, or deletions occurred.**
- **Zero real emails, Telegram alerts, GA4 events, or Meta Pixel events were sent.**
- **Zero service-role keys were used or exposed.**
- **Zero application business-logic files were modified.**

---

## 8. Prior-Stage Findings Still Open (Not Fixed in Phase 1)
1. `supabase/functions/review-notify/index.ts:95` queries `.eq("parent_name", name)` instead of column `name` on `public.customer_reviews`.
2. `js/admin/core.js:391-392` listens with `function (event, session)` whereas `js/auth.js:58` emits `(user, session)`.
3. **New Phase 1 finding:** `js/product-dynamic.js:930` shows `"Product not found"` (no Retry) when `fetchProductBySlug` returns `{ error }` on HTTP 500.
4. **Confirmed Phase 1 findings:** 5 catalog pages silently fall back to local JSON/hardcoded data on HTTP 500.

---

## 9. Stage 1 Fix Update — Dynamic Product Detail DB Failure Handling (2027-01-02)

*(Historical Phase 1 baseline results in §§4–8 above are preserved unchanged.)*

### Root Cause
In `js/product-dynamic.js`, `C.fetchProductBySlug(slug)` calls `@supabase/supabase-js` v2 `.maybeSingle()`, which **resolves** with `{ data: null, error: { ... } }` on HTTP 500 and network errors instead of rejecting. The original code checked `if (res.error || !res.data)` together and bypassed the `catch` block, falsely rendering **`"Product not found"`** with **no Retry button** during server/network outages.

### Files Modified
- `js/product-dynamic.js` — Added `isNetworkError()` and `renderLoadError()` helpers; checked `res.error` **before** `!res.data`; separated HTTP/server errors (`"Could not load product details"`), network failures (`"Connection error"`), missing/unavailable client, invalid product payloads, and genuinely missing products (`!res.error && !res.data` → `"Product not found"`). Clears stale `state` on error/retry and wires `#pdRetryBtn` to re-invoke `init()` in-page.
- `e2e/database/failure-fallback.spec.ts` — Expanded dynamic product detail coverage to 4 dedicated tests: HTTP 500 error + Retry, network failure (`abort('failed')`) + Retry, genuine missing product (empty HTTP `200` `null`) retaining `"Product not found"` without Retry, and Retry button re-fetch recovery (`attempts: 1 → 2`).

### Verification Results (Before → After)
- `npm test`: **114 / 114 passed** (unchanged)
- `npm run check`: **0 errors, 0 warnings** (110 files, 29 pre-existing hints)
- `npm run build`: **54 pages built** (2.99s)
- Targeted Playwright (5 tests): **5 / 5 passed** (live load, HTTP 500, network failure, missing product, Retry recovery)
- Full Phase 1 Playwright suite: **70 passed / 6 failed / 1 skipped** → **74 passed / 5 failed / 1 skipped** (80 total tests, 3.3m; all screenshots/traces for the 5 remaining failures freshly generated in `e2e/reports/test-results/` and `e2e/reports/html/`).

### Remaining Failures (5 — Out of Scope for Stage 1)
Only the 5 previously documented silent static-fallback catalog pages remain failing in `e2e/database/failure-fallback.spec.ts`:
1. `/products.html`
2. `/theme-books.html`
3. `/divine-stories.html`
4. `/ocean-kits.html`
5. `/return-gifts.html`

### Safety Confirmation
- Zero Supabase schema/data modifications, zero migrations, zero Storage writes, zero emails/Telegram alerts, safety guard remained active throughout, secret scan clean.

---

## 10. Stage 2 Fix Update — Five Catalog Pages Silent Fallback Removal (2027-01-02)

*(Historical Phase 1 baseline results in §§4–8 and Stage 1 results in §9 are preserved unchanged.)*

### Per-Page Root Causes & Fixes
All five modules call `HBLCatalog.fetchProducts(...)` (which wraps `@supabase/supabase-js` v2 and **resolves** with `{ data: null, error }` on HTTP 500/network errors rather than rejecting). Previously, every module treated errors identically to empty results and returned early, silently leaving build-time SSR/JSON/hardcoded cards and prices visible.

| Page | Module | Data Fetcher | Root Cause | Fix Implemented |
|---|---|---|---|---|
| `/products.html` | `js/products-catalog-dynamic.js` | `Promise.all([C.fetchProducts(), C.fetchCategories()])` | `else` branch invoked `parseFallbackFromDom()` on any `pRes.error` or empty array, silently keeping stale SSR cards | Added `isNetworkError()`, `renderLoadError()`, `renderEmptyCatalog()`, `loadCatalog()`, `bindControlsOnce()`, and `state.loading` guard. Clears `#productsGrid`, hides empty/chips UI, resets counts, shows server/connection error + Retry. Kept `parseFallbackFromDom()` function definition intact for existing static invariant tests. |
| `/theme-books.html` | `js/theme-books-dynamic.js` | `C.fetchProducts({ categorySlug: 'theme_books' })` | Returned silently on `res.error` / empty / `catch`, leaving 20 hardcoded `fallbackThemes` cards visible | Added `isNetworkError()`, `renderLoadError()`, `renderEmptyThemes()`, `loadThemes()`, and `state.loading` guard. Clears stale cards and updates `#tbCountBar`/`#tbMatchCount`/`#tbMatchPrice`. |
| `/divine-stories.html` | `js/divine-stories-dynamic.js` | `C.fetchProducts({ categorySlug: 'divine_stories' })` + `bundle_pricing_rules` query | Returned silently on `res.error` / empty / `catch`, leaving hardcoded books, 2027 specials, combos & tables visible | Added `isNetworkError()`, `renderLoadError()`, `renderEmptyDivine()`, `loadDivineCatalog()`, and `state.loading` guard. Clears `#dsSpecialsGrid`, `#dsCombosGrid`, `#dsSeriesFilters`; displays error note inside `#dsComboTableStd`/`#dsComboTableCust` if `bundle_pricing_rules` fails. Retry re-fetches both products and combo rules. |
| `/ocean-kits.html` | `js/ocean-kits-dynamic.js` | `Promise.all([C.fetchProducts({ categorySlug: 'ocean_kits' }), C.fetchCategories()])` | Returned silently on `pRes.error` / empty / `catch`, leaving 4 hardcoded kits & comparison table rows visible | Added `isNetworkError()`, `renderLoadError()`, `renderEmptyKits()`, `loadOceanKits()`, and `loading` guard. Clears `#okmCompareBody` on error/empty so stale pricing never appears. |
| `/return-gifts.html` | `js/return-gifts-dynamic.js` | `global.__hblReturnGiftsPromise` wrapping `C.fetchProducts({ categorySlug: 'return_gifts' })` | Returned silently on `res.error` / empty / `catch` **and** cached the failed promise forever on `window.__hblReturnGiftsPromise` | Added `isNetworkError()`, `renderLoadError()`, `renderEmptyGifts()`, `loadReturnGifts(forceFresh)`, `state.loading`, and `state.status`. Clears `#rgTableBody` on error/empty, stops `filterFallbackCards()` from clobbering error/empty states, and clears `global.__hblReturnGiftsPromise = null` on failure/Retry while preserving initial-load deduplication with `ReturnGiftCustomBuilder.astro`. |

### Files Modified
- `js/products-catalog-dynamic.js`
- `js/theme-books-dynamic.js`
- `js/divine-stories-dynamic.js`
- `js/ocean-kits-dynamic.js`
- `js/return-gifts-dynamic.js`
- `e2e/database/failure-fallback.spec.ts` (added 25 tests: mocked success, HTTP 500, network failure, empty `200 []`, and Retry recovery for all 5 pages — 31 total tests in spec)

### Final Verification Results (Baseline → Stage 1 → Stage 2)
| Check | Phase 1 Baseline | After Stage 1 | After Stage 2 |
|---|---|---|---|
| `npm test` | 114 / 114 pass | 114 / 114 pass | **114 / 114 pass** |
| `npm run check` | 0 errors, 0 warnings | 0 errors, 0 warnings | **0 errors, 0 warnings** (30 hints) |
| `npm run build` | 54 pages | 54 pages | **54 pages** (2.76s) |
| Targeted `failure-fallback.spec.ts` | 2 pass / 6 fail | 5 pass / 5 fail | **31 / 31 pass** |
| **Full Phase 1 Playwright suite (`workers: 1`)** | 70 pass / 6 fail / 1 skip (77) | 74 pass / 5 fail / 1 skip (80) | **99 pass / 0 fail / 1 skip (100, 4.2m)** |

*(The single skipped test is the desktop-only header dropdown test on the mobile viewport project.)*

### Remaining Failures
- **None (0 failed)** in the Phase 1 Playwright suite (`e2e/reports/results.json` and `e2e/reports/html/` match this 100-test run).

### Safety Confirmations
- Zero Supabase schema or data writes, zero migrations, zero Storage modifications, zero real emails or Telegram notifications sent, safety guard remained active throughout.
- Zero commits, pushes, or deploys executed.

---

## 11. Stage 3 — Documentation & Report Artifact Cleanup (2027-01-02)

*(All historical Phase 1 baseline, Stage 1, and Stage 2 records in §§1–10 above are preserved unchanged.)*

### Final Status: **Phase 1 — COMPLETE**
- `npm test`: **114/114 passed**
- `npm run check`: **0 errors, 0 warnings**
- `npm run build`: **54 pages**
- Targeted failure-fallback tests (`e2e/database/failure-fallback.spec.ts`): **31/31 passed**
- Full Playwright suite (`workers: 1`): **99 passed, 0 failed, 1 skipped, 0 flaky**
- 1 skipped test: desktop-only header dropdown test on mobile viewport (`e2e/customer/navigation.spec.ts`)
- No flaky tests (`flaky: 0`)

### Resolved vs Unresolved Findings

#### Resolved
| Finding | Resolved In | Summary |
|---|---|---|
| `js/product-dynamic.js` falsely showed `"Product not found"` on HTTP 500 | Stage 1 | Separated `res.error` from genuine missing product (`!res.error && !res.data`), added server/network error states + in-page Retry |
| 5 catalog pages silently kept stale static JSON/hardcoded fallback on HTTP 500 | Stage 2 | Explicit error + Retry + empty states on `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, `/return-gifts.html` (plus clearing cached `window.__hblReturnGiftsPromise`) |

#### Unresolved (Explicitly Tracked — NOT Fixed in Stage 3)
| # | Location | Description | Status |
|---|---|---|---|
| 1 | `supabase/functions/review-notify/index.ts:95` | Queries `.eq("parent_name", name)`, but `public.customer_reviews` column is `name` — causes review notification lookup to return HTTP 403 | **Unresolved** |
| 2 | `js/admin/core.js:391-392` | `HBLAuth.onAuthChange` callback expects `(event, session)` whereas `js/auth.js:58` emits `(user, session)` — `event === 'SIGNED_OUT'` is always false (logout still gates via `!session || !session.user`) | **Unresolved** |

### Report Artifact Retention Policy
- Removed generated Playwright artifacts from Git tracking and disk (`e2e/reports/html/index.html`, `e2e/reports/results.json`, `e2e/reports/test-results/.last-run.json`) because `html/index.html` is a 617 KB generated bundle and `results.json` embedded machine-specific absolute home-directory paths. All are reproducible locally via `npx playwright test -c e2e/playwright.config.ts`.
- Added `e2e/reports/` and `test-results/` to `.gitignore` so future local HTML reports, raw JSON outputs, screenshots, and traces are never committed.
- Added lightweight, portable, machine-independent summary [phase1-summary.json](./phase1-summary.json) (zero absolute paths, zero secrets).
