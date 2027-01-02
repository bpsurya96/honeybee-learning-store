# HoneyBee Learning Store — Database Integration & Single-Source-of-Truth Map

> **Supabase Project:** `ahoxenaspjpnddpnctss` (`https://ahoxenaspjpnddpnctss.supabase.co`)  
> **Schema History:** 54 migrations in `supabase/migrations/` (`20261221000001` – `20270102000002`) + 7 operational scripts in `supabase/sql/`.  
> **Tables:** 44 created across migrations, 5 permanently retired/dropped, **39 active tables** (all with RLS enabled).  
> **Views:** 0. **Functions/RPCs:** 56 defined across migrations. **Triggers:** 27 definitions. **Storage Buckets:** 3.

---

## 1. Active Database Tables (39) & RLS Overview

| Domain | Table | RLS Policies Summary | Primary Readers / Writers |
|---|---|---|---|
| **Catalog & CMS** | `product_categories` | Public SELECT active; Admin ALL | `HBLCatalog`, `admin/content.js`, `admin/inventory.js` |
| | `products` | Public SELECT active/non-archived; Admin ALL | `HBLCatalog`, `products/[slug].astro`, `admin/inventory.js`, `admin/orders.js` |
| | `product_age_groups` | Public SELECT active; Admin ALL | `HBLCatalog`, `products/[slug].astro`, `admin/inventory.js` |
| | `product_variations` | Public SELECT active; Admin ALL | `HBLCatalog`, `products/[slug].astro`, `admin/inventory.js`, `create_store_order` |
| | `product_images` | Public SELECT active; Admin ALL | `HBLCatalog`, `products/[slug].astro`, `admin/inventory.js` |
| | `product_included_items` | Public SELECT active; Admin ALL | `HBLCatalog`, `admin/inventory.js` |
| | `site_content` | Public SELECT active; Admin ALL | `HBLCatalog`, `home-themes.js`, `admin/content.js` |
| | `bundle_pricing_rules` | Public SELECT active; Admin ALL | `js/cart.js`, `js/divine-stories-dynamic.js`, `admin/marketing.js`, `compute_bundle_discount` |
| **Orders & Production** | `orders` | Customer SELECT own (verified email/`user_id`); Admin ALL | `get_my_orders`, `create_store_order`, `admin/orders.js`, `admin/production.js`, `admin/finance.js`, `admin/crm.js` |
| | `order_items` | Customer SELECT own; Admin ALL | `get_my_orders`, `create_store_order`, `order-notifications` |
| | `order_status_history` | Customer SELECT own; Admin ALL | `admin_update_order`, `admin/orders.js`, `order-notifications` |
| | `order_daily_counters` | RLS enabled (no public policy; RPC internal) | `next_hb_order_number` |
| | `production_history` | Admin ALL | `admin_update_production`, `admin/production.js` |
| | `inventory_adjustments` | Admin ALL | `admin_adjust_variation_stock`, `admin_adjust_product_stock`, `admin/inventory.js` |
| **Loyalty & Coupons** | `bee_points_customers` | Admin ALL (customer reads via `get_my_bee_points`) | `admin/loyalty.js`, `admin/crm.js`, `create_store_order` |
| | `bee_points_transactions` | Admin ALL | `record_bee_points_transaction`, `admin/loyalty.js` |
| | `coupons` | Admin ALL (public validates via `validate_coupon`) | `admin/marketing.js`, `validate_coupon`, `create_store_order` |
| | `coupon_usages` | Admin ALL | `admin/marketing.js`, `create_store_order`, `admin_update_order` |
| **Customers & CRM** | `customer_profiles` | User SELECT own; Admin SELECT all (edits via RPCs) | `get_my_profile`, `update_my_profile_*`, `admin_list_customer_profiles`, `admin_update_customer_profile` |
| | `customer_enquiries` | Admin ALL (public inserts via `submit_website_enquiry`) | `enquiry.astro`, `js/product.js`, `admin/crm.js` |
| | `enquiry_followups` | Admin ALL | `admin/crm.js` |
| **Reviews** | `customer_reviews` | Public INSERT (`status='pending'`); Admin ALL (public reads via `get_approved_reviews`) | `write-review.astro`, `reviews.astro`, `HomeReviews.astro`, `admin/reviews.js`, `review-notify` |
| **Marketing** | `abandoned_carts` | Admin ALL (public upserts via `upsert_abandoned_cart`) | `js/cart.js`, `admin/marketing.js` |
| | `marketing_campaigns` | Admin ALL | `admin/marketing.js` |
| | `referral_codes` | Admin ALL | `admin/marketing.js` |
| | `automation_rules` | Admin ALL | `admin/marketing.js` |
| | `automation_logs` | Admin ALL | `admin/marketing.js` |
| **Procurement** | `raw_materials` | Admin ALL | `admin/procurement.js` |
| | `raw_material_movements` | Admin ALL | `admin_record_material_movement`, `admin/procurement.js` |
| **Finance** | `order_expenses` | Admin ALL | `admin/finance.js`, `admin/orders.js` |
| | `operating_expenses` | Admin ALL | `admin/finance.js` |
| **Analytics & System** | `analytics_sessions` | Admin SELECT (writes via `record_analytics_event` / `update_analytics_heartbeat`) | `js/tracker.js`, `admin/analytics.js` |
| | `analytics_events` | Admin SELECT | `js/tracker.js`, `admin/analytics.js` |
| | `notification_logs` | Customer SELECT own email status; Admin ALL | `order-notifications`, `admin/orders.js` |
| | `telegram_notifications` | Admin SELECT/UPDATE | `telegram-notify`, `daily-summary`, `order-notifications`, `admin/settings.js` |
| | `daily_summary_runs` | Admin SELECT | `daily-summary` |
| | `store_settings` | Public SELECT public keys; Admin ALL | `product-extras.js`, `admin/settings.js`, `admin/crm.js`, `admin/loyalty.js`, Edge Functions |
| | `admin_allowlist` | Admin SELECT own row / directory (edits via `admin_manage_allowlist`) | `is_hbl_admin`, `is_hbl_owner`, `admin/core.js`, `admin/settings.js` |
| | `api_rate_limits` | RLS enabled (zero client policies; `SECURITY DEFINER` only) | `check_rate_limit` |

