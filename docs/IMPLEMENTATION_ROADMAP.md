# HoneyBee Learning Store — Implementation Roadmap

**Audit Date:** 2026-12-25  
**Repository:** `bpsurya96/honeybee-learning-store`  
**Branch Audited:** `main` (HEAD `2962303`, with pre-existing uncommitted Hulk cover changes preserved untouched)  
**Supabase Project:** `ahoxenaspjpnddpnctss` (PostgreSQL 17, RLS enabled across tables)

> **Working Principle:** Incremental, backward-compatible enhancements on the existing Astro 5 + Supabase PostgreSQL + Edge Functions + Resend + Telegram + Vercel stack. Zero destructive database operations. Zero breaking changes to the live storefront.

---

## 1. Current Architecture Summary

- **Frontend:** Astro 5.7 static output (`astro.config.mjs`, `vercel.json`) with `scripts/copy-assets.mjs` mirroring clean URLs into `dist/`.
- **Styling:** Storefront CSS (`css/storefront-redesign.css`, `css/style.css`, `css/responsive.css`, `css/modern-responsive-fixes.css`) and Admin CSS (`css/admin-portal.css`).
- **JavaScript:** Vanilla JS modules in `js/` (storefront) and `js/admin/` (admin portal). `public/css`, `public/data`, `public/images`, and `public/js` are symlinks to repo-root folders.
- **Database:** 16 migration files (`20261221000001` through `20261225000004`). Unified catalog tables (`product_categories`, `products`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`) replaced legacy `themes`/`product_variants`/`legacy_catalog_items` in `20261223000001`.
- **Auth & RBAC:** Google OAuth via `js/auth.js`, server-side enforcement via `public.admin_allowlist`, `public.is_hbl_admin()`, and `public.is_hbl_owner()`.
- **Storage:** Public `product-images` bucket + private `child-photos` bucket (signed URLs only). Client-side WebP + thumbnail compression in `js/admin/media.js`.
- **Edge Functions:** `order-notifications` (Resend + Telegram), `telegram-notify` (unified event router/retry/digest), `daily-summary` (IST report), shared helper `_shared/telegram.ts`.
- **Admin Routes (10 live):** `/admin`, `/admin/crm`, `/admin/inventory`, `/admin/content`, `/admin/orders`, `/admin/finance`, `/admin/analytics`, `/admin/reviews`, `/admin/loyalty`, `/admin/settings`.
- **WhatsApp Check:** Zero WhatsApp enquiry flows remain in `src/`, `js/`, or `supabase/functions/`.

### Uncommitted Local Work Preserved
- `src/pages/products.astro` (adds `hulk` AI cover mapping)
- `src/pages/theme-books.astro` (updates Hulk cover path)
- `images/themes-ai/hulk.jpg` (untracked)
- `supabase/migrations/20261225000004_update_hulk_ai_cover.sql` (untracked)

---

## 2. Critical Bugs & Security Findings (Fix First in Phase 1)

| # | Severity | Area | Finding | Impact |
|---|---|---|---|---|
| 1 | **Critical** | Security / Loyalty | `public.create_store_order` is granted to `anon` and deducts `bee_points_customers.points` using only the client-supplied 10-digit `phone` (`20261224000001`). | Any anonymous caller knowing a customer's phone number can drain their Bee Points balance. |
| 2 | **High** | Coupons | `create_store_order` validates coupons via `validate_coupon` but never locks the row or increments `used_count`, and `coupons` lacks usage limit/first-order/category rules. | Coupons can be reused indefinitely with no limit enforcement or performance tracking. |
| 3 | **High** | Orders / Loyalty | `admin_update_order` (`20261225000002`) restores `product_variations.stock_qty` on cancel, but does **not** refund/reverse `points_redeemed` to `bee_points_customers`. | Customers lose redeemed Bee Points when an order is cancelled. |
| 4 | **Medium** | Admin Audit | `js/admin/finance.js` (lines 306, 405) and `js/admin/orders.js` (line 402) read `A.user` instead of `A.getState().user`, which is `undefined`. | `updated_by` / `created_by` always silently record `'admin'` instead of the actual admin email. |
| 5 | **Medium** | Order Fallback | `create_store_order` still falls back to `'honeybeelearning.co@gmail.com'` instead of `'support@honeybeelearning.co.in'` (missed in `20261225000001`). | If `notification_config` is missing, admin order notifications target the old email. |
| 6 | **Medium** | Orders / Stock | Non-variant categories (`ocean_kits`, `divine_stories`, `return_gifts`) bypass stock checks and deductions in `create_store_order`. | Inventory cannot track or prevent overselling for 3 of 4 categories. |
| 7 | **Medium** | Orders / Input | `p_customer->>'redeem_points'` casts blindly to `integer` without regex/safe cast; `child_photo_path` is accepted from client without owner-prefix verification. | Potential runtime errors or path spoofing. |
| 8 | **Low** | Admin UX | `js/admin/core.js` low-stock notification links to `/admin/inventory#variants`, whereas `AdminLayout.astro` / `inventory.js` use `#stock`. | Broken deep-link from topbar notification popover. |
| 9 | **Low** | Quality / CI | Zero automated tests (`npm test`) and no `.github/workflows/` CI pipeline. | No automated regression protection for pricing, orders, RLS, or builds. |
| 10 | **Low** | Config Hygiene | `js/supabase-config.js` hardcodes project URL/anon key and `ADMIN_EMAILS` (UI-only list) instead of using `.env` / build-time config. `BaseLayout.astro` hardcodes GA4 and Meta Pixel IDs. | Minor hygiene/maintenance drift; admin emails are unnecessarily visible client-side. |

### Static Audit Positives
- All 16 migrations checked: **0** `SECURITY DEFINER` functions missing `SET search_path`.
- Zero `service_role` keys, `RESEND_API_KEY`, or `TELEGRAM_BOT_TOKEN` found in `src/` or `js/`.
- Zero WhatsApp links or enquiry flows remain in active source.
- Admin pages (`AdminLayout.astro`) correctly exclude GA4, Meta Pixel, and `js/tracker.js`.

---

## 3. Technical Debt, Legacy Code & Documentation Drift

### Unused / Legacy / Duplicate Items
- `src/pages/product.astro` (376 lines) + `js/product.js` (903 lines): Legacy v1 product page still posting to `formsubmit.co` and referenced by `src/pages/products.astro` fallback links (`/product.html?id=...`). All active catalog pages use `/products/detail.html?slug=...` + `js/product-dynamic.js`.
- `public/divine_stories.html`: Likely obsolete static HTML artifact alongside `src/pages/divine-stories.astro`.
- `formsubmit.co` still used in `js/cart.js` (to email raw child photos directly), `js/product.js`, and `src/pages/write-review.astro`. Review moving child-photo handling safely to private `child-photos` bucket + signed URLs or keeping FormSubmit strictly as optional fallback while fixing legacy pages.
- Static local image debt: **93** `images/...` references remain in `src/` + `js/` (47 `themes-ai`, 29 `logo`, 10 `ocean-kits`, 3 `hero`, 4 others), **280** files in `images/`, and **0** hardcoded `supabase.co/storage` URLs in code (`scripts/upload-existing-images-to-supabase.mjs` exists to migrate product images).

### Documentation Drift
- `README.md`: Omits `/admin/finance` from the admin routes table.
- `docs/admin-architecture.md`: Still references obsolete WhatsApp leads, `crm_enquiries`, and `whatsapp_config`.
- `docs/database-migrations.md`: Stops at `20261221000004` (missing 12 newer migrations).
- `docs/supabase-schema.md`: Missing `order_expenses`, `operating_expenses`, and latest `orders` tracking columns.
- Missing docs requested by master spec: `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/ADMIN_GUIDE.md`, `docs/ORDER_WORKFLOW.md`, `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/TESTING.md`, `docs/CHANGELOG.md`.

---

## 4. Module-by-Module Gap Analysis

| Module | Currently Implemented | Missing vs Target |
|---|---|---|
| **A. Business Overview** | `/admin` KPIs, recent orders, popular themes, top sources, inventory counts | Profit & Loss widget, Business Performance trends, repeat customer %, conversion rate, date presets |
| **B. Store Management** | `/admin/inventory` (4 categories, variations, images w/ WebP+thumb, preview, reorder, safe delete, CSV export), `/admin/content` (hero, promo, sections, banners) | Duplicate product UI, archive/restore, bulk price update, Excel/CSV bulk import, dedicated Image Library, complete Supabase Storage image migration |
| **C. Operations — Orders** | `/admin/orders` (6 statuses, 4 payment statuses, tracking fields, Bee Points awarded, private costs, status email, retry logs, CSV export) | 7-stage workflow (`Order Received → Payment Confirmed → Production Started → Quality Check → Packed → Shipped → Delivered`), refunded status, printable invoices, packing slips, bulk status updates, estimated dispatch date, cancellation reasons, notification dedupe/retry UX |
| **C. Operations — Production** | Not implemented | Dedicated Production Queue (`awaiting`, `in production`, `QC`, `packing`, `completed`), assigned staff, start/end/est. dates, production notes, audit trail |
| **C. Operations — Procurement** | Not implemented | Raw material master (paper, ink, binding, packaging), suppliers, purchases, consumption, movement history, low-stock alerts, order material estimates |
| **D. Customer Mgmt (CRM)** | `/admin/crm` (Bee Points directory + derived Order Contacts, basic order history drawer, CSV export) | Configurable customer segmentation (New/Repeat/High-Value/Potential/Inactive), CLV & AOV, enquiry management workflow (`new → contacted → interested → follow-up → converted → lost`), follow-up scheduler, website enquiry form (email/Telegram) |
| **E. Marketing** | `coupons` table + cart validation, Bee Points ledger (`/admin/loyalty`), review moderation (`/admin/reviews`) | Admin Coupons UI (limits, expiry, category/product restrictions, first-order), Referral codes, Campaigns tracking, Abandoned Cart Recovery, automated post-purchase emails |
| **F. Finance** | `/admin/finance` (`order_expenses`, `operating_expenses`, basic P&L, date presets, CSV export) | Distinguish Net Sales (`Gross - Discounts - Refunds`), Order Contribution, Operating Profit, cash vs accounting revenue, shipping revenue/cost separation, receipt attachments, product-level profitability |
| **G. Analytics** | `/admin/analytics` (sessions, visitors, funnel, AI referral detection, top content, devices/browsers) | Revenue by source, orders by source, conversion rate by source, product analytics (best-selling, low-conversion, category/theme/age/edition breakdown), customer retention/CLV, custom date range presets |
| **H. Configuration** | `/admin/content`, `/admin/settings` (store profile, Telegram routing/logs/daily summary, loyalty rules, product defaults, admin allowlist) | Unified admin sidebar grouping (7 groups), automated low-stock Telegram alert rules, shipping charge settings, customer segmentation rules |
| **Storefront Enhancements** | Dynamic homepage, catalog, product detail, cart, coupons, Bee Points, reviews, my-orders | Dynamic Theme-Book personalized cover preview (child name overlay on real cover image), shipping charges at checkout, abandoned cart capture (with consent), website enquiry form |

---

## 5. Phased Implementation Roadmap

### Phase 0 — Repository & Architecture Audit *(Current — Complete upon review)*
- Inspect git state, repo structure, docs, frontend, migrations, RPCs, Edge Functions, RLS.
- Deliver `docs/IMPLEMENTATION_ROADMAP.md` and `docs/IMPLEMENTATION_PROGRESS.md`.
- **Gate:** User reviews findings & confirms branch strategy (`feat/...`) and priority order.

### Phase 1 — Foundation, Security Fixes & CI
- Fix Critical/High bugs:
  - Lock down Bee Points redemption in `create_store_order` (require verified auth session/matching user or OTP/admin-verified flow — zero anonymous phone-drain).
  - Atomic coupon usage locking & `used_count` increment (plus `coupon_usages` table).
  - Restore `points_redeemed` on order cancellation in `admin_update_order`.
  - Fix `A.user` → `A.getState().user` in `js/admin/finance.js` and `js/admin/orders.js`.
  - Fix fallback admin email `'support@honeybeelearning.co.in'` in `create_store_order`.
  - Fix `#variants` → `#stock` link in `js/admin/core.js`.
  - Safe integer parsing for `redeem_points` and strict validation on `child_photo_path`.
- Clean up verified legacy/unused files (after double-checking all references): migrate `products.astro` fallback links off `product.html`, deprecate/remove `public/divine_stories.html` and legacy `product.astro`/`js/product.js`.
- Reorganize Admin sidebar navigation into the 7 logical groups from the master spec (Business Overview, Store Management, Operations, Customer Management, Marketing, Finance, Configuration) without breaking existing URLs.
- Add automated test suite (`node:test` or `vitest` — zero unnecessary bloat) covering pricing, discounts, cart logic, validation, analytics attribution, finance math, and SQL/migration static checks.
- Add `.github/workflows/ci.yml` (`npm ci`, `npm run check`, `npm run build`, tests, secret scan).
- Consolidate and update docs (`README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`, `docs/CHANGELOG.md`).

### Phase 2 — Inventory, Product Management & Image Library
- Add **Duplicate Product**, **Archive/Restore**, **Bulk Price Update**, and **CSV/Excel Bulk Import** (with preview & validation) to `/admin/inventory`.
- Add stock tracking columns/variations for non-variant categories (`ocean_kits`, `divine_stories`, `return_gifts`) with transactional deduction/restoration.
- Add **Low-Stock Telegram Alerts** (deduplicated, configurable threshold).
- Add **Image Library** module (browse Supabase Storage `product-images`, preview, replace, detect/remove orphaned images safely via `is_storage_path_referenced`).
- Execute and verify migration of static `images/` assets to Supabase Storage before removing any local references.

### Phase 3 — Order Workflow & Production Management
- Evolve order status workflow (backward-compatible mapping from existing 6 statuses to `order_received`, `payment_confirmed`, `production_started`, `quality_check`, `packed`, `shipped`, `delivered`, plus `cancelled`, `refunded`).
- Add `estimated_dispatch_date`, `cancellation_reason`, `shipping_amount`, `discount_amount` (aligned with existing `coupon_discount`/`points_discount`), and **Bulk Status Updates**.
- Add **Printable Invoice** and **Downloadable Packing Slip** templates (admin-only, never exposing internal costs).
- Add automated customer email notifications on status milestones with deduplication and retry.
- Build **Production Management** (`/admin/production`): queue tabs (`awaiting`, `in_production`, `quality_check`, `packing`, `completed`), staff assignment, start/completion/estimated dates, notes, and `production_history` audit table.
- Update `docs/ORDER_WORKFLOW.md` and `docs/ADMIN_GUIDE.md`.

### Phase 4 — CRM, Enquiries & Customer Segmentation
- Build **Customer Profiles** with CLV, AOV, first/last order, preferred categories, acquisition source, and notes (excluding cancelled/refunded from CLV).
- Build **Website Enquiry Form** (no WhatsApp; saves to `customer_enquiries` + sends Resend/Telegram alerts).
- Build **Enquiry Management** workflow (`new → contacted → interested → follow_up → converted → lost`) with assignment, notes, follow-up scheduler, and outcome tracking.
- Add configurable **Customer Segmentation** (`New`, `Repeat`, `High-Value`, `Potential`, `Inactive`) backed by `store_settings` rules.

### Phase 5 — Analytics & Business Intelligence
- Extend `get_v2_analytics_dashboard` with date presets (`today`, `yesterday`, `7d`, `30d`, `this_month`, `prev_month`, `custom`).
- Complete **Sales Funnel** (`Visitors → Product Views → Add to Cart → Checkout Started → Orders Completed`) with step-to-step conversion rates.
- Enhance **Traffic Source & AI Referral Attribution** (visitors, views, orders, revenue, conversion rate by source; strict non-misattribution of Direct visits).
- Add **Product Analytics** (best-selling, most-viewed, highest-revenue, low-conversion, category/theme/age-group/edition splits).
- Add **Customer Analytics** (new vs repeat, retention, CLV, order frequency).

### Phase 6 — Finance, Profitability & Operating Reports
- Upgrade `/admin/finance` formulas to match accounting rigor:
  - `Net Sales = Gross Sales - Discounts - Refunds`
  - `Order Contribution = Net Sales - Direct Order Expenses`
  - `Operating Profit = Total Order Contribution - Operating Expenses`
- Separate cash received (paid orders) from accounting revenue and separate shipping revenue from shipping costs.
- Add optional **receipt attachments** (private Supabase Storage bucket `expense-receipts` with signed URLs).
- Add **Product-Level Profitability** and monthly/custom P&L export.

### Phase 7 — Marketing Automation & Abandoned Cart Recovery
- Build **Coupons Admin** (`/admin/marketing`): percent/flat, min order, expiry, usage limits, product/category restrictions, first-order only, usage reports.
- Add **Referral Codes** and **Campaign Tracking** (integrated safely with Bee Points).
- Implement **Abandoned Cart Tracking** (`abandoned_carts` table, consent-gated, stops on order completion, no PII leaked publicly) + optional automated recovery emails with deduplication.
- Build configurable **Post-Purchase Automation** (dispatch/delivery follow-ups, review requests, repeat-purchase, milestone/birthday campaigns with consent & logs).

### Phase 8 — Personalized Preview, Procurement & Advanced BI
- **Personalized Book Cover Preview** on `/products/detail.html` (overlay child name on real uploaded cover images, backend-verified customization fee).
- **Procurement & Raw Materials Module** (`/admin/procurement`): material master (paper, printing, binding, packaging, consumables), suppliers, purchases, consumption, movement audit log, estimated material requirements from confirmed orders, low-stock Telegram alerts (strictly separated from finished-product inventory).
- Advanced business performance comparisons & executive BI exports.

---

## 6. Migration & Production Safety Checklist

For every database change in Phases 1–8:
1. Create a forward-only timestamped migration in `supabase/migrations/`.
2. Include explicit rollback SQL notes in `docs/database-migrations.md` or migration header.
3. Verify RLS enabled on all new tables and `REVOKE ALL ... FROM PUBLIC, anon` on sensitive tables/RPCs.
4. Confirm `SET search_path = public` on every `SECURITY DEFINER` function.
5. Never run destructive DDL (`DROP TABLE`, reset, truncate) on production data without explicit approval.
6. Never commit secrets, `.env.local`, or `service_role` keys.
