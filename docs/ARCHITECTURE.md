# HoneyBee Learning Store — System Architecture

## Overview

HoneyBee Learning Store is a static Astro 5 storefront and modular admin portal backed by Supabase PostgreSQL, Storage, Google OAuth, Edge Functions, Resend, and Telegram Bot API, hosted on Vercel.

## Layers

1. **Storefront (Public Static Pages)**
   - Built with Astro 5 (`src/layouts/BaseLayout.astro`, `src/pages/*.astro`, `src/pages/products/*.astro`).
   - Dynamic catalog hydration via `js/catalog-api.js`, `js/home-themes.js`, `js/product-dynamic.js`, and collection-specific scripts (`js/*-dynamic.js`).
   - Shopping cart & checkout via `js/cart.js` (guest checkout allowed; Google sign-in required for redeeming Bee Points).
   - First-party privacy-safe analytics via `js/tracker.js` (plus GA4 & Meta Pixel on customer pages only).
2. **Admin Portal (`/admin/*`)**
   - Shared shell in `src/layouts/AdminLayout.astro` + `css/admin-portal.css` + `js/admin/core.js`.
   - Organized into 7 sidebar groups: Business Overview, Store Management, Operations, Customer Management, Marketing, Finance, Configuration.
   - Public trackers (GA4, Meta Pixel, `tracker.js`) are completely excluded; `noindex, nofollow` is set.
   - Media uploads use client-side WebP compression & thumbnail generation (`js/admin/media.js`).
3. **Backend & Data (Supabase)**
   - Single PostgreSQL 17 database (`ahoxenaspjpnddpnctss`) with Row Level Security across all public tables.
   - Transactional RPCs (`create_store_order`, `admin_update_order`, `validate_coupon`, `admin_delete_product_safe`, `get_v2_dashboard_summary`, `get_v2_analytics_dashboard`, `record_bee_points_transaction`).
   - Supabase Storage: public `product-images` bucket and private `child-photos` bucket (signed URLs only).
   - Edge Functions (`supabase/functions/`): `order-notifications`, `telegram-notify`, `daily-summary`, sharing `_shared/telegram.ts`.
4. **Asset & Clean-URL Build**
   - `public/css`, `public/data`, `public/images`, and `public/js` are symlinks to root directories.
   - `scripts/copy-assets.mjs` copies static assets into `dist/` and creates `<route>/index.html` mirrors for clean URL compatibility.
