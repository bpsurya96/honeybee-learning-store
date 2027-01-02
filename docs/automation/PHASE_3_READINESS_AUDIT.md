# HoneyBee Learning Store — Phase 3 Readiness & Safety Audit (Stage 0)

> **Audit Status:** **STAGE 0 & STAGE 1 COMPLETE — TEST-DATA PLAN READY (NO LIVE TESTING EXECUTED)**  
> **Test-Data Plan:** See [PHASE_3_PRODUCTION_TEST_DATA_PLAN.md](./PHASE_3_PRODUCTION_TEST_DATA_PLAN.md) (`PH3_TEST_20270102_<RUN_ID>` — planning only; zero records created).  
> **Overall Phase 3 Readiness:** **NOT READY FOR WRITE TESTS** · **PARTIALLY READY FOR GATE A1 READ-ONLY / UNAUTH CHECKS (T40 Part 1, T41, T44)** pending explicit approval. **T43 (Gate A2)** requires separate approval as negative write probes.  
> **Baseline Commit:** `b977ff2f4c8123f6c53c25ce5a4619876d05f7df` (`main...origin/main`, clean working tree)  
> **Single Shared Supabase Project:** `ahoxenaspjpnddpnctss` (`https://ahoxenaspjpnddpnctss.supabase.co`) — **no dev or staging database exists.**

---

## 1. Confirmed Baseline & Completed Phases

- **Phase 1 (Read-Only E2E):** **COMPLETE** — `99 passed, 0 failed, 1 skipped, 0 flaky` (recorded in [PHASE_1_EXECUTION_REPORT.md](./PHASE_1_EXECUTION_REPORT.md)).
- **Phase 2 (Mocked Write-Path E2E):** **COMPLETE** — `147 passed, 0 failed, 0 skipped, 0 flaky` across **17** spec files (T19, T21, T23, T26, T28, T29, T31, T32, T33–T33.2, T34, T35, T36, T37, T38, T39, plus `safety-guard.spec.ts`).
- **Existing Checks:** `npm test` (`114/114`), `npm run check` (`0 errors, 0 warnings, 31 hints`), `npm run build` (`54 pages`).
- **Pending Items Confirmed:** **T40–T47** remain pending in [TEST_COVERAGE_MATRIX.md](./TEST_COVERAGE_MATRIX.md). Phase 3 has **not** started.
- **Safety Guard Intact:** [safety-guard.ts](../../e2e/fixtures/safety-guard.ts) remains unmodified, enforces strict read-only allowlists (`ALLOWED_PUBLIC_TABLES`, `ALLOWED_READ_ONLY_RPCS`, `ALLOWED_STORAGE_PREFIXES`), blocks all mutations/Edge Functions/analytics RPCs/trackers, and sets `hbl_tracking_optout`.

---

## 2. Dedicated Test Account & Test Data Readiness

None of the dedicated accounts or isolated test fixtures exist in the repository today (`NO_AUTH_DIR` confirmed — no `.auth/` directory or `.env.test.local` file exists).

### Manual Provisioning Checklist (Do NOT Automate Account Creation)

| Asset | Purpose | Required Role / Prefix | Status | Manual Action Required |
|---|---|---|---|---|
| **Test Customer A** | Customer auth, T42 cross-customer isolation, future isolated checkout/profile tests | Dedicated Google account (e.g. `hbl.qa.custa+<alias>@...`, real inbox controlled by owner) | **NOT PROVISIONED** | Create/designate account; save Playwright `storageState` in gitignored `.auth/` after manual sign-in (`.auth/` protection is now in `.gitignore`; no files exist yet) |
| **Test Customer B** | T42 cross-customer isolation (verify Customer A cannot read Customer B orders/photos) | Second dedicated Google account (`hbl.qa.custb+<alias>@...`) | **NOT PROVISIONED** | Create/designate account; place 1 synthetic `[E2E TEST]` order or seed via approved owner action |
| **Non-Owner Test Admin** | Authenticated admin read-only checks & owner-only RBAC verification (`is_hbl_owner() === false`) | Dedicated Google account added to `admin_allowlist` with `role = 'admin'` (NOT `'owner'`) | **NOT PROVISIONED** | Owner adds account in `/admin/settings` and removes/disables after audit if desired |
| **Test Product / SKU** | T40 mutate→verify→restore price/stock/image sync without touching real customer SKUs | `slug` prefixed `e2e-test-`, `name` prefixed `[E2E TEST]`, `is_active = false` outside test window | **NOT PROVISIONED** | Create explicitly labeled inactive product (and dedicated variation) prior to T40 write phase |
| **Test Storage Prefix** | Isolated image upload/replace/delete verification | `product-images/e2e-test/<run-id>/...` | **NOT PROVISIONED** | Upload only synthetic PNG/WebP inside prefix; verify deletion in `finally` |
| **Test Notification Inbox** | Optional dry-run/isolation guard if any notification path is ever approved | Dedicated test email address (never real customer inbox) | **NOT PROVISIONED** | Designate inbox or keep Edge Function notifications blocked/mocked during DB tests |

