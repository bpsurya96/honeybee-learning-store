# HoneyBee Learning Store — Complete Database Audit

**Audit Date:** 2027-01-02  
**Target Project:** `honeybee-learning-store` (`ahoxenaspjpnddpnctss`)  
**Environment:** **PRODUCTION** (PostgreSQL 17, read-only audit transaction only — no destructive changes executed)  
**Source Control Target:** `main` branch (`https://github.com/bpsurya96/honeybee-learning-store`)

> **Safety Notice:** No API keys, service-role keys, passwords, access tokens, or customer PII are included in this report.

---

## 1. Executive Summary

| Metric | Count / Status |
|---|---|
| Public base tables | **39** (all have RLS enabled) |
| Views / Materialized views | **0 / 0** |
| Columns across `public` tables | **535** |
| Constraints (PK / FK / UNIQUE / CHECK) | **208** (3 `NOT VALID` CHECK constraints) |
| Indexes | **126** (38 non-PK with 0 scans; 0 exact duplicates) |
| RLS Policies | **52** (14 `multiple_permissive_policies` warnings; 4 `auth_rls_initplan` warnings) |
| Triggers | **21** (all enabled) |
| Functions in `public` | **49** (3 unused/deprecated candidates; 2 trigger/event-trigger helpers exposed to `anon`) |
| Extensions | **7** (`pg_net` in `public` triggers advisor warning) |
| Realtime publication tables | **0** |
| Storage buckets | **3** (`product-images` public: 166 objects, **0 unreferenced**; `child-photos` private: 1 object; `expense-receipts` private: 0 objects) |
| Active `pg_cron` jobs | **3** (`hbl-daily-telegram-summary`, `hbl-analytics-retention-weekly`, `hbl-activity-digest-daily-9pm`) |
| Migrations | **54** local files vs **24** recorded in `supabase_migrations.schema_migrations` (**30 unrecorded drift!**) |
| Supabase Advisor warnings | **72** (`WARN` level across 6 categories) |

### Table Classification Breakdown (39 Total)

| Classification | Count | Tables |
|---|---:|---|
| **ACTIVE** | **36** | 28 with live rows + 8 active 0-row tables wired end-to-end into storefront/admin flows |
| **PARTIALLY USED** | **3** | `automation_logs`, `marketing_campaigns`, `referral_codes` (admin UI CRUD only; no worker/checkout/analytics join yet) |
| **UNUSED** | **0** | None — every table has verified code, RPC, or trigger dependencies |
| **DUPLICATE** | **0** | None |
| **HISTORICAL** | **0** | *(Note: 1 archived product row `old-ds-001-archived-20261226` and 1 legacy `inventory_adjustments.variant_id` value are historical records inside active tables)* |
| **UNKNOWN** | **0** | None |

---

## 2. Application → Supabase Dependency Map

### 2.1 Shared Layouts & Global Scripts

| Layer | Files | Supabase Dependencies |
|---|---|---|
| Storefront Shell | `src/layouts/BaseLayout.astro` → `js/supabase-config.js`, `js/auth.js`, `js/catalog-api.js`, `js/cart.js`, `js/ui-enhancements.js`, `js/tracker.js` | Google OAuth; `products`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `product_categories`, `bundle_pricing_rules`; `storage:child-photos`; RPCs `upsert_abandoned_cart`, `validate_coupon`, `get_my_profile`, `get_my_bee_points`, `create_store_order`, `record_analytics_event`, `update_analytics_heartbeat`; Edge Functions `order-notifications`, `telegram-notify` |
| Admin Shell | `src/layouts/AdminLayout.astro` → `js/supabase-config.js`, `js/auth.js`, `js/admin/core.js`, `js/admin/media.js`, `js/catalog-api.js` | `admin_allowlist`; RPCs `is_hbl_admin`, `is_hbl_owner`, `get_v2_dashboard_summary`, `is_storage_path_referenced`; `storage:product-images`, `storage:child-photos`; Edge Function `telegram-notify` |

### 2.2 Customer-Facing Pages

`Page → Component → JS Module → Supabase Objects`

