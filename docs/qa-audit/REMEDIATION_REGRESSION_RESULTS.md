# Remediation Regression Results — HoneyBee Learning Store

**Branch:** `fix/qa-p0-p1-remediation`
**Base Commit:** `c88fcf5439119491b74d7f525547b5d6f97bd8d0`
**Phase:** Phase 1 (`BUG-001`, `BUG-002`, `BUG-003`)

---

## 1. Automated Suite, Validation & Build

| Check | Baseline (Pre-Phase 1) | Post-Phase 1 | Result |
|---|---|---|---|
| `npm test` (`node --test tests/*.test.mjs`) | 41 / 41 passed (115.3 ms) | **44 / 44 passed** (94.0 ms) | **PASS** |
| `npm run check` (`astro check`) | 0 errors, 0 warnings, 13 hints (92 files) | **0 errors, 0 warnings, 13 hints (93 files)** | **PASS** |
| `npm run build` (`astro build && node scripts/copy-assets.mjs`) | 53 pages built | **53 pages built** (3.32 s) | **PASS** |

New regression tests added in `tests/qa-phase1-remediation.test.mjs`:
1. `BUG-001: migration relaxes order_items_item_kind_check to accept charts and dynamic category slugs` — **PASS**
2. `BUG-002: Admin CRM orders query omits nonexistent orders.user_id and surfaces errors` — **PASS**
3. `BUG-003: Cart checks FormSubmit result, preserves IndexedDB photos on failure, and warns on confirmation page` — **PASS**

---

## 2. Playwright Runtime Verification (BUG-003 — Zero Prod Writes)

Executed against freshly built `dist/` in headless Chromium (`chromium-1248`) with `POST /rpc/create_store_order`, `formsubmit.co`, and `telegram-notify` intercepted locally:

| Scenario | FormSubmit Mock | `photo_delivery_status` | Warning Alert Shown | IndexedDB Photo Count After Order | Telegram Alert Fired | Cart Count After | `pageErrors` | Result |
|---|---|---|---|---|---|---|---|---|
| Hard HTTP failure | `HTTP 500` | `"failed"` | **Yes** (`role="alert"`) | **`1` (preserved)** | **`1`** | `0` | `0` | **PASS** |
| Soft JSON failure | `HTTP 200 {"success":"false"}` | `"failed"` | **Yes** (`role="alert"`) | **`1` (preserved)** | **`1`** | `0` | `0` | **PASS** |
| Successful delivery | `HTTP 200 {"success":"true"}` | `"emailed"` | **No** | **`0` (cleaned)** | `0` | `0` | `0` | **PASS** |

---

## 3. Tests Still Blocked by Environment (Staging / Credentials Needed)

| Bug ID | Blocked Test | Reason |
|---|---|---|
| **BUG-001** | Apply `20261229000002_fix_order_items_item_kind_charts.sql` and submit real `create_store_order` for a `charts` product | No local/staging PostgreSQL instance; production writes prohibited. |
| **BUG-002** | Load `/admin/crm` authenticated as admin and confirm orders, CLV, segments, and Order Contacts populate from live DB | Requires authorized admin Google session. |
| **BUG-003** | End-to-end signed-in upload to `child-photos` Storage (`photo_delivery_status: "stored"`) and live FormSubmit attachment receipt check | Requires signed-in QA Google account + staging inbox/Telegram sandbox. |

---

## 4. Git Diff Summary (Phase 1)

```
 M docs/qa-audit/QA_BUG_REGISTER.md
 M docs/qa-audit/QA_DATABASE_INTEGRITY_REPORT.md
 M docs/qa-audit/QA_SECURITY_REPORT.md
 M js/admin/crm.js                                (+4 / -1)
 M js/cart.js                                     (+51 / -7)
 M src/pages/order-confirmation.astro             (+14 / -1)
?? docs/qa-audit/REMEDIATION_CHANGELOG.md
?? docs/qa-audit/REMEDIATION_PROGRESS.md
?? docs/qa-audit/REMEDIATION_REGRESSION_RESULTS.md
?? supabase/migrations/20261229000002_fix_order_items_item_kind_charts.sql
?? tests/qa-phase1-remediation.test.mjs
```

---

## 5. Phase 2 — Security-Critical P1 Verification (`BUG-009`, `BUG-015`, `BUG-011`)

