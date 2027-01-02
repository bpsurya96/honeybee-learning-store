# HoneyBee Learning Store — Database Cleanup & Single-Source-of-Truth Plan

**Prepared:** 2027-01-02  
**Target Project:** `honeybee-learning-store` (`ahoxenaspjpnddpnctss` — **PRODUCTION**)  
**Status:** **PLAN ONLY — AWAITING EXPLICIT USER APPROVAL** before applying any production database migration or deleting business/order data.

---

## 1. Safety Prerequisites (Before Any Production DB Change)

1. Take and verify a full Postgres schema + data backup (`supabase db dump` or Supabase Dashboard backup).
2. Reconcile the **30 unrecorded migrations** (`20261226000001` → `20270102000002`) by verifying each object exists live, then running `supabase migration repair --status applied <version>`.
3. Test the new cleanup migration(s) in a local or staging branch first.
4. Keep every schema change inside a version-controlled file in `supabase/migrations/` — **never** run ad-hoc `DROP TABLE`, `TRUNCATE`, or `CASCADE` in production.

---

## 2. Table Retention & Removal Decisions

### Tables to Retain (36 ACTIVE)
All 36 active tables (`abandoned_carts`, `admin_allowlist`, `analytics_events`, `analytics_sessions`, `api_rate_limits`, `automation_rules`, `bee_points_customers`, `bee_points_transactions`, `bundle_pricing_rules`, `coupon_usages`, `coupons`, `customer_enquiries`, `customer_profiles`, `customer_reviews`, `daily_summary_runs`, `enquiry_followups`, `inventory_adjustments`, `notification_logs`, `operating_expenses`, `order_daily_counters`, `order_expenses`, `order_items`, `order_status_history`, `orders`, `product_age_groups`, `product_categories`, `product_images`, `product_included_items`, `product_variations`, `production_history`, `products`, `raw_material_movements`, `raw_materials`, `site_content`, `store_settings`, `telegram_notifications`) **MUST BE RETAINED**.

### Tables to Review (3 PARTIALLY USED — Do NOT Drop Yet)
| Table | Why Partially Used | Decision Options |
|---|---|---|
| `automation_logs` | Read-only in `js/admin/marketing.js`; 0 rows; no background worker triggers non-order automation rules | Keep if email/CRM automation worker is planned; otherwise defer/remove UI tab + table later |
| `marketing_campaigns` | Admin CRUD in `js/admin/marketing.js`; 0 rows; not joined to `orders.utm_campaign` / `analytics_sessions.utm_campaign` | Wire `utm_campaign` join into `get_v2_bi_analytics` so campaign ROI works end-to-end |
| `referral_codes` | Admin CRUD in `js/admin/marketing.js`; 0 rows; no checkout/customer redemption RPC | Either wire into `create_store_order` / `validate_coupon` or remove UI tab + table in a future release |

### Tables to Drop: **0**
Zero confirmed unused tables exist.

---

## 3. Column & Index Cleanup Candidates