| Page | Components | JS / Handler | Supabase Objects Used |
|---|---|---|---|
| `src/pages/index.astro` | `HeroCarousel`, `BeeMascot`, `HomeReviews` | `js/home-themes.js` | `site_content`, `products` (+ joins), RPC `get_approved_reviews` |
| `src/pages/theme-books.astro` | `BeeMascot` | `js/theme-books-dynamic.js` | `products` (`theme_books` + joins) |
| `src/pages/divine-stories.astro` | — | `js/divine-stories-player.js`, `js/divine-stories-dynamic.js` | `products` (`divine_stories` + joins), `bundle_pricing_rules` |
| `src/pages/ocean-kits.astro` | — | `js/ocean-kits-dynamic.js` | `products` (`ocean_kits` + joins), `product_categories` |
| `src/pages/charts.astro` | — | `js/charts-dynamic.js` | `products` (`charts` + joins) |
| `src/pages/return-gifts.astro` | `ReturnGiftCustomBuilder`, `ReturnGiftVideoReviews` | `js/return-gifts-dynamic.js` | `products` (`return_gifts` + joins) |
| `src/pages/products.astro` | — | `js/products-catalog-dynamic.js` | `products` (+ joins), `product_categories` |
| `src/pages/products/[slug].astro` | — | build-time REST + `js/product-recommendations.js`, `js/product-extras.js`, `js/product-order.js` / `js/collection-order.js` | `products`, `product_variations`, `product_age_groups`, `product_images`, `store_settings` (`loyalty_rules`), RPC `get_recommended_products` |
| `src/pages/products/detail.astro` | — | `js/product-dynamic.js`, `js/product-extras.js`, `js/product-recommendations.js` | `products` (+ joins), `store_settings` (`loyalty_rules`), RPC `get_recommended_products` |
| `src/pages/product.astro` *(legacy)* | — | `js/product.js` | None (fetches `/data/products_*.json` at runtime; enquiry calls `submit_website_enquiry`) |
| `src/pages/cart.astro` | `BeeMascot` | `js/cart.js` | `bundle_pricing_rules`, `storage:child-photos`, RPCs `upsert_abandoned_cart`, `validate_coupon`, `get_my_profile`, `get_my_bee_points`, `create_store_order`, Edge `order-notifications` |
| `src/pages/order-confirmation.astro` | — | Inline | Edge `order-notifications` (`send_order_photos`, retry) |
| `src/pages/my-orders.astro` | `BeeMascot` | Inline | `storage:child-photos` (signed URL), RPCs `get_my_bee_points`, `get_my_orders` |
| `src/pages/profile.astro` | `BeeMascot` | Inline | RPCs `get_my_profile`, `get_my_bee_points`, `update_my_profile_mobile`, `update_my_profile_address` |
| `src/pages/reviews.astro` | `ReturnGiftVideoReviews` | Inline | RPC `get_approved_reviews` |
| `src/pages/write-review.astro` | `BeeMascot` | Inline | `customer_reviews` (INSERT), Edge `review-notify` |
| `src/pages/enquiry.astro` | `BeeMascot` | Inline | RPC `submit_website_enquiry` |
| `src/pages/login.astro` | — | Inline + `js/auth.js` | Supabase Google OAuth |
| `about.astro`, `faq.astro`, `404.astro` | `BaseLayout` | — | Base layout only |

### 2.3 Admin-Facing Pages (`/admin/*`)

