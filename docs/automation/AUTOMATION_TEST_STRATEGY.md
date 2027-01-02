# HoneyBee Learning Store — Automation Test Strategy

## 1. Tool Selection & Justification

| Layer | Recommended Tool | Why It Fits This Repo | Extra Dependencies Needed |
|---|---|---|---|
| **E2E Browser Automation** | **Playwright** (`@playwright/test`) | Astro static MPA + vanilla JS + DOM mutations + `IndexedDB` + multi-page auth/cart persistence + `page.route()` network interception (essential to test DB failures and mock writes safely without touching live Supabase!) + built-in traces, screenshots, HTML reports, mobile viewports. | `@playwright/test` (devDependency only — **do not install until approved**) |
| **Static / Unit / Invariant Tests** | **Existing `node --test`** (`tests/*.test.mjs`) | Already wired in `package.json` & `.github/workflows/ci.yml` with 25 passing-style static invariant checks. Extend for pure pricing/cart/validation logic. | None |
| **Type & Build Checks** | **Existing `astro check` & `astro build`** | Already configured (`npm run check`, `npm run build`). | None |
| **Controlled DB / RLS Verification** | **`@supabase/supabase-js` (test helper only, in Node)** | Lightweight client for read-only schema/catalog assertions and (once explicitly approved) Phase 3 isolated test-record verification & cleanup. Never bundled into frontend. | Optional `@supabase/supabase-js` devDep or reuse REST `fetch()` with Node built-in `fetch` |
| **Reporting & Diagnostics** | **Playwright HTML Reporter + Trace/Screenshot on failure** | Zero extra tools; captures console errors, failed requests, DOM snapshot, and exact visual state on failure. | None |

> **Dependency Discipline:** No Cypress, Selenium, Jest, Vitest, or MSW needed. Playwright's native `page.route()` covers API mocking, error injection, and write blocking cleanly.

---

## 2. Test Suite Architecture

Proposed directory layout (do **not** create until approved):

```
e2e/
  playwright.config.ts        # Base URL (local Astro preview), desktop + mobile projects, trace/screenshot on retry
  fixtures/
    safety-guard.ts           # Blocks ALL non-GET/non-allowlisted Supabase writes, Edge Functions, GA4, Meta Pixel
    mock-data.ts              # Deterministic synthetic catalog/order/review payloads (clearly marked TEST_*)
    auth-state.ts             # Optional storageState loader for approved dedicated test customer/admin accounts
  helpers/
    console-monitor.ts        # Fails on uncaught pageerror, console.error, broken images, unexpected 4xx/5xx
    storage-utils.ts          # localStorage/sessionStorage/IndexedDB inspection & cleanup helpers
  suites/
    customer/                 # Browsing, themes, age/edition, pricing, images, cart, checkout validation, mocked order, auth/profile/orders (with test acct)
    admin/                    # Auth gate (anon + non-admin denied), read-only dashboard/analytics/inventory/orders/CRM/finance views, mocked CRUD flows
    db-sync/                  # Verify live read-only catalog parity + mocked DB error injection (no fake fallback!)
    security/                 # Admin route gating, unauth RPC rejection, cross-customer isolation (Phase 3), XSS/return-path sanitization
    regression/               # Desktop & mobile viewports, broken links/images, loading/empty/error states, console/network cleanliness
```

---

## 3. Suite Design Details

### 3.1 Customer Suite
- **Read-only live checks:** Landing page shelves, `/products` search/filter/sort, `/theme-books`, `/divine-stories` (including interactive story player), `/ocean-kits`, `/charts`, `/return-gifts` (including custom builder UI), `/products/:slug` & `/products/detail.html?slug=`, `/reviews`, `/about`, `/faq`, `/404`.
- **Browser-state cart checks:** Add/remove items across categories, edition/age/material selection, child name input, child photo attach into `IndexedDB` (`hbl_cart_photos_v1`), qty +/- updates, local bundle math, reload persistence across MPA pages.
- **Mocked write checks (`page.route`):** Coupon validation (`validate_coupon`), checkout form validation & `+91` phone stripping, order placement (`create_store_order` mocked 200), order confirmation rendering & photo retry (`order-notifications` mocked), review submission (`customer_reviews` INSERT mocked), enquiry submission (`submit_website_enquiry` mocked).
- **Authenticated customer checks (Phase 3, dedicated test Google account):** Login persistence, logout cleanup (`hbl_saved_mobile`, `hbl_saved_address`, `hbl_last_order`), `/profile` read/update (approved write), `/my-orders` read & signed photo link, `/cart` Bee Points preview.