> **Security rule:** Never print, copy into chat, commit, or attach JWTs, cookies, `storageState` files, API keys, or passwords to reports, traces, or Git history.

---

## 3. Supabase Environment Safety Audit

### 3.1 Project Reference & Environment Resolution
- **Active Supabase Project:** `ahoxenaspjpnddpnctss` (`https://ahoxenaspjpnddpnctss.supabase.co`).
- **Hardcoded Frontend Config:**
  - `js/supabase-config.js:11-12` hardcodes `SUPABASE_URL` and the public publishable key (`sb_publishable_...`), **ignoring** `.env.example` / `PUBLIC_SUPABASE_*` env vars.
  - `src/pages/products/[slug].astro:8-9` also hardcodes `supabaseUrl` and `anonKey` for build-time catalog fetches.
  - `src/components/HeroCarousel.astro`, `src/pages/charts.astro`, `src/pages/divine-stories.astro`, and `src/pages/return-gifts.astro` contain hardcoded public Storage image URLs pointing to `ahoxenaspjpnddpnctss`.
  - **Impact:** There is currently **no env-var switch** to point a local build at a staging Supabase project without editing source files.

### 3.2 Credential Requirements (By Test Type)
- **Gate A1 — Anon Read-Only / Unauth Guards (T40 read parity, T41, T44 unauth):** Public `SUPABASE_URL` + publishable/anon key only (already shipped in `js/supabase-config.js`). **Zero** elevated keys required.
- **Gate A2 — Negative Write Probes (T43 sentinel-UUID):** Publishable/anon key only (+ optional Customer A JWT under Gate B). Expected rejected writes — **not** strictly read-only.
- **Authenticated Read-Only / Isolation Checks (T42, non-owner admin checks):** Short-lived user JWTs / browser `storageState` for Test Customer A, Test Customer B, and Non-Owner Test Admin (loaded strictly from gitignored `.auth/`). **No** service-role key needed in browser tests.
- **Isolated Write / Cleanup Helpers (T40 mutate→verify→restore, future Phase 3 writes):** Would require an explicit owner decision — either execute via the Test Admin JWT on `[E2E TEST]` rows only (preferred, least privilege) or use `SUPABASE_SERVICE_ROLE_KEY` exclusively inside a local Node cleanup script reading gitignored `.env.test.local` (never passed to Playwright browser contexts or CI artifacts).

### 3.3 Service-Role & Secret Scan (Static Inspection)
- **`js/`, `src/`, `e2e/` scan:** **CLEAN — zero actual secrets, service-role keys, `CRON_SECRET`, `RESEND_API_KEY`, or `TELEGRAM_BOT_TOKEN` values exist.** Matches were limited solely to:
  - Security comment in `js/supabase-config.js:5`
  - UI label strings `TELEGRAM_BOT_TOKEN` and `CRON_SECRET` in `js/admin/settings.js:152,162`
  - Security notice text in `src/pages/admin/settings.astro:13`
  - Boolean mock flag in `e2e/admin/finance-content-settings.spec.ts:95`

### 3.4 Existing Scripts That Target Production
All five upload scripts in `scripts/` require `SUPABASE_SERVICE_ROLE_KEY` and target `product-images` storage:
- **Default to production URL (`ahoxenaspjpnddpnctss`) if `SUPABASE_URL` is unset:**
  - `scripts/upload-charts.py:18`
  - `scripts/upload-divine-stories.py:20`
  - `scripts/upload-divine-other.py:18`
  - `scripts/upload-return-gifts.py:18`
