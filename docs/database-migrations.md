# HoneyBee Learning — Database Migrations & Rollback Guide

## Applied Migrations (`ahoxenaspjpnddpnctss`)

| Version | File | Summary | Destructive? |
|---|---|---|:---:|
| `20261221000001` | `supabase/migrations/20261221000001_initial_v2_schema.sql` | Initial v2 schema (13 tables, private `child-photos` bucket, RLS, core RPCs) | No |
| `20261221000002` | `supabase/migrations/20261221000002_seed_catalog.sql` | Seed 20 themes, 109 variants, 29 legacy catalog items | No |
| `20261221000003` | `supabase/migrations/20261221000003_modular_admin_schema.sql` | Additive modular admin schema: `product_categories`, `crm_enquiries`, `crm_enquiry_followups`, `store_settings`, fulfilment & review flags, indexes, dashboard/analytics/allowlist RPCs | No |

## Impact Review of `20261221000003`

- **Tables Created (4):** `product_categories`, `crm_enquiries`, `crm_enquiry_followups`, `store_settings` (all with RLS enabled).
- **Tables Modified (4, additive only):**
  - `admin_allowlist`: added `display_name`, `is_active`, `updated_at`
  - `orders`: added `customer_id`, `courier_name`, `tracking_number`, `tracking_url`, `fulfilled_at`, `cancelled_reason`
  - `bee_points_transactions`: added nullable FK `order_id → orders(id)`
  - `customer_reviews`: added `is_featured`, `is_visible`, `moderated_by`, `moderated_at`
- **Data Impact:** Zero rows modified or deleted in existing tables.
- **Seeded Defaults:** 6 category rows in `product_categories`, 5 non-secret config rows in `store_settings`.

## Rollback SQL for `20261221000003` (Emergency Only)

> **Warning:** Only execute rollback statements for newly created tables if you have exported any data written to them since deployment.

```sql
DROP FUNCTION IF EXISTS public.get_v2_analytics_dashboard(INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.get_v2_dashboard_summary(INTEGER);
DROP FUNCTION IF EXISTS public.admin_update_order_details(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_link_enquiry_customer(UUID);
DROP FUNCTION IF EXISTS public.submit_public_enquiry(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, DATE, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.admin_manage_allowlist(TEXT, TEXT, TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.is_hbl_owner();

DROP TABLE IF EXISTS public.crm_enquiry_followups;
DROP TABLE IF EXISTS public.crm_enquiries;
DROP TABLE IF EXISTS public.store_settings;
DROP TABLE IF EXISTS public.product_categories;

ALTER TABLE public.customer_reviews
  DROP COLUMN IF EXISTS is_featured,
  DROP COLUMN IF EXISTS is_visible,
  DROP COLUMN IF EXISTS moderated_by,
  DROP COLUMN IF EXISTS moderated_at;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS customer_id,
  DROP COLUMN IF EXISTS courier_name,
  DROP COLUMN IF EXISTS tracking_number,
  DROP COLUMN IF EXISTS tracking_url,
  DROP COLUMN IF EXISTS fulfilled_at,
  DROP COLUMN IF EXISTS cancelled_reason;

ALTER TABLE public.admin_allowlist
  DROP COLUMN IF EXISTS display_name,
  DROP COLUMN IF EXISTS is_active,
  DROP COLUMN IF EXISTS updated_at;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261221000003';
```
