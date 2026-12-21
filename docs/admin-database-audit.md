# HoneyBee Learning — Database & Application Audit

**Audit Date:** 2026-12-21  
**Supabase Project Ref:** `ahoxenaspjpnddpnctss` (`honeybee-learning-store`, PostgreSQL 17.12, PostgREST v17.2)  
**Frontend Stack:** Astro 5.7 (static output) + Vite + Vanilla JS/TS + `@supabase/supabase-js` v2  
**Auth Model:** Google OAuth only (enforced server-side via `public.is_hbl_admin()` and `public.admin_allowlist`)

> **Important:** Zero destructive changes are recommended. All 13 existing tables are clean, actively mapped to the v2 application, and protected by Row Level Security (RLS).

---

## 1. Existing Live Database Inventory

Applied migrations:
- `20261221000001_initial_v2_schema`
- `20261221000002_seed_catalog`

### Tables & Classification

| Table | Live Rows | RLS | Current Purpose | Dependent Modules | Historical Data? | Classification | Planned Action |
|---|---:|:---:|---|---|:---:|:---:|---|
| `admin_allowlist` | 3 | Enabled | Allowlisted Google admin emails & roles (`owner`, `admin`). | Auth gate (`is_hbl_admin()`), Settings | Yes (access control) | **MODIFY** | Add `display_name`, `is_active`, `updated_at`; add owner-only RPCs to list/add/toggle/remove admins from `/admin/settings`. |
| `themes` | 20 | Enabled | Activity & Reusable book themes displayed on storefront guided selector. | Storefront (`catalog-selector.js`), Inventory | Yes (catalog) | **KEEP** | Retain as-is. Add admin CRUD UI in `/admin/inventory` (edit, reorder, enable/disable, safe delete check). |
| `product_variants` | 109 | Enabled | Per-theme × age band (`2-5`/`5-8`/`8-12`) × book type (`standard`/`customized`) pricing, stock, flags. | Storefront (`catalog-selector.js`), Cart (`place_order`), Inventory | Yes (catalog & pricing) | **KEEP** | Retain as-is. Unique constraint on `(theme_id, age_band, book_type)` and `sku`. |
| `legacy_catalog_items` | 29 | Enabled | Authoritative prices for Divine Stories (13), Ocean Kits (4), Return Gifts (12). | Orders (`place_order`), Inventory | Yes (catalog) | **KEEP** | Retain as-is. Add `updated_at` trigger and expose in `/admin/inventory` for editing. |
| `inventory_adjustments` | 1 | Enabled | Immutable audit trail of manual stock changes, order deductions & cancellation restores. | Inventory, Orders | Yes (audit log) | **KEEP** | Retain as-is. Display searchable audit log in `/admin/inventory`. |
| `orders` | 1 | Enabled | Customer orders placed on storefront (manual payment confirmation, server-side pricing). | Storefront Checkout, My Orders, Dashboard, Orders, CRM | Yes (orders) | **MODIFY** | Add nullable fulfilment columns (`courier_name`, `tracking_number`, `tracking_url`, `fulfilled_at`, `cancelled_reason`, `customer_id` FK → `bee_points_customers`). Add indexes on `customer_mobile` and `lower(customer_email)`. |
| `order_items` | 1 | Enabled | Line items per order, including private `child_photo_path` (signed URL access only). | My Orders, Orders | Yes (orders) | **KEEP** | Retain as-is. Never expose `child_photo_path` publicly. |
| `order_status_history` | 1 | Enabled | Immutable audit trail of order status transitions. | My Orders, Orders | Yes (audit log) | **KEEP** | Retain as-is. Add index `(order_id, changed_at DESC)` and surface timeline in `/admin/orders`. |
| `bee_points_customers` | 0 | Enabled | Loyalty customer directory (carryover-compatible with v1 Bee Points CSV export). | Public Bee Points page, My Orders, Loyalty, CRM | Ready for v1 import | **KEEP** | Retain schema compatibility for `docs/BEE_POINTS_MIGRATION.md`. Add `first_seen_source` & `last_contacted_at` nullable columns if helpful, or keep CRM linkage via `crm_enquiries.customer_id`. |
| `bee_points_transactions` | 0 | Enabled | Immutable points ledger (`earn`, `redeem`, `adjust`, `refund`, `reversal`, `expired`). | Loyalty, Bee Points | Ready for v1 import | **KEEP** | Retain as-is. Add nullable FK `order_id` → `orders(id) ON DELETE SET NULL` (no data loss). |
| `customer_reviews` | 0 | Enabled | Parent reviews submitted via `/write-review` pending moderation. | Write Review, Reviews, Dashboard | Yes (reviews) | **MODIFY** | Add `is_featured BOOLEAN NOT NULL DEFAULT false`, `is_visible BOOLEAN NOT NULL DEFAULT true`, `moderated_by TEXT`, `moderated_at TIMESTAMPTZ`. Update `get_approved_reviews` to respect `is_visible` and return `is_featured`. Add index `(status, created_at DESC)`. |
| `analytics_sessions` | 2 | Enabled | First-party sessions with UTMs, referrer domain, AI source classification, device/OS/browser. | `js/tracker.js`, Dashboard, Analytics | Yes (traffic) | **KEEP** | Retain as-is. Add index `(visitor_id)` and `(landing_page)`. |
| `analytics_events` | 22 | Enabled | First-party event stream (`website_opened`, `page_view`, funnel events, WhatsApp clicks). | `js/tracker.js`, Dashboard, Analytics | Yes (events) | **KEEP** | Retain as-is. Add composite index `(session_id, event_name)` and `(event_name, created_at DESC)`. |