**Retired / Dropped Tables (5):** `themes`, `product_variants`, `legacy_catalog_items` (dropped in `20261223000001_dynamic_catalog_and_storage.sql`), and `crm_enquiries`, `crm_enquiry_followups` (dropped in `20261221000004_new_order_system.sql`).

> **Note:** Earlier policies across migrations (93 `CREATE POLICY` statements total) include dropped/replaced versions; the active table above reflects the latest effective policy design. Runtime RLS verification against live DB is scheduled in Phase 3 (read-only + approved isolated test accounts).

---

## 2. Key RPCs & Triggers

### Customer / Public RPCs
- `get_approved_reviews(p_limit)` — read approved visible reviews (`HomeReviews.astro`, `reviews.astro`).
- `get_recommended_products(p_exclude_slug, p_category_slug, p_limit)` — 90-day order/view ranking without PII (`js/product-recommendations.js`).
- `validate_coupon(p_code, p_subtotal)` — checks coupon validity; **rate-limited** (`validate_coupon`, 20/300s per IP in `api_rate_limits`).
- `submit_website_enquiry(...)` — inserts enquiry; **rate-limited** (`enquiry_ip` 5/600s, `enquiry_contact`).
- `upsert_abandoned_cart(...)` — consent-gated abandoned cart sync (`js/cart.js`).
- `create_store_order(p_idempotency_key, p_customer, p_items, p_attribution)` — authoritative server-priced checkout; deducts stock, applies coupons/bundles/Bee Points; **rate-limited** (`create_order_ip`, `create_order_phone`, `create_order_email`, each 5/600s).
- `get_my_orders()`, `get_my_profile()`, `get_my_bee_points()` — verified authenticated user reads.
- `update_my_profile_mobile(p_mobile)` (monthly limit), `update_my_profile_address(p_address)` — self-service profile writes.
- `record_analytics_event(...)`, `update_analytics_heartbeat(...)` — first-party analytics (`js/tracker.js`).
- `compute_bundle_discount(...)` — server-side bundle discount calculator (`SD=False`).
- `is_hbl_admin()`, `is_hbl_owner()`, `is_auth_email_verified()` — auth/RBAC helpers.
- `lookup_bee_points(p_mobile)` — legacy RPC (revoked from `anon`/`authenticated` in `20261229000003_revoke_lookup_bee_points.sql`).

