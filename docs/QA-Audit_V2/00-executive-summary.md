# 00 — Executive Summary (HoneyBee Learning Store — QA-Audit V2)

## 1. Audit Overview

- **Repository Audited:** `https://github.com/bpsurya96/honeybee-learning-store` (local commit `4002827`, `2027-01-01 04:42:55 +0000`)
- **Audit Date:** 2027-01-01
- **Audit Directory:** `docs/QA-Audit_V2/` (separate V2 suite; `docs/qa-audit/` V1 preserved untouched)
- **Environment:** WSL Ubuntu 24.04 · Node `v20.20.2` · Astro `5.7.x` · Headless Chromium (`chromium-1260`) serving built `dist/` locally (Supabase, GA4, and Meta Pixel blocked during browser sweeps to guarantee zero live DB/analytics side effects).
- **Scope:** Full static + runtime audit of storefront Astro pages (`20` + legacy redirect), `7` components, `20` customer JS modules, `14` admin portal modules (`16` JS files), `11` CSS files, `7` JSON data files, `41` Supabase SQL migrations, `8` standalone SQL scripts, `4` Edge Function files, `6` scripts, and `23` Node test files.
- **Restrictions Honored:** Strictly audit-only. No bugs fixed, no business logic/DB/data modified, no comparison against `https://honeybeelearning.co.in/`, no credentials/PII accessed or exposed, no real orders/payments/emails/Telegram alerts triggered, no commits pushed or deployed.

---

## 2. Application Coverage

| Module | Implementation Status | Audit Coverage | Matrix Status |
|---|---|---|---|
| A. Homepage & Navigation | Implemented (no `404.astro`) | Static + live `320–1440px` | `3 PASS / 8 FAIL` |
| B. Customer Auth (Google OAuth) | Implemented (no password auth) | Static + live gate (live OAuth blocked) | `1 PASS / 4 FAIL / 1 BLOCKED / 1 N/A` |
| C. Customer Profile & Bee Points | Implemented | Static RPC (live auth blocked) | `1 PASS / 0 FAIL / 2 BLOCKED` |
| D. Product Catalogue & Details | Implemented (`3` overlapping PDPs) | Static + disk check + live sweep | `1 PASS / 9 FAIL / 1 BLOCKED` |
| E. Product Customization | Implemented | Static + live cart integration | `0 PASS / 6 FAIL / 1 BLOCKED` |
| F. Shopping Cart | Implemented | Static + live Chromium repro | `1 PASS / 6 FAIL / 1 N/A` |
| G. Checkout & Order Placement | Implemented (manual payment) | Static + SQL math repro (live order blocked) | `0 PASS / 8 FAIL / 1 BLOCKED / 1 N/A` |
| H. Customer Orders (`/my-orders`) | Implemented | Static + RLS (live auth blocked) | `1 PASS / 1 FAIL / 1 BLOCKED` |
| I. Admin Auth & Dashboard | Implemented | Static + live gate & CSS (`z-index`, mobile) | `2 PASS / 3 FAIL / 1 BLOCKED` |
| J. Admin Inventory, Orders & Prod | Implemented | Static + RPC audit (live mutations blocked) | `1 PASS / 6 FAIL / 1 BLOCKED` |
| K. Return Gifts | Implemented (no search/sort) | Deep static + live offline filter | `2 PASS / 3 FAIL` |
| L. CRM | Implemented | Static + SQL audit (live auth blocked) | `0 PASS / 2 FAIL / 1 BLOCKED` |
| M. Analytics & Finance | Implemented | Static + SQL audit (live auth blocked) | `1 PASS / 4 FAIL / 1 BLOCKED` |
| N. Notifications & Integrations | Implemented | Static + Edge audit (live send blocked) | `0 PASS / 4 FAIL / 1 BLOCKED` |
| Responsive / Security / Perf / Auto | Cross-cutting | 108 viewport checks, full scans, `npm test` | `5 PASS / 7 FAIL / 1 NOT TESTED` |

---

## 3. Bug Summary (`02-complete-bug-report.md`)

| Severity | Number of bugs |
|---|---:|
| Critical | **2** |
| High | **16** |
| Medium | **31** |
| Low | **11** |
| **Total (Confirmed)** | **60** |

*(Additionally, **3 Suspected items** — `S-01` to `S-03` — are documented separately and excluded from the confirmed count.)*