| Check | Post-Phase 2 Result |
|---|---|
| `npm test` (`node --test tests/*.test.mjs`) | **47 / 47 passed** (97.1 ms — includes 3 new tests in `tests/qa-phase2-security.test.mjs`) |
| `npm run check` (`astro check`) | **0 errors, 0 warnings, 13 hints** (94 files) |
| `npm run build` (`astro build && node scripts/copy-assets.mjs`) | **53 pages built** (3.92 s) |

### Playwright Runtime Verification (BUG-015 Client Handshake — Zero Prod Writes)
- `POST /rpc/create_store_order` `p_idempotency_key`: `cart-0f0fd3a6-f6d8-465b-b472-2d32b969b3bc`
- `POST /functions/v1/order-notifications` body: `{ "order_number": "HB-QA-IDEM-0001", "idempotency_key": "cart-0f0fd3a6-f6d8-465b-b472-2d32b969b3bc" }`
- `keysMatch`: **`true`** · `pageErrors`: **`[]`** (also smoke-checked `/profile.html` and `/my-orders.html` signed out with 0 errors).

### Remaining Blocked Tests (Phase 2)
- **BUG-009:** Apply `20261229000003_revoke_lookup_bee_points.sql` and verify live `POST /rpc/lookup_bee_points` returns `HTTP 401`.
- **BUG-015:** Redeploy `order-notifications` (after/with frontend deploy) and test `401` (missing key), uniform `403` (bad key / nonexistent order), and `200` (matching key).
- **BUG-011:** Visit `/my-orders.html` signed in as an admin Google account and verify only that account's own orders appear.

### Live Read-Only Post-Migration Check (2026-12-29)
- `POST /rest/v1/rpc/lookup_bee_points {"p_mobile":"0000000000"}` (anon): **`HTTP 401` (`42501: permission denied for function lookup_bee_points`)** — upgraded **BUG-009** to **FIXED AND VERIFIED**.
- `POST /rest/v1/rpc/get_my_bee_points {}` (anon): **`HTTP 401` (`42501`)** (unchanged, safe).
- `POST /rest/v1/rpc/validate_coupon` (anon): **`HTTP 200`** (`valid: false`, unchanged).
- `POST /rest/v1/rpc/get_approved_reviews` (anon): **`HTTP 200`** (`[]`, unchanged).
- **BUG-001 (`order_items_item_kind_check`):** Cannot be inspected by `anon` via PostgREST (`pg_constraint` not exposed); run read-only SQL check in Supabase SQL Editor to confirm definition before Phase 3.

---

## 6. Phase 3 — Financial & Transactional P1 Verification (`BUG-004`, `BUG-005`, `BUG-006`, `BUG-008`, `BUG-012`, `BUG-013`)

| Check | Post-Phase 3 Result |
|---|---|
| `npm test` (`node --test tests/*.test.mjs`) | **52 / 52 passed** (148.7 ms — includes 5 new tests in `tests/qa-phase3-financial.test.mjs`) |
| `npm run check` (`astro check`) | **0 errors, 0 warnings, 13 hints** (95 files) |
| `npm run build` (`astro build && node scripts/copy-assets.mjs`) | **53 pages built** (3.61 s) |

### Playwright Runtime Verification (BUG-006 — Zero Prod Writes)
- Cart: 5 Standard Divine Stories (`5 × ₹75 = ₹375`, combo `₹349`).
- Intercepted `POST /rpc/validate_coupon`: `{ "p_code": "WELCOME10", "p_subtotal": 349 }` (`fixedMatchesAfterCombo: true`, previously sent `375`).
- Smoke-checked `/admin/finance` and `/admin/orders` (`pageErrors: []`).

### Remaining Blocked Tests (Phase 3)
- Apply migrations `20261229000004`, `20261229000005`, `20261229000006` on staging/prod, then verify:
  - **BUG-004:** Cancel → reopen → cancel cycle re-debits/restores points and coupon usage accurately.
  - **BUG-005:** Checkout on a variationless product with `stock_qty = 0` rejects; `stock_qty = 2` decrements & restores on cancel.
  - **BUG-008:** Admin updating `bee_points_awarded` credits `bee_points_customers` and inserts `'earn'`/`'reversal'` ledger rows.
  - **BUG-012 / BUG-013:** Authenticated `/admin/finance`, `/admin/orders`, and `/admin` KPIs match SQL totals with combo & refunded orders.

---

## 7. Phase 3 Live Post-Migration Probe & Phase 4 Verification

