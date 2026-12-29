# HoneyBee Learning Store — Database Integrity Report

**Database:** Supabase PostgreSQL 17 (`ahoxenaspjpnddpnctss`)
**Migrations Reviewed:** All 26 files in `supabase/migrations/` (`20261221000001`–`20261229000001`) + 8 scripts in `supabase/sql/`
**Verification Mode:** Static migration audit + live read-only PostgREST/RPC probes (no writes, no destructive SQL, no test orders in production).

---

## 1. Complete Table Dependency & RLS Matrix (38 Active `public.*` Tables)

*(Dropped legacy tables no longer present after full migration replay — confirmed `HTTP 404` on live API: `crm_enquiries`, `crm_enquiry_followups`, `themes`, `product_variants`, `legacy_catalog_items`.)*

| Feature | Table | Live Anon Probe | Operations | RLS Enabled | Policy Summary | Explicit `REVOKE anon` | Integrity Findings |
|---|---|---|---|---|---|---|---|
| Access Control | `admin_allowlist` | HTTP 200 (0 rows) | SELECT / owner RPC | Yes | Own row (`jwt email`) + `is_hbl_admin()` | No | Clean; `admin_manage_allowlist` prevents self-demotion |
| Catalog | `product_categories` | HTTP 206 (11 rows) | Public SELECT, Admin CRUD | Yes | `is_active` / `is_hbl_admin()` | No | Both `activity` & `theme_books` share `sort_order=10` |
| Catalog | `products` | HTTP 206 (72 rows) | Public SELECT, Admin CRUD | Yes | `is_active AND NOT is_archived` / admin | No | `stock_qty` **never deducted** in `create_store_order` (BUG-005) |
| Catalog | `product_age_groups` | HTTP 206 (60 rows) | Public SELECT, Admin CRUD | Yes | `is_active AND p.is_active` | No | **Misses `p.is_archived = false`** (BUG-018) |
| Catalog | `product_variations` | HTTP 206 (148 rows) | Public SELECT, Admin CRUD | Yes | `is_active AND p.is_active` | No | **Misses `p.is_archived = false`** (BUG-018) |
| Catalog | `product_images` | HTTP 206 (115 rows) | Public SELECT, Admin CRUD | Yes | `p.is_active` | No | **Misses `p.is_archived = false`** (BUG-018); lacks `alt_text` save in UI |
| Catalog | `product_included_items` | HTTP 206 (100 rows) | Public SELECT, Admin CRUD | Yes | `p.is_active` | No | **Misses `p.is_archived = false`** (BUG-018); no `thumbnail_path` |
| Content | `site_content` | HTTP 206 (8 rows) | Public SELECT, Admin CRUD | Yes | `is_active` / admin | No | `metadata.limit` ignored on storefront |
| Inventory | `inventory_adjustments` | HTTP 200 (0 rows) | Admin audit log | Yes | `is_hbl_admin()` | No | `variant_id` nullable detached; `product_id` added Phase 2 |
| Orders | `order_daily_counters` | Not probed (internal) | RPC `next_hb_order_number()` | Yes | No policies (DEFINER-only) | No | Atomic sequential `HB-YYYYMMDD-0001` |
| Orders | `orders` | HTTP 200 (0 rows) | RPC create / admin update | Yes | Own by `lower(customer_email)` / admin | No | **No `user_id` column** breaks CRM (BUG-002); exposes internal `admin_notes` / `production_notes` to owning customer (BUG-017) |
| Orders | `order_items` | HTTP 200 (0 rows) | RPC insert / SELECT own | Yes | Own via `orders` / admin | No | **P0 CHECK constraint rejects `'charts'`** (BUG-001) |
| Orders | `order_status_history` | HTTP 200 (0 rows) | Admin audit | Yes | `is_hbl_admin()` | No | Logs status changes |
| Production | `production_history` | HTTP 401 (`42501`) | Admin RPC | Yes | `is_hbl_admin()` | Yes | Clean |
| Notifications | `notification_logs` | HTTP 200 (0 rows) | Edge Fn + customer status | Yes | Own `email_customer`/`email_status_update` / admin | No | Retry loop skips `email_status_update` (BUG-013) |
| Notifications | `telegram_notifications` | HTTP 200 (0 rows) | Edge Fn + Admin retry | Yes | `is_hbl_admin()` | No | SELECT-then-UPSERT race & stuck `'sending'` rows (BUG-020) |
| Notifications | `daily_summary_runs` | HTTP 200 (0 rows) | Edge Fn + Admin read | Yes | `is_hbl_admin()` | No | Clean |
| Promotions | `coupons` | HTTP 200 (0 rows) | Admin CRUD + RPC | Yes | `is_hbl_admin()` | No | `category_slug` / `product_id` **not enforced** (BUG-010); no `percent <= 100` check |
| Promotions | `coupon_usages` | HTTP 401 (`42501`) | RPC atomic lock | Yes | `is_hbl_admin()` | Yes | Not re-applied when reopening cancelled order (BUG-004) |
| Promotions | `bundle_pricing_rules` | HTTP 206 (10 rows) | Public SELECT, Admin CRUD | Yes | `is_active` / admin | No | Greedy suboptimal math (BUG-014); non-divine rules ignored (BUG-015) |
| Loyalty | `bee_points_customers` | HTTP 200 (0 rows) | Admin + RPC | Yes | `is_hbl_admin()` | No | `total_orders`/`total_spent` not auto-synced; mobile diverges from `customer_profiles` |
| Loyalty | `bee_points_transactions` | HTTP 200 (0 rows) | Admin + RPC | Yes | `is_hbl_admin()` | No | **`'refund'` sign conflict** (BUG-011) |
| Customer Profile | `customer_profiles` | **HTTP 401 (`42501` `is_hbl_admin`)** | RPC only | Yes | Own `auth.uid()` / `is_hbl_admin()` | No | Policy missing `TO authenticated` causes `401` on anon probe (BUG-029); `email` unused on read (BUG-007) |
| CRM | `customer_enquiries` | HTTP 401 (`42501`) | Public RPC / Admin | Yes | `is_hbl_admin()` | Yes | Clean isolation |
| CRM | `enquiry_followups` | HTTP 401 (`42501`) | Admin CRUD | Yes | `is_hbl_admin()` | Yes | Does not sync `customer_enquiries.next_followup_at` |
| Reviews | `customer_reviews` | HTTP 200 (0 rows) | Public pending INSERT / Admin | Yes | `status='pending'` / admin | No | **Allows anon setting `is_featured=true`**, unvalidated `media_link` (BUG-021) |
| Analytics | `analytics_sessions` | HTTP 200 (0 rows) | RPC ingest / Admin read | Yes | `is_hbl_admin()` | No | Unauthenticated heartbeat/overwrite risk |
| Analytics | `analytics_events` | HTTP 200 (0 rows) | RPC ingest / Admin read | Yes | `is_hbl_admin()` | No | Anon can emit server-like events (`registration`, `order_placed`) (BUG-026) |
| Finance | `order_expenses` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | Strictly private |
| Finance | `operating_expenses` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | Orphaned files in `expense-receipts` on delete/replace |
| Marketing | `marketing_campaigns` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | Clean isolation |
| Marketing | `referral_codes` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | No checkout integration yet |
| Marketing | `abandoned_carts` | HTTP 401 (`42501`) | RPC / Admin | Yes | `is_hbl_admin()` | Yes | Unauthenticated `session_key` overwrite possible |
| Marketing | `automation_rules` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | No execution runner/cron yet |
| Marketing | `automation_logs` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | Clean isolation |
| Procurement | `raw_materials` | HTTP 401 (`42501`) | Admin only | Yes | `is_hbl_admin()` | Yes | Clean isolation |
| Procurement | `raw_material_movements` | HTTP 401 (`42501`) | Admin RPC | Yes | `is_hbl_admin()` (`FOR ALL`) | Yes | `'adjustment'` clamps `new_qty` without clamping `qty_delta`; ledger allows UPDATE/DELETE |
| Settings | `store_settings` | HTTP 206 (2 public rows) | Public where `is_public=true` | Yes | `is_public` / admin | No | `loyalty_rules` still says `"redemption_channel": "Order Form Notes"` (stale!) |