| Page | Module | Tables (`.from()`) | RPCs (`.rpc()`) | Storage / Edge |
|---|---|---|---|---|
| `admin/index.astro` | `js/admin/dashboard.js` | — | `get_v2_dashboard_summary` | — |
| `admin/inventory.astro` | `js/admin/inventory.js` | `products`, `product_categories`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `inventory_adjustments` | `admin_duplicate_product`, `admin_bulk_update_prices`, `admin_adjust_product_stock`, `admin_delete_product_safe`, `admin_adjust_variation_stock` | `product-images`, Edge `telegram-notify` |
| `admin/orders.astro` | `js/admin/orders.js` | `orders`, `order_expenses`, `products`, `order_status_history` | `admin_create_manual_order`, `admin_update_order`, `admin_update_order_dispatch_meta`, `admin_bulk_update_order_status` | Edge `order-notifications`, `telegram-notify` |
| `admin/production.astro` | `js/admin/production.js` | `orders`, `production_history` | `admin_update_production` | — |
| `admin/procurement.astro` | `js/admin/procurement.js` | `raw_materials`, `raw_material_movements`, `orders` (+ `order_items`) | `admin_record_material_movement` | Edge `telegram-notify` |
| `admin/crm.astro` | `js/admin/crm.js` | `bee_points_customers`, `orders` (+ `order_items`), `customer_enquiries`, `enquiry_followups`, `store_settings` | `admin_list_customer_profiles`, `admin_update_customer_profile` | — |
| `admin/marketing.astro` | `js/admin/marketing.js` | `coupons`, `bundle_pricing_rules`, `coupon_usages`, `marketing_campaigns`, `referral_codes`, `abandoned_carts`, `automation_rules`, `automation_logs` | — | — |
| `admin/finance.astro` | `js/admin/finance.js` | `orders` (+ `order_items`), `order_expenses`, `operating_expenses` | — | `storage:expense-receipts` |
| `admin/analytics.astro` | `js/admin/analytics.js` | — | `get_v2_bi_analytics` | — |
| `admin/content.astro` | `js/admin/content.js` | `site_content`, `product_categories` | — | `product-images` |
| `admin/media.astro` | `js/admin/media-library.js` | Dynamic: `products`, `product_images`, `product_included_items`, `site_content`, `product_categories` | `is_storage_path_referenced` (via `media.js`) | `storage:product-images` |
| `admin/reviews.astro` | `js/admin/reviews.js` | `customer_reviews` | — | — |
| `admin/loyalty.astro` | `js/admin/loyalty.js` | `bee_points_customers`, `bee_points_transactions`, `store_settings` | `record_bee_points_transaction` | — |
| `admin/settings.astro` | `js/admin/settings.js` | `telegram_notifications`, `store_settings`, `admin_allowlist` | `admin_manage_allowlist` | Edge `telegram-notify`, `daily-summary` |

---

## 3. Complete Public Table Inventory (All 39 Tables)

*(All 39 tables have `RLS = Enabled`. Row counts are exact live counts as of 2027-01-02.)*

