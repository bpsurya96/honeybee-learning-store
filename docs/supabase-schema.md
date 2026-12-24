# HoneyBee Learning — Supabase Schema Reference

**Project Ref:** `ahoxenaspjpnddpnctss` (PostgreSQL 17, RLS enabled on all public tables)

## Tables by Domain

| Domain | Tables |
|---|---|
| Access Control | `admin_allowlist` |
| Unified Catalog & Content | `product_categories`, `products`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `inventory_adjustments` |
| Legacy Split Catalog (superseded) | `themes`, `product_variants`, `legacy_catalog_items` |
| Orders & Notifications | `order_daily_counters`, `orders`, `order_items`, `order_status_history`, `notification_logs`, `telegram_notifications`, `daily_summary_runs` |
| Promotions & Loyalty | `coupons`, `bee_points_customers`, `bee_points_transactions` |
| Reviews | `customer_reviews` |
| Analytics & Activity Tracking | `analytics_sessions` (with `user_id`, `ended_at`), `analytics_events` (with `user_id`) |
| Settings | `store_settings` |

## Order & Notification Guarantees

- **Unique Order Numbers:** `HB-YYYYMMDD-0001` generated atomically via `order_daily_counters`.
- **Order Statuses:** `pending`, `confirmed`, `processing`, `ready`, `completed`, `cancelled`.
- **Payment Statuses:** `unpaid`, `pending`, `paid`, `refunded`.
- **Idempotency:** `orders.idempotency_key UNIQUE` prevents duplicate orders on retries/double-clicks.
- **Trusted Pricing:** `create_store_order` ignores any client-supplied price/discount and computes authoritative totals server-side inside a transaction.
- **No Public Reads:** `anon` has zero `SELECT` access to `orders`, `order_items`, `order_status_history`, `notification_logs`, `telegram_notifications`, `daily_summary_runs`, `analytics_sessions`, `analytics_events`, or `order_daily_counters`.
- **Duplicate Notification Prevention:**
  - `notification_logs` enforces `UNIQUE (order_id, notification_type)` and atomically claims rows before calling Resend or Telegram.
  - `telegram_notifications` enforces `dedupe_key UNIQUE` across all channels.
  - `daily_summary_runs` uses `report_date DATE PRIMARY KEY` for idempotent daily reports in `Asia/Kolkata`.
- **Activity Tracking Privacy & Retention:** `record_analytics_event` binds `auth.uid()` server-side (never trusting client `user_id`), strips sensitive metadata keys defensively, and `cleanup_old_analytics(p_retention_days)` removes expired events/sessions/sent logs without touching orders or customer records.
