# HoneyBee Learning Store — End-to-End QA Architecture Reference

**Audit Commit:** `8bc6fc1fae07971e3e61644a6f3f9c8107b5efa5` (`main`)
**Supabase Project:** `ahoxenaspjpnddpnctss` (PostgreSQL 17, RLS on all 38 active `public.*` tables)
**Frontend Stack:** Astro 5 (static output, 53 built pages) + Vanilla JS + CSS design system
**Backend Stack:** Supabase PostgreSQL + PostgREST RPCs + Storage (3 buckets) + 3 Deno Edge Functions (`order-notifications`, `telegram-notify`, `daily-summary`)

---

## 1. End-to-End Data Flow

```mermaid
flowchart LR
  UI["Customer Storefront (Astro 5 Static HTML)"] --> JS["Client JS Modules (catalog-api, product-dynamic, cart, auth, tracker)"]
  JS --> Local["Browser Storage (localStorage hbl_v3_cart + IndexedDB hbl_cart_photos_v1)"]
  JS --> Supa["Supabase JS / REST Client (anon publishable key)"]
  Supa --> Auth["Google OAuth (auth.users)"]
  Supa --> RPC["PostgREST / SECURITY DEFINER RPCs"]
  Supa --> Store["Supabase Storage (product-images, child-photos, expense-receipts)"]
  RPC --> DB["PostgreSQL 17 (38 active tables + RLS)"]
  JS --> EF["Edge Functions (order-notifications, telegram-notify, daily-summary)"]
  EF --> Ext["Resend Email / Telegram Bot API / FormSubmit (guest photos)"]
  Admin["Admin Portal (/admin/*, 14 modules, Google OAuth + is_hbl_admin())"] --> AdminJS["js/admin/*.js"]
  AdminJS --> Supa
```

> **Key Architectural Observations:**
> - **Customer & Admin share one Supabase project (`ahoxenaspjpnddpnctss`)** — there is no separate local or staging database configured in this repo.
> - **No price fields are trusted from the browser** at checkout: `cart.js` sends only IDs/quantities/flags to `create_store_order(...)`, which re-prices from PostgreSQL.
> - **Identity is fragmented across 4 structures:** `auth.users` (Google OAuth), `customer_profiles` (saved mobile + 30-day cooldown + unused `email`), `bee_points_customers` (points wallet + `UNIQUE mobile` + nullable `auth_user_id`), and `orders` (no `user_id` or `customer_id`, only contact snapshots).
> - **Legacy remnants still coexist** with the unified catalog: `src/pages/product.astro` + `js/product.js` (JSON files in `data/`), `src/pages/products/[slug].astro` (`product-order.js` / `collection-order.js` fallbacks), and `supabase/sql/` ad-hoc scripts outside `supabase/migrations/`.

---

## 2. Feature-to-Backend Dependency Map

