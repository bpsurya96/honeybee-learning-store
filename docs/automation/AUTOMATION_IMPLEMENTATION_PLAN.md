# HoneyBee Learning Store — Phased Automation Implementation Plan

> **Current Status:** Stage 1 (Inspection & Documentation) complete. **Awaiting explicit user approval** before installing dependencies, creating test code, or running any tests that write data.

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

## Phase 1 — Read-Only E2E Smoke, Security & Regression Suite (Zero Writes)

**Scope:** Safe to run immediately against the existing Supabase project (`ahoxenaspjpnddpnctss`) with `safety-guard.ts` blocking all writes, Edge Functions, analytics RPCs, GA4, and Meta Pixel.

**Deliverables:**
- `e2e/playwright.config.ts` (local `dist/` preview on port `4321`, Desktop `1440×900` + Mobile `390×844`, HTML report + trace/screenshot on failure).
- `e2e/fixtures/safety-guard.ts` + `e2e/helpers/console-monitor.ts`.
- Customer read-only suite: T01–T06, T08–T18, T20, T24.
- DB error-injection & parity suite: T02 (500), T07 (drift check), T12 (500), T15 (500), T40 (read-only REST parity).
- Negative security suite: T30 (unauth admin gates), T41 (anon PII/RPC checks), T43 (safe UUID write rejection), T44 (Edge Function auth guards).
- Regression suite: T45 (responsive overflow), T46 (console/network/links/images), T47 (`npm test`, `npm run check`, `npm run build`).

**Exit Criteria:**
- 100% pass on clean routes, zero uncaught JS errors, zero unmocked write attempts detected by `safety-guard.ts`.
- Known silent-fallback drift (`products`, `theme-books`, `divine-stories`, `ocean-kits`, `return-gifts`, `HeroCarousel`) documented clearly in baseline report.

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
