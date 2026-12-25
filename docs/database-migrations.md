# HoneyBee Learning — Database Migrations & Rollback Guide

**Supabase Project Ref:** `ahoxenaspjpnddpnctss` (PostgreSQL 17)

## Migration History

| Version | File | Summary |
|---|---|---|
| `20261221000001` | `supabase/migrations/20261221000001_initial_v2_schema.sql` | Initial catalog, Bee Points, reviews, analytics, admin allowlist |
| `20261221000002` | `supabase/migrations/20261221000002_seed_catalog.sql` | Initial catalog seed |
| `20261221000003` | `supabase/migrations/20261221000003_modular_admin_schema.sql` | `product_categories`, `store_settings`, allowlist/review flags, dashboard & analytics RPCs |
| `20261221000004` | `supabase/migrations/20261221000004_new_order_system.sql` | Form-driven order schema, sequential `HB-YYYYMMDD-0001`, idempotency, `notification_logs`, WhatsApp-free funnel |
| `20261221000005` | `supabase/migrations/20261221000005_legacy_items_in_orders.sql` | Support Divine Stories, Ocean Kits & Return Gifts in `create_store_order` |
| `20261222000001` | `supabase/migrations/20261222000001_material_and_cart_orders.sql` | Paper/Reusable material & cart order support |
| `20261222000002` | `supabase/migrations/20261222000002_coupons_and_points_checkout.sql` | `public.coupons`, `validate_coupon`, coupon & Bee Points checkout columns |
| `20261223000001` | `supabase/migrations/20261223000001_dynamic_catalog_and_storage.sql` | Unified `products`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, Storage bucket policies |
| `20261223000002` | `supabase/migrations/20261223000002_seed_dynamic_catalog.sql` | Seed unified catalog |
| `20261224000001` | `supabase/migrations/20261224000001_telegram_monitoring_and_activity.sql` | `telegram_notifications`, `daily_summary_runs`, `user_id` on analytics, `cleanup_old_analytics`, Telegram-first `create_store_order` |
| `20261224000002` | `supabase/migrations/20261224000002_update_theme_ai_covers.sql` | Update theme AI storybook covers |
| `20261224000003` | `supabase/migrations/20261224000003_activity_digest_daily_9pm_ist.sql` | Daily 9 PM IST activity digest schedule config |
| `20261225000001` | `supabase/migrations/20261225000001_update_support_email.sql` | Standardize `store_settings` email to `support@honeybeelearning.co.in` |
| `20261225000002` | `supabase/migrations/20261225000002_order_tracking_rls_and_status_email.sql` | Courier/tracking columns, `bee_points_awarded`, customer read-own RLS, `email_status_update` log type |
| `20261225000003` | `supabase/migrations/20261225000003_admin_finance_and_expenses.sql` | Admin-only `order_expenses` and `operating_expenses` tables |
| `20261225000004` | `supabase/migrations/20261225000004_update_hulk_ai_cover.sql` | Update Hulk AI cover (uncommitted local file preserved) |
| `20261225000005` | `supabase/migrations/20261225000005_phase1_security_and_integrity.sql` | Verified Google auth for Bee Points redemption, `coupon_usages` + atomic usage limits, idempotent Bee Points refund on cancel, safe input casts, `support@honeybeelearning.co.in` fallback |
| `20261225000006` | `supabase/migrations/20261225000006_phase2_inventory_archive_and_stock.sql` | Product archiving (`is_archived`), product-level stock tracking (`products.stock_qty`), `admin_adjust_product_stock`, `admin_duplicate_product`, `admin_bulk_update_prices` |
| `20261225000007` | `supabase/migrations/20261225000007_phase3_orders_and_production.sql` | 7-stage order workflow + `refunded`, dispatch/cancellation fields, `production_history`, `admin_update_production`, `admin_update_order_dispatch_meta`, `admin_bulk_update_order_status` |
| `20261225000008` | `supabase/migrations/20261225000008_phase4_crm_and_enquiries.sql` | `customer_enquiries`, `enquiry_followups`, `submit_website_enquiry` RPC, configurable `crm_segmentation_rules` |
| `20261225000009` | `supabase/migrations/20261225000009_phase5_analytics_bi.sql` | `get_v2_bi_analytics(p_from, p_to, p_source)` RPC for funnel, traffic/AI revenue attribution, product & customer BI |
| `20261225000010` | `supabase/migrations/20261225000010_phase6_finance_receipts.sql` | Private `expense-receipts` Storage bucket, `operating_expenses.receipt_path`, salaries/rent/electricity categories |
| `20261225000011` | `supabase/migrations/20261225000011_phase7_marketing_and_abandoned_carts.sql` | `marketing_campaigns`, `referral_codes`, consent-gated `abandoned_carts` + `upsert_abandoned_cart`, `automation_rules`, `automation_logs`, coupon category/product scope |
| `20261225000012` | `supabase/migrations/20261225000012_phase8_procurement.sql` | `raw_materials`, `raw_material_movements`, `admin_record_material_movement` RPC (strictly separate from finished-product inventory) |

## Applying `20261225000005` Safely

Review and apply manually via Supabase Dashboard SQL Editor or `supabase db push` **only after approving production changes**.

### Rollback Notes for `20261225000005`
- To revert RPC bodies only: re-apply `create_store_order` from `20261224000001` and `admin_update_order` from `20261225000002`. *(Warning: reverting `create_store_order` re-introduces the anonymous Bee Points drain issue.)*
- New columns on `coupons` and table `coupon_usages` are additive and safe to leave in place.
