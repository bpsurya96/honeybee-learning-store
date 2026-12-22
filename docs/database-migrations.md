# HoneyBee Learning — Database Migrations & Rollback Guide

## Applied Migrations (`ahoxenaspjpnddpnctss`)

| Version | File | Summary |
|---|---|---|
| `20261221000001` | `supabase/migrations/20261221000001_initial_v2_schema.sql` | Initial catalog, Bee Points, reviews, analytics, admin allowlist |
| `20261221000002` | `supabase/migrations/20261221000002_seed_catalog.sql` | Seed 20 themes, 109 variants, 29 legacy catalog items |
| `20261221000003` | `supabase/migrations/20261221000003_modular_admin_schema.sql` | `product_categories`, `store_settings`, allowlist & review flags, dashboard/analytics RPCs |
| `20261221000004` | `supabase/migrations/20261221000004_new_order_system.sql` | Clean new form-driven order schema, sequential `HB-YYYYMMDD-0001`, idempotency, `notification_logs` outbox, theme gallery/featured metadata, WhatsApp-free funnel |

## Changes in `20261221000004_new_order_system.sql`

### Removed (Obsolete Order / WhatsApp Enquiry Objects)
- **Tables dropped:** `crm_enquiry_followups`, `crm_enquiries`, old `order_status_history`, old `order_items`, old `orders`.
- **RPCs dropped:** `place_order`, `mark_order_email_status`, `admin_update_order_status`, `admin_update_order_details`, `submit_public_enquiry`, `admin_link_enquiry_customer`.
- **Settings row removed:** `whatsapp_config`.

### Preserved
- `themes` (enhanced with `is_featured`, `features`, `sample_pages`, `custom_fields`, real `gallery_urls`), `product_variants` (109 rows), `product_categories` (6 rows), `legacy_catalog_items` (29 rows), `inventory_adjustments`, `customer_reviews`, `bee_points_customers`, `bee_points_transactions`, `admin_allowlist`, `store_settings`, `analytics_sessions`, `analytics_events`.

### Newly Created
- `order_daily_counters` (atomic daily counter for `HB-YYYYMMDD-0001`)
- `orders` (`id`, `order_number`, `idempotency_key`, `customer_name`, `customer_email`, `customer_phone`, `total_amount`, `order_status`, `payment_status`, `customer_notes`, `admin_notes`, `stock_deducted`, attribution columns, timestamps)
- `order_items` (`id`, `order_id`, `theme_id`, `variant_id`, `product_name_snapshot`, `product_type`, `age_band`, `child_age`, `child_name`, `quantity`, `unit_price`, `total_price`, `customization_details`, `created_at`)
- `order_status_history`
- `notification_logs` (`order_id`, `notification_type`, `recipient`, `delivery_status`, `attempts`, `error_message`, `provider_message_id`, `sent_at`, `UNIQUE(order_id, notification_type)`)
- **RPCs:** `next_hb_order_number()`, `create_store_order(...)`, `admin_update_order(...)`, updated `record_analytics_event(...)`, `get_v2_dashboard_summary(...)`, `get_v2_analytics_dashboard(...)`.

## Deployment Instructions (Fresh DB)

Run all 4 migrations in numeric order (`000001` → `000004`), then deploy the Edge Function and set secrets as documented in `docs/order-system-setup.md`.

## Rollback Notes

Because `000004` intentionally replaces the old order/enquiry schema (no historical order/enquiry data needed), rolling back should only be done before live orders exist by restoring from backup or re-running `000001` + `000003` order sections.