- **Require explicit `SUPABASE_URL` env var:**
  - `scripts/upload-existing-images-to-supabase.mjs:21`
- **Safety ruling:** **Never** invoke any `scripts/upload-*.{py,mjs}` script from automated test suites. Only `scripts/copy-assets.mjs` is safe for local build steps.

### 3.5 Edge Function Auth Contract Note (Updated — Safe T44 Design)
- `supabase/config.jsonc` deploys all 4 Edge Functions (`order-notifications`, `telegram-notify`, `daily-summary`, `review-notify`) with `verify_jwt: false`; authentication is enforced **inside** each Deno handler:
  - `daily-summary/index.ts:68-78,106-108`: returns **`405`** for non-`POST`, **`403`** for unauthenticated `POST`. Only `{ "preview": true }` is permitted in Gate A1 (early-returns before any DB write or Telegram send even if auth were bypassed).
  - `telegram-notify/index.ts:121-147`: returns **`405`** for non-`POST`, expects `action` in JSON body (**not** `?action=status`), returns **`403`** for unauthenticated `POST { "action": "status" }` (read-only booleans only). Actions `test`, `retry`, `cleanup`, `activity_digest`, and `event` are **prohibited** in Gate A1.
  - `order-notifications/index.ts:378-383`: returns **`405`** for non-`POST`. `POST` actions (`retry`, `send_status_update`, fresh order JSON, `send_order_photos`) are **deferred** — only `GET` (`405`) runs in Gate A1.
  - `review-notify/index.ts:23-25`: returns **`405`** for non-`POST`. `POST` is **deferred** (hits `api_rate_limits` and can send email; also carries the known `parent_name` bug at line 95). Only `GET` (`405`) runs in Gate A1.

### 3.6 Repository Hygiene Status (Updated — Phase 3 Stage 1)
- **`.auth/` Git-ignore protection implemented:** `.gitignore` now ignores `.auth/`, `*.auth.json`, and `storageState*.json` (verified via `git check-ignore`). Zero real authentication storage state files have been created yet, and **Gate B remains blocked** until Test Customer A and B are provisioned manually.

---

## 4. Cleanup & Rollback Strategy (Design Only — Not Executed)

For any future approved isolated write test (e.g. T40 mutate→verify→restore):

1. **Dedicated records only:** Target exclusively rows prefixed `[E2E TEST]` / `e2e-test-` and Storage keys prefixed `e2e-test/<run-id>/`. Never touch ordinary customer, order, product, review, or settings records.
2. **Pre-mutation snapshot:** Before any permitted mutation, fetch and hold in memory the exact baseline values (`price`, `discount_price`, `stock_qty`, `is_active`, `image_url`, `storage_path`, `updated_at`) for the single dedicated record ID.
3. **Strict scoped mutations:** Filter every `UPDATE`/`DELETE` by exact primary key (`eq('id', testRecordId)`) AND verify prefix guard (`slug.startsWith('e2e-test-')`) before sending. **Broad `DELETE` or `UPDATE` statements without an exact ID are strictly forbidden.**
4. **`try / finally` restoration:** Wrap every write assertion in `try { ... } finally { await restoreOrDelete(); }`. Restore original numeric/boolean/URL fields on reused test SKUs, and remove newly created synthetic child records in FK-safe order (`order_items` → `order_status_history` → `notification_logs` → `coupon_usages` → `bee_points_transactions` → `orders`, `inventory_adjustments`).
5. **Storage cleanup:** Delete every uploaded object under `e2e-test/<run-id>/` and verify `list('e2e-test/<run-id>')` returns empty.
6. **Audit record preservation (`inventory_adjustments`):** Treat stock-adjustment audit rows as immutable business history — **do NOT auto-delete them**. Retain by default, list every retained synthetic entry in the final cleanup report, and require **separate explicit owner approval** before removing any audit row.
7. **Post-run reconciliation:** Run a read-only check verifying zero unexpected `e2e-test-` rows or `e2e-test/` objects remain from the run ID (excluding explicitly reported retained `inventory_adjustments` audit rows).
8. **Browser isolation:** Never pass `SUPABASE_SERVICE_ROLE_KEY` into any Playwright browser context, fixture, trace, or screenshot.
9. **Fail-fast abort rule:** If cleanup fails for any record or Storage object, **abort all subsequent Phase 3 tests immediately**, emit the exact leftover IDs/paths (no secrets) in the report, and require manual owner reconciliation before re-running.