### Admin-Only RPCs (`SECURITY DEFINER`)
- Inventory: `admin_adjust_product_stock`, `admin_adjust_variation_stock`, `admin_bulk_update_prices`, `admin_duplicate_product`, `admin_delete_product_safe`
- Orders & Production: `admin_create_manual_order`, `admin_update_order`, `admin_update_order_dispatch_meta`, `admin_bulk_update_order_status`, `admin_update_production`
- CRM & Loyalty: `admin_list_customer_profiles`, `admin_update_customer_profile`, `record_bee_points_transaction`
- Procurement & Settings: `admin_record_material_movement`, `admin_manage_allowlist`, `is_storage_path_referenced`
- Reporting: `get_v2_dashboard_summary`, `get_v2_bi_analytics`, `get_daily_business_metrics`, `get_activity_digest_window`
- System/Cron: `check_rate_limit`, `get_client_ip`, `cleanup_old_analytics`, `auth_user_exists_by_email`

### Notable Triggers
- `trg_orders_set_user_id` (`BEFORE INSERT ON public.orders`) — attaches `user_id` from auth context.
- `trg_orders_emit_analytics` (`AFTER INSERT ON public.orders`) — emits order analytics server-side.
- `set_updated_at()` triggers on 20+ mutable tables.

### Cron Jobs (`supabase/sql/telegram_cron_setup.sql`, optional manual setup)
- `hbl-daily-telegram-summary` — daily 21:00 IST (`30 15 * * *` UTC) → `daily-summary` Edge Function.
- `hbl-activity-digest-daily-9pm` — daily 21:00 IST → `telegram-notify` (`action: 'activity_digest'`).
- `hbl-analytics-retention-weekly` — Sunday 03:30 IST (`0 22 * * 6` UTC) → `cleanup_old_analytics(90)`.

---

## 3. Supabase Storage Buckets

| Bucket | Public? | Max Size | Allowed MIME Types | Policies | Callers |
|---|---|---|---|---|---|
| `product-images` | **Yes** | 5 MB | `image/webp`, JPEG, PNG | Public SELECT; Admin INSERT/UPDATE/DELETE | `js/admin/media.js`, `js/admin/media-library.js`, storefront catalog |
| `child-photos` | **No** | 5 MB | `image/jpeg`, `image/png`, `image/webp` | Owner INSERT; Owner/Admin SELECT & DELETE | `js/cart.js` (upload), `my-orders.astro` & `admin/orders.js` (`createSignedUrl` 180s) |
| `expense-receipts` | **No** | 10 MB | `image/jpeg`, `image/png`, `image/webp`, `application/pdf` | Admin SELECT/INSERT/DELETE | `js/admin/finance.js` (`upload`, `createSignedUrl` 180s, `remove`) |

---

## 4. Supabase Edge Functions (`supabase/config.jsonc`)

All 4 functions deploy with `verify_jwt: false` and implement custom auth checks internally. CORS allowlist (`_shared/telegram.ts`): `https://honeybeelearning.co.in`, `https://honeybee-learning-store-git-main-bpsurya96.vercel.app`, `http://localhost:4321`.

