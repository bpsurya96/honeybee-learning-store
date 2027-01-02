# HoneyBee Learning Store — Phase 3 Gate A1 Execution Report

> **Gate Executed:** **Gate A1 ONLY** (T40 Part 1 read-only catalog metadata, T41 zero-row `HEAD` RLS baseline, T44 unauthenticated non-mutating Edge Function guards)  
> **Overall Outcome:** **PASS (WITH DOCUMENTED LIMITATIONS & FOLLOW-UP NOTE)** — `stopTriggered: false` across all phases  
> **Status of Later Gates:** Gate A2 (T43), Gate B (T42), Gate C1/C2 (T40 Part 2) remain **NOT STARTED / PENDING APPROVAL**.

---

## 1. Execution Metadata

| Field | Value |
|---|---|
| **UTC Start** | `2027-01-02T15:54:11.490Z` |
| **UTC End** | `2027-01-02T15:54:31.403Z` |
| **Branch** | `main` (matches `origin/main`, clean tree prior to this report) |
| **Commit Reviewed** | `ca538df94c65369863efba1211e602adb1dc683b` |
| **Supabase Project Ref** | `ahoxenaspjpnddpnctss` *(publishable/anon key only; zero keys or headers logged)* |
| **Execution Mode** | Strictly sequential (`for ... of`, `await`), `redirect: 'manual'`, `10s` timeout, **zero retries** |
| **Stop Condition Triggered** | `false` |

---

## 2. Results Summary

| Test Area | Scope Executed | Result | Stop Triggered |
|---|---|---|---|
| **T40 Part 1** | Read-only REST metadata (`product_categories`, `products`, `product_variations`, `product_images`), hidden-row `HEAD` checks, and 3 `storage.product-images` sample `HEAD` checks | **PASS** *(minor follow-up note: 20 of 115 `product_images` rows have `public_url` outside the exact Supabase public prefix; browser DOM parity & `product_age_groups`/`product_included_items` not executed in this Node pass)* | No |
| **T41** | Zero-row `HEAD ?limit=0` + `Prefer: count=exact` on 30 private tables + `store_settings?is_public=eq.false`; `lookup_bee_points`, `is_hbl_admin`, `is_hbl_owner` status checks | **PASS (METADATA BASELINE ONLY)** — `14` tables returned `401`, `16` tables + `store_settings?is_public=eq.false` returned `200` with `Content-Range: */0`, all 3 RPCs returned `401` | No |
| **T44** | 4 unauthenticated `GET` method checks + 2 safe unauthenticated `POST` auth checks | **PASS** — `4/4` `GET` returned `405`; `2/2` `POST` returned `403` | No |

---

## 3. Detailed Results

### 3.1 T40 Part 1 — Read-Only Product, Variation, Stock & Image Checks

No product rows, URLs, or business payloads were printed — only aggregate summary counts and HTTP statuses.

| Target | Method | HTTP Status | Observed Summary |
|---|---|---:|---|
| `product_categories` | `GET` | `200` | `5` rows; `0` inactive exposed |
| `products` | `GET` | `200` | `72` rows; `0` inactive exposed; `0` archived exposed; `0` invalid prices; `0` negative stock; `0` missing default images |
| `products?is_active=eq.false&limit=0` | `HEAD` | `200` | `Content-Range: */0` |
| `products?is_archived=eq.true&limit=0` | `HEAD` | `200` | `Content-Range: */0` |
| `product_variations` | `GET` | `200` | `148` rows; `0` orphan `product_id` refs; `0` inactive exposed; `0` invalid prices; `0` negative stock |
| `product_images` | `GET` | `200` | `115` rows; `0` orphan `product_id` refs; `0` non-`product-images` bucket refs; `95` rows match exact `https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/` prefix |
| `storage.product-images` sample #1 | `HEAD` | `200` | `content-type: image/webp` |
| `storage.product-images` sample #2 | `HEAD` | `200` | `content-type: image/webp` |
| `storage.product-images` sample #3 | `HEAD` | `200` | `content-type: image/webp` |

