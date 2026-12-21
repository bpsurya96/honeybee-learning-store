# HoneyBee Learning — Supabase Schema Reference

**Project Ref:** `ahoxenaspjpnddpnctss` (PostgreSQL 17.12)  
**Single Database:** All storefront, CRM, Inventory, Orders, Analytics, Reviews, Loyalty, and Settings data share one normalized `public` schema with RLS enabled on every table.

## Entity Overview

| Domain | Tables |
|---|---|
| Access Control | `admin_allowlist` |
| Catalog & Inventory | `product_categories`, `themes`, `product_variants`, `legacy_catalog_items`, `inventory_adjustments` |
| CRM & Enquiries | `crm_enquiries`, `crm_enquiry_followups` |
| Orders & Fulfilment | `orders`, `order_items`, `order_status_history` |
| Customers & Bee Points | `bee_points_customers`, `bee_points_transactions` |
| Reviews | `customer_reviews` |
| Analytics | `analytics_sessions`, `analytics_events` |
| Configuration | `store_settings` |
| Private Storage | `storage.buckets` → `child-photos` (`public = false`, 5 MB max, JPEG/PNG/WebP) |

## Relationships

- `product_variants.theme_id` → `themes.id` (`ON DELETE CASCADE`)
- `inventory_adjustments.variant_id` → `product_variants.id` (`ON DELETE CASCADE`)
- `order_items.order_id` → `orders.id` (`ON DELETE CASCADE`)
- `order_items.variant_id` → `product_variants.id` (`ON DELETE SET NULL`)
- `order_items.legacy_item_id` → `legacy_catalog_items.id` (`ON DELETE SET NULL`)
- `order_status_history.order_id` → `orders.id` (`ON DELETE CASCADE`)
- `orders.customer_id` → `bee_points_customers.id` (`ON DELETE SET NULL`)
- `bee_points_transactions.customer_id` → `bee_points_customers.id` (`ON DELETE CASCADE`)
- `bee_points_transactions.order_id` → `orders.id` (`ON DELETE SET NULL`)
- `crm_enquiries.customer_id` → `bee_points_customers.id` (`ON DELETE SET NULL`)
- `crm_enquiries.assigned_to` → `admin_allowlist.email` (`ON DELETE SET NULL`)
- `crm_enquiries.converted_order_id` → `orders.id` (`ON DELETE SET NULL`)
- `crm_enquiry_followups.enquiry_id` → `crm_enquiries.id` (`ON DELETE CASCADE`)
- `analytics_events.session_id` → `analytics_sessions.session_id` (`ON DELETE CASCADE`)

## Key Security & RLS Rules

- **Public (`anon`):**
  - Can `SELECT` active `themes`, active `product_variants`, active `product_categories`, active `legacy_catalog_items`, and `store_settings` where `is_public = true`.
  - Can `INSERT` into `customer_reviews` only when `status = 'pending'`.
  - Can call public RPCs: `get_approved_reviews`, `get_bee_points_leaderboard`, `lookup_bee_points`, `record_analytics_event`, `update_analytics_heartbeat`, `submit_public_enquiry`.
- **Authenticated Customers:**
  - Can read only their own `orders`, `order_items`, `order_status_history`, and `get_my_bee_points()`.
  - Can upload/read/delete only their own folder in private bucket `child-photos`.
- **Active Admins (`public.is_hbl_admin()`):**
  - Full CRUD across operational tables via RLS & SECURITY DEFINER RPCs.
  - Can read private `child-photos` via 5-minute signed URLs.
- **Owners (`public.is_hbl_owner()`):**
  - Can add/edit/deactivate/remove other accounts via `admin_manage_allowlist(...)` (cannot remove or downgrade themselves).