---

## 5. Missing Prerequisites & Blockers

| # | Prerequisite / Blocker | Severity | Required Before |
|---|---|---|---|
| 1 | Add `.auth/` to `.gitignore` (prevents committing real OAuth session files) | **Resolved (Stage 1)** | Completed — `.auth/`, `*.auth.json`, `storageState*.json` ignored; zero auth files created |
| 2 | Provision Test Customer A, Test Customer B, and Non-Owner Test Admin Google accounts | **Blocker** | T42 & auth'd write tests (Gate B remains blocked) |
| 3 | Provision dedicated inactive `[E2E TEST]` product/SKU (`slug: e2e-test-*`) | **Blocker** | T40 write phase |
| 4 | Confirm cleanup credential approach (Test Admin JWT vs local-only `.env.test.local`) | **Required Decision** | T40 write phase |
| 5 | Confirm whether to keep Edge Functions blocked/mocked or designate a test email inbox | **Required Decision** | Any order/review notification check |
| 6 | Live read-only production schema drift check (tables, columns, FKs/delete rules, RLS policies, Storage buckets/policies, triggers/functions vs Git migrations) | **Blocker (Before Writes)** | Gate B, Gate C1, Gate C2 |
| 7 | Optional long-term upgrade: provision separate `honeybee-learning-staging` project + refactor `js/supabase-config.js` & `products/[slug].astro` to read `PUBLIC_SUPABASE_*` env vars | **Recommended** | Frequent CI write testing |

---

## 6. Explicit Approval Gates

No Phase 3 test may run until the owner explicitly approves the corresponding gate:

- **Gate A1 — Anon Read-Only & Unauth Guard Checks (Lowest Risk):** Explicit approval to run **T40 Part 1 (read-only parity)**, **T41 (`HEAD` + `Prefer: count=exact` zero-row metadata probes — zero PII retrieved)**, and **T44 (`GET` `405` on all 4 Edge Functions + `POST` `403` strictly for `telegram-notify` `{ "action": "status" }` and `daily-summary` `{ "preview": true }`; `test`/`retry`/`cleanup`/`activity_digest`/`order-notifications POST`/`review-notify POST` prohibited/deferred)** against `ahoxenaspjpnddpnctss`. Zero accounts, zero writes, zero alerts.
- **Gate A2 — Negative Write Probes (Separate Explicit Approval):** Explicit approval to run **T43** negative write probes strictly against sentinel/nil targets (`00000000-0000-4000-8000-000000000000`, `__E2E_NOOP_NONEXISTENT__`, `e2e-noop@invalid.test`). Not classified as strictly read-only; immediate abort if any write unexpectedly returns `2xx`.
- **Gate B — Authenticated Read-Only Isolation (BLOCKED):** `.auth/` Git-ignore protection is complete (Blocker #1 resolved), but **Gate B remains blocked** until live schema drift verification completes (Blocker #6) and Test Customer A and B are manually provisioned with local `storageState` files (Blocker #2). Approves **T42** cross-customer RLS checks.
- **Gate C1 — Isolated Write Sync, No Public Exposure (Default):** Requires Blockers #2–#4 + live schema drift check (#6). Operates on inactive `[PH3_TEST_...]` SKU (`is_active = false` at **all** times), verifies sync via Admin UI / API read-back / local controlled test page, **retains** immutable `inventory_adjustments` audit rows (reported explicitly), and restores/cleans up test objects in `finally`.
- **Gate C2 — Optional Public Storefront Activation (Separate Approval):** Required **only** if brief public activation (`PROD-1.is_active = true`, `sort_order = 9999`, `< 30s`) is technically unavoidable, with explicit visibility risk assessment. Never activated automatically.

---

## 7. Previously Tracked Unresolved Findings (Unchanged)

1. `supabase/functions/review-notify/index.ts:95` — queries `.eq("parent_name", name)` instead of column `name` on `public.customer_reviews`.
2. `js/admin/core.js:391-392` — `onAuthChange` callback expects `(event, session)` whereas `js/auth.js:58` emits `(user, session)`.
3. `js/admin/media.js:323` — pre-existing benign TS hint (`out.error`).

> **Audit Confirmation:** Zero live Supabase REST requests, Storage operations, Edge Function calls, auth flows, or mutations occurred during Stage 0.