| Function | Trigger / Actions | Auth / Guard | Tables / RPCs | External Services | Notes / Verified Gaps |
|---|---|---|---|---|---|
| `order-notifications` | Multipart `send_order_photos`; fresh order JSON; admin retry & `send_status_update` | `x-cron-secret`, `idempotency_key` match, or admin JWT; rate-limited via `check_rate_limit` | `orders`, `order_items`, `order_status_history`, `notification_logs`, `admin_allowlist`, `store_settings`, `auth_user_exists_by_email` | Resend email, Telegram Bot API | Some JSON error/success responses use static `CORS_HEADERS` rather than dynamic `getCorsHeaders(req)`. |
| `telegram-notify` | `status`/`test`/`retry`, `cleanup`/`activity_digest`, client `event` | Admin JWT, `CRON_SECRET`, or allowlisted client events (rate-limited 10/5m non-admin) | `admin_allowlist`, `orders`, `telegram_notifications`, `cleanup_old_analytics`, `get_activity_digest_window` | Telegram Bot API | Invoked automatically by `js/tracker.js` on uncaught JS errors (`client_error`, max 3/session). |
| `daily-summary` | Scheduled or manual daily summary | Admin JWT or `CRON_SECRET` | `daily_summary_runs`, `telegram_notifications`, `get_daily_business_metrics` | Telegram Bot API | Idempotent per IST date. |
| `review-notify` | Notify admin of new pending review | Honeypot (`website`/`_hp`), IP rate limit (3/600s), matching pending review within 10m | `customer_reviews`, `store_settings`, `check_rate_limit` | Resend email | **Verified Bug (`review-notify/index.ts:95`):** Queries `.eq("parent_name", name)`, but `public.customer_reviews` column is **`name`** (no `parent_name` exists in migrations). Always fails to match (HTTP 403). |

---

## 5. Single-Source-of-Truth Audit (Hardcoded / Local / Fallback Data)

Classification categories: **Static Presentation**, **Temporary UI State**, **Dynamic Business Data**, **Obsolete Implementation**, **Potential Data Inconsistency**.