### Phase 3 Live Read-Only RPC Probe (2026-12-29)
- `POST /rpc/admin_update_order`: **`HTTP 401` (`42501`)** — OK (locked to admins).
- `POST /rpc/get_v2_dashboard_summary`: **`HTTP 401` (`42501`)** — OK (locked to admins).
- `POST /rpc/get_daily_business_metrics`: **`HTTP 401` (`42501`)** — OK (locked to admins).
- `POST /rpc/create_store_order` (empty cart dry-run): **`HTTP 400` (`P0001: Your cart is empty.`)** — OK (RPC compiles & rejects cleanly before any write).

### Phase 4 Automated Suite & Build (`BUG-007`, `BUG-010`, `BUG-014`)
| Check | Post-Phase 4 Result |
|---|---|
| `npm test` (`node --test tests/*.test.mjs`) | **55 / 55 passed** (146.2 ms — includes 3 new tests in `tests/qa-phase4-crm-profile-analytics.test.mjs`) |
| `npm run check` (`astro check`) | **0 errors, 0 warnings, 13 hints** (96 files) |
| `npm run build` (`astro build && node scripts/copy-assets.mjs`) | **53 pages built** (2.96 s) |

### Phase 5 Audit Check
All **3 P0** (`BUG-001`–`BUG-003`) and **12 P1** (`BUG-004`–`BUG-015`) entries in canonical `QA_BUG_REGISTER.md` have now been remediated. Remaining P2–P4 bugs (`BUG-016`–`BUG-038`) are cataloged and untouched per plan.

### Production Deployment Prerequisites
1. Apply Phase 4 SQL migrations: `20261229000007_fix_admin_customer_profile_sync.sql` and `20261229000008_fix_bi_analytics_rpc.sql`.
2. Deploy updated Astro frontend (`fix/qa-p0-p1-remediation` build) **before or alongside** redeploying `supabase/functions/order-notifications` (`BUG-015`).
3. Run staging/authenticated smoke verification across all items listed in `REMEDIATION_PROGRESS.md`.

---

## 8. P2 Wave A Verification (`BUG-016`–`BUG-022`)
- `npm test`: **61 / 61 passed** (138.7 ms — includes 6 new tests in `tests/qa-p2-wave-a.test.mjs`, including real DP verification: `15 Std=₹1,028`, `16 Std=₹1,098`, `18 Std=₹1,228`, `15 Cust=₹1,255`).
- `npm run check`: **0 errors, 0 warnings, 13 hints** (97 files).
- `npm run build`: **53 pages built** (3.13 s).
- **SQL migrations to apply:** `20261229000009_fix_p2_points_coupons_combos.sql`, `20261229000010_fix_coupon_scope_create_store_order.sql`.

---

## 9. P2 Wave B Verification (`BUG-023`–`BUG-029`)
- `npm test`: **67 / 67 passed** (129.9 ms — includes 6 new tests in `tests/qa-p2-wave-b.test.mjs`).
- `npm run check`: **0 errors, 0 warnings, 13 hints** (98 files).
- `npm run build`: **53 pages built** (3.22 s).
- **Additional bugs caught & fixed during verification:**
  1. `20261229000011_fix_p2_wave_b_security_and_cleanup.sql`: Corrected 5 `DROP POLICY IF EXISTS` names to match existing migrations (`Public insert pending review`, `Public read active product_age_groups`, `Public read active product_variations`, `Public read active product_images`, `Public read active product_included_items`) so old permissive policies are replaced cleanly instead of staying OR'd alongside new ones.
  2. `supabase/functions/_shared/telegram.ts`: Fixed `sendAndLogTelegram()` reclaim path so failed/stale `'sending'` rows are reclaimed via conditional `.update().eq('id', ...).eq('status', ...).eq('updated_at', ...)` instead of `upsert(..., { ignoreDuplicates: true })` (which would have silently returned `"duplicate"`).
- **SQL migrations pending apply (P2 total):**
  - `20261229000009_fix_p2_points_coupons_combos.sql`
  - `20261229000010_fix_coupon_scope_create_store_order.sql`
  - `20261229000011_fix_p2_wave_b_security_and_cleanup.sql`
- **Edge Functions pending redeploy:** `order-notifications` (`BUG-015`, `BUG-021`, shared `_shared/telegram.ts`), `telegram-notify` (`BUG-027`, shared `_shared/telegram.ts`). *(Deploy frontend `js/cart.js` before/alongside `order-notifications`.)*
- **Remaining partial items (honestly tracked):**
  - `BUG-003`: Guest photos still use FormSubmit rather than anonymous signed Storage uploads.
  - `BUG-026`: Owning-customer `orders` SELECT RLS still exposes `admin_notes`/`production_notes` columns (needs column split or safe RPC/view).
  - `BUG-027`: Wildcard CORS (`*`) tracked under `BUG-035`.

