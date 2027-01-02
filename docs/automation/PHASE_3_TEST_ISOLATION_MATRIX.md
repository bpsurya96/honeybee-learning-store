# HoneyBee Learning Store — Phase 3 Test Isolation Matrix (T40–T44)

> **Purpose:** Test-by-test safety contract for **T40–T44** before any live execution is approved.  
> **Single Supabase Project:** `ahoxenaspjpnddpnctss` — **NO tests in this matrix have been executed.**  
> **See also:** [PHASE_3_READINESS_AUDIT.md](./PHASE_3_READINESS_AUDIT.md) and [PRODUCTION_DATA_SAFETY.md](./PRODUCTION_DATA_SAFETY.md).

---

## 1. Quick Classification Summary

| ID | Test Area | Mode | Approval Gate | Accounts / Keys Needed | Safe Against Live Today? |
|---|---|---|---|---|---|
| **T40 (Part 1)** | DB → website read parity (price, stock, image) | **Read-Only** | **Gate A1** | Publishable/anon key only | Yes (with explicit approval) |
| **T40 (Part 2 — Default)** | DB → admin UI / API read-back / local sync (`is_active = false`) | **Write-Capable (Isolated, Non-Public)** | **Gate C1** | Non-Owner Test Admin JWT + `[PH3_TEST_...]` SKU | **No** — requires live drift check + Blocker #2–#4 |
| **T40 (Part 2 — Optional)** | Temporary live storefront activation (`is_active = true`) | **Write-Capable (Publicly Visible)** | **Gate C2** | Same as Gate C1 + explicit visibility risk sign-off | **No** — never automatic; separate approval only |
| **T41** | Anonymous access & private-table RLS | **Read-Only** | **Gate A1** | Publishable/anon key only | Yes (with explicit approval) |
| **T42** | Cross-customer RLS & private Storage isolation | **Read-Only (Test Accts)** | **Gate B** | Test Customer A JWT + Test Customer B JWT | **No** — requires live drift check + 2 accts |
| **T43** | Unauthorized writes rejected (non-admin / anon) | **Negative Write Probe (Not Strictly Read-Only)** | **Gate A2** | Publishable/anon key (+ optional Customer A JWT) | Separate explicit approval; sentinel UUIDs only |
| **T44** | Edge Function auth guards (unauthenticated) | **Unauthenticated Guard Check (`403`/`405`)** | **Gate A1** | None (no JWT, no `CRON_SECRET`) | Yes (with explicit approval) |

---

## 2. Detailed Test-by-Test Safety Matrix

### T40 — Database-to-Website Price, Stock & Image Synchronization