| Item / Location | What It Stores | Classification | Propagates DB Changes? | Risk / Detail |
|---|---|---|---|---|
| `js/product.js` + `src/pages/product.astro` | Fetches `data/products_activity.json`, `products_reusable.json`, `products_other.json`, `products_stories.json` | **Obsolete Implementation** | **No** | Legacy product page never reads Supabase catalog; displays stale JSON prices/items. |
| `src/pages/products.astro` + `js/products-catalog-dynamic.js` | Embeds 5 local JSON files at build time; `parseFallbackFromDom()` on DB failure | **Potential Data Inconsistency** | Only when DB succeeds | Silently shows stale static JSON catalog/prices when Supabase errors instead of error banner. |
| `src/pages/theme-books.astro` + `js/theme-books-dynamic.js` | Hardcoded `fallbackThemes` (20 items) | **Potential Data Inconsistency** | Only when DB succeeds | JS returns silently on error, leaving hardcoded items/prices visible. |
| `src/pages/divine-stories.astro` + `js/divine-stories-dynamic.js` | `data/products_stories.json` + hardcoded combo pricing tables & Murugan specials | **Potential Data Inconsistency** | Only when DB succeeds | Silently retains hardcoded pricing table if `bundle_pricing_rules` or catalog fetch fails. |
| `src/pages/ocean-kits.astro` + `js/ocean-kits-dynamic.js` | Hardcoded `fallbackKits` (4 kits) | **Potential Data Inconsistency** | Only when DB succeeds | Silently retains stale kits on DB error. |
| `src/pages/return-gifts.astro` + `js/return-gifts-dynamic.js` + `ReturnGiftCustomBuilder.astro` | `data/return-gifts.json` + hardcoded `PACK_META` | **Potential Data Inconsistency** | Only when DB succeeds | Silently retains stale packs on DB error. |
| `src/pages/products/[slug].astro` | Build-time Supabase REST fetch; falls back to `data/v2_sample_catalog.json`; hardcoded `AI_THEME_COVERS` map; hardcoded `SUPABASE_URL`/key | **Potential Data Inconsistency** | Build-time snapshot + client refresh (`product-order.js`) | `AI_THEME_COVERS` can override `theme.image_url`; stale build snapshots persist until rebuild if client JS fails; `legacyItems = []` is dead code. |
| `src/components/HeroCarousel.astro` + `js/home-themes.js` | 4 hardcoded hero slides | **Potential Data Inconsistency** | Only when `site_content` returns rows | Silently keeps hardcoded slides if DB fetch fails. |
| `src/components/HomeReviews.astro` + `src/pages/reviews.astro` | Build-time `data/reviews.json` (17 text, 12 photos, 7 videos, 5 Instagram) + live `get_approved_reviews` | **Dynamic Business Data (hybrid)** | Partial (DB prepended before static JSON) | Static JSON reviews cannot be edited/hidden/deleted from `/admin/reviews`. |
| `js/home-themes.js` (shelves) & `js/charts-dynamic.js` & `js/product-dynamic.js` | Pure Supabase via `HBLCatalog` | **Dynamic Business Data (correct)** | **Yes** | Show explicit error + Retry button (or "Product not found") with zero fake fallback. |
| `js/product-recommendations.js` | RPC `get_recommended_products` with fallback to `HBLCatalog.fetchProducts()` | **Dynamic Business Data (acceptable)** | **Yes** | Falls back to live Supabase catalog, not stale JSON. |
| `PT_VALUE_INR = 0.45` (`js/cart.js`, `js/product-extras.js`, `src/pages/profile.astro`) | Loyalty point INR conversion rate | **Potential Data Inconsistency** | **No** (hardcoded in 3 files) | Changing loyalty rules in `/admin/loyalty` (`store_settings`) will drift from UI estimates if `0.45` changes. |
| `js/supabase-config.js` | `SUPABASE_URL`, publishable key, `ADMIN_EMAILS`, `GA4_MEASUREMENT_ID`, `META_PIXEL_ID` | **Static Config (hardcoded)** | **No** | Ignores `.env.example` / `import.meta.env.PUBLIC_SUPABASE_*`; duplicated in `products/[slug].astro`. |
| `src/components/SiteHeader.astro` / `SiteFooter.astro` / `faq.astro` | Nav dropdown price blurbs (e.g., "Std ₹75 · Cust ₹90", "18 wipe-clean charts — ₹60"), contact details | **Static Presentation** (blurbs = drift risk) | **No** | Price blurbs in nav copy won't auto-update when admin edits prices. |
| `js/divine-stories-player.js` | Hardcoded 6-story interactive preview script | **Static Presentation** | **No** | Pure demo player; links dynamically to `/products/detail.html?slug=...`. |
| `localStorage` keys (`hbl_v3_cart`, `hbl_saved_mobile`, `hbl_saved_mobile_updated_at`, `hbl_saved_address`, `hbl_recently_viewed`, `hbl_vid`, `hbl_first_seen`, `hbl_last_sess_ts`, `hbl_event_queue`, `hbl_tracking_optout`) | Cart items, saved contact cache, recently viewed, analytics visitor state | **Temporary UI State** | Re-synced on load for auth users (`profile`/`cart`) | Safe client cache; `signOut` clears `hbl_saved_mobile`, `hbl_saved_address`. |
| `sessionStorage` keys (`hbl_v2_auth_return`, `hbl_tg_signin_<uid>`, `hbl_cart_sess_key`, `hbl_last_order`, `hbl_sid`, `hbl_sid_ts`, `hbl_sid_start`, `hbl_attr`, `hbl_ev_dedupe`, `hbl_err_alert_cnt`) | Auth return path, login event dedupe, order confirmation snapshot, session analytics | **Temporary UI State** | Ephemeral per tab | `signOut` clears `hbl_last_order`. |
| `IndexedDB` (`hbl_cart_photos_v1`, store `files`) | Customer child photos persisted across MPA page navigations until upload succeeds | **Temporary UI State** | Uploaded on checkout | Cleared only after order-confirmation photo upload succeeds. |

> **Summary:** 3 storefront views (`home-themes.js` shelves, `charts-dynamic.js`, `product-dynamic.js`) cleanly enforce Supabase as the single source of truth with explicit error states. Six catalog/landing views still carry silent static JSON or hardcoded fallbacks that hide DB failures and can display stale pricing.