| Object | Evidence | Risk | Proposed Action | Rollback |
|---|---|---|---|---|
| `order_items.theme_id` + `idx_order_items_theme` | 0 non-null rows; no FK; 0 index scans; leftover from dropped v1 `themes` table | Low (verify `create_store_order` / `admin_create_manual_order` / `get_my_orders` don't insert/select it first) | Remove column + index in versioned migration after code grep verification | Re-add nullable `uuid` column + btree index |
| `order_items.variant_id` | 0 non-null rows; no FK; leftover from dropped v1 `product_variants` table | Low (verify RPCs & `order-notifications` don't reference it) | Remove column in versioned migration | Re-add nullable `uuid` column |
| `order_items.legacy_item_id` | 0 non-null rows; legacy v1 compatibility column | Low | Remove column once confirmed no RPC writes it | Re-add nullable `text` column |
| `inventory_adjustments.variant_id` + `idx_inv_adj_variant` | **1 non-null historical row** (`2026-12-21T05:41:18Z`, `delta = -1`, `reason = 'Order placed'`) | Medium (historical audit trail) | **Keep** for now, or copy legacy UUID into `reason` (e.g. `[legacy_variant:<uuid>]`) before dropping in a future migration | Re-add nullable `uuid` column + index |

*Note on zero-scan indexes:* 38 non-PK indexes show `idx_scan = 0`, mainly because the store launched recently (`2026-12-21`, 7 orders, 0 enquiries/campaigns/raw materials). **Do NOT blindly drop FK, filtering, or sorting indexes.** Only drop `idx_order_items_theme` (and optionally `idx_inv_adj_variant`) alongside their legacy columns.

---

## 4. Unused Functions & Security / RLS Hardening

### 4.1 Function Cleanup & Privilege Revocation
```sql
-- 1. Lock down internal trigger / event-trigger functions (CRITICAL advisor fix)
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_order_user_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

-- 2. After confirming zero external/cron callers & updating docs/ARCHITECTURE.md:
-- DROP FUNCTION IF EXISTS public.get_bee_points_leaderboard();
-- DROP FUNCTION IF EXISTS public.get_v2_analytics_dashboard(integer, text);
-- DROP FUNCTION IF EXISTS public.lookup_bee_points(text);
```

### 4.2 Validate 3 `NOT VALID` CHECK Constraints
All live rows were verified compliant (`orders.order_status` ∈ `{completed, order_received, pending}`; `notification_logs.notification_type` ∈ `{email_admin, email_customer, email_status_update, telegram_orders}`; `store_settings.category` ∈ `{analytics, crm, loyalty, products, store}`):
```sql
ALTER TABLE public.notification_logs VALIDATE CONSTRAINT notification_logs_notification_type_check;
ALTER TABLE public.orders VALIDATE CONSTRAINT orders_order_status_check;
ALTER TABLE public.store_settings VALIDATE CONSTRAINT store_settings_category_check;
```

### 4.3 Resolve `auth_rls_initplan` (4 Warnings) & `multiple_permissive_policies` (14 Warnings)
- Wrap `auth.uid()` and `auth.jwt()` calls in `(SELECT auth.uid())` / `(SELECT auth.jwt())` on `admin_allowlist`, `customer_profiles`, `order_items`, and `notification_logs`.
- Replace `FOR ALL` admin policies on publicly readable tables (`bundle_pricing_rules`, `product_age_groups`, `product_categories`, `product_images`, `product_included_items`, `product_variations`, `products`, `site_content`, `store_settings`) with separate `INSERT`, `UPDATE`, `DELETE` admin policies plus **one** unified `SELECT` policy combining public visibility OR `(SELECT public.is_hbl_admin())` (similarly combine `SELECT` on `admin_allowlist`, `customer_profiles`, `notification_logs`, `order_items`, and `INSERT` on `customer_reviews`).

### 4.4 Other Advisor Items
- `extension_in_public` (`pg_net`): Supabase manages `pg_net` carefully with `pg_cron`; test in staging before attempting `ALTER EXTENSION pg_net SET SCHEMA extensions;` (or keep if Supabase locks it).
- `auth_leaked_password_protection`: Low priority since storefront uses Google OAuth only; can enable in Supabase Dashboard Auth settings.

---

## 5. Data Cleanup Plan (Approval Required)

| Table | Issue | Affected Rows | Proposed Action | Business Impact | Backup Needed |
|---|---|---:|---|---|---|
| `product_categories` | 6 inactive, zero-product legacy/builder slugs (`activity`, `reusable`, `learning`, `divine_story`, `ocean_kit`, `return_gift`). Verified 0 FK refs in `products`, `bundle_pricing_rules`, `coupons`. | 6 | Delete via versioned migration | None — inactive unused taxonomy rows | Yes (schema/data snapshot) |
| `orders` | 1 test-like order detected by name/email pattern (`test_like_orders = 1`) | 1 | **Manual owner review** — inspect in `/admin/orders` and only archive/cancel/remove if confirmed non-real test order | Check if tied to payment/receipt before touching | Yes |
| `products` | 1 archived product (`old-ds-001-archived-20261226`) | 1 | **KEEP** — referenced by 1 `order_items` row | Protects order history integrity | N/A |
| `notification_logs` | 2 `email_admin` + 2 `email_customer` rows in `failed` status | 4 | **KEEP** as audit history; verify Resend domain/API config | Operational visibility | N/A |
| `orders` | 6 orders with empty `billing_address` | 6 | **KEEP** (pre-date `20261229000015` column) | Historical orders | N/A |

---

## 6. Single Source of Truth Migration Plan (Local Data → Supabase)

### Current Data-Source Verification Matrix

| Data Category | Current Source | Required Source | Local Dependency Removed | Verified |
|---|---|---|---|---|
| **Products (`theme_books`, `ocean_kits`, `divine_stories`, `return_gifts`, `charts`)** | Supabase live + **SSR/fallback** from `data/*.json` & hardcoded arrays (`theme-books.astro`, `ocean-kits.astro`, `products.astro`, `products/[slug].astro`, `divine-stories.astro`, `return-gifts.astro`) | Supabase | **No** (fallback arrays & JSONs remain) | Audited |
| **Pricing & Combos** | Supabase `products`/`product_variations`/`bundle_pricing_rules` + **hardcoded** `divine-stories.astro` combo tables, `+₹60/+₹99/+₹120` shipping, `ReturnGiftCustomBuilder` add-ons, `PT_VALUE_INR = 0.45` (3 files) | Supabase (`store_settings` + `bundle_pricing_rules`) | **No** | Audited |
| **Inventory / Stock** | Supabase `products`/`product_variations` (`stock_qty`) + `create_store_order` server check | Supabase | Yes (runtime authoritative) | Yes |
| **Product Images** | `charts`/`divine_stories`/`return_gifts`: **100% Supabase Storage**. `theme_books` (20) & `ocean_kits` (4): **local `/images/...` paths!** | Supabase Storage + `product_images` metadata | **Partial** (24/72 active covers still local) | Audited |
| **Hero Slides / Banners** | `site_content` (9 rows, **all empty `image_url`**) + hardcoded `HeroCarousel.astro` | Supabase `site_content` + Storage | **No** | Audited |
| **Customers & Profiles** | Supabase `customer_profiles` / `bee_points_customers` (prefill cached in `localStorage`) | Supabase | Yes (server authoritative) | Yes |
| **Orders & Order Items** | Supabase `orders` / `order_items` (`sessionStorage.hbl_last_order` for confirmation display only) | Supabase | Yes | Yes |
| **Payments** | Supabase `orders.payment_status` (manual/admin managed) | Supabase | Yes | Yes |
| **CRM & Enquiries** | Supabase `customer_enquiries` / `enquiry_followups` / `bee_points_customers` | Supabase | Yes | Yes |
| **Reviews** | Supabase `customer_reviews` (`get_approved_reviews`) **merged with** static `data/reviews.json` | Supabase (+ optional static media migrated to Storage) | **No** | Audited |
| **Analytics** | Supabase `analytics_sessions` / `analytics_events` (+ GA4/Meta Pixel) | Supabase | Yes | Yes |
| **Business Settings** | Supabase `store_settings` (with silent defaults in `crm.js`, `loyalty.js`, `settings.js`, `product-extras.js`) | Supabase | **Partial** | Audited |

### Recommended Phased Execution Order
1. **Upload remaining 24 local product covers** (`theme_books` 20 + `ocean_kits` 4) into Supabase Storage `product-images` bucket, insert `product_images` rows for the 4 Ocean Kits, and update `products.default_image_url`/`default_image_path` + `product_images.public_url`/`storage_path`.
2. **Populate `site_content` images** in Supabase Storage and remove hardcoded hero slides fallback.
3. **Move `PT_VALUE_INR`, shipping tiers, Return Gift add-on fees, and `NON_STORY_DIVINE_SLUGS`** into `store_settings` / `product_categories.metadata` / `bundle_pricing_rules`.
4. **Replace silent DB-failure fallbacks** (`catch (_) {}` keeping stale hardcoded/JSON cards) in `products/[slug].astro`, `theme-books-dynamic.js`, `ocean-kits-dynamic.js`, `divine-stories-dynamic.js`, `return-gifts-dynamic.js`, `products-catalog-dynamic.js`, `product-extras.js`, `home-themes.js` with transparent error/retry UI.
5. **Retire legacy `/product.astro` + `js/product.js` + `data/products_*.json` + `data/v2_sample_catalog.json`** (replace `/product.html` with redirect to `/products.html` and update affected tests).
6. **Only after Step 1 & Step 5 verify green**, remove duplicate local image staging copies (`images/charts/`, `images/divine/`, `images/divine_kits/`, `images/return_gifts/` — ~20.9 MB) and `public/data` symlink.

---

## 7. Recommended Clean Database Architecture (14 Business Areas)

The existing unified v2 schema already maps cleanly to all 14 business areas without needing unnecessary new tables:

| Business Area | Authoritative Table(s) | Notes |
|---|---|---|
| 1. Products & Themes | `product_categories`, `products`, `product_images`, `product_included_items` | Add `product_images` rows for the 4 `ocean_kits`; store all media in `product-images` bucket |
| 2. Variants & Age Groups | `product_age_groups`, `product_variations` | Clean SKU uniqueness & pricing constraints already present |
| 3. Product Customisation | `products.is_customizable`, `product_variations.requires_name` / `requires_photo`, `order_items.customization_details` / `child_photo_path` | Private `child-photos` bucket w/ signed URLs |
| 4. Inventory & Procurement | `products.stock_qty`, `product_variations.stock_qty`, `inventory_adjustments`, `raw_materials`, `raw_material_movements` | Retain historical `inventory_adjustments` row |
| 5. Customers & Auth | `customer_profiles`, `auth.users` | Google OAuth; monthly mobile lock enforced server-side |
| 6. Orders & Fulfillment | `order_daily_counters`, `orders`, `order_status_history`, `production_history` | Validate `orders_order_status_check` |
| 7. Order Items | `order_items` | Drop empty legacy `theme_id`, `variant_id`, `legacy_item_id` after approval |
| 8. Payments & Finance | `orders.payment_status` / `payment_method`, `order_expenses`, `operating_expenses` | Strictly `is_hbl_admin()` only; receipts in private `expense-receipts` |
| 9. Admin Users & Roles | `admin_allowlist` | `owner` / `admin` roles; never trust frontend `ADMIN_EMAILS` |
| 10. CRM & Loyalty | `bee_points_customers`, `bee_points_transactions`, `customer_enquiries`, `enquiry_followups` | Verified Google OAuth match for redemption |
| 11. Marketing & Combos | `bundle_pricing_rules`, `coupons`, `coupon_usages`, `abandoned_carts`, `marketing_campaigns`, `referral_codes` | Finish or prune `referral_codes` / `marketing_campaigns` join |
| 12. Analytics & Website Activity | `analytics_sessions`, `analytics_events`, `api_rate_limits` | 90-day retention via `pg_cron` (`cleanup_old_analytics`) |
| 13. Notifications & Reviews | `notification_logs`, `telegram_notifications`, `daily_summary_runs`, `automation_rules`, `automation_logs`, `customer_reviews` | Edge Functions + Resend + Telegram Bot API |
| 14. Configuration & Content | `store_settings`, `site_content` | Move remaining hardcoded rules (`point_value_inr`, shipping add-ons, hero images) here |
