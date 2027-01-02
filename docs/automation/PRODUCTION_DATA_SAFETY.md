# HoneyBee Learning Store — Production Data Safety & Single-Project Protection Guide

> **Critical Context:** HoneyBee Learning Store has **only one Supabase project** (`ahoxenaspjpnddpnctss`, `https://ahoxenaspjpnddpnctss.supabase.co`). There is no separate dev, staging, or preview database. Treat all existing records, customer PII, orders, inventory counts, loyalty balances, and Storage objects as **irreplaceable production data**.

---

## 1. Non-Negotiable Rules (Until Explicitly Approved)

1. **Zero database writes:** No `INSERT`, `UPDATE`, `DELETE`, or write-capable RPC calls (`create_store_order`, `admin_*`, `submit_website_enquiry`, `upsert_abandoned_cart`, `record_analytics_event`, `update_analytics_heartbeat`, `validate_coupon` rate-limit writes).
2. **Zero Storage writes:** No uploads, overwrites, or deletions in `product-images`, `child-photos`, or `expense-receipts`.
3. **Zero real external side effects:** Never trigger Resend emails (`order-notifications`, `review-notify`), Telegram Bot alerts (`telegram-notify`, `daily-summary`), GA4 (`G-R4YMNFP0WP`), or Meta Pixel (`1578885053978376`).
4. **Zero schema / policy / function changes:** No migrations, no RLS tweaks, no triggers, no SQL cleanup scripts, no DB resets.
5. **No fake-rollback assumptions:** Do **not** assume PostgREST calls can be rolled back in a transaction or that a Supabase reset is safe.
6. **Zero secret exposure:** Never commit, log, screenshot, or embed `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `RESEND_API_KEY`, or `TELEGRAM_BOT_TOKEN` in browser code, Playwright configs, trace zips, or HTML reports.

---

## 2. Classification of Operations Against `ahoxenaspjpnddpnctss`

| Category | Examples | Risk | Default Automation Policy |
|---|---|---|---|
| **Strictly Read-Only** | Public catalog `SELECT` (`products`, `product_variations`, `product_images`, `product_age_groups`, `product_included_items`, `product_categories`, `site_content`, `bundle_pricing_rules`), `get_approved_reviews`, `get_recommended_products`, `is_hbl_admin` | None | Allowed immediately in Phase 1 |
| **Hidden-Write / Rate-Limited** | `validate_coupon`, `record_analytics_event`, `update_analytics_heartbeat`, `telegram-notify` (`client_error`), `create_store_order` rate-limit buckets | Pollutes `analytics_*` / `api_rate_limits` / sends Telegram alerts | **Block or mock** in Phase 1 & 2 |
| **Side-Effect Triggers** | `order-notifications` (Resend + Telegram), `review-notify` (Resend), `daily-summary` (Telegram), `submit_website_enquiry` (CRM row) | Spams real inbox/Telegram or pollutes CRM | **Block or mock** always unless explicitly approved dry-run |
| **Business Data Mutations** | Orders, stock deductions, price updates, coupon usage, Bee Points debits/earns, product CRUD, expenses, receipts, reviews, profile updates | Corrupts orders, stock, accounting, or customer trust | **Forbidden** until Phase 3 strategy & cleanup approved |
| **Destructive / Admin-Escalation** | `admin_delete_product_safe`, `admin_manage_allowlist`, `cleanup_old_analytics`, Storage deletes | Permanent data/access loss | **Forbidden** against single shared project |

---

## 3. Mandatory Browser Safety Guard (Phase 1 & 2)

Every Playwright test must automatically attach a `safety-guard.ts` fixture before navigation:

- **Block third-party trackers:** Abort `googletagmanager.com`, `google-analytics.com`, `connect.facebook.net`, `facebook.com/tr`.
- **Block all Edge Functions:** Abort/mock `**/functions/v1/**` so zero Resend emails or Telegram messages can ever fire (even on uncaught JS errors via `js/tracker.js`).
- **Block analytics RPCs:** Fulfill `record_analytics_event` and `update_analytics_heartbeat` with empty 200 JSON so `analytics_sessions`/`analytics_events` stay clean.
- **Block non-GET Supabase writes:** Fail the test immediately (`route.abort()` + throw assertion) if any unmocked `POST`/`PATCH`/`PUT`/`DELETE` hits `ahoxenaspjpnddpnctss.supabase.co/rest/v1/*` or `/storage/v1/*`, unless the test explicitly installed a mock handler for that endpoint.
- **Block `validate_coupon` unless mocked** (prevents incrementing `api_rate_limits`).
- **Opt-out flag:** Seed `localStorage.setItem('hbl_tracking_optout', '1')` as defense-in-depth before page scripts load.

---

## 4. Controlled Write-Test Strategy (Phase 3 — Requires Explicit Approval)

When the user explicitly approves isolated write testing against the single Supabase project, enforce **every** safeguard below:

### 4.1 Dedicated Test Identities
- **Test Customer A & B:** Two dedicated Gmail/Google accounts clearly labeled (e.g. `hbl.qa.custA+<alias>@...`, `hbl.qa.custB+<alias>@...`), never using real customer emails/phones.
- **Test Admin:** Dedicated admin account in `admin_allowlist` with `role='admin'` (NOT `owner`, so owner-only protections can also be verified safely).
- Store session `storageState` files in gitignored `.auth/` (never committed, excluded from CI artifacts).

### 4.2 Unmistakable Test Data Naming & Prefixes
- Products: `slug` prefixed `e2e-test-`, `name` prefixed `[E2E TEST]`, `is_active = false` (or archived immediately after test, except brief live sync window).
- Orders: Customer name `[E2E TEST] Automated`, phone reserved test pattern (e.g. `9000000001`), order notes `"AUTOMATED E2E — DO NOT FULFILL OR SHIP"`.
- Reviews / Enquiries: Name prefixed `[E2E TEST]`, reviews kept `status='pending'` (never approved onto live storefront).
- Storage uploads: Prefixed `e2e-test/<run-id>/...` so orphan detection and cleanup are deterministic.
- Coupons / Campaigns / Raw Materials: Code/name prefixed `E2E_TEST_`, inactive outside the exact test assertion window.

### 4.3 Deterministic Cleanup & Reversibility
- Run writes **strictly sequentially** (single Playwright worker, `workers: 1`) to avoid stock/rate-limit races.
- Prefer **non-destructive test records** rather than mutating any real product/order/customer.
- Wrap every mutating test in `try { ... } finally { await cleanup(runId); }`, removing rows in FK-safe order (`order_items` → `order_status_history` → `notification_logs` → `coupon_usages` → `bee_points_transactions` → `orders`, and deleting `e2e-test/<run-id>/*` storage objects).
- **Never** deduct stock from real customer-facing SKUs — only from a dedicated `[E2E TEST]` product created for the run.
- Maintain a read-only reconciliation check confirming zero `E2E_TEST` / `e2e-test-` rows or storage objects remain after the suite finishes.

### 4.4 Credential Handling
- Browser tests receive only the public publishable key already shipped in `js/supabase-config.js` — **never** a service-role key.
- If a Phase 3 Node cleanup helper ever needs elevated privileges, load `SUPABASE_SERVICE_ROLE_KEY` exclusively from an untracked local `.env.test.local` (gitignored), mask it in logs, never pass it to Playwright browser contexts, and never attach `.env*` or raw auth headers to trace files/screenshots.
- Run Playwright with `trace: 'retain-on-failure'` and strip `Authorization` / `apikey` headers in any custom diagnostic dump.

---

## 5. Recommended Long-Term Infrastructure Upgrade

Before running frequent automated write tests or CI mutating pipelines, strongly consider creating a **second free/low-tier Supabase project** (`honeybee-learning-staging`) cloned from `supabase/migrations/` with synthetic seed data — and refactoring `js/supabase-config.js` + `src/pages/products/[slug].astro` to read `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` from environment variables (already stubbed in `.env.example`). This completely eliminates production data risk.