#### Part 1: Read Parity (`READ-ONLY` — Gate A1)
1. **Account / Permission:** Anonymous / publishable key only (`js/supabase-config.js`).
2. **Environment:** Local built `dist/` (`http://localhost:4321`) + `https://ahoxenaspjpnddpnctss.supabase.co` REST & public Storage.
3. **Resources Involved:** `products`, `product_variations`, `product_images`, `product_categories`, `product_age_groups`, `product_included_items`, `storage.product-images` (GET/HEAD only).
4. **Read-Only or Write:** **Read-Only.**
5. **Isolation Strategy:** Uses existing `e2e/fixtures/safety-guard.ts` unchanged (blocks all writes, trackers, Edge Functions, analytics RPCs). Compares live REST response values for active products against rendered DOM values on `/`, `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, `/charts.html`, `/return-gifts.html`, and `/products/detail.html?slug=...`.
6. **Cleanup Requirements:** None (zero mutations).
7. **Expected Result:** Rendered price, stock state, and `product-images` URL (`HTTP 200`, `naturalWidth > 0`) match live DB responses with zero drift.
8. **Abort Conditions:** Any `safetyGuard.unexpectedWrites.length > 0`, non-allowlisted endpoint hit, or HTTP 429 rate-limit response.

#### Part 2: Mutate → Verify → Restore (`WRITE-CAPABLE` — Gate C1 Default / Gate C2 Optional)
1. **Account / Permission:** Non-Owner Test Admin (`role = 'admin'`) browser/JWT session. **No** `service_role` key in browser.
2. **Environment:** Live read-only schema drift check **completed first**; local built `dist/` + single Supabase project `ahoxenaspjpnddpnctss` (`workers: 1` strictly sequential).
3. **Resources Involved:** `products`, `product_variations`, `inventory_adjustments`, `storage.product-images` (strictly under `e2e-test/<run-id>/`).
4. **Read-Only or Write:** **Write-Capable (Isolated).**
5. **Isolation Strategy (Zero Unnecessary Public Exposure):**
   - Operate **exclusively** on a pre-provisioned dedicated SKU with `slug` starting `e2e-test-` and `name` starting `[PH3_TEST_20270102_<RUN_ID>]`.
   - Snapshot exact original `base_price`, `discount_price`, `stock_qty`, `is_active`, and image paths before modifying.
   - **Gate C1 (Default — No Public Exposure):** Keep `is_active = false` at **all** times. Verify price/stock/image sync using authenticated Admin UI (`/admin/inventory` reload), direct authenticated API read-back (`GET /rest/v1/products`, `product_variations`, `product_images`), and a controlled local test page — zero visibility to live storefront customers.
   - **Gate C2 (Optional — Separate Approval Only):** If live anonymous storefront activation (`is_active = true`) is ever technically unavoidable, require a separate explicit owner approval with documented visibility risk assessment (`sort_order = 9999`, `< 30s` window, never activated automatically).
   - Edge Functions (`telegram-notify`, etc.) stay blocked/mocked so no low-stock alerts fire.
6. **Cleanup Requirements:** In `finally`, restore exact snapshotted values by exact primary key (`id=eq.<test-id>`), ensure `is_active = false`, delete any object uploaded under `e2e-test/<run-id>/`, and verify via follow-up GET that values match baseline and Storage prefix is empty. **`inventory_adjustments` audit rows are preserved (NOT auto-deleted)** — list every retained synthetic audit row ID/delta/reason in the final cleanup report; deletion requires separate explicit owner approval.
7. **Expected Result:** Admin UI, authenticated API read-back, and local test rendering reflect every DB edit immediately; restored baseline matches pre-test snapshot; retained synthetic audit rows documented cleanly.
8. **Abort Conditions:** Live schema drift check not completed or mismatched; target SKU lacks `e2e-test-` prefix or `[PH3_TEST_...]` marker; pre-mutation snapshot fails; any cleanup step returns an error (halt suite immediately and print leftover ID/path).

---

### T41 — Anonymous Access & Private-Table RLS (`READ-ONLY` — Gate A1)

1. **Account / Permission:** Anonymous caller using public publishable key only (zero JWT).
2. **Environment:** Node script (`fetch` against `https://ahoxenaspjpnddpnctss.supabase.co/rest/v1/*`) — no browser required.
3. **Resources Involved:**
   - Private tables (`SELECT ?limit=1`): `orders`, `order_items`, `order_status_history`, `order_daily_counters`, `production_history`, `inventory_adjustments`, `bee_points_customers`, `bee_points_transactions`, `coupons`, `coupon_usages`, `customer_profiles`, `customer_enquiries`, `enquiry_followups`, `customer_reviews`, `abandoned_carts`, `marketing_campaigns`, `referral_codes`, `automation_rules`, `automation_logs`, `raw_materials`, `raw_material_movements`, `order_expenses`, `operating_expenses`, `analytics_sessions`, `analytics_events`, `notification_logs`, `telegram_notifications`, `daily_summary_runs`, `admin_allowlist`, `api_rate_limits`.
   - Public-subset table: `store_settings` (must return **only** `is_public = true` rows; zero `notification_config` / private keys).
   - RPC checks: `POST /rpc/lookup_bee_points` (revoked in `20261229000003_revoke_lookup_bee_points.sql`), `POST /rpc/is_hbl_admin`, `POST /rpc/is_hbl_owner`.
