# Changelog

## 2026-12-25 — Phase 8: Personalized Preview & Procurement Management
- Added live Personalized Cover Preview inside `js/product-dynamic.js` using actual uploaded book imagery with child name overlay and transparent disclaimer.
- Added migration `20261225000012_phase8_procurement.sql` (`raw_materials`, `raw_material_movements`, transactional `admin_record_material_movement` RPC).
- Added `/admin/procurement` module (`src/pages/admin/procurement.astro`, `js/admin/procurement.js`) with Material Master, Purchases & Consumption, Movement History, Order Material Estimates, and Low-Stock Telegram Alerts.
- Added `tests/phase8-procurement-preview.test.mjs`.

## 2026-12-25 — Phase 7: Marketing Automation & Abandoned Cart Recovery
- Added migration `20261225000011_phase7_marketing_and_abandoned_carts.sql` (`marketing_campaigns`, `referral_codes`, consent-gated `abandoned_carts` + `upsert_abandoned_cart`, `automation_rules`, `automation_logs`, optional coupon `category_slug`/`product_id`).
- Added `/admin/marketing` hub (`src/pages/admin/marketing.astro`, `js/admin/marketing.js`) covering Coupons, Campaigns (w/ UTM copy), Referrals, Abandoned Carts, and Automation Rules/Logs.
- Updated `js/cart.js` with optional unchecked opt-in consent checkbox for abandoned cart reminders and automatic `converted` status marking after order placement.
- Added `tests/phase7-marketing.test.mjs`.

## 2026-12-25 — Phase 6: Finance, Profitability & Operating Reports
- Added migration `20261225000010_phase6_finance_receipts.sql` (private `expense-receipts` bucket with admin-only RLS, `receipt_path`/`receipt_name` columns, and `salaries`, `rent`, `electricity` categories).
- Upgraded `/admin/finance` P&L formulas to `Net Sales = Gross Sales - Discounts - Refunds`, `Order Contribution = Net Sales - Direct Order Expenses`, and `Operating Profit = Order Contribution - Operating Expenses`, separating Cash Received (paid orders only) and Shipping Revenue from Shipping Cost.
- Added Product-Level Profitability tab (`#products`) and private receipt attachment upload/signed-URL viewing.
- Added `tests/phase6-finance.test.mjs`.

## 2026-12-25 — Phase 5: Analytics & Business Intelligence
- Added migration `20261225000009_phase5_analytics_bi.sql` with admin-only `get_v2_bi_analytics(p_from, p_to, p_source)` RPC.
- Upgraded `/admin/analytics` with date presets (`today`, `yesterday`, `last_7`, `last_30`, `this_month`, `prev_month`, `custom`), 5-stage Sales Funnel (`Visitors → Product Views → Add to Cart → Checkout Started → Orders Completed`), revenue/orders/conversion rate by source & verified AI referrals, Product Analytics (best sellers, views, categories, age groups, standard vs customized), and Customer Analytics (new/repeat, repeat %, avg order frequency, AOV).
- Added `tests/phase5-analytics.test.mjs`.

## 2026-12-25 — Phase 4: CRM, Enquiries & Customer Segmentation
- Added migration `20261225000008_phase4_crm_and_enquiries.sql` (`customer_enquiries`, `enquiry_followups`, public validated `submit_website_enquiry` RPC, `crm_segmentation_rules`).
- Added public WhatsApp-free enquiry page `/enquiry.html` (`src/pages/enquiry.astro`) linked from footer.
- Upgraded `/admin/crm` with CLV/AOV profiles (excluding cancelled/refunded), preferred categories, acquisition source, configurable segmentation (`New`, `Repeat`, `High-Value`, `Potential`, `Inactive`), full enquiry workflow, manual enquiries, and follow-up scheduler.
- Added `tests/phase4-crm.test.mjs`.

