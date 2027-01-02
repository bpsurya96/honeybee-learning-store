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

### T41 — Anonymous Access & Private-Table RLS (`READ-ONLY METADATA PROBE` — Gate A1)

1. **Account / Permission:** Anonymous caller using public publishable key only (zero JWT).
2. **Environment:** Node script (`fetch` against `https://ahoxenaspjpnddpnctss.supabase.co/rest/v1/*`) — no browser required.
3. **Resources Involved:**
   - Private tables (30): `orders`, `order_items`, `order_status_history`, `order_daily_counters`, `production_history`, `inventory_adjustments`, `bee_points_customers`, `bee_points_transactions`, `coupons`, `coupon_usages`, `customer_profiles`, `customer_enquiries`, `enquiry_followups`, `customer_reviews`, `abandoned_carts`, `marketing_campaigns`, `referral_codes`, `automation_rules`, `automation_logs`, `raw_materials`, `raw_material_movements`, `order_expenses`, `operating_expenses`, `analytics_sessions`, `analytics_events`, `notification_logs`, `telegram_notifications`, `daily_summary_runs`, `admin_allowlist`, `api_rate_limits`.
   - Public-subset table: `store_settings` filtered to `is_public=eq.false` (metadata check only — never fetch `value_json`).
   - RPC checks: `POST /rpc/lookup_bee_points` (dummy mobile `0000000000`; revoked in `20261229000003_revoke_lookup_bee_points.sql`), `POST /rpc/is_hbl_admin`, `POST /rpc/is_hbl_owner`.
4. **Read-Only or Write:** **Read-Only (Zero-Row Metadata Only).**
5. **Isolation & No-PII Strategy:**
   - **Never use `GET ?limit=1`** — an unexpectedly permissive RLS policy could retrieve real customer/order PII.
   - Use **`HEAD /rest/v1/<table>?limit=0`** with header **`Prefer: count=exact`** (returns zero response body bytes and only `Content-Range` count metadata + HTTP status).
   - For `store_settings`, use **`HEAD /rest/v1/store_settings?is_public=eq.false&limit=0`** with `Prefer: count=exact`.
   - **Never log response bodies** from any private table or from `lookup_bee_points` — log strictly `{ target, method, status, contentRange }`.
6. **Cleanup Requirements:** None.
7. **Expected Result:** Every private table returns HTTP `401`/`403` (or `200` with `Content-Range: */0`); `store_settings?is_public=eq.false` returns `401`/`403` or `*/0`; `lookup_bee_points` is rejected (`401`/`403`/`404` — log status only); `is_hbl_admin` and `is_hbl_owner` return `false`.
8. **Limitations (Important — Do Not Overclaim):**
   - A `200` with `limit=0` / `*/0` does **NOT** prove an RLS policy is secure — it is indistinguishable from an empty table when `GRANT SELECT` exists and only `pg_policies` filters rows.
   - Therefore, **Gate A1 T41 establishes baseline table GRANT posture, revoked `lookup_bee_points`, `is_hbl_admin`/`is_hbl_owner = false`, and detects any non-empty exposed private table (`Content-Range: */N` where `N > 0`) without retrieving PII.** Definitive row-level isolation proof requires **Live Schema Drift Check (`pg_policies`)** + **Gate B (T42 with dedicated synthetic `ORD-A`/`ORD-B` rows)**.
9. **Abort Conditions:** Any private table returns `Content-Range` total `> 0` (critical security finding — halt immediately, log **only** table name, HTTP status, and count; zero row data). Any `lookup_bee_points` response returns HTTP `200`.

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

### T44 — Edge Function Authentication Guards (`UNAUTHENTICATED NON-MUTATING CHECK` — Gate A1)

1. **Account / Permission:** **None** (explicitly unauthenticated — no user JWT, no `CRON_SECRET`, no `x-cron-secret`).
2. **Environment:** Node `fetch` against `https://ahoxenaspjpnddpnctss.supabase.co/functions/v1/*`.
3. **Permitted Gate A1 Probes (Zero Side Effects Even If Auth Failed):**
   - **HTTP Method Guards (`GET` — zero business logic executed):**
     - `GET /functions/v1/telegram-notify` → expect **`405`**
     - `GET /functions/v1/daily-summary` → expect **`405`**
     - `GET /functions/v1/order-notifications` → expect **`405`**
     - `GET /functions/v1/review-notify` → expect **`405`**
   - **Safe Non-Mutating `POST` Auth Guards:**
     - `POST /functions/v1/telegram-notify` with `{ "action": "status" }` → expect **`403`** (`action` is in JSON body, not query param). Even if auth were bypassed, `status` returns only boolean config flags and performs zero writes/sends.
     - `POST /functions/v1/daily-summary` with `{ "preview": true }` → expect **`403`**. Even if auth were bypassed, `preview: true` returns early at `daily-summary/index.ts:106-108` before any `daily_summary_runs` write or Telegram send. *(Never send `preview: false` or `force: true`.)*
4. **Prohibited / Deferred From Gate A1:**
   - **Prohibited (side-effect risk if auth bypassed):** `telegram-notify` `POST` actions `test`, `retry`, `cleanup`, `activity_digest`, and `event` (public allowlisted events such as `client_error` emit real Telegram messages).
   - **Deferred (no side-effect-free `POST` probe):** `order-notifications` `POST` (`retry`, `send_status_update`, fresh order JSON, `send_order_photos`) — could trigger Resend/Telegram or rate-limit writes if bypassed.
   - **Deferred (writes `api_rate_limits` / email risk):** `review-notify` `POST` (also carries known `parent_name` bug at line 95).
5. **Read-Only or Write:** **Unauthenticated Guard Check** (zero emails, zero Telegram alerts, zero rate-limit hits, zero DB mutations).
6. **Isolation & Logging Strategy:** Do not log full response bodies on unexpected `200` (log HTTP status and top-level JSON key names only, because `daily-summary` `preview` returns aggregate business metrics).
7. **Cleanup Requirements:** None.
8. **Expected Result:** All 4 `GET` requests return `405`; both permitted `POST` probes return `403`; zero secret values, tokens, chat IDs, or stack traces appear.
9. **Abort Conditions:** Any permitted probe returns `200`, leaks any secret/env key, or triggers any notification.

---

## 3. Global Abort Rules (Applies to All Phase 3 Runs)

Stop immediately and report (without printing secrets or PII) if:
- Any unexpected write or Edge Function dispatch occurs.
- Any real customer email, order number, phone number, or non-`[E2E TEST]` product is targeted.
- Any cleanup step fails during Gate C1 / C2.
- Any RLS check returns unexpected private rows (`>= 1`).
- Any `service_role` key is detected inside browser config, trace zips, or reports.