---

## 10. Live Read-Only P2 Post-Migration Probe & P3/P4 Verification

### P2 Live Read-Only Probe (2026-12-29)
- `POST /rpc/record_bee_points_transaction`: **`HTTP 401` (`42501`)** — locked to admins (`BUG-016`).
- `POST /rpc/validate_coupon` (nonexistent probe): **`HTTP 200`** (`valid: false`) (`BUG-017`).
- `POST /rpc/compute_bundle_discount`: **LIVE-VERIFIED EXACT DP (`BUG-018` upgraded to FIXED AND VERIFIED):**
  - `15 Std`: `1125 - 97 = ₹1,028` (`1× 5 Books Standard Combo + 1× 10 Books Standard Combo`)
  - `16 Std`: `1200 - 102 = ₹1,098` (`2× 8 Books Standard Combo`)
  - `18 Std`: `1350 - 122 = ₹1,228` (`1× 8 Books Standard Combo + 1× 10 Books Standard Combo`)
  - `15 Cust`: `1350 - 95 = ₹1,255` (`1× 5 Books Customized Combo + 1× 10 Books Customized Combo`)
- `POST /rpc/create_store_order` (empty cart dry-run): **`HTTP 400` (`P0001: Your cart is empty.`)** (`BUG-005` / `BUG-017`).
- `POST /rpc/is_storage_path_referenced`: **`HTTP 401` (`42501`)** — locked to admins (`BUG-023`).
- `GET /product_age_groups`, `/product_variations`, `/product_images`, `/product_included_items` (`select=id&limit=1`): all **`HTTP 200`** (`BUG-026`).
- `POST /rpc/get_v2_admin_overview`: **`HTTP 404` (`PGRST202`)** — dropped cleanly (`BUG-029` upgraded to **FIXED AND VERIFIED**).
- `GET /customer_profiles?select=auth_user_id&limit=1` (anon): **`HTTP 200 []`** (fixed from `401 permission denied for function is_hbl_admin`).

### P3 & P4 Automated Suite, Check & Build (`BUG-030`–`BUG-038`)
- `npm test`: **74 / 74 passed** (147.8 ms — includes 7 new tests in `tests/qa-p3-p4.test.mjs`).
- `npm run check`: **0 errors, 0 warnings, 13 hints** (99 files).
- `npm run build`: **53 pages built** (2.31 s).
- **SQL migration applied & probed live (2026-12-29):** `supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql` (`BUG-033`, `BUG-034`, `BUG-035`, `BUG-038`):
  - `POST /rpc/record_analytics_event` (`anon`, `login`): **`HTTP 401` (`42501: Authentication required for login event`)** ✅
  - `POST /rpc/record_analytics_event` (`anon`, `profile_updated`): **`HTTP 401` (`42501: Authentication required for profile_updated event`)** ✅
  - `POST /rpc/admin_record_material_movement` (`anon`): **`HTTP 401` (`42501: permission denied`)** ✅
  - `GET /store_settings?key=eq.loyalty_rules`: **`"redemption_channel": "Cart Checkout"`** (`HTTP 200`) ✅
  - `GET /product_categories`: **`theme_books: 10`, `activity: 11`** (`HTTP 200`) ✅
  - `set_updated_at()` `proconfig`: not exposed to `anon` via PostgREST (optional SQL Editor check).
- **Edge Functions deployed & live (2026-12-29):**
  - `telegram-notify`: **`ACTIVE` v7** (`2026-12-29 06:02:01 UTC`) (`BUG-027`, `BUG-035`, `_shared/telegram.ts`).
  - `daily-summary`: **`ACTIVE` v5** (`2026-12-29 06:02:05 UTC`) (`_shared/telegram.ts`).
  - `order-notifications`: **`ACTIVE` v10** (`2026-12-29 06:04:08 UTC`) (`BUG-015`, `BUG-021`, `_shared/telegram.ts`).
  - **Live probe (`order-notifications`):** missing key → **`HTTP 401`** (`Unauthorized: valid idempotency_key required.`); bad key → **`HTTP 403`** (`Order verification failed`). **`BUG-015` upgraded to FIXED AND VERIFIED** *(deploy updated frontend immediately so live checkouts send `idempotency_key`!)*.