---

## 2. Live Production Catalog Snapshot (Read-Only Probe)

| Metric | Live Value | Notes |
|---|---|---|
| `product_categories` | 11 rows | Active includes `theme_books`, `ocean_kits`, `return_gifts`, `divine_stories`, `charts`, plus legacy `activity` |
| `products` | 72 rows | `theme_books`: 20, `ocean_kits`: 4, `return_gifts`: 12, `divine_stories`: 18, `charts`: 18 (`inactive=0`, `archived=0`) |
| `product_age_groups` | 60 rows | Theme-book age bands |
| `product_variations` | 148 rows | Paper/Reusable × Standard/Customized |
| `product_images` | 115 rows | All active URLs tested returned `HTTP 200` |
| `product_included_items` | 100 rows | Ocean Kits / Return Gifts components |
| `bundle_pricing_rules` | 10 rows | 5 Standard (3/5/8/10/13) + 5 Customized (3/5/8/10/13) for `divine_stories` |
| `site_content` | 8 rows | Hero slides & homepage sections |
| `store_settings` (public) | 2 rows | `loyalty_rules`, `store_profile` |
| `customer_reviews` | 0 rows | `get_approved_reviews` returned `[]` |
| Product Image URLs | 48 Supabase Storage (`product-images`) + 24 local (`images/...`) + 0 null | Sample `HEAD` checks all returned `HTTP 200 image/webp` |