### Storage Buckets & Policies
| Bucket | Public? | Limit | Allowed MIME | Policies |
|---|:---:|---:|---|---|
| `child-photos` | `false` (Private) | 5 MB | `image/jpeg`, `image/png`, `image/webp` | Authenticated owner upload to `<auth.uid()>/*`; owner or `is_hbl_admin()` select/delete via short-lived signed URLs (5 min). |

### Views
- None currently exist.

### Triggers
- `trg_bp_customers_updated_at` on `bee_points_customers`
- `trg_orders_updated_at` on `orders`
- `trg_variants_updated_at` on `product_variants`
- `trg_themes_updated_at` on `themes`
- *(Gap)* `legacy_catalog_items` lacks an `updated_at` trigger — will be added.

### Existing RPC Functions (15)
| Function | Security Definer | Purpose |
|---|:---:|---|
| `is_hbl_admin()` | Yes | Checks `auth.role() = 'authenticated'` and email in `admin_allowlist`. |
| `get_bee_points_leaderboard()` | Yes | Public masked Top-5 leaderboard (no phone/email exposed). |
| `lookup_bee_points(p_mobile)` | Yes | Public exact 10-digit mobile lookup. |
| `get_my_bee_points()` | Yes | Authenticated customer self-lookup by `auth_user_id` or JWT email. |
| `record_bee_points_transaction(...)` | Yes | Admin-only atomic earn/redeem/adjust ledger transaction. |
| `admin_adjust_stock(...)` | Yes | Admin-only atomic stock update with `inventory_adjustments` log. |
| `place_order(...)` | Yes | Authenticated atomic order placement with server-side pricing & stock deduction. |
| `mark_order_email_status(...)` | Yes | Records FormSubmit email status (`sent`/`failed`). |
| `admin_update_order_status(...)` | Yes | Admin-only status update with stock restore on cancel & reopen re-deduction. |
| `record_analytics_event(...)` | Yes | Public validated event ingestion into `analytics_sessions` & `analytics_events`. |
| `update_analytics_heartbeat(...)` | Yes | Updates session exit page & duration (bounded 0–86400s). |
| `get_v2_admin_overview(p_days)` | Yes | Admin-only overview KPI summary. |
| `get_approved_reviews(p_limit)` | Yes | Public approved reviews (excludes phone number). |
| `set_updated_at()` | No | Trigger helper for `updated_at`. |
| `rls_auto_enable()` | Yes | Supabase platform event trigger helper. |

---

## 2. Database Gaps Identified for Modular Admin Modules

To fulfill CRM, Inventory, Orders, Analytics, Reviews, Loyalty, and Settings cleanly on **one** Supabase database without creating duplicate systems:

