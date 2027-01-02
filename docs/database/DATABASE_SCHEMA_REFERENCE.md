# HoneyBee Learning Store — Database Schema Reference

**Project:** `honeybee-learning-store` (`ahoxenaspjpnddpnctss`, PostgreSQL 17)  
**Verified Against Live Schema:** 2027-01-02 (**39 public base tables**, 0 views, 21 triggers, 49 functions, 3 storage buckets, 3 cron jobs)

> This document is the live-verified schema reference complementing the concise summary in [DATABASE.md](file:///home/bpsurya96/projects/honeybee_learning_store/docs/DATABASE.md). See [DATABASE_AUDIT.md](file:///home/bpsurya96/projects/honeybee_learning_store/docs/database/DATABASE_AUDIT.md) for usage evidence and [DATABASE_CLEANUP_PLAN.md](file:///home/bpsurya96/projects/honeybee_learning_store/docs/database/DATABASE_CLEANUP_PLAN.md) for planned hardening.

---

## 1. Unified Catalog & Content

| Table | PK | Key Columns | Foreign Keys | RLS Access |
|---|---|---|---|---|
| `product_categories` | `slug` | `slug`, `label`, `kind` (`unified`/`builder`/`legacy`), `sort_order`, `is_active`, `banner_url`, `banner_path`, `thumbnail_url`, `thumbnail_path`, `icon`, `metadata` | — | Public `SELECT` where `is_active = true`; admin full CRUD |
| `products` | `id` | `id`, `slug` (UNIQUE), `category_slug`, `name`, `base_price`, `discount_price`, `min_order_qty`, `is_customizable`, `is_active`, `is_archived`, `stock_qty`, `low_stock_threshold`, `default_image_url`, `default_thumbnail_url`, `default_image_path`, `attributes` | `category_slug → product_categories(slug)` | Public `SELECT` where `is_active AND NOT is_archived`; admin full CRUD |
| `product_age_groups` | `id` | `product_id`, `slug`, `label`, `min_age`, `max_age`, `is_active` | `product_id → products(id) ON DELETE CASCADE` | Public `SELECT` for active parent products; admin full CRUD |
| `product_variations` | `id` | `product_id`, `age_group_id`, `sku` (UNIQUE), `material` (`standard`/`paper`/`reusable`/`bundle`), `edition_type` (`standard`/`customized`), `price_inr`, `discount_price_inr`, `mrp_inr`, `stock_qty`, `low_stock_threshold`, `requires_name`, `requires_photo`, `freebies`, `is_active` | `product_id → products(id) CASCADE`; `age_group_id → product_age_groups(id) SET NULL` | Public `SELECT` for active rows & products; admin full CRUD |
| `product_images` | `id` | `product_id`, `variation_id`, `age_group_id`, `image_role`, `storage_bucket`, `storage_path`, `thumbnail_path`, `public_url`, `thumbnail_url`, `sort_order`, `is_primary` | `product_id → products CASCADE`; `age_group_id → product_age_groups CASCADE`; `variation_id → product_variations SET NULL` | Public `SELECT` for active products; admin full CRUD |
| `product_included_items` | `id` | `product_id`, `name`, `quantity` | `product_id → products CASCADE` | Public `SELECT` for active products; admin full CRUD |
| `site_content` | `id` | `content_key` (UNIQUE), `content_type` (`hero_slide`/`promo_banner`/`section_header`/`featured_config`), `title`, `subtitle`, `image_url`, `image_path`, `gallery`, `metadata`, `sort_order`, `is_active` | — | Public `SELECT` where `is_active = true`; admin full CRUD |
| `inventory_adjustments` | `id` | `product_id`, `product_variation_id`, `variant_id` *(legacy)*, `delta`, `previous_qty`, `new_qty`, `reason`, `order_ref`, `changed_by` | `product_id → products SET NULL`; `product_variation_id → product_variations CASCADE` | Admin only |

## 2. Orders, Fulfillment & Procurement

| Table | PK | Key Columns | Foreign Keys | RLS Access |
|---|---|---|---|---|
| `order_daily_counters` | date/counter | Daily sequence generator for `HB-YYYYMMDD-0001` | — | Internal (`next_hb_order_number()`) |
| `orders` | `id` | `order_number` (UNIQUE), `idempotency_key` (UNIQUE), `user_id`, `customer_name`, `customer_email`, `customer_phone`, `billing_address`, `subtotal_amount`, `combo_discount`, `combo_summary`, `coupon_code`, `coupon_discount`, `manual_discount`, `points_redeemed`, `points_discount`, `shipping_amount`, `packing_amount`, `total_amount`, `order_status`, `payment_status`, `payment_method`, `order_source`, `production_stage`, `courier_name`, `tracking_number`, `tracking_url`, `stock_deducted` | `user_id → auth.users(id) SET NULL` | Zero anon `SELECT`; admin full CRUD; customers read own via `get_my_orders()` |
| `order_items` | `id` | `order_id`, `product_id`, `product_variation_id`, `age_group_id`, `item_kind`, `product_type`, `product_name_snapshot`, `quantity`, `unit_price`, `total_price`, `child_name`, `child_age`, `child_photo_path`, `customization_details`, *(legacy empty: `theme_id`, `variant_id`, `legacy_item_id`)* | `order_id → orders CASCADE`; `product_id → products SET NULL`; `product_variation_id → product_variations SET NULL`; `age_group_id → product_age_groups SET NULL` | Verified email customer `SELECT` own items; admin full CRUD |
| `order_status_history` | `id` | `order_id`, `old_status`, `new_status`, `note`, `changed_by` | `order_id → orders CASCADE` | Admin only |
| `production_history` | `id` | `order_id`, stage/notes history | `order_id → orders CASCADE` | Admin only |
| `raw_materials` | `id` | `name`, `category`, `unit`, `current_qty`, `min_stock_level`, `unit_cost`, `is_active` | — | Admin only |
| `raw_material_movements` | `id` | `material_id`, `movement_type` (`purchase`/`consumption`/`adjustment`), `unit_cost`, `total_cost` | `material_id → raw_materials CASCADE` | Admin only |

## 3. Customers, CRM, Loyalty & Reviews

| Table | PK | Key Columns | Foreign Keys | RLS Access |
|---|---|---|---|---|
| `customer_profiles` | `auth_user_id` | `auth_user_id`, `email`, `full_name`, `mobile`, `mobile_updated_at`, `address`, `updated_at` | `auth_user_id → auth.users CASCADE` | User reads own; admin reads all; mutations via RPC |
| `bee_points_customers` | `id` | `auth_user_id`, `mobile` (UNIQUE), `email`, `name`, `points`, `total_orders`, `total_spent` | `auth_user_id → auth.users SET NULL` | Admin full CRUD; user reads own via `get_my_bee_points()` |
| `bee_points_transactions` | `id` | `customer_id`, `order_id`, `tx_type` (`earn`/`redeem`/`adjust`/`refund`/`reversal`/`expired`), `points_delta`, `order_ref` | `customer_id → bee_points_customers CASCADE`; `order_id → orders SET NULL` | Admin only |
| `customer_enquiries` | `id` | `name`, `email`, `phone`, `source`, `status`, `message`, `next_followup_at` | — | Public insert via `submit_website_enquiry()` RPC; admin full CRUD |
| `enquiry_followups` | `id` | `enquiry_id`, `status`, `note`, `followup_at` | `enquiry_id → customer_enquiries CASCADE` | Admin only |
| `customer_reviews` | `id` | `name`, `location`, `category`, `product_id`, `product_name`, `overall_rating`, `parent_quote`, `media_link`, `status` (`pending`/`approved`/`rejected`), `is_featured`, `is_visible` | — | Public `INSERT` (`status='pending'` enforced); public reads approved via `get_approved_reviews()`; admin full CRUD |

## 4. Marketing, Promotions & Finance

| Table | PK | Key Columns | Foreign Keys | RLS Access |
|---|---|---|---|---|
| `bundle_pricing_rules` | `id` | `category_slug`, `edition_type` (`standard`/`customized`/`any`), `label`, `min_qty`, `combo_price`, `savings_hint`, `is_active` | `category_slug → product_categories(slug)` | Public `SELECT` active; admin full CRUD |
| `coupons` | `code` | `code`, `discount_type` (`percent`/`flat`), `discount_value`, `min_order_amount`, `max_discount`, `usage_limit`, `used_count`, `per_customer_limit`, `is_first_order_only`, `category_slug`, `product_id`, `expires_at`, `is_active` | `category_slug → product_categories SET NULL`; `product_id → products SET NULL` | Admin only (checkout validates via `validate_coupon` / `create_store_order`) |
| `coupon_usages` | `id` | `coupon_code`, `order_id`, `customer_email`, `customer_phone`, `discount_amount`, `status` (`applied`/`reversed`) | `coupon_code → coupons RESTRICT`; `order_id → orders CASCADE` | Admin only |
| `abandoned_carts` | `id` | `session_key` (UNIQUE), `cart_value`, `item_count`, `reminder_count`, `status` | — | Public upsert via `upsert_abandoned_cart()` RPC; admin full CRUD |
| `marketing_campaigns` | `id` | `name`, `channel`, `utm_campaign` (UNIQUE), `budget_inr`, `status` | — | Admin only |
| `referral_codes` | `id` | `friend_discount_inr`, `reward_points`, `usage_limit`, `used_count` | — | Admin only |
| `order_expenses` | `id` | `order_id`, `printing_cost`, `binding_cost`, `packaging_cost`, `stationery_cost`, `shipping_cost`, `other_cost` | `order_id → orders CASCADE` | Admin only |
| `operating_expenses` | `id` | `category`, `amount`, `description`, `payment_method`, `expense_date`, receipt path | — | Admin only |

## 5. Notifications, Analytics, Security & Configuration

| Table | PK | Key Columns | Foreign Keys | RLS Access |
|---|---|---|---|---|
| `notification_logs` | `id` | `order_id`, `notification_type`, `recipient`, `delivery_status`, `attempts` | `order_id → orders CASCADE` | Verified email customer reads own email statuses; admin full CRUD |
| `telegram_notifications` | `id` | `channel`, `event_type`, `dedupe_key` (UNIQUE), `related_order_id`, `related_user_id`, `status`, `attempts`, `max_attempts`, `message_text` | `related_order_id → orders SET NULL`; `related_user_id → auth.users SET NULL` | Admin read/update; writes via Edge `service_role` |
| `daily_summary_runs` | `id` | Run status (`running`/`sent`/`failed`/`skipped`) & date tracking | — | Admin read; writes via Edge `service_role` |
| `automation_rules` | `rule_key` | `rule_key`, `label`, `channel`, `delay_hours`, `requires_consent`, `is_enabled` | — | Admin full CRUD |
| `automation_logs` | `id` | `rule_key`, `dedupe_key` (UNIQUE), `status` | `rule_key → automation_rules CASCADE` | Admin full CRUD |
| `analytics_sessions` | `session_id` | `session_id`, `visitor_id`, `is_returning`, `started_at`, `last_seen_at`, `duration_seconds`, `landing_page`, `exit_page`, `pages_visited`, `traffic_source`, `utm_*`, `device_type`, `user_id` | `user_id → auth.users SET NULL` | Public ingestion via RPC; admin read |
| `analytics_events` | `id` | `event_id` (UNIQUE), `session_id`, `event_name`, `page_path`, `product_id`, `user_id`, `created_at` | `session_id → analytics_sessions CASCADE`; `user_id → auth.users SET NULL` | Public ingestion via RPC; admin read |
| `api_rate_limits` | `(bucket, rate_key)` | `bucket`, `rate_key`, `window_start`, `hits` | — | `service_role` only (`REVOKE ALL` from PUBLIC/anon/authenticated) |
| `admin_allowlist` | `email` | `email`, `role` (`owner`/`admin`), `display_name`, `is_active` | — | Authenticated reads own row; admins read directory; owner manages via `admin_manage_allowlist()` |
| `store_settings` | `key` | `key`, `category`, `value_json`, `description`, `is_public`, `updated_by` | — | Public reads `is_public = true` rows; admin full CRUD |

## 6. Storage Buckets & Scheduled Jobs

- **Storage Buckets:**
  - `product-images` (public, 5 MB max, webp/jpeg/png) — 166 objects (`charts/`, `divine-stories/`, `return-gifts/`), **0 unreferenced**.
  - `child-photos` (private, 5 MB max, jpeg/png/webp) — 1 object, signed URLs only.
  - `expense-receipts` (private, 10 MB max, jpeg/png/webp/pdf) — 0 objects, admin-only signed URLs.
- **Cron Jobs (`pg_cron`):**
  - `hbl-daily-telegram-summary` (`30 15 * * *` UTC = 21:00 IST) → Edge Function `daily-summary`
  - `hbl-activity-digest-daily-9pm` (`30 15 * * *` UTC = 21:00 IST) → Edge Function `telegram-notify`
  - `hbl-analytics-retention-weekly` (`0 22 * * 6` UTC) → `public.cleanup_old_analytics(90)`
