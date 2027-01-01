# 01 — Application Understanding (HoneyBee Learning Store — QA-Audit V2)

**Repository:** `bpsurya96/honeybee-learning-store`  
**Audit Commit:** `4002827` (`2027-01-01 04:42:55 +0000`, `bug fixes`)  
**Audit Mode:** Strictly read-only — source code, database migrations, Edge Functions, configs, tests, and built `dist/` artifacts inspected directly. No comparison made against `https://honeybeelearning.co.in/` and existing `docs/qa-audit/` was preserved untouched.

---

## 1. Architecture Overview

HoneyBee Learning Store is a **static Astro 5 e-commerce storefront and modular admin portal** backed by a single **Supabase PostgreSQL** project (`ahoxenaspjpnddpnctss`), Supabase Auth (Google OAuth), Supabase Storage (3 buckets), and **Supabase Edge Functions** (Deno) for transactional emails, Telegram monitoring, and daily summaries.

```text
Browser (Storefront / Admin)
  ├── Static HTML/CSS/JS built by Astro 5 (`output: "static"`, `build.format: "file"`)
  │     ├── Core layouts: `BaseLayout.astro` (storefront), `AdminLayout.astro` (admin)
  │     ├── Vanilla JS runtime (`js/*.js`, `js/admin/*.js`) loaded via `<script is:inline>`
  │     └── Client persistence: `localStorage` (`hbl_v3_cart`, preferences, analytics queue),
  │         `sessionStorage` (`hbl_last_order`, OAuth return path, dedupe),
  │         `IndexedDB` (`hbl_cart_photos_v1` for customized cover photo blobs)
  ├── Supabase JS v2 (loaded from jsDelivr CDN, unpinned `@2`)
  │     ├── PostgREST (`products`, `product_variations`, `orders`, `site_content`, etc.)
  │     ├── PostgreSQL RPCs (42 active functions; server-priced `create_store_order`)
  │     ├── Auth (Google OAuth; admin gate verified server-side via `is_hbl_admin()`)
  │     └── Storage (`product-images` public, `child-photos` private, `expense-receipts` private)
  ├── Supabase Edge Functions
  │     ├── `order-notifications` (Resend emails + Telegram order/status alerts)
  │     ├── `telegram-notify` (allowlisted monitoring events + retry)
  │     └── `daily-summary` (scheduled IST business digest via pg_cron + Vault)
  └── Third-Party Services
        ├── FormSubmit.co (`cart.js` photo-attachment order email; `write-review.astro`; legacy `product.js`)
        ├── Google Analytics 4 (`G-R4YMNFP0WP`) & Meta Pixel (`1578885053978376`)
        └── Google Fonts (`Fredoka`, `Fredoka One`, `Nunito`, `Inter`)
```

**Hosting & Build Pipeline (`astro.config.mjs`, `vercel.json`, `scripts/copy-assets.mjs`):**
- `npm run build` executes `astro build && node scripts/copy-assets.mjs`.
- `copy-assets.mjs` copies `css/`, `js/`, `data/`, `images/`, `reviews/`, and root standalone files (`CNAME`, `robots.txt`, `sitemap.xml`, `llms.txt`, optional `favicon.ico`) into `dist/`, and mirrors every `<page>.html` to `<page>/index.html` for dual clean-URL compatibility across Vercel (`cleanUrls: true`), Netlify, and GitHub Pages (`PUBLIC_BASE_PATH`).
- `public/` uses **POSIX symlinks** (`css -> ../css`, `data -> ../data`, `images -> ../images`, `js -> ../js`, `reviews -> ../reviews`) plus standalone `public/divine_stories.html` and `public/CNAME`.
- Total built HTML files in `dist/`: **107** (54 unique routes/pages including 20 pre-rendered `/products/<slug>.html` pages + 14 admin routes, mirrored into `<route>/index.html`).

---

## 2. Repository Structure

| Path | Contents / Purpose |
|---|---|
| `src/layouts/` | `BaseLayout.astro` (storefront chrome, SEO, GA4/Meta, core CSS/JS), `AdminLayout.astro` (auth gates, 7-group sidebar, topbar, drawer/modal/toast) |
| `src/components/` | `SiteHeader.astro`, `SiteFooter.astro`, `HeroCarousel.astro`, `HomeReviews.astro`, `BeeMascot.astro`, `ReturnGiftCustomBuilder.astro`, `ReturnGiftVideoReviews.astro` |
| `src/pages/` | 20 storefront Astro pages (including `products/[slug].astro`, `products/detail.astro`) — **no `404.astro`** |
| `src/pages/admin/` | 14 admin module Astro pages |
| `js/` | 20 customer-facing vanilla JS files (`supabase-config`, `auth`, `catalog-api`, `cart`, `tracker`, `ui-enhancements`, collection scripts, product scripts) |
| `js/admin/` | 16 admin JS files (`core`, `media`, `media-library`, + 13 module scripts) |
| `css/` | 11 stylesheets (`369.6 KB` total; 3 unused: `divine-stories.css`, `ocean-kits.css`, `pages.css`) |
| `data/` | 7 JSON files (`products_activity.json`: 13, `products_reusable.json`: 12, `products_other.json`: 10, `products_stories.json`: 14, `return-gifts.json`: 12, `reviews.json`: 17 text / 12 photos / 7 videos / 5 IG reels, `v2_sample_catalog.json`: 20 themes / 109 variants) |
| `images/`, `reviews/` | 377 image files (280 PNG, 82 JPG, 0 WebP, 15 other) + 15 review media files = **305.70 MB** total |
| `supabase/migrations/` | 41 chronological SQL migrations (`20261221000001` .. `20261229000016`) |
| `supabase/sql/` | 8 standalone SQL scripts (catalog seeds/fixes, charts, divine stories rebuild, cron setup) |
| `supabase/functions/` | 3 Edge Functions + `_shared/telegram.ts` |
| `scripts/` | `copy-assets.mjs`, `upload-existing-images-to-supabase.mjs`, 4 `upload-*.py` manifests |
| `tests/` | 23 Node test files (`90` static/unit assertions via `node --test tests/*.test.mjs`) |
| `docs/qa-audit/` | Existing V1 audit documentation (11 files — preserved unmodified) |
| `docs/QA-Audit_V2/` | This V2 audit documentation & evidence suite |

---

## 3. Complete Route Inventory

### 3.1 Public, Auth, Account, Product, Cart & Order Routes (21 routes)

| Route Path | Source File | Purpose | Access | Main Components / Scripts | API / DB Dependencies | Status |
|---|---|---|---|---|---|---|
| `/` | `src/pages/index.astro` | Homepage: hero carousel, 5 product shelves, benefits, reviews | Public | `HeroCarousel`, `BeeMascot`, `HomeReviews`, `js/home-themes.js` | `site_content`, `products` (+ joins), `get_approved_reviews`, `reviews.json` | Implemented |
| `/products.html` | `src/pages/products.astro` | Unified catalog (61 fallback items) w/ search, category, price, sort | Public | `js/products-catalog-dynamic.js` | `products`, `product_categories`, all 5 `data/*.json` | Implemented (BUG-010, BUG-041) |
| `/theme-books.html` | `src/pages/theme-books.astro` | 20 Theme Based Books, 3D coverflow, 3-step matcher | Public | `BeeMascot`, `js/theme-books-dynamic.js` | `products` (`theme_books`), static 20 themes | Implemented |
| `/divine-stories.html` | `src/pages/divine-stories.astro` | 14 Divine Stories, interactive player, combo tables, specials/combos | Public | `js/divine-stories-player.js`, `js/divine-stories-dynamic.js` | `products` (`divine_stories`), `bundle_pricing_rules`, `products_stories.json` | Implemented |
| `/divine_stories.html` | `public/divine_stories.html` | Legacy JS/meta redirect to `divine-stories.html` | Public | Inline redirect | Static | Legacy (wrong canonical domain BUG-042) |
| `/ocean-kits.html` | `src/pages/ocean-kits.astro` | 4 Ocean Learning Kits + comparison table | Public | `js/ocean-kits-dynamic.js` | `products` (`ocean_kits`), `product_categories` | Implemented |
| `/charts.html` | `src/pages/charts.astro` | 18 Reusable Learning Charts (₹60, subject chips) | Public | `js/charts-dynamic.js` | `products` (`charts`) — **no SSR fallback** | Implemented (BUG-048) |
| `/return-gifts.html` | `src/pages/return-gifts.astro` | 12 Birthday Return Gift packs, 3D box, Custom Builder, compare table, 11 YT Shorts | Public | `ReturnGiftCustomBuilder`, `ReturnGiftVideoReviews`, `js/return-gifts-dynamic.js` | `products` (`return_gifts`), `return-gifts.json` | Implemented (BUG-055) |
| `/products/detail.html?slug=` | `src/pages/products/detail.astro` | Primary universal dynamic PDP (all 5 categories) | Public | `js/product-dynamic.js`, `js/product-extras.js`, `js/product-recommendations.js` | `fetchProductBySlug`, `get_recommended_products`, `store_settings` (`loyalty_rules`) | Implemented (BUG-009, BUG-033, BUG-042) |
| `/products/[slug]` | `src/pages/products/[slug].astro` | SSG pre-rendered PDP (20 themes built from `v2_sample_catalog.json`) | Public | `js/product-order.js` or `js/collection-order.js`, `product-extras.js`, `product-recommendations.js` | Build-time Supabase REST + fallback JSON; client queries dropped tables (`BUG-012`) | Partial/Legacy (BUG-012, BUG-039) |
| `/product.html` | `src/pages/product.astro` | Legacy JSON-based PDP w/ old custom order form | Public | `js/product.js` | `data/products_*.json`, FormSubmit.co | Legacy/Broken (BUG-011, BUG-038) |
| `/cart.html` | `src/pages/cart.astro` | Shopping cart, combo DP, coupon, Bee Points, checkout | Public (points require auth) | `BeeMascot`, `js/cart.js` | `bundle_pricing_rules`, `validate_coupon`, `get_my_profile`, `get_my_bee_points`, `upsert_abandoned_cart`, `create_store_order`, `child-photos`, `order-notifications`, FormSubmit.co | Implemented (BUG-007, BUG-008, BUG-028–032) |
| `/order-confirmation.html` | `src/pages/order-confirmation.astro` | Post-order confirmation summary | Public (session) | Inline script | `sessionStorage.hbl_last_order` | Implemented (BUG-032, BUG-048) |
| `/login.html` | `src/pages/login.astro` | Google OAuth sign-in & account hub | Public | Inline script + `js/auth.js` | Supabase Auth | Implemented (BUG-053 dup H1) |
| `/profile.html` | `src/pages/profile.astro` | Profile, monthly-locked mobile, billing address, Bee Points wallet | Auth-gated (client) | `BeeMascot`, inline script | `get_my_profile`, `get_my_bee_points`, `update_my_profile_mobile`, `update_my_profile_address` | Implemented |
| `/my-orders.html` | `src/pages/my-orders.astro` | Order history, status timeline, signed child photos, Bee Points | Auth-gated (client) | `BeeMascot`, inline script | `orders`, `order_items`, `notification_logs`, `get_my_bee_points`, `child-photos` | Implemented |
| `/reviews.html` | `src/pages/reviews.astro` | Rating summary, written/photo/video/IG reviews | Public | `ReturnGiftVideoReviews`, inline script | `reviews.json`, `get_approved_reviews` | Implemented (BUG-049) |
| `/write-review.html` | `src/pages/write-review.astro` | Submit customer review (moderation pending) | Public | `BeeMascot`, inline script | `customer_reviews` INSERT + FormSubmit.co | Implemented (BUG-049) |
| `/enquiry.html` | `src/pages/enquiry.astro` | Bulk / custom / general enquiry form | Public | `BeeMascot`, inline script | `submit_website_enquiry` RPC | Implemented (BUG-043, BUG-049) |
| `/faq.html` | `src/pages/faq.astro` | Searchable FAQ + FAQPage JSON-LD | Public | `BeeMascot`, inline script | Static | Implemented (BUG-043) |
| `/about.html` | `src/pages/about.astro` | Brand story, India Book of Records, gallery lightbox | Public | Inline lightbox script | Static + local images | Implemented (BUG-043) |
| *(missing)* `/404` | — | Custom 404 error page | Public | — | — | **Not implemented** (BUG-042) |

### 3.2 Admin Portal Routes (14 routes — all wrapped in `AdminLayout.astro`)

All admin routes require server-verified `is_hbl_admin()` RPC (`js/admin/core.js:370`). Static HTML shell contains no business data or PII.

| Route | Astro / JS | Purpose | Key RPCs / Tables | Status |
|---|---|---|---|---|
| `/admin` | `admin/index.astro` / `dashboard.js` | Business overview KPIs, recent orders, alerts | `get_v2_dashboard_summary` | Implemented |
| `/admin/analytics` | `admin/analytics.astro` / `analytics.js` | 5-stage funnel, traffic/AI attribution, product/customer BI | `get_v2_bi_analytics` | Implemented (`#customers` KPI-only) |
| `/admin/inventory` | `admin/inventory.astro` / `inventory.js` | Unified catalog CRUD, variations, images, stock, bulk price, CSV | `products`, `product_*`, `inventory_adjustments`, 5 admin RPCs, `product-images` | Implemented (BUG-016) |
| `/admin/media` | `admin/media.astro` / `media-library.js` | Storage Image Library, WebP upload, reference scan, orphan delete | `product-images`, `is_storage_path_referenced` | Implemented |
| `/admin/orders` | `admin/orders.astro` / `orders.js` | Orders, manual order, 7-stage status, Bill of Supply, packing slip, costs | `orders`, `order_items`, `order_expenses`, 4 order RPCs, `child-photos`, `order-notifications` | Implemented (BUG-002, BUG-046) |
| `/admin/production` | `admin/production.astro` / `production.js` | Production queue, staff assignment, stage audit history | `orders`, `production_history`, `admin_update_production` | Implemented (BUG-046) |
| `/admin/procurement` | `admin/procurement.astro` / `procurement.js` | Raw materials, movements, order-based material estimates | `raw_materials`, `raw_material_movements`, `admin_record_material_movement` | Partial (no delete/archive/adjustment UI) |
| `/admin/crm` | `admin/crm.astro` / `crm.js` | Customers, CLV, segmentation, enquiries, follow-ups, contacts | `bee_points_customers`, `orders`, `customer_enquiries`, `enquiry_followups`, `admin_list_customer_profiles`, `admin_update_customer_profile` | Implemented (BUG-013) |
| `/admin/marketing` | `admin/marketing.astro` / `marketing.js` | Coupons, combo rules, campaigns, referrals, abandoned carts, automation | `coupons`, `bundle_pricing_rules`, `marketing_campaigns`, `referral_codes`, `abandoned_carts`, `automation_*` | Partial (dead search, read-only carts, create-only campaigns/referrals) |
| `/admin/loyalty` | `admin/loyalty.astro` / `loyalty.js` | Bee Points customer balances, transaction ledger, rules | `bee_points_customers`, `bee_points_transactions`, `record_bee_points_transaction` | Partial (no hash routing) |
| `/admin/reviews` | `admin/reviews.astro` / `reviews.js` | Review moderation, featured/visibility toggles | `customer_reviews` | Implemented (no delete) |
| `/admin/finance` | `admin/finance.astro` / `finance.js` | P&L, order costs, product profitability, opex + receipts | `orders`, `order_expenses`, `operating_expenses`, `expense-receipts` | Implemented (BUG-014) |
| `/admin/content` | `admin/content.astro` / `content.js` | Hero slides, promo banner, section headers, collection banners | `site_content`, `product_categories`, `product-images` | Implemented |
| `/admin/settings` | `admin/settings.astro` / `settings.js` | Store profile, email/Telegram routing, daily summary, admin allowlist | `store_settings`, `admin_allowlist`, `telegram_notifications`, `admin_manage_allowlist`, Edge Fns | Implemented (BUG-015) |

### 3.3 Edge Function Endpoints & Server-Side RPCs

- **Edge Functions** (`https://ahoxenaspjpnddpnctss.supabase.co/functions/v1/`):
  - `POST /order-notifications` — triggers `email_admin`, `email_customer`, `email_status_update`, and `telegram_orders` notifications.
  - `POST /telegram-notify` — handles client monitoring events, admin `test`, `retry`, `low_stock_alert`, `media_cleanup`.
  - `POST /daily-summary` — generates & dispatches daily IST business digest (scheduled via `pg_cron` or admin manual trigger).
- **Database API**: PostgREST exposes 38 RLS-protected tables and 42 active PostgreSQL functions (key public RPCs: `create_store_order`, `validate_coupon`, `compute_bundle_discount`, `submit_website_enquiry`, `upsert_abandoned_cart`, `get_approved_reviews`, `get_bee_points_leaderboard`, `get_recommended_products`, `record_analytics_event`, `update_analytics_heartbeat`).

---

## 4. Customer-Facing & Admin Feature Inventories

**Customer-facing features implemented:** Multi-collection storefront (5 categories: Theme Based Books, Divine Stories, Ocean Learning Kits, Reusable Charts, Return Gifts), unified catalog search/filter/sort, interactive Divine Story bedtime preview player, Return Gift Custom Builder (3D gift box, MOQ 10, theme/age/thank-you add-on estimator), live cover preview with child name + optional photo upload (IndexedDB persistence), shopping cart drawer + `/cart.html`, exact DP Divine combo pricing, coupon code validation, Google-authenticated Bee Points redemption, guest or authenticated checkout, order confirmation summary, Google OAuth login, customer profile (monthly-locked mobile, billing address, Bee Points wallet), order history & tracking with private signed child photos, reviews browsing + submission, bulk/custom enquiry form, searchable FAQ, product recommendations, recently viewed strip, sticky mobile add-to-cart bar, first-party analytics & error telemetry.

**Admin features implemented:** 14 modular views across 7 sidebar groups covering dashboard KPIs, BI funnel & AI-referral attribution, full dynamic catalog & variation CRUD, CSV bulk import/export, bulk pricing, product duplication/archiving, Supabase Storage image library with WebP re-encoding & reference scanning, 7-stage order workflow + manual order creation + printable Bill of Supply & packing slip + bulk updates + private order costs + email/Telegram retry, production queue & audit trail, raw materials procurement & order consumption estimates, CRM unification/segmentation/enquiries/follow-ups, marketing coupons/combo rules/campaigns/referrals/abandoned carts/automation toggles, Bee Points adjustments, review moderation, Finance P&L + private receipt storage, CMS content management, Telegram/email settings & owner-managed admin allowlist.

---

## 5. End-to-End Customer & Admin Journeys

### Customer Journey Trace
1. **Visit (`/`)** → `BaseLayout` loads config/auth/catalog/cart/tracker; `home-themes.js` loads `site_content` + `products`; `tracker.js` starts session and queues `page_view` → `record_analytics_event`.
2. **Browse (`/products.html`, collection pages)** → SSR fallback from `data/*.json` (except `charts.astro`) hydrated by live Supabase queries via `HBLCatalog.fetchProducts()`.
3. **Select product (`/products/detail.html?slug=…`)** → `product-dynamic.js` fetches product + age groups + variations + images + included items; initializes `HBLExtras` and `HBLRecommendations`.
4. **Customize** → Theme Books: format (`paper`/`reusable`), edition (`standard`/`customized`), age group, required child name + photo (`<=5 MB` JPEG/PNG/WebP). Divine Stories: edition, qty (1–50), per-book child name/optional photo/note. Return Gifts / Simple: MOQ 10 (return gifts) or `min_order_qty`, optional `tag_option` or Custom Builder metadata.
5. **Add to cart** → `HBLCart.addItem()` stores metadata in `localStorage['hbl_v3_cart']` and photo Blob in `IndexedDB['hbl_cart_photos_v1']`; updates header badge and triggers toast (`ui-enhancements.js`).
6. **Cart review (`/cart.html`)** → `cart.js` computes subtotal, DP Divine combo discount (`bundle_pricing_rules`), coupon discount (`validate_coupon`), and Bee Points (`get_my_bee_points`, `₹0.45/pt`). No shipping/packing calculated in cart.
7. **Checkout** → Validates required name/email/mobile/address and photo blobs; uploads photos for signed-in users to `child-photos/<uid>/…`; calls `create_store_order(p_idempotency_key, p_customer, p_items, p_attribution)`.
8. **Confirmation & Notifications** → Non-duplicate order triggers `Promise.allSettled([sendFormSubmitWithPhotos, triggerEdgeNotifications('order-notifications')])`; writes `sessionStorage['hbl_last_order']`, marks abandoned cart converted, clears cart, redirects to `/order-confirmation?order=HB-YYYYMMDD-XXXX`.
9. **Tracking (`/my-orders.html`)** → Authenticated customer reads own `orders` (+ `order_items`, `notification_logs`), signs `child-photos` URLs (300s TTL), tracks status/courier/Bee Points.

### Admin Journey Trace
1. **Auth (`/admin/*`)** → `AdminLayout` keeps `#hbaApp` hidden behind `#hbaLoadingGate`; `core.js` verifies Supabase session + `is_hbl_admin()` RPC (and `is_hbl_owner()` for Settings allowlist actions).
2. **Operations** → Dashboard summarizes `get_v2_dashboard_summary` → Inventory/Media manage catalog & `product-images` → Orders/Production manage 7-stage fulfillment, manual orders, Bill of Supply, packing slips, dispatch & private costs → Procurement tracks raw materials.
3. **Growth & Finance** → CRM manages customers, segments, enquiries, follow-ups → Marketing manages coupons, `bundle_pricing_rules`, campaigns, referrals, abandoned carts, automation → Loyalty adjusts Bee Points → Reviews moderates testimonials → Finance computes P&L and manages opex receipts → Analytics runs `get_v2_bi_analytics` → Settings configures store profile, Telegram routing, daily summary time, and allowlist.

---

## 6. Authentication, Database Schema, Pricing & Integrations Summary

- **Authentication**: Google OAuth via Supabase Auth (`js/auth.js`); `sanitizeReturnPath` prevents open redirects. Frontend `ADMIN_EMAILS` is UI-only; database enforcement uses `is_hbl_admin()` / `is_hbl_owner()` checking `public.admin_allowlist` against JWT email.
- **Database Schema**: **38 active RLS-enabled tables**, **0 views**, **42 active functions** (5 dropped legacy tables: `themes`, `product_variants`, `legacy_catalog_items`, `crm_enquiries`, `crm_enquiry_followups`). Key relationships: `products -> product_age_groups / product_variations / product_images / product_included_items`; `orders -> order_items / order_status_history / production_history / notification_logs / order_expenses / coupon_usages`; `bee_points_customers -> bee_points_transactions`; `customer_enquiries -> enquiry_followups`; `raw_materials -> raw_material_movements`. Notably `orders` has **no `user_id` FK** — ownership links via `lower(customer_email)`.
- **Pricing & Discounts**: Authoritative server computation lives in `create_store_order` (`20261229000016`) + `compute_bundle_discount` (`20261229000009`) + `validate_coupon` (`20261229000009`). Bee Points rate: `100 pts = ₹45` (`₹0.45/pt`, duplicated in 3 frontend files). Divine Stories combo sheet: Standard `3/5/8/10/13 = ₹215/349/549/679/890`; Customized `3/5/8/10/13 = ₹259/425/669/830/1085`.
- **Storage Buckets**: `product-images` (public, 5 MB, webp/jpeg/png), `child-photos` (private, 5 MB, `<uid>/*`), `expense-receipts` (private, 10 MB, admin-only).
- **External Integrations**: Resend (transactional emails via Edge Function), Telegram Bot API (multi-channel monitoring + daily 21:00 IST digest), FormSubmit.co (legacy/photo email fallback), GA4 + Meta Pixel.

---

## 7. Existing Automated Tests & Testing Dependencies

- **`npm test` (`node --test tests/*.test.mjs`)**: 23 files, **90/90 passing** (`189 ms`). All 90 tests are static regex/source-invariant and pure unit tests — **zero database integration tests, zero Edge Function runtime tests, zero browser/Playwright E2E tests**.
- **`npm run check` (`astro check`)**: 106 files checked — **0 errors, 0 warnings, 14 hints** (note: `ReturnGiftCustomBuilder.astro:290` `fallbackPacksRaw` hint is a TS false positive for Astro `define:vars`).
- **Node syntax check (`node --check`)**: All 36 JS files in `js/` and `js/admin/` pass with **0 syntax errors**.
- **JSON validation (`data/*.json`)**: All 7 JSON files parse validly.
- **Identified testing dependencies / blockers**:
  - No local Supabase instance or `.env.local` in workspace; no test customer/admin Google OAuth credentials.
  - Live database mutations, real order creation, real email/Telegram delivery, and authenticated admin/customer runtime flows were intentionally **not executed** to avoid polluting production data or sending real notifications.
  - Playwright Chromium (`chromium-1260`) is cached locally, enabling safe offline/write-blocked headless browser audits of built `dist/` across all 6 viewports.