## 2026-12-25 — Phase 3: Order Workflow & Production Management
- Added migration `20261225000007_phase3_orders_and_production.sql` (extended 7-stage order workflow + `refunded`, dispatch/cancellation fields, `production_history` audit table, `admin_update_production`, `admin_update_order_dispatch_meta`, `admin_bulk_update_order_status`).
- Enhanced `/admin/orders` with checkboxes & bulk status updates, printable Invoice & Packing Slip (excluding private costs/notes), estimated dispatch date, and cancellation reason.
- Added `/admin/production` Production Queue (`src/pages/admin/production.astro`, `js/admin/production.js`) keeping production stage strictly separate from payment status.
- Updated `order-notifications` Edge Function `STATUS_META` and `core.js` `statusBadge` for all workflow statuses.
- Added `docs/ORDER_WORKFLOW.md`, `docs/ADMIN_GUIDE.md`, and `tests/phase3-orders-production.test.mjs`.

## 2026-12-25 — Phase 2: Inventory, Product Management & Image Library
- Added migration `20261225000006_phase2_inventory_archive_and_stock.sql` (product archiving, product-level `stock_qty` & `low_stock_threshold`, `inventory_adjustments.product_id`, and transactional RPCs `admin_adjust_product_stock`, `admin_duplicate_product`, `admin_bulk_update_prices`).
- Enhanced `/admin/inventory` with Duplicate, Archive/Restore, Archived filter, Bulk Price Update drawer (percent/flat w/ preview), Bulk CSV Import drawer (template download, validation, draft import), product-level stock editor for Ocean Kits/Divine Stories/Return Gifts, and Low-Stock Telegram Alert button.
- Added `/admin/media` Image Library (`src/pages/admin/media.astro`, `js/admin/media-library.js`) to browse Supabase Storage `product-images`, upload WebP-optimized images, copy CDN URLs, check DB references, filter orphaned files, and delete unreferenced files safely.
- Added admin-only `low_stock_alert` event to `telegram-notify`, `_shared/telegram.ts`, and `/admin/settings` routing.
- Added `tests/phase2-inventory.test.mjs`.

## 2026-12-25 — Phase 1: Foundation, Security Fixes & CI
- **Security:** Added migration `20261225000005_phase1_security_and_integrity.sql` requiring verified Google sign-in (matching `auth_user_id` or JWT email) to redeem Bee Points in `create_store_order`, preventing anonymous phone-based points drain.
- **Loyalty & Coupons:** Added `public.coupon_usages`, atomic coupon row locking (`FOR UPDATE`), `usage_limit` / `per_customer_limit` / `is_first_order_only` enforcement, and idempotent Bee Points refund + coupon usage reversal on order cancellation in `admin_update_order`.
- **Checkout:** Updated `js/cart.js` so Bee Points redemption uses verified `get_my_bee_points()` after Google sign-in while keeping guest checkout intact.
- **Input & Config Fixes:** Safe integer parsing for `redeem_points`, owner-prefix check for `child_photo_path`, and updated fallback admin email to `support@honeybeelearning.co.in`.
- **Admin Bug Fixes:** Fixed `A.user` → `A.getState().user` in `js/admin/finance.js` and `js/admin/orders.js`; fixed broken `#variants` alert link → `#stock` in `js/admin/core.js`.
- **Navigation:** Reorganized `AdminLayout.astro` sidebar into 7 clear groups (Business Overview, Store Management, Operations, Customer Management, Marketing, Finance, Configuration) without altering any existing URLs.
- **Legacy Link Fix:** Updated `src/pages/products.astro` fallback links from `/product.html?id=...` to `/products/detail.html?slug=...`.
- **Tooling, Tests & CI:** Excluded Deno Edge Functions from `tsconfig.json` so `npm run check` passes cleanly; added `tests/` (`node:test`) and `.github/workflows/ci.yml`.
- **Docs:** Added `ARCHITECTURE.md`, `DATABASE.md`, `SECURITY.md`, `TESTING.md`, `DEPLOYMENT.md`, `IMPLEMENTATION_ROADMAP.md`, `IMPLEMENTATION_PROGRESS.md`; updated `README.md` and `database-migrations.md`.

## 2026-12-25 — Phase 0: Repository & Architecture Audit
- Completed full audit of frontend, admin portal, Supabase migrations, RPCs, Edge Functions, RLS, static assets, and documentation drift.
