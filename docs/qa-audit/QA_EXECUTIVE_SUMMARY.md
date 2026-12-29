# HoneyBee Learning Store — Executive QA Audit Summary

**Repository:** `bpsurya96/honeybee-learning-store` (`main` @ `8bc6fc1fae07971e3e61644a6f3f9c8107b5efa5`)
**Supabase Project:** `ahoxenaspjpnddpnctss` (single shared/production PostgreSQL 17 instance — **zero writes performed**)
**Overall Health:** **🟡 YELLOW (Needs Targeted Fixes Before Heavy Traffic / Ops Scaling)** — The storefront UI, dynamic catalog, IndexedDB photo persistence, server-side pricing, responsive layouts, and core RLS architecture are **strong**, but **3 P0 bugs** and **12 P1 bugs** directly affect Charts checkout, Admin CRM, guest child photos, financial accuracy, and a public phone→PII RPC.

---

## 1. Executive Test Metrics

| Metric | Result |
|---|---|
| Total test cases | **63** |
| Passed | **24** |
| Failed | **26** |
| Partial | **8** |
| Blocked | **4** |
| Not tested | **1** |
| Critical bugs (P0) | **3** |
| High-priority bugs (P1) | **12** |
| Medium-priority bugs (P2) | **14** |
| Low-priority bugs (P3) | **7** |
| Cosmetic / drift (P4) | **2** |

*Unit suite (`npm test`): **41/41 PASS** · `astro check`: **0 errors, 0 warnings** · `astro build`: **53 pages PASS** · Playwright responsive matrix (320–1440px): **0 overflows**.*

---

## 2. Key Module Status Snapshot

| Module | Functionality | Result | Database Verified | Evidence |
|---|---|---|---|---|
| Catalog | Unified 72-product catalog & search | PASS | Yes (live read) | 72 rows loaded; `"dino"` → 1 |
| Product | Photo upload (JPG/PNG/WebP, MIME/size) | PASS | Yes (IDB) | `QA_TEST_EVIDENCE.md §3.2` |
| Cart | Photo persistence across nav/reload/qty/remove | PASS | Yes (IDB) | `QA_TEST_EVIDENCE.md §3.2` |
| Cart | Guest photo durable checkout storage | FAIL | Yes (intercept) | FormSubmit-only, wiped on fail (BUG-003) |
| Cart | Server-authoritative pricing anti-tampering | PASS | Yes (intercept) | `unit_price: 1` ignored in RPC payload |
| Cart / Pricing | Coupon subtotal vs Divine combo | FAIL | Yes (intercept) | Sent `375` instead of `349` (BUG-006) |
| Checkout | `charts` category order creation | FAIL | Yes (SQL + live) | 18 live charts rejected by CHECK (BUG-001) |
| Pricing | Divine Stories combo discount optimization | FAIL | Yes (live RPC) | Greedy overcharges ₹7–₹12 (BUG-018) |
| Profile | Mobile save error handling | FAIL | Static | Fake success via `localStorage` (BUG-010) |
| Security | `lookup_bee_points` phone enumeration | FAIL | Yes (live RPC) | `HTTP 200 []` for anon (BUG-009) |
| Admin CRM | Orders, CLV, AOV & Contacts | FAIL | Static + SQL | Nonexistent `orders.user_id` (BUG-002) |
| Admin CRM | Email editing & cooldown sync | FAIL | Static + SQL | 3 stacked bugs (BUG-007) |
| Admin Orders | `bee_points_awarded` wallet & reopen | FAIL | Static + SQL | Disconnect + free reuse (BUG-004, BUG-008) |
| Admin Finance | P&L totals (`combo_discount` & refunds) | FAIL | Static | Overstates & double-counts (BUG-012) |
| Admin Analytics | BI `'product_view'` & source filter | FAIL | Static + SQL | Dropped events (BUG-014) |
| Admin Gate | 14/14 routes signed-out wall & no trackers | PASS | Runtime | `HBLTracker=false`, 0 rows |

---

