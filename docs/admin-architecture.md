# HoneyBee Learning — Modular Admin Architecture

## Overview

The HoneyBee Learning admin interface has been refactored from a single monolithic page (`admin.astro`) into a modular, multi-route dashboard powered by **one shared layout**, **one design system**, and **one Supabase PostgreSQL database** (`ahoxenaspjpnddpnctss`).

## Route Structure

| URL | Source Page | Module Script | Purpose |
|---|---|---|---|
| `/admin` | `src/pages/admin/index.astro` | `/js/admin/dashboard.js` | Business overview, KPIs, recent orders/enquiries, traffic & inventory summary |
| `/admin/crm` | `src/pages/admin/crm.astro` | `/js/admin/crm.js` | Enquiries, WhatsApp leads, follow-ups, customer directory & history |
| `/admin/inventory` | `src/pages/admin/inventory.astro` | `/js/admin/inventory.js` | Themes/products, per-age variants & pricing, categories, legacy collections, stock audit log |
| `/admin/orders` | `src/pages/admin/orders.astro` | `/js/admin/orders.js` | Confirmed & pending orders, payment/fulfilment details, private child photos, audit trail |
| `/admin/analytics` | `src/pages/admin/analytics.astro` | `/js/admin/analytics.js` | Traffic, acquisition sources, AI discovery referrals, funnel, top content, devices/browsers |
| `/admin/reviews` | `src/pages/admin/reviews.astro` | `/js/admin/reviews.js` | Moderation (approve/reject), featured reviews, storefront visibility |
| `/admin/loyalty` | `src/pages/admin/loyalty.astro` | `/js/admin/loyalty.js` | Bee Points customer balances, immutable transaction ledger, rules |
| `/admin/settings` | `src/pages/admin/settings.astro` | `/js/admin/settings.js` | Store profile, WhatsApp config, product defaults, analytics IDs, admin permissions |

All nested routes are mirrored during build by `scripts/copy-assets.mjs` so clean URLs (`/admin/crm`), trailing-slash URLs (`/admin/crm/`), and extension URLs (`/admin/crm.html`) all resolve cleanly on static hosts (Vercel, Netlify, GitHub Pages).

## Shared Layout & Runtime

- **`src/layouts/AdminLayout.astro`** — Shared shell containing:
  - Google OAuth auth gates (Loading, Sign In, Access Denied, Setup Pending).
  - Left sidebar with HoneyBee Learning logo, active route highlighting, expandable module submenus, responsive mobile drawer, Storefront link, and Logout.
  - Top bar with breadcrumb, page title, contextual search input, live notifications popover, and admin profile menu.
  - Reusable confirm modal, slide-over details drawer, and toast notification container.
  - `noindex, nofollow` and tracking completely excluded from admin pages.
- **`css/admin-portal.css`** — Brand-aligned warm cream/white design system with honey yellow accents (`#f4a227`), dark charcoal typography (`#1f2421`), subtle borders, responsive grids, tables, drawers, charts, and pills.
- **`js/admin/core.js`** (`window.HBLAdmin`) — Shared auth guard (`is_hbl_admin()` / `is_hbl_owner()`), live notification loader, popover/drawer/modal controllers, CSV export, escaping, currency/date formatting, and status badge renderer.

## Security Model

1. **Google OAuth only** — Redirects cleanly to root `/login.html` from any `/admin/*` path (`js/auth.js`).
2. **Server-side authorization** — Every table has RLS enabled, and every admin RPC verifies `public.is_hbl_admin()` (and `public.is_hbl_owner()` for admin allowlist management).
3. **Zero client secrets** — Only `SUPABASE_URL` and publishable/anon key exist in `js/supabase-config.js`.
4. **Private child photos** — Stored in the private `child-photos` bucket and opened only via 5-minute signed URLs.
5. **Tracking exclusion** — Admin routes never load GA4, Meta Pixel, or `js/tracker.js`.

## Key Separation Guarantees

- **Enquiries vs Confirmed Orders:** WhatsApp clicks are tracked strictly as analytics events (`analytics_events`), enquiries/leads are stored in `crm_enquiries`, and confirmed orders live in `orders`.
- **Bee Points Ledger:** Points adjustments are executed atomically via `record_bee_points_transaction(...)` so every balance change leaves an audit record in `bee_points_transactions`.
- **Stock Adjustments:** Manual stock edits, order deductions, and cancellation restores always write to `inventory_adjustments`.