### Top Critical & High Findings
- **BUG-001 (Critical):** `compute_bundle_discount()` clamps `v_qty` to `500` while dividing full `p_regular_subtotal`, yielding **`₹41,050` off 1,000 books (54.7% off)** and **`₹116,050` off 2,000 books (77.4% off)**.
- **BUG-002 (Critical):** Admin `.hba-modal-backdrop` (`z-index: 60`) renders **behind** `.hba-drawer` (`z-index: 65`), blocking order cancel, refund, status email, admin removal, and bulk price update.
- **BUG-003 (High):** Divine Stories variation bypass lets Customized editions sell at `₹75` instead of `₹90` without decrementing variation stock.
- **BUG-004 (High):** Scoped coupons apply minimum spend and discount against the **entire cart subtotal** when any 1 item matches.
- **BUG-005 (High):** Missing `email_verified` check across SQL admin/customer RLS/RPCs and all Edge Functions.
- **BUG-006 (High):** `telegram-notify` accepts unauthenticated `registration`/`profile_updated`/`order_failed` spam.
- **BUG-007 (High):** `cleanMobile()` silently drops the last digit on `0XXXXXXXXXX` and mangles `0091XXXXXXXXXX`.
- **BUG-008 (High):** `sendFormSubmitWithPhotos()` drops `billing_address`, `combo_discount`/`combo_summary`, and all `customization_details`.
- **BUG-009 (High):** Customized Divine Stories permit adding 31–50 line items; server rejects `>30`.
- **BUG-010–018 (High):** Dead `/products.html` filters offline (`BUG-010`), broken legacy `/product.html` (`BUG-011`), dropped-table queries in `[slug]` (`BUG-012`), CRM dropping `user_id` (`BUG-013`), Finance P&L shipping/packing mismatch (`BUG-014`), Settings wiping `notification_config` on fetch error (`BUG-015`), non-atomic Inventory save (`BUG-016`), hidden admin mobile search (`BUG-017`), missing `images/products/205/6.png` (`BUG-018`).

---

## 4. Test Execution Results (`03-test-execution-matrix.md`)

| Status | Count |
|---|---:|
| PASS | **21** |
| FAIL | **71** |
| BLOCKED | **12** |
| NOT TESTED | **1** |
| NOT APPLICABLE | **3** |
| **Total** | **108** |

**Automated baseline checks executed:**
- `npm test` (`node --test tests/*.test.mjs`): **90 / 90 PASS** (`189 ms` — static/unit only; zero DB/E2E tests)
- `npm run check` (`astro check`): **0 errors, 0 warnings, 14 hints** (`fallbackPacksRaw` hint on `ReturnGiftCustomBuilder.astro:290` verified as Astro `define:vars` false positive)
- `node --check js/*.js js/admin/*.js`: **36 / 36 PASS**

---

## 5. Technical Findings Snapshot

- **Database:** 38 active RLS-enabled tables, 0 views, 42 active functions (every `SECURITY DEFINER` pins `SET search_path`). Key gaps: missing `orders.user_id` FK, migration vs `supabase/sql/` drift (`BUG-027`), missing FK indexes, `NOT VALID` checks.
- **Security:** Strong fundamentals (zero leaked secrets, `sanitizeReturnPath` open-redirect safe, `media.js` WebP re-encoding, server-verified `is_hbl_admin()`), offset by pricing/auth/RLS/Edge gaps (`BUG-001`, `BUG-003`–`006`, `BUG-019`–`020`, `BUG-022`, `BUG-024`–`025`, `BUG-036`, `BUG-038`, `BUG-044`).
- **Performance:** **305.70 MB** unoptimized media (`0` WebP, `97` files >1 MB, `13` >5 MB), `/` transfers `6.65 MB`, `/products.html` transfers `8.93 MB`, `/product.html` CLS `0.396`, `73.2 KB` dead CSS, `472` `!important` declarations.
- **Responsive UI:** `0 / 108` horizontal overflows across `320–1440px`; clean mobile drawer; minor `320px` wordmark truncation (`"HoneyBee Le..."`), `ocean-kits` badge overlap, admin `z-index` blocker (`BUG-002`), and hidden admin mobile search (`BUG-017`).
- **Integrations:** `order-notifications` and `telegram-notify` need timeout, atomic locking, phone masking, and auth hardening; FormSubmit.co drops fields and transmits PII externally.

---

## 6. Overall Evidence-Based Assessment

The HoneyBee Learning Store codebase shows solid architectural ambition (atomic server-side order RPCs, clean 14-module admin portal, universal RLS coverage, WebP upload pipeline, and 90/90 static invariant tests). **However, it is not yet ready for unrestricted live launch without fixing the Tier 1 & Tier 2 defects** — specifically the critical bulk-order pricing flaw (`BUG-001`), the critical admin modal blocker (`BUG-002`), the High checkout/coupon/variation/phone/email integrity bugs (`BUG-003`–`BUG-009`), the High admin CRM/Finance/Settings/Inventory bugs (`BUG-013`–`BUG-017`), and `305.70 MB` of unoptimized media (`BUG-047`).

**Start remediation with:** **`BUG-001`** (`compute_bundle_discount()` qty > 500 over-discount), followed immediately by **`BUG-002`** (`.hba-modal-backdrop` z-index). See [08-recommended-fix-priority.md](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/08-recommended-fix-priority.md) for the full 60-item roadmap.