## 3. What Works Well
- All 38 active tables have RLS enabled; zero `USING (true)` policies; all `SECURITY DEFINER` RPCs set `search_path`.
- All 41 automated tests, `astro check` (0 errors), and `astro build` (53 pages) pass cleanly.
- Playwright verified 20/20 storefront routes load with 0 `pageErrors`, 0 broken eager images, 0 horizontal overflows across 320px–1440px, and solid IndexedDB child photo persistence (JPG/PNG/WebP, multi-item isolation, qty change, targeted cleanup).
- Checkout strictly omits browser prices — server-side pricing is enforced by `create_store_order`.

---

## 4. Prioritized Bug-Fixing Roadmap

1. **Wave 1 — Immediate P0 / Security Hotfixes (Day 1)**
   - **BUG-001:** Fix `order_items_item_kind_check` so all 18 live `charts` products can be checked out.
   - **BUG-002:** Fix `js/admin/crm.js` (`orders.user_id` query + surface errors) so CRM orders/CLV/contacts work immediately.
   - **BUG-009 & BUG-015:** Revoke `anon` access to `lookup_bee_points` and add auth/secret validation to `order-notifications`.
   - **BUG-003:** Prevent guest child photo loss (require sign-in for photos or add secure upload token; never clear IDB on failed upload/email).
   - **BUG-011:** Scope `/my-orders.html` query by `customer_email` so admin accounts only see their own orders.
2. **Wave 2 — Financial, Order & Inventory Integrity (Days 2–3)**
   - **BUG-004 & BUG-008:** Fix cancelled→reopen points/coupon re-reversal and sync `bee_points_awarded` to `bee_points_customers`.
   - **BUG-005:** Check/deduct/restore `products.stock_qty` on variationless items.
   - **BUG-012 & BUG-013:** Fix Finance P&L (`combo_discount` + `refunded` double-count) and Dashboard/Orders 7-stage status filters.
   - **BUG-006, BUG-017, BUG-018:** Pass post-combo subtotal to `validate_coupon`, enforce coupon category/product scope, and replace greedy combo math with DP.
   - **BUG-016:** Fix `record_bee_points_transaction` `'refund'` sign conflict.
3. **Wave 3 — CRM, Profile, Analytics & Admin Ops (Days 4–5)**
   - **BUG-007, BUG-010, BUG-022:** Fix CRM email editing (explicitly separate Google auth email vs contact email), stop auto-resetting 30-day cooldown, remove fake-success `localStorage` fallback on `/profile.html`, fix CRM follow-up UTC→IST shift.
   - **BUG-014, BUG-019, BUG-020, BUG-021, BUG-023, BUG-024:** Fix BI `'product_view'` & `p_source`, add `charts` to Admin Inventory/Media/Marketing, support bulk variation pricing, fix `email_status_update` retry, track `_thumb.webp` & `order_items` references, preserve 5 Telegram routing keys.
4. **Wave 4 — Hardening, UX & Staging Verification (Week 2)**
   - Address P2/P3 security & UX items (`BUG-025`–`BUG-036`), retire `/product.html` (`BUG-037`), promote `supabase/sql/` scripts into versioned migrations (`BUG-038`), and spin up a staging Supabase branch to execute the 4 `BLOCKED` live write/auth test suites end-to-end.

---

## 5. Full Report Suite

- [QA_ARCHITECTURE.md](QA_ARCHITECTURE.md)
- [QA_FUNCTIONAL_TEST_REPORT.md](QA_FUNCTIONAL_TEST_REPORT.md)
- [QA_DATABASE_INTEGRITY_REPORT.md](QA_DATABASE_INTEGRITY_REPORT.md)
- [QA_SECURITY_REPORT.md](QA_SECURITY_REPORT.md)
- [QA_BUG_REGISTER.md](QA_BUG_REGISTER.md)
- [QA_TEST_EVIDENCE.md](QA_TEST_EVIDENCE.md)
- [QA_ENVIRONMENT_AND_LIMITATIONS.md](QA_ENVIRONMENT_AND_LIMITATIONS.md)
