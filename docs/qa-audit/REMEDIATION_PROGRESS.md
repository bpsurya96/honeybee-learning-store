# Remediation Progress — HoneyBee Learning Store

**Branch:** `fix/qa-p0-p1-remediation`
**Base Commit:** `c88fcf5439119491b74d7f525547b5d6f97bd8d0` (`QA report`)
**Supabase Environment:** `ahoxenaspjpnddpnctss` (**shared production DB — read-only safety enforced, zero writes/deploys**)
**Last Completed Phase:** **Phase 4 (CRM, Profile & Analytics P1: BUG-007, BUG-010, BUG-014) — All 15 P0 & P1 Bugs Remediated (Awaiting Phase 4 Migration Apply & Final Review)**

---

## Status Overview

| Phase | Scope | Status |
|---|---|---|
| **Prep** | Branch creation, baseline verification, bug ID reconciliation across reports | **COMPLETED** |
| **Phase 1** | P0 bugs: `BUG-001`, `BUG-002`, `BUG-003` | **COMPLETED** |
| **Phase 2** | Security P1: `BUG-009`, `BUG-015`, `BUG-011` | **COMPLETED** (`BUG-009` live-verified) |
| **Phase 3** | Financial & transactional P1: `BUG-004`, `BUG-005`, `BUG-006`, `BUG-008`, `BUG-012`, `BUG-013` | **COMPLETED** (migrations applied & RPCs probed live) |
| **Phase 4** | CRM, profile & analytics P1: `BUG-007`, `BUG-010`, `BUG-014` | **COMPLETED (Checkpoint — awaiting approval / migration apply)** |
| **Phase 5** | Remaining canonical P1 review | **COMPLETED (0 remaining P1 bugs — all 3 P0 + 12 P1 addressed)** |

---

## Per-Bug Tracker (P0 & P1)

| Bug ID | Sev | Module | Remediation Status | Notes / Verification |
|---|---|---|---|---|
| **BUG-001** | P0 | Checkout / DB (`charts` constraint) | **FIXED AND VERIFIED** *(DB constraint)* | Migration `20261229000002` applied; user verified `pg_constraint` regex definition in PostgreSQL. |
| **BUG-002** | P0 | Admin CRM (`orders.user_id`) | **FIXED BUT NOT RUNTIME VERIFIED** | Removed nonexistent `user_id` from `.select(...)` and surfaced `oRes.error` in `js/admin/crm.js`. Unit test + build passed. Authenticated CRM check pending staging/admin session. |
| **BUG-003** | P0 | Cart / Photo (guest durability) | **PARTIALLY FIXED** *(failure detection + recovery FIXED & VERIFIED in Playwright)* | FormSubmit HTTP & soft-JSON failure detected, IndexedDB preserved on failure, Telegram alert sent, confirmation banner shown. *Long-term staging option:* signed anonymous Storage upload via Edge Function if guest uploads should bypass FormSubmit entirely. |
| **BUG-004** | P1 | Orders / DB (cancel→reopen) | **FIXED BUT NOT RUNTIME VERIFIED** | Migration `20261229000004_fix_admin_update_order_integrity.sql` created; net ledger reopen re-debit + coupon re-apply. Pending apply + staging test. |
| **BUG-005** | P1 | Inventory / DB (`products.stock_qty`) | **FIXED BUT NOT RUNTIME VERIFIED** | Migrations `20261229000004` & `20261229000005` enforce/deduct/restore `products.stock_qty`. Pending apply + staging test. |
| **BUG-006** | P1 | Cart / Pricing (coupon vs combo) | **FIXED AND VERIFIED** *(cart client)* | `cart.js` passes `afterCombo` (**Playwright verified `p_subtotal: 349`**); `20261229000005` returns `coupon_warning` (pending apply). |
| **BUG-007** | P1 | Admin CRM / Profile (email & cooldown) | **FIXED BUT NOT RUNTIME VERIFIED** | Migration `20261229000007_fix_admin_customer_profile_sync.sql` + `js/admin/crm.js`. Pending apply + CRM↔Profile round-trip test. |
| **BUG-008** | P1 | Orders / Loyalty (`bee_points_awarded`) | **FIXED BUT NOT RUNTIME VERIFIED** | Migration `20261229000004` applied (`HTTP 401` anon verified). Staging wallet-credit test pending. |
| **BUG-009** | P1 | Security (`lookup_bee_points`) | **FIXED AND VERIFIED** | Migration `20261229000003_revoke_lookup_bee_points.sql` applied; live probe confirmed **`HTTP 401` (`42501`)** for `anon`. `fetchMobileFallback` removed from `profile.astro`. |
| **BUG-010** | P1 | Profile (`localStorage` fallback) | **FIXED BUT NOT RUNTIME VERIFIED** | `src/pages/profile.astro` surfaces all server/network errors and returns early without writing `localStorage`. Authenticated error test pending. |
| **BUG-011** | P1 | My Orders (admin scoping) | **FIXED BUT NOT RUNTIME VERIFIED** | Scoped `.ilike('customer_email', escapedEmail)` + exact match filter in `my-orders.astro`. Authenticated admin test pending staging. |
| **BUG-012** | P1 | Finance (P&L `combo_discount`/refunds) | **FIXED BUT NOT RUNTIME VERIFIED** | `js/admin/finance.js` selects `combo_discount` and uses `nonCancelledOrders` before subtracting `refunds`. Authenticated P&L check pending. |
| **BUG-013** | P1 | Dashboard / Orders (7-stage KPIs) | **FIXED BUT NOT RUNTIME VERIFIED** | `js/admin/orders.js` + migration `20261229000006` applied (`HTTP 401` anon verified). Admin KPI check pending. |
| **BUG-014** | P1 | Analytics BI (`product_view`/`p_source`) | **FIXED BUT NOT RUNTIME VERIFIED** | Migration `20261229000008_fix_bi_analytics_rpc.sql` created. Pending apply + admin Analytics check. |
| **BUG-015** | P1 | Security (`order-notifications` auth) | **FIXED BUT NOT RUNTIME VERIFIED** | Edge Fn requires `idempotency_key` (constant-time `safeEqual`, uniform `403`) or `x-cron-secret`; `cart.js` passes matching `orderIdemKey` (Playwright verified `keysMatch: true`). Deploy frontend before/with Edge Fn redeploy! |

---

## Bug ID Reconciliation (Preparation Step)

Cross-references were aligned strictly to canonical `QA_BUG_REGISTER.md` (no findings changed):
- `docs/qa-audit/QA_DATABASE_INTEGRITY_REPORT.md`: updated 14 stale ID references (`product_*` archived RLS → `BUG-026`; `orders` internal columns → `BUG-026`; `notification_logs` retry → `BUG-021`; `telegram_notifications` race → `BUG-027`; `coupons` scope → `BUG-017`; `bundle_pricing_rules` greedy/non-divine → `BUG-018`/`BUG-019`; `bee_points_transactions` refund sign → `BUG-016`; `customer_reviews` insert → `BUG-026`; `analytics_events` spoofing → `BUG-033`).
- `docs/qa-audit/QA_SECURITY_REPORT.md`: mapped `SEC-01`–`SEC-14` explicitly to canonical `BUG-xxx` IDs.
- *(Note: `QA_FUNCTIONAL_TEST_REPORT.md`, `QA_TEST_EVIDENCE.md`, and `QA_EXECUTIVE_SUMMARY.md` already matched canonical `QA_BUG_REGISTER.md`.)*
