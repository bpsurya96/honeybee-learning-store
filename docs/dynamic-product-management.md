# Dynamic Product & Image Management — Architecture & Guide

## 1. Pre-Implementation Audit Summary

### Reused Components
- **Supabase Project & Auth**: `ahoxenaspjpnddpnctss`, Google OAuth, `public.admin_allowlist`, `public.is_hbl_admin()`, `public.is_hbl_owner()`
- **Orders, Payments, Loyalty & Reviews**: `orders`, `order_items`, `order_status_history`, `notification_logs`, `order_daily_counters`, `coupons`, `bee_points_*`, `customer_reviews`, `analytics_*`, `store_settings`
- **Private Storage**: `child-photos` bucket (strictly private, signed URLs only)
- **Admin Layout & Core**: `AdminLayout.astro`, `js/admin/core.js`, `css/admin-portal.css`
- **Storefront Design System**: `BaseLayout.astro`, `SiteHeader.astro`, `HeroCarousel.astro`, `storefront-redesign.css`, `js/cart.js`, `order-notifications` Edge Function

### Replaced / Upgraded Components
- Obsolete split catalog tables (`themes`, `product_variants`, `legacy_catalog_items`) are replaced cleanly by the unified, extensible model below (`supabase/migrations/20261223000001_dynamic_catalog_and_storage.sql`).
- Single static `Inventory` tab is replaced by **4 dedicated product management sections** (Theme Based Books, Ocean Kits, Divine Stories, Return Gifts) plus Stock & Variations, Categories, and Audit Log.
- Added **Website Content** admin module (`/admin/content`) for homepage hero slides, promo banner, section headers, and collection banners/thumbnails.
- Added **Universal Dynamic Product Detail Page** (`/products/detail.html?slug=...`) so brand-new products created in Admin work instantly without code redeployment.

---

## 2. Database Schema

```mermaid
erDiagram
  product_categories ||--o{ products : contains
  products ||--o{ product_age_groups : configures
  products ||--o{ product_variations : has
  products ||--o{ product_images : displays
  products ||--o{ product_included_items : includes
  product_age_groups ||--o{ product_variations : scopes
  product_age_groups ||--o{ product_images : previews
  orders ||--o{ order_items : contains
  products ||--o{ order_items : snapshots
  product_variations ||--o{ order_items : deducts
```

### Tables Added / Updated
| Table | Purpose | Public Access | Admin Access |
|---|---|---|---|
| `public.product_categories` | 4 core sections + future categories, banners, thumbnails | `SELECT` active | Full CRUD |
| `public.products` | Unified catalog for all categories (`attributes` JSONB for category-specific fields) | `SELECT` active | Full CRUD |
| `public.product_age_groups` | Configurable per-product age groups (not hardcoded) | `SELECT` active | Full CRUD |
| `public.product_variations` | Material × Edition × Age Group SKU, price, discount, stock | `SELECT` active | Full CRUD |
| `public.product_images` | Central image registry (`default`, `gallery`, `standard_*`, `customized_*`, `age_*`, `included_item`) | `SELECT` active | Full CRUD |
| `public.product_included_items` | Configurable "What's Included" list with optional item images | `SELECT` active | Full CRUD |
| `public.site_content` | Homepage hero slides, promo banner, section headers | `SELECT` active | Full CRUD |

---

## 3. Supabase Storage Strategy

### Buckets
1. **`product-images`** (PUBLIC read, ADMIN-only write/update/delete)
   - `theme-based/{slug}/default/`
   - `theme-based/{slug}/standard/`
   - `theme-based/{slug}/customized/`
   - `theme-based/{slug}/age-groups/{age-slug}/`
   - `ocean-kits/{slug}/` & `ocean-kits/{slug}/items/`
   - `divine-stories/{slug}/`
   - `return-gifts/{slug}/` & `return-gifts/{slug}/items/`
   - `homepage/{content-key}/`
   - `categories/{category-slug}/`
2. **`child-photos`** (PRIVATE — owner/admin read via signed URLs only; never public)

### Client-Side Optimisation (`js/admin/media.js`)
- Validates MIME (`image/jpeg`, `image/png`, `image/webp`) and rejects PDFs & files > 20 MB.
- Resizes preserving aspect ratio without upscaling (max 1400px products, 1600px banners/hero, 800px included items).
- Converts to **WebP** (`quality: 0.82`) and auto-generates an optimised **thumbnail** (`480px`, `quality: 0.76`).
- Uploads both with `Cache-Control: 31536000` for fast CDN caching.
- Shows live progress & compression savings %.

### Reference-Safe Deletion
- `public.is_storage_path_referenced(p_bucket, p_path)` checks all tables & JSONB fields before removing any file.
- `public.admin_delete_product_safe(p_product_id)` blocks deleting products referenced by past orders, cascades child records, and returns only unreferenced storage paths for cleanup.

---

## 4. Setup Instructions

1. **Apply SQL Setup in Supabase SQL Editor** (or via Supabase CLI):
   - Option A (single script): Run `supabase/sql/dynamic_catalog_setup.sql`.
   - Option B (migrations): Apply `20261223000001_dynamic_catalog_and_storage.sql` then `20261223000002_seed_dynamic_catalog.sql`.
2. **Optional — Migrate existing repo images into Supabase Storage**:
   ```bash
   SUPABASE_URL="https://ahoxenaspjpnddpnctss.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY" \
   node scripts/upload-existing-images-to-supabase.mjs
   ```
   (Never commit your `service_role` key!)
3. **Verify Admin Access**: Ensure your Google account email is active in `public.admin_allowlist`.
4. **Open Admin**:
   - `/admin/inventory#theme_books` — Theme Based Books
   - `/admin/inventory#ocean_kits` — Ocean Kits
   - `/admin/inventory#divine_stories` — Divine Stories
   - `/admin/inventory#return_gifts` — Return Gifts
   - `/admin/content` — Homepage Hero Slides, Promo Banner, Section Headers, Collection Banners