---

## 3. Critical Synchronization & Data Integrity Breaks

1. **Checkout crashes on `charts` category (P0 — BUG-001):** Live database has **18 active `charts` products** (`category_slug='charts'`), yet `order_items_item_kind_check` (`20261223000001:488`) omits `'charts'`.
2. **CRM cannot read orders (P0 — BUG-002):** `js/admin/crm.js:206` queries `orders.user_id`, which does not exist in `public.orders`. Error is swallowed → 0 orders / ₹0 CLV for all customers.
3. **Fragmented Customer Identity (P1 — BUG-007):**
   - `admin_list_customer_profiles()` returns `auth.users.email` (`u.email`), never `customer_profiles.email`.
   - `admin_update_customer_profile()` writes `customer_profiles.email` and resets `mobile_updated_at = now()` unconditionally when `p_mobile IS NOT NULL` (re-locking the customer's 30-day cooldown!).
   - `bee_points_customers.mobile` and `customer_profiles.mobile` are not synced server-side.
   - `crm.js` merges `bee_points_customers` on `email OR mobile` — family members sharing a phone number collapse into one profile.
4. **Live Proof of Greedy Bundle Overcharge (P2 — BUG-014):** Verified directly via `POST /rest/v1/rpc/compute_bundle_discount`:
   - 15 Standard books: greedy returns `₹1,040` (`1×13 + 2×₹75`) vs optimal `₹1,028` (`1×10 + 1×5`) → **₹12 overcharge**.
   - 16 Standard books: greedy returns `₹1,105` (`1×13 + 1×3`) vs optimal `₹1,098` (`2×8`) → **₹7 overcharge**.
   - 18 Standard books: greedy returns `₹1,239` (`1×13 + 1×5`) vs optimal `₹1,228` (`1×10 + 1×8`) → **₹11 overcharge**.
   - 15 Customized books: greedy returns `₹1,265` (`1×13 + 2×₹90`) vs optimal `₹1,255` (`1×10 + 1×5`) → **₹10 overcharge**.
5. **Reopening cancelled/refunded orders grants free Bee Points & coupon reuse (P1 — BUG-004).**
6. **Product-level `products.stock_qty` ignored on checkout (P1 — BUG-005).**
7. **Orders `bee_points_awarded` never credits `bee_points_customers` wallet (P1 — BUG-008).**
8. **Conflicting `tx_type='refund'` sign semantics (P2 — BUG-011):** `record_bee_points_transaction` negates `'refund'`, while `admin_update_order` inserts positive `'refund'`.
9. **Schema Drift (`supabase/migrations/` vs `supabase/sql/`):** `add_charts_category.sql`, `add_divine_other_and_combos.sql`, `rebuild_divine_stories.sql`, `clean_theme_book_names.sql`, `fix_return_gift_price_tiers.sql`, and `update_return_gifts_images.sql` live outside `supabase/migrations/`. A fresh `supabase db reset` will NOT reproduce the production catalog/categories.
10. **Orphaned RPC:** `get_v2_admin_overview` references dropped `orders.status`, `orders.total_inr`, and `product_variants`.

---

## 4. Storage Buckets & Policies Audit

| Bucket | Public | Size / MIME | RLS Policies | Integrity / Cleanup Gaps |
|---|---|---|---|---|
| `product-images` | `true` | 5 MB; `webp/jpeg/png` (no SVG) | Public SELECT; Admin INSERT/UPDATE/DELETE | `_thumb.webp` siblings never tracked on `products`/`product_included_items`/`product_categories` (false orphans & leaked thumbs). `is_storage_path_referenced` omits `order_items.selected_image_url`, `products.default_image_url`, and `customer_reviews.media_link`. Root `/object/list/product-images` returns `[]` for anon while direct public `HEAD` returns `HTTP 200 image/webp`. |
| `child-photos` | `false` | 5 MB; `jpeg/png/webp` | Owner prefix `<auth.uid()>/...` INSERT/SELECT/DELETE; Admin SELECT/DELETE | Properly private (live public GET returns `HTTP 400 NoSuchBucket`). Guest checkout cannot upload here (relies solely on FormSubmit email attachment). |
| `expense-receipts` | `false` | 10 MB; `jpeg/png/webp/pdf` | Admin-only SELECT/INSERT/DELETE | Deleting/replacing an expense leaves orphaned files in Storage; add `..` check on `receipt_path`. |