**Not executed / deferred under T40:**
- Local browser DOM parity comparison against live REST values (`product_age_groups` and `product_included_items` metadata were also not included in this Node script).
- **T40 Part 2** (mutate → verify → restore): **DEFERRED** — requires live schema drift verification + Gate C1 (default non-public) or Gate C2 (optional public activation).

### 3.2 T41 — Anonymous Access & Private-Table RLS (Zero-Row Metadata Only)

Strictly `HEAD /rest/v1/<table>?limit=0` with `Prefer: count=exact`. **Never** used `GET ?limit=1`; zero response body bytes were transferred or logged for any private table.

| Private Table / Target | Method | HTTP Status | `Content-Range` | Reported Total |
|---|---|---:|---|---:|
| `orders` | `HEAD` | `200` | `*/0` | `0` |
| `order_items` | `HEAD` | `200` | `*/0` | `0` |
| `order_status_history` | `HEAD` | `200` | `*/0` | `0` |
| `order_daily_counters` | `HEAD` | `200` | `*/0` | `0` |
| `production_history` | `HEAD` | `401` | `null` | `null` |
| `inventory_adjustments` | `HEAD` | `200` | `*/0` | `0` |
| `bee_points_customers` | `HEAD` | `200` | `*/0` | `0` |
| `bee_points_transactions` | `HEAD` | `200` | `*/0` | `0` |
| `coupons` | `HEAD` | `200` | `*/0` | `0` |
| `coupon_usages` | `HEAD` | `401` | `null` | `null` |
| `customer_profiles` | `HEAD` | `200` | `*/0` | `0` |
| `customer_enquiries` | `HEAD` | `401` | `null` | `null` |
| `enquiry_followups` | `HEAD` | `401` | `null` | `null` |
| `customer_reviews` | `HEAD` | `200` | `*/0` | `0` |
| `abandoned_carts` | `HEAD` | `401` | `null` | `null` |
| `marketing_campaigns` | `HEAD` | `401` | `null` | `null` |
| `referral_codes` | `HEAD` | `401` | `null` | `null` |
| `automation_rules` | `HEAD` | `401` | `null` | `null` |
| `automation_logs` | `HEAD` | `401` | `null` | `null` |
| `raw_materials` | `HEAD` | `401` | `null` | `null` |
| `raw_material_movements` | `HEAD` | `401` | `null` | `null` |
| `order_expenses` | `HEAD` | `401` | `null` | `null` |
| `operating_expenses` | `HEAD` | `401` | `null` | `null` |
| `analytics_sessions` | `HEAD` | `200` | `*/0` | `0` |
| `analytics_events` | `HEAD` | `200` | `*/0` | `0` |
| `notification_logs` | `HEAD` | `200` | `*/0` | `0` |
| `telegram_notifications` | `HEAD` | `200` | `*/0` | `0` |
| `daily_summary_runs` | `HEAD` | `200` | `*/0` | `0` |
| `admin_allowlist` | `HEAD` | `200` | `*/0` | `0` |
| `api_rate_limits` | `HEAD` | `401` | `null` | `null` |
| `store_settings?is_public=eq.false` | `HEAD` | `200` | `*/0` | `0` |

**Anonymous RPC Guard Checks:**

| RPC | Method | Payload | HTTP Status | Response Body Handling |
|---|---|---|---:|---|
| `lookup_bee_points` | `POST` | `{"p_mobile":"0000000000"}` | `401` | Cancelled / discarded without reading or logging |
| `is_hbl_admin` | `POST` | `{}` | `401` | Discarded (anon execution denied — stricter than returning `false`) |
| `is_hbl_owner` | `POST` | `{}` | `401` | Discarded (anon execution denied — stricter than returning `false`) |

**Breakdown across 30 private tables:**
- `14` tables returned HTTP **`401`** (no anonymous `SELECT` access).
- `16` tables (+ `store_settings?is_public=eq.false`) returned HTTP **`200`** with `Content-Range: */0`.