| Table | Rows | Size (B) | Direct Code Refs | Indirect Refs (RPC/Trigger/Cron) | FKs In / Out | Classification | Recommendation |
|---|---:|---:|---:|---|---:|---|---|
| `abandoned_carts` | 0 | 65,536 | 3 | `upsert_abandoned_cart` | 0 / 0 | ACTIVE | Keep |
| `admin_allowlist` | 2 | 32,768 | 6 | `is_hbl_admin`, `is_hbl_owner`, `admin_manage_allowlist` | 0 / 0 | ACTIVE | Keep (fix duplicate SELECT policy + initplan) |
| `analytics_events` | 2,026 | 1,777,664 | 0 | `record_analytics_event`, `get_v2_bi_analytics`, `get_activity_digest_window`, `cleanup_old_analytics`, `trg_orders_emit_analytics` | 0 / 2 | ACTIVE | Keep |
| `analytics_sessions` | 192 | 262,144 | 0 | `record_analytics_event`, `update_analytics_heartbeat`, `get_v2_bi_analytics`, `cleanup_old_analytics` | 1 / 1 | ACTIVE | Keep |
| `api_rate_limits` | 2 | 49,152 | 0 | `check_rate_limit` (called by 3 RPCs + 3 Edge Functions) | 0 / 0 | ACTIVE | Keep (internal service_role only) |
| `automation_logs` | 0 | 40,960 | 1 | — (`js/admin/marketing.js` read-only) | 0 / 1 | PARTIALLY USED | Review — no automation worker writes rows yet |
| `automation_rules` | 8 | 32,768 | 1 | — (`js/admin/marketing.js` toggle/config) | 1 / 0 | ACTIVE | Keep (3 order email rules enabled) |
| `bee_points_customers` | 1 | 81,920 | 3 | `get_my_bee_points`, `create_store_order`, `record_bee_points_transaction`, `admin_update_order` | 1 / 1 | ACTIVE | Keep |
| `bee_points_transactions` | 4 | 81,920 | 2 | `create_store_order`, `record_bee_points_transaction`, `admin_update_order` | 0 / 2 | ACTIVE | Keep |
| `bundle_pricing_rules` | 10 | 65,536 | 3 | `compute_bundle_discount`, `create_store_order` | 0 / 1 | ACTIVE | Keep (consolidate duplicate SELECT policy) |
| `coupon_usages` | 1 | 81,920 | 1 | `create_store_order`, `admin_update_order` | 0 / 2 | ACTIVE | Keep |
| `coupons` | 2 | 32,768 | 3 | `validate_coupon`, `create_store_order` | 1 / 2 | ACTIVE | Keep |
| `customer_enquiries` | 0 | 32,768 | 1 | `submit_website_enquiry` | 1 / 0 | ACTIVE | Keep |
| `customer_profiles` | 2 | 32,768 | 0 | `get_my_profile`, `update_my_profile_mobile`, `update_my_profile_address`, `admin_list_customer_profiles`, `admin_update_customer_profile` | 0 / 1 | ACTIVE | Keep (fix duplicate SELECT policy + initplan) |
| `customer_reviews` | 0 | 24,576 | 3 | `get_approved_reviews`, Edge `review-notify` | 0 / 0 | ACTIVE | Keep (consolidate duplicate INSERT policy) |
| `daily_summary_runs` | 9 | 65,536 | 1 | Edge `daily-summary` | 0 / 0 | ACTIVE | Keep |
| `enquiry_followups` | 0 | 32,768 | 1 | — (`js/admin/crm.js` CRUD) | 0 / 1 | ACTIVE | Keep |
| `inventory_adjustments` | 6 | 90,112 | 1 | `admin_adjust_product_stock`, `admin_adjust_variation_stock`, `create_store_order` | 0 / 2 | ACTIVE | Keep (legacy `variant_id` has 1 historical row) |
| `marketing_campaigns` | 0 | 24,576 | 1 | — (`js/admin/marketing.js` CRUD only; not joined in BI RPC) | 0 / 0 | PARTIALLY USED | Review — wire UTM join into BI or keep lightweight |
| `notification_logs` | 22 | 114,688 | 3 | `create_store_order`, Edge `order-notifications` | 0 / 1 | ACTIVE | Keep (validate CHECK + fix initplan/dup SELECT) |
| `operating_expenses` | 0 | 32,768 | 1 | — (`js/admin/finance.js` CRUD) | 0 / 0 | ACTIVE | Keep |
| `order_daily_counters` | 5 | 24,576 | 0 | `next_hb_order_number()` | 0 / 0 | ACTIVE | Keep |
| `order_expenses` | 1 | 32,768 | 2 | — (`js/admin/orders.js`, `finance.js`) | 0 / 1 | ACTIVE | Keep |
| `order_items` | 8 | 114,688 | 8 | `create_store_order`, `admin_create_manual_order`, `get_my_orders` | 0 / 4 | ACTIVE | Keep (3 empty legacy cols are drop candidates) |
| `order_status_history` | 10 | 49,152 | 2 | `create_store_order`, `admin_update_order`, `admin_bulk_update_order_status` | 0 / 1 | ACTIVE | Keep |
| `orders` | 7 | 212,992 | 33 | `create_store_order`, `admin_*`, `get_my_orders`, `trg_orders_*` | 8 / 1 | ACTIVE | Keep (validate CHECK constraint) |
| `product_age_groups` | 60 | 65,536 | 6 | `HBLCatalog`, `admin/inventory` | 3 / 1 | ACTIVE | Keep (consolidate duplicate SELECT policy) |
| `product_categories` | 11 | 32,768 | 4 | `HBLCatalog`, `admin/content`, `admin/inventory` | 3 / 0 | ACTIVE | Keep (6 inactive 0-product legacy rows are cleanup candidates) |
| `product_images` | 115 | 172,032 | 9 | `HBLCatalog`, `is_storage_path_referenced` | 0 / 3 | ACTIVE | Keep (20 `theme_books` rows still use local URLs) |
| `product_included_items` | 100 | 90,112 | 8 | `HBLCatalog`, `admin/inventory` | 0 / 1 | ACTIVE | Keep (consolidate duplicate SELECT policy) |
| `product_variations` | 148 | 180,224 | 9 | `HBLCatalog`, `create_store_order`, `admin_*` | 3 / 2 | ACTIVE | Keep (consolidate duplicate SELECT policy) |
| `production_history` | 0 | 24,576 | 1 | `admin_update_production` | 0 / 1 | ACTIVE | Keep |
| `products` | 73 | 270,336 | 46 | `HBLCatalog`, `create_store_order`, `get_recommended_products` | 7 / 1 | ACTIVE | Keep (24 active products still use local cover URLs) |
| `raw_material_movements` | 0 | 24,576 | 1 | `admin_record_material_movement` | 0 / 1 | ACTIVE | Keep |
| `raw_materials` | 0 | 24,576 | 1 | `admin_record_material_movement` | 1 / 0 | ACTIVE | Keep |
| `referral_codes` | 0 | 16,384 | 1 | — (`js/admin/marketing.js` CRUD only; no checkout redemption) | 0 / 0 | PARTIALLY USED | Review — decide whether to finish checkout wiring or remove |
| `site_content` | 9 | 81,920 | 5 | `HBLCatalog`, `js/home-themes.js`, `js/admin/content.js` | 0 / 0 | ACTIVE | Keep (all 9 rows have empty `image_url`) |
| `store_settings` | 6 | 32,768 | 9 | Edge Functions + `create_store_order` + `js/product-extras.js` | 0 / 0 | ACTIVE | Keep (validate CHECK + fix dup SELECT) |
| `telegram_notifications` | 50 | 212,992 | 3 | `_shared/telegram.ts`, Edge `telegram-notify` | 0 / 2 | ACTIVE | Keep |