| Feature | Customer Entry Point | JS Handler | Local / Browser State | Supabase Table(s) | RPC / Edge Function | Storage Bucket | Admin Page |
|---|---|---|---|---|---|---|---|
| Homepage & Hero Carousel | `src/pages/index.astro`, `HeroCarousel.astro` | `js/home-themes.js`, `js/catalog-api.js` | None | `site_content`, `products`, `product_categories`, `product_variations`, `product_images` | PostgREST `SELECT` | `product-images` (public) | `/admin/content`, `/admin/inventory` |
| Unified Catalog & Filters | `src/pages/products.astro`, `theme-books.astro`, `ocean-kits.astro`, `divine-stories.astro`, `return-gifts.astro`, `charts.astro` | `js/products-catalog-dynamic.js`, `js/*-dynamic.js`, `js/catalog-api.js` | None | `products`, `product_categories`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `bundle_pricing_rules` | PostgREST `SELECT` | `product-images` (public) | `/admin/inventory`, `/admin/marketing` |
| Dynamic Product Detail | `src/pages/products/detail.astro` | `js/product-dynamic.js` | `localStorage.hbl_v3_cart`, `IndexedDB.hbl_cart_photos_v1` | `products` + child tables | PostgREST `SELECT` | `child-photos` (uploaded at checkout if signed in) | `/admin/inventory` |
| Static Product Detail (`[slug]`) | `src/pages/products/[slug].astro` | `js/product-order.js`, `js/collection-order.js` | `hbl_v3_cart`, `hbl_cart_photos_v1` | `products` (fallback: dropped `product_variants` / `legacy_catalog_items`) | PostgREST `SELECT` | — | `/admin/inventory` |
| Return Gift Custom Builder | `src/components/ReturnGiftCustomBuilder.astro` | Inline script | `hbl_v3_cart` | `products` (`return_gifts`) | PostgREST `SELECT` | — | `/admin/orders` |
| Cart, Combos, Coupons & Bee Points | `src/pages/cart.astro` | `js/cart.js` | `hbl_v3_cart`, `hbl_saved_mobile`, `hbl_cart_sess_key`, `hbl_last_order`, `hbl_cart_photos_v1` | `bundle_pricing_rules`, `coupons`, `coupon_usages`, `bee_points_customers`, `bee_points_transactions`, `abandoned_carts` | `validate_coupon`, `get_my_profile`, `get_my_bee_points`, `upsert_abandoned_cart`, `create_store_order` | `child-photos` (private; signed-in only) | `/admin/orders`, `/admin/marketing`, `/admin/loyalty` |
| Order Creation & Notifications | `src/pages/cart.astro` → `order-confirmation.astro` | `js/cart.js` | `sessionStorage.hbl_last_order` | `orders`, `order_items`, `order_daily_counters`, `order_status_history`, `notification_logs`, `telegram_notifications` | `create_store_order`, EF `order-notifications`, EF `telegram-notify`, FormSubmit | `child-photos` (private) | `/admin/orders`, `/admin/production`, `/admin/settings` |
| Google OAuth & Session | `src/pages/login.astro`, `SiteHeader.astro` | `js/auth.js` | `sessionStorage.hbl_v2_auth_return`, Supabase session | `auth.users`, `admin_allowlist` | Supabase Auth OAuth | — | All `/admin/*` via `js/admin/core.js` |
| Customer Profile & 30-Day Mobile | `src/pages/profile.astro` | Inline script | `hbl_saved_mobile`, `hbl_saved_mobile_updated_at` | `customer_profiles`, `bee_points_customers` | `get_my_profile`, `update_my_profile_mobile`, `get_my_bee_points`, `lookup_bee_points` | — | `/admin/crm` |
| My Orders | `src/pages/my-orders.astro` | Inline script | None | `orders`, `order_items`, `notification_logs` | PostgREST `SELECT`, `get_my_bee_points` | `child-photos` (signed URL) | `/admin/orders` |
| Enquiries | `src/pages/enquiry.astro` | Inline script | None | `customer_enquiries`, `enquiry_followups` | `submit_website_enquiry` | — | `/admin/crm` |
| Reviews | `src/pages/reviews.astro`, `write-review.astro`, `HomeReviews.astro` | Inline script | None | `customer_reviews` | `get_approved_reviews`, direct `INSERT` (`pending`) | — | `/admin/reviews` |
| First-Party Analytics | `src/layouts/BaseLayout.astro` (excluded from `/admin/*`) | `js/tracker.js` | `hbl_vid`, `hbl_sid*`, `hbl_attr`, `hbl_event_queue` | `analytics_sessions`, `analytics_events` | `record_analytics_event`, `update_analytics_heartbeat`, EF `telegram-notify` | — | `/admin/analytics`, `/admin` |
| Admin Dashboard | `src/pages/admin/index.astro` | `js/admin/dashboard.js` | None | `orders`, `products`, `analytics_*` | `get_v2_dashboard_summary` | — | `/admin` |
| Admin Media Library | `src/pages/admin/media.astro` | `js/admin/media.js`, `js/admin/media-library.js` | None | `products`, `product_images`, `product_included_items`, `site_content`, `product_categories` | `is_storage_path_referenced` | `product-images`, `child-photos` | `/admin/media` |
| Admin Production | `src/pages/admin/production.astro` | `js/admin/production.js` | None | `orders`, `production_history` | `admin_update_production` | — | `/admin/production` |
| Admin Procurement | `src/pages/admin/procurement.astro` | `js/admin/procurement.js` | None | `raw_materials`, `raw_material_movements`, `orders` | `admin_record_material_movement`, EF `telegram-notify` | — | `/admin/procurement` |
| Admin Finance | `src/pages/admin/finance.astro` | `js/admin/finance.js` | None | `orders`, `order_items`, `order_expenses`, `operating_expenses` | PostgREST CRUD | `expense-receipts` (private) | `/admin/finance` |
| Admin Settings | `src/pages/admin/settings.astro` | `js/admin/settings.js` | None | `store_settings`, `admin_allowlist`, `telegram_notifications` | `is_hbl_owner`, `admin_manage_allowlist`, EF `telegram-notify`, EF `daily-summary` | — | `/admin/settings` |

---

## 3. Admin Portal Layout & Protection Architecture

- **14 Admin Routes:** `/admin`, `/admin/analytics`, `/admin/inventory`, `/admin/media`, `/admin/orders`, `/admin/production`, `/admin/procurement`, `/admin/crm`, `/admin/marketing`, `/admin/loyalty`, `/admin/reviews`, `/admin/finance`, `/admin/content`, `/admin/settings`.
- **Shared shell:** `src/layouts/AdminLayout.astro` + `js/admin/core.js`.
- **Public tracking exclusion verified at runtime:** `window.HBLTracker === undefined` on all 14 routes.
- **Database-level gate:** Every admin table and RPC enforces `public.is_hbl_admin()` (or `public.is_hbl_owner()` for `admin_allowlist` management). Client-side `ADMIN_EMAILS` in `js/supabase-config.js` is UI-only convenience.