> **Important Interpretation Limitation:** A `200` response with `Content-Range: */0` does **NOT** prove that RLS policies deny access to real rows; it is indistinguishable from an empty table whenever `GRANT SELECT` exists for `anon`. Zero-row `HEAD` checks only rule out non-empty unguarded exposure without transferring PII. Definitive row-level isolation proof requires:
> 1. Live read-only `pg_policies` / schema drift verification, and
> 2. **Gate B (T42)** cross-customer isolation testing with dedicated synthetic `ORD-A` / `ORD-B` records.

### 3.3 T44 — Unauthenticated Edge Function Guards

Only the 6 explicitly permitted probes from [PHASE_3_TEST_ISOLATION_MATRIX.md](./PHASE_3_TEST_ISOLATION_MATRIX.md) were executed.

| Endpoint | Method | Body | Expected | Actual | Body Handling |
|---|---|---|---:|---:|---|
| `/functions/v1/telegram-notify` | `GET` | — | `405` | **`405`** | Cancelled without logging |
| `/functions/v1/daily-summary` | `GET` | — | `405` | **`405`** | Cancelled without logging |
| `/functions/v1/order-notifications` | `GET` | — | `405` | **`405`** | Cancelled without logging |
| `/functions/v1/review-notify` | `GET` | — | `405` | **`405`** | Cancelled without logging |
| `/functions/v1/telegram-notify` | `POST` | `{"action":"status"}` | `403` | **`403`** | Cancelled without logging |
| `/functions/v1/daily-summary` | `POST` | `{"preview":true}` | `403` | **`403`** | Cancelled without logging |

**Prohibited / Deferred (NOT Executed):**
- `telegram-notify` `POST` actions: `test`, `retry`, `cleanup`, `activity_digest`, `event` (prohibited — side-effect risk).
- `order-notifications` `POST` (including `send_order_photos`, `retry`, `send_status_update`, order JSON) — **DEFERRED**.
- `review-notify` `POST` — **DEFERRED** (writes `api_rate_limits` / email risk; known `parent_name` bug at line 95 remains unresolved).
- Any authenticated or `CRON_SECRET` `daily-summary` call — **DEFERRED**.

---

## 4. Findings & Follow-Up Notes

1. **No stop conditions triggered:** Zero unexpected `2xx` responses on protected RPCs/Edge Functions, zero non-zero private table counts, and zero HTTP `429` responses.
2. **T40 `product_images.public_url` variance (`95/115`):** All `115` rows reference `storage_bucket = 'product-images'` with zero orphan `product_id` references, and `95` have `public_url` starting with `https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/`. The remaining `20` rows use another URL format (or null/relative/legacy path) — worth checking read-only in a future audit without modifying live rows.
3. **T41 `200 */0` vs `401` split:** `16` private tables (+ `store_settings?is_public=eq.false`) allow anonymous `HEAD` returning `*/0` rather than `401`. Confirm live `pg_policies` during the required schema drift check before Gate B / C1 / C2.
4. **Inconclusive / Deferred checks:** Browser DOM parity for T40 Part 1, `product_age_groups` / `product_included_items` metadata checks, `order-notifications POST`, `review-notify POST`, all T40 Part 2 writes, T42, and T43.
5. **Pre-existing unresolved findings (unchanged):**
   - `supabase/functions/review-notify/index.ts:95` (`parent_name` vs `name` column mismatch).
   - `js/admin/core.js:391-392` (`onAuthChange` callback signature mismatch).
   - `js/admin/media.js:323` (benign TS hint `out.error`).

---

## 5. Safety Confirmations

- **Database writes:** `0` inserts, `0` updates, `0` deletes executed.
- **Storage mutations:** `0` uploads, `0` replacements, `0` deletes executed.
- **Notifications / external dispatches:** `0` emails, `0` Telegram messages, `0` side-effect Edge Function invocations.
- **Secrets & PII:** Zero API keys, `Authorization` headers, tokens, cookies, customer PII, or private table response bodies logged or stored.
- **Repository scope:** No application code, SQL migrations, `.gitignore`, approved Phase 3 plan/matrix/audit docs, or T19–T39 test files were modified. No commits, pushes, merges, or deployments performed.
