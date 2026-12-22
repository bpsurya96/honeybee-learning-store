# HoneyBee Learning — Supabase Schema Reference

**Project Ref:** `ahoxenaspjpnddpnctss` (PostgreSQL 17.12, 17 public tables, RLS enabled on all tables)

## Tables by Domain

| Domain | Tables |
|---|---|
| Access Control | `admin_allowlist` |
| Catalog & Inventory | `product_categories`, `themes`, `product_variants`, `legacy_catalog_items`, `inventory_adjustments` |
| Orders & Notifications | `order_daily_counters`, `orders`, `order_items`, `order_status_history`, `notification_logs` |
| Loyalty & Customers | `bee_points_customers`, `bee_points_transactions` |
| Reviews | `customer_reviews` |
| Analytics | `analytics_sessions`, `analytics_events` |
| Settings | `store_settings` |

## Order & Notification Guarantees

- **Unique Order Numbers:** `HB-YYYYMMDD-0001` generated atomically via `order_daily_counters`.
- **Order Statuses:** `pending`, `confirmed`, `processing`, `ready`, `completed`, `cancelled`.
- **Payment Statuses:** `unpaid`, `pending`, `paid`, `refunded`.
- **Idempotency:** `orders.idempotency_key UNIQUE` prevents duplicate orders on retries/double-clicks.
- **Trusted Pricing:** `create_store_order` ignores any client-supplied price and computes `unit_price` / `total_price` strictly from `product_variants` inside a transaction.
- **No Public Reads:** `anon` has zero `SELECT` access to `orders`, `order_items`, `order_status_history`, `notification_logs`, or `order_daily_counters`.
- **Duplicate Notification Prevention:** `notification_logs` enforces `UNIQUE (order_id, notification_type)` and the Edge Function claims rows atomically before calling Resend or Slack.