1. **CRM & WhatsApp Enquiries (MISSING):** No dedicated table exists to track enquiries/leads separately from confirmed `orders`. Currently the Return Gift modal (`js/app.js` → `submitOrder()`) posts only to FormSubmit and WhatsApp.
   - **Solution:** Create `public.crm_enquiries` and `public.crm_enquiry_followups` with lifecycle `new → contacted → interested → converted → lost`, attribution columns, lead assignment (`assigned_to`), and optional FK links to `bee_points_customers` and `orders`. Add public `submit_public_enquiry(...)` RPC so website enquiry forms persist safely without opening table `SELECT` to anonymous users.
2. **Store Settings (MISSING):** No table exists for configurable store info, WhatsApp number, loyalty rules, or display preferences.
   - **Solution:** Create `public.store_settings` (`key` PK, `category`, `value_json`, `description`, `is_public`, `updated_by`, `updated_at`) — **never** storing secrets or `service_role` keys.
3. **Product Categories Reference (OPTIONAL / CLEAN):** `themes.category` currently uses a CHECK constraint (`activity`, `reusable`, `learning`).
   - **Solution:** Create `public.product_categories` lookup table (`slug` PK, `label`, `kind`, `description`, `sort_order`, `is_active`) seeded with existing categories so `/admin/inventory` manages categories without breaking `themes.category` or storefront queries.
4. **Orders Fulfilment & Payment Update RPC:** `admin_update_order_status` handles status & stock, but does not record courier/tracking or `payment_status` changes into `order_status_history`.
   - **Solution:** Add `admin_update_order_details(...)` RPC for payment status, courier, tracking number/URL, and internal notes with audit trail entries.
5. **Analytics Detail RPC:** `get_v2_admin_overview` only returns basic counts and top 10 sources.
   - **Solution:** Add `get_v2_analytics_dashboard(p_days, p_source)` RPC returning daily timeseries, visitor/session metrics, returning vs new, landing pages, top products, AI discovery breakdown (ChatGPT, Gemini, Perplexity, Copilot, Claude), conversion funnel (visit → product view → WhatsApp click → enquiry → confirmed order → revenue), and device/browser/OS splits — strictly computed from real database rows.
6. **Reviews Moderation Fields:** `customer_reviews` lacks `is_featured`, `is_visible`, `moderated_by`, `moderated_at`.
   - **Solution:** Add those columns via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
7. **Admin Allowlist Management:** `admin_allowlist` RLS currently restricts `SELECT` to own row only, preventing owners from viewing/managing admins in `/admin/settings`.
   - **Solution:** Add `is_hbl_owner()` helper, owner-only `SELECT` policy, and owner-only RPCs (`admin_manage_allowlist`).
8. **Codebase Bug Found During Audit:**
   - `js/auth.js`: `signInWithGoogle()` builds `redirectUrl` relative to current directory (`window.location.pathname.replace(/[^/]*$/, '') + 'login.html'`). From `/admin/crm`, that would redirect to `/admin/login.html` (404). Must be fixed to use site root `/login.html` (base-aware).
   - `scripts/copy-assets.mjs`: only mirrors top-level `dist/*.html` files into `<name>/index.html`. Must be updated to recursively mirror nested `dist/admin/*.html` files too.
   - `astro.config.mjs`: dev middleware only handles `/reviews`; add clean URL handling for `/admin/*`.

---

## 3. Cleanup & Removal Summary

| Action | Count | Details |
|---|---:|---|
| **KEEP** | 10 | `themes`, `product_variants`, `legacy_catalog_items`, `inventory_adjustments`, `order_items`, `order_status_history`, `bee_points_customers`, `bee_points_transactions`, `analytics_sessions`, `analytics_events` |
| **MODIFY** | 3 | `admin_allowlist`, `orders`, `customer_reviews` (additive `ALTER TABLE` only — zero dropped columns) |
| **MERGE** | 0 | No duplicate tables exist in `ahoxenaspjpnddpnctss`. |
| **DEPRECATE** | 0 | None. |
| **REMOVE** | 0 | No obsolete tables exist. Zero destructive DDL required. |

## 4. Rollback Plan

Every planned migration (`supabase/migrations/20261221000003_modular_admin_schema.sql`) is purely **additive** (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`). Full rollback SQL is documented in `docs/database-migrations.md`.
