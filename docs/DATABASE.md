# HoneyBee Learning Store — Database Schema Reference

**Supabase Project Ref:** `ahoxenaspjpnddpnctss` (PostgreSQL 17, RLS enabled on all public tables)

## Tables by Domain

| Domain | Tables | Access Summary |
|---|---|---|
| Access Control | `admin_allowlist` | Active admins read directory; owners manage via RPC |
| Unified Catalog & Content | `product_categories`, `products`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `inventory_adjustments` | Public `SELECT` on active catalog/content; admin full CRUD; audit log admin-only |
| Orders & Notifications | `order_daily_counters`, `orders`, `order_items`, `order_status_history`, `notification_logs`, `telegram_notifications`, `daily_summary_runs` | Zero anon `SELECT`; authenticated customer reads own orders/items/email status; admin full access |
| Promotions & Loyalty | `coupons`, `coupon_usages`, `bee_points_customers`, `bee_points_transactions` | Admin full access; checkout validates via `validate_coupon` / `create_store_order`; customer reads own balance via `get_my_bee_points` |
| Finance (Admin Only) | `order_expenses`, `operating_expenses` | Strictly `public.is_hbl_admin()` only — never exposed to customers or emails |
| Reviews | `customer_reviews` | Public `INSERT` (pending) & approved reads via `get_approved_reviews`; admin moderation |
| Analytics & Tracking | `analytics_sessions`, `analytics_events` | Public ingestion via `record_analytics_event`; admin read-only dashboards |
| Configuration | `store_settings` | Public settings selectively readable; admin full write |

## Key Transactional Guarantees

- Sequential order numbers (`HB-YYYYMMDD-0001`) via `order_daily_counters` + `next_hb_order_number()`.
- Idempotent order creation via `orders.idempotency_key UNIQUE`.
- Server-side authoritative pricing & stock deduction in `create_store_order`.
- Verified Google OAuth match required for redeeming Bee Points in `create_store_order` (migration `20261225000005`).
- Atomic coupon row locking (`FOR UPDATE`), `used_count` increment, and `coupon_usages` audit tracking (`20261225000005`).
- Idempotent stock restore, Bee Points refund, and coupon usage reversal on order cancellation in `admin_update_order` (`20261225000005`).