### 3.2 Admin Suite
- **Unauthenticated / unauthorized checks (RO-Safe):** All 14 `/admin*` routes display `hbaLoginGate` when signed out and `hbaDeniedGate` when signed in as a non-admin customer.
- **Read-only authenticated admin checks (Phase 3, approved test/read session):** Dashboard KPIs, Analytics BI charts, Inventory list/search/filter/drawer open, Media Library list & reference check, Orders list/filter/drawer/Bill of Supply print preview, Production board, Procurement list, CRM list/enquiries, Marketing tabs, Loyalty ledger, Reviews filter, Finance KPIs, Content/Categories list, Settings/Telegram logs.
- **Mocked admin CRUD flows:** Create/edit/archive product, bulk price modal, stock adjustment modal, manual WhatsApp order creation drawer, order status change, review approve/reject, coupon creation — all intercepted via `page.route()` to assert exact RPC/payload shapes without mutating Supabase.

### 3.3 Database Synchronization Suite
- **Live Read-Only Parity:** Fetch active catalog directly via Supabase REST (read-only publishable key) and assert `/products/detail.html?slug=<slug>`, `/charts`, and `/` display matching names, active prices/discounts, and reachable `product-images` URLs.
- **Error-Injection / No-Fake-Fallback Tests (`page.route` returning 500):**
  - Assert **pass** on `home-themes.js` shelves, `charts-dynamic.js`, and `product-dynamic.js` (must show error + Retry, zero fake products).
  - Document **expected findings / known drift** on `products-catalog-dynamic.js`, `theme-books-dynamic.js`, `divine-stories-dynamic.js`, `ocean-kits-dynamic.js`, `return-gifts-dynamic.js`, and `HeroCarousel.astro` (currently keep stale fallback DOM silently on 500).
- **Phase 3 Controlled Sync (Approved Writes Only):** Update a dedicated `TEST_SYNC_*` product's price/stock/image in DB → verify storefront reflects change → restore/clean up in `finally`.

### 3.4 Security & RLS Suite
- **RO-Safe Negative Tests:** Verify anon `fetch()` cannot SELECT PII tables (`orders`, `order_items`, `customer_profiles`, `customer_enquiries`, `bee_points_customers`, `operating_expenses`, `order_expenses`, `raw_materials`, `admin_allowlist`, `telegram_notifications`, `abandoned_carts`). Verify `lookup_bee_points` is rejected for `anon`. Verify `is_hbl_admin()` returns `false` for `anon`. Verify `sanitizeReturnPath` blocks `https://evil.example` and `javascript:` on `/login`.
- **Edge Function Negative Tests:** Verify `daily-summary` and `telegram-notify` admin actions return 401/403 without admin JWT/`CRON_SECRET`. (Avoid triggering rate-limit buckets repeatedly or sending real alerts.)
- **Phase 3 Authenticated RLS Tests (2 dedicated test users + admin):** Customer A cannot read Customer B's orders/child photos; non-admin customer cannot call `admin_*` RPCs or mutate `products`/`coupons`/`store_settings`; owner-only `admin_manage_allowlist` blocks non-owner admins.

### 3.5 Browser & Regression Suite
- **Viewports:** Desktop (`1440×900`, `1280×720`) and Mobile (`390×844` Pixel/iPhone-class). Check zero horizontal overflow, sticky mobile ATC bar, mobile nav drawer, touch-target usability.
- **Asset & Link Health:** All internal `<a href>` resolve (no unexpected 404); all visible `<img>` have `naturalWidth > 0`.
- **Error Hygiene:** Zero uncaught `pageerror`, zero unexpected `console.error`, zero unexpected failed network requests (ignoring explicitly blocked third-party trackers).
- **State Coverage:** Loading gates/spinners, empty search/filter results, error + Retry banners, HTML5/custom form validation.

---

## 4. Target Environment Strategy

- Run Playwright against a **local static preview** serving the freshly built `dist/` (`npx astro preview --port 4321` or a tiny static HTTP server matching `cleanUrls: true` / `<name>/index.html`). Notice `http://localhost:4321` is already in `_shared/telegram.ts` CORS allowlist.
- **Default safety fixture (`safety-guard.ts`)** aborts or mocks:
  - Any `POST`/`PATCH`/`PUT`/`DELETE` to `ahoxenaspjpnddpnctss.supabase.co` unless explicitly allowlisted for a Phase 3 test.
  - Any call to `/functions/v1/*` (`order-notifications`, `telegram-notify`, `daily-summary`, `review-notify`).
  - Any RPC call that writes (`create_store_order`, `submit_website_enquiry`, `upsert_abandoned_cart`, `record_analytics_event`, `update_analytics_heartbeat`, `validate_coupon` — avoids rate-limit noise).
  - External analytics domains (`googletagmanager.com`, `google-analytics.com`, `connect.facebook.net`, `facebook.com/tr`).

---

## 5. CI Integration (Optional — Phase 4)

- Keep existing `.github/workflows/ci.yml` (`npm test` → `npm run check` → `npm run build`) fast and green.
- Add Playwright as a **separate job/workflow** running only **RO-Safe + Mock-Safe** suites against local `dist/` with `safety-guard.ts` enforced.
- Store Playwright HTML report + failure traces as GitHub Actions artifacts (retention 7–14 days).
- Never run Phase 3 write tests automatically on PRs from forks or without manual `workflow_dispatch` + dedicated test secrets.