---

## 4. Unused / Deprecated Database Functions (Out of 49)

| Function | Security | `anon` | `auth` | Evidence | Recommendation |
|---|---|---:|---:|---|---|
| `public.get_bee_points_leaderboard()` | `SECURITY DEFINER` | **YES** | YES | Leftover from removed `/bee-points` page; 0 app/trigger/cron refs | **Remove candidate** (after approval) |
| `public.get_v2_analytics_dashboard(integer, text)` | `SECURITY DEFINER` | NO | YES | Superseded by `get_v2_bi_analytics`; 0 app refs (only `docs/ARCHITECTURE.md` mention) | **Remove candidate** (after approval) |
| `public.lookup_bee_points(text)` | `SECURITY DEFINER` | NO | NO | Intentionally revoked from `anon`/`authenticated` in `20261229000003`; 0 Edge Function refs | **Remove candidate** (after approval) |
| `public.rls_auto_enable()` | `SECURITY DEFINER` | **YES** | YES | Event-trigger function — should not be executable by `anon`/`authenticated` | **Revoke EXECUTE** from `PUBLIC, anon, authenticated` |
| `public.set_order_user_id()` | `SECURITY DEFINER` | **YES** | YES | Trigger function — should not be executable by `anon`/`authenticated` | **Revoke EXECUTE** from `PUBLIC, anon, authenticated` |
| `public.set_updated_at()` | `INVOKER` | YES | YES | Trigger function — safe to leave or revoke | Optional revoke |

All remaining 43 functions are actively referenced (either directly by app/Edge Functions, by triggers/cron, or internally by other RPCs/RLS policies: `compute_bundle_discount`, `get_client_ip`, `is_auth_email_verified`, `next_hb_order_number`).

---

## 5. Data Hygiene & Image Storage Audit

### 5.1 Image Storage Consistency (CRITICAL for Single Source of Truth)

| Category | Active Products | Supabase Storage URL | Local `/images/...` Path | `product_images` Rows (Supa / Local) |
|---|---:|---:|---:|---|
| `charts` | 18 | **18** | 0 | 18 / 0 |
| `divine_stories` | 18 | **18** | 0 | 65 / 0 |
| `return_gifts` | 12 | **12** | 0 | 12 / 0 |
| `ocean_kits` | 4 | **0** | **4** | **0 / 0** (no `product_images` rows!) |
| `theme_books` | 20 | **0** | **20** | **0 / 20** (`storage_path = ''`) |

- All 72 active products use `.webp` covers and have `base_price > 0`, 0 missing covers, 0 duplicate slugs.
- `storage.buckets` (`product-images`): **166 objects total, 0 unreferenced objects** (`charts/`: 36, `divine-stories/`: 106, `return-gifts/`: 24).
- `storage.buckets` (`child-photos`): **1 private object**.
- `storage.buckets` (`expense-receipts`): **0 private objects**.

### 5.2 Category & Order Hygiene

