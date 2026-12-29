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