4. **Read-Only or Write:** **Read-Only.**
5. **Isolation Strategy:** Uses `GET` with `limit=1` (and safe dummy mobile `0000000000` for `lookup_bee_points`); never logs raw customer data if an unexpected row ever appears (only table name + HTTP status + row count).
6. **Cleanup Requirements:** None.
7. **Expected Result:** Every private table returns HTTP `401`/`403` or `200 []` (0 rows); `store_settings` returns zero `is_public = false` rows; `lookup_bee_points` is rejected (`401`/`403`/`404` permission denied); `is_hbl_admin` and `is_hbl_owner` return `false`.
8. **Abort Conditions:** Any private table returns `>= 1` row (critical security finding — stop immediately, do **not** print PII, report table name and HTTP status only).

---

### T42 — Cross-Customer Isolation (`READ-ONLY WITH TEST ACCOUNTS` — Gate B)

1. **Account / Permission:** Dedicated Test Customer A JWT and Test Customer B JWT (loaded from gitignored `.auth/`). Zero admin/service-role keys.
2. **Environment:** Node REST checks (and optional Playwright check on `/my-orders`).
3. **Resources Involved:** `orders`, `order_items`, `order_status_history`, `notification_logs`, RPCs `get_my_orders`, `get_my_profile`, `get_my_bee_points`, and private Storage bucket `storage.child-photos` (`createSignedUrl` attempt on Customer B object path).
4. **Read-Only or Write:** **Read-Only** (requires pre-seeded test orders belonging to Customer A and Customer B).
5. **Isolation Strategy:**
   - First verify Customer A sees only Customer A's own `[E2E TEST]` order IDs (positive sanity check).
   - Attempt direct `GET` on Customer B's exact `order_id` and `order_items` using Customer A's JWT.
   - Attempt `createSignedUrl` on Customer B's private `child-photos` object path using Customer A's JWT.
   - Repeat symmetrically (Customer B attempting Customer A's resources).
6. **Cleanup Requirements:** None (read-only). Keep `.auth/` local and gitignored; revoke/rotate sessions when testing concludes.
7. **Expected Result:** Customer A receives `0` rows (or `403`/`404`) for every Customer B order/item/history/notification and `403`/`404` on Customer B's `child-photos` signed URL.
8. **Abort Conditions:** `.auth/` missing from `.gitignore`; either account matches a real customer or admin email; any cross-account query returns `>= 1` row or a valid signed URL (critical security finding — stop immediately, redact IDs/data).

---

### T43 — Unauthorized Writes Rejected (`NEGATIVE WRITE PROBE — NOT STRICTLY READ-ONLY` — Gate A2)

1. **Account / Permission:** Anonymous caller (publishable key only); optionally extended under Gate B with non-admin Test Customer A JWT.
2. **Environment:** Node REST client targeting `https://ahoxenaspjpnddpnctss.supabase.co/rest/v1/*`.
3. **Resources Involved:** `products`, `product_variations`, `coupons`, `bundle_pricing_rules`, `store_settings`, `admin_allowlist`, `orders`, `operating_expenses`, `customer_enquiries`, plus RPCs `admin_manage_allowlist`, `admin_update_order`, `admin_update_production`, `admin_adjust_product_stock`, `admin_record_material_movement`, `record_bee_points_transaction`.
4. **Read-Only or Write:** **Rejected Write Probe** (must produce zero DB mutations).
5. **Isolation Strategy:**
   - Every `PATCH`/`DELETE` targets **non-existent nil/sentinel UUIDs only** (`00000000-0000-4000-8000-000000000000`, `code=eq.__E2E_NOOP_NONEXISTENT__`, `key=eq.__e2e_noop_nonexistent__`, `email=eq.e2e-noop@invalid.test`).
   - Every `INSERT` uses `Prefer: return=minimal` with deliberately unmatchable/synthetic `[E2E TEST]` payload **only** on RLS-protected tables; never include real IDs or real emails.
   - Do **not** test `submit_website_enquiry` or `customer_reviews` public INSERT here (those intentionally allow anon writes and are covered by mocked T28/T29).
6. **Cleanup Requirements:** None expected. **Safety net:** If any probe unexpectedly returns `200`/`201` with an inserted row, **ABORT immediately** and report the table + returned ID so the owner can delete it manually.
7. **Expected Result:** Every write returns HTTP `401`/`403` (or `200 []` / 0 affected rows on `PATCH`/`DELETE` against sentinel UUID), and every `admin_*` RPC returns an authorization error (`401`/`403`/`400` `"Unauthorized"` / `"Admin access required"` / `"Only store owners..."`).
8. **Abort Conditions:** Any probe unexpectedly returns `2xx` modifying/creating a row; any non-sentinel UUID passed to `PATCH`/`DELETE`.

---

### T44 — Edge Function Authentication Guards (`UNAUTHENTICATED GUARD CHECK` — Gate A1)

1. **Account / Permission:** **None** (explicitly unauthenticated — no user JWT, no `CRON_SECRET`, no `x-cron-secret`).
2. **Environment:** Node `fetch` against `https://ahoxenaspjpnddpnctss.supabase.co/functions/v1/*`.
3. **Resources Involved:**
   - `POST /functions/v1/daily-summary` (body: `{ "preview": true }`) — verifies unauthenticated rejection (`403`) without sending Telegram.
   - `GET /functions/v1/daily-summary` — verifies method guard (`405`).
   - `POST /functions/v1/telegram-notify` (body: `{ "action": "status" }`) — verifies Admin-only guard (`403`). **Note:** `action` is sent in JSON body, not query string.
   - `POST /functions/v1/telegram-notify` (body: `{ "action": "test", "channel": "orders" }`, `{ "action": "retry" }`, `{ "action": "cleanup" }`, `{ "action": "activity_digest" }`) — verifies Admin/Cron guard (`403`).
   - `GET /functions/v1/telegram-notify` — verifies method guard (`405`).
   - `POST /functions/v1/order-notifications` (body: `{ "order_number": "E2E-NOOP-NONEXISTENT", "action": "retry" }`) — verifies rejection (`401`/`403`) without triggering Resend or Telegram.
   - *Note:* Do **not** hit `telegram-notify` with `{ "action": "event", "event_type": "client_error" }` unauthenticated (that is an allowlisted public event that would emit a real Telegram message!). Do **not** hit `review-notify` unauthenticated (writes `api_rate_limits`).
4. **Read-Only or Write:** **Read-Only Guard Check** (zero emails, zero Telegram alerts, zero rate-limit hits).
5. **Isolation Strategy:** Sends unauthenticated requests only to endpoints that perform auth checks **before** any DB write, rate-limit hit, Resend call, or Telegram call.
6. **Cleanup Requirements:** None.
7. **Expected Result:** All unauthenticated admin/cron actions return `403` (or `401` on `order-notifications` if stricter); all `GET` calls return `405`; response bodies contain **zero** secret values, tokens, chat IDs, or stack traces.
8. **Abort Conditions:** Any guard returns `200`, leaks any secret/env key, or dispatches any notification.

---

## 3. Global Abort Rules (Applies to All Phase 3 Runs)

Stop immediately and report (without printing secrets or PII) if:
- Any unexpected write or Edge Function dispatch occurs.
- Any real customer email, order number, phone number, or non-`[E2E TEST]` product is targeted.
- Any cleanup step fails during Gate C1 / C2.
- Any RLS check returns unexpected private rows (`>= 1`).
- Any `service_role` key is detected inside browser config, trace zips, or reports.