- **`product_categories`**: 5 active unified slugs (`theme_books`, `ocean_kits`, `divine_stories`, `return_gifts`, `charts`) + **6 inactive, zero-product legacy/builder slugs** (`activity`, `reusable`, `learning`, `divine_story`, `ocean_kit`, `return_gift`). Verified **0 rows** reference those 6 slugs in `products`, `bundle_pricing_rules`, or `coupons`.
- **Legacy dangling columns**:
  - `order_items.theme_id`: **0 non-null** (no FK; zero-scan index `idx_order_items_theme`).
  - `order_items.variant_id`: **0 non-null** (no FK).
  - `order_items.legacy_item_id`: **0 non-null**.
  - `inventory_adjustments.variant_id`: **1 non-null historical row** (`2026-12-21T05:41:18Z`, `delta = -1`, `reason = 'Order placed'`).
- **Archived product**: 1 (`old-ds-001-archived-20261226`, `is_active = false`, `is_archived = true`) — referenced by **1 `order_items` row**. **MUST KEEP**.
- **Orders (7 total)**: 2 `completed`/`paid` (`website`), 1 `order_received`/`unpaid` (`instagram`), 4 `pending`/`unpaid` (`website`). **1 test-like order flagged** (requires manual review before deletion; do NOT auto-delete). 6 orders have empty `billing_address` (pre-dating migration `20261229000015`).
- **Notifications**: `notification_logs` has 2 failed `email_admin` + 2 failed `email_customer` entries (likely earlier Resend configuration/domain failures); all 50 `telegram_notifications` rows are `sent`.
- **`store_settings`**: 6 rows (`analytics_config`, `crm_segmentation_rules`, `loyalty_rules`, `notification_config`, `product_config`, `store_profile`). Legacy `formsubmit.co` `order_email_endpoint` is already removed (`has_legacy_formsubmit = false`).
- **Site content**: 9 rows in `site_content` — **all 9 have empty `image_url`** (hero slides fall back to hardcoded `HeroCarousel.astro` paths).

---

## 6. Supabase Advisor Warnings (72 Total)

| Level | Advisor Check | Count | Notes |
|---|---|---:|---|
| WARN | `authenticated_security_definer_function_executable` | 41 | Expected for admin RPCs guarded by `is_hbl_admin()`/`is_hbl_owner()` & customer RPCs scoped by `auth.uid()` — verify `get_bee_points_leaderboard`, `get_v2_analytics_dashboard`, `rls_auto_enable`, `set_order_user_id` |
| WARN | `multiple_permissive_policies` | 14 | Admin `FOR ALL` + Public `FOR SELECT` (or customer `SELECT`/admin `SELECT`) overlap for `authenticated` role |
| WARN | `anon_security_definer_function_executable` | 11 | **Action needed** on `rls_auto_enable`, `set_order_user_id`, `get_bee_points_leaderboard`; other 8 are intentional public RPCs (`create_store_order`, `validate_coupon`, `submit_website_enquiry`, `get_approved_reviews`, `get_recommended_products`, `record_analytics_event`, `update_analytics_heartbeat`, `upsert_abandoned_cart`) |
| WARN | `auth_rls_initplan` | 4 | `admin_allowlist`, `customer_profiles`, `order_items`, `notification_logs` re-evaluate `auth.jwt()`/`auth.uid()` per row |
| WARN | `extension_in_public` | 1 | `pg_net` installed in `public` schema |
| WARN | `auth_leaked_password_protection` | 1 | Dashboard Auth setting disabled (note: store uses Google OAuth only) |

---

## 7. Migration History Drift (CRITICAL)

- **Local files in `supabase/migrations/`:** **54** (`20261221000001` → `20270102000002`).
- **Recorded in `supabase_migrations.schema_migrations`:** **24** (`20261221000001` → `20261225000012`).
- **30 local migrations (`20261226000001` → `20270102000002`)** show blank on remote `supabase migration list`, **even though their schema changes are live** (e.g., `api_rate_limits` exists with 2 rows, `get_recommended_products` exists). They were applied outside `supabase db push` (e.g., SQL Editor / `db query`).
- Reconciling this history with `supabase migration repair --status applied <version>` (after verifying every single migration's objects exist!) is required before future `supabase db push` runs are safe.
