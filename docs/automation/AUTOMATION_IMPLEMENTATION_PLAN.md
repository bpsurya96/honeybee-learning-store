# HoneyBee Learning Store — Phased Automation Implementation Plan

> **Current Status:** **Phase 1 — COMPLETE** (99 passed, 0 failed, 1 skipped, 0 flaky). See [PHASE_1_EXECUTION_REPORT.md](./PHASE_1_EXECUTION_REPORT.md) and portable summary [phase1-summary.json](./phase1-summary.json). **Awaiting explicit user approval** before starting Phase 2 (mocked write-path automation) or Phase 3.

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

## Phase 2 — Mocked Write-Path E2E Suite (Zero Live Mutations)

**Scope:** Full end-to-end validation of every write workflow by intercepting Supabase REST/RPC/Edge Function calls with Playwright `page.route()` and deterministic fixtures (`e2e/fixtures/mock-data.ts`).

**Deliverables:**
- Mocked customer writes: T19 (`validate_coupon` valid/invalid/429), T21 (`create_store_order` + idempotency + redirect), T23 (`order-notifications` photo retry + IDB clear), T26 (profile update + monthly limit), T28 (`customer_reviews` + `review-notify`), T29 (`submit_website_enquiry`).
- Mocked admin workflows: T31–T39 payload contract assertions across Dashboard, Analytics, Inventory CRUD/bulk price/stock, Media Library upload/delete guard, Orders manual order/status/print invoice, Production, Procurement, CRM, Marketing, Loyalty, Reviews, Finance, Content, Settings.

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
