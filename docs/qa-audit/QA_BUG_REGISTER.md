# HoneyBee Learning Store — Bug Register

**Commit:** `8bc6fc1fae07971e3e61644a6f3f9c8107b5efa5` (`main`)
**Severity Definitions:**
- **P0:** Security breach, data loss, checkout blocker, or core admin data failure.
- **P1:** Critical customer journey, financial calculation, or authorization defect.
- **P2:** Important admin/business/analytics/UX defect or medium security issue.
- **P3:** Minor functional issue or defense-in-depth hardening gap.
- **P4:** Cosmetic, dead code, or repo drift.

*(All bugs below are confirmed in code, SQL, live read-only probes, or Playwright runs — zero speculative findings.)*

---

## Summary by Severity

| Severity | Count | Bug IDs |
|---|---|---|
| **P0** | 3 | BUG-001, BUG-002, BUG-003 |
| **P1** | 12 | BUG-004 – BUG-015 |
| **P2** | 14 | BUG-016 – BUG-029 |
| **P3** | 7 | BUG-030 – BUG-036 |
| **P4** | 2 | BUG-037 – BUG-038 |
| **Total** | **38** | |

---

## P0 — Critical Bugs

| ID | Module | Feature | Expected | Actual & Evidence | Root Cause / Source | Suggested Fix |
|---|---|---|---|---|---|---|
| **BUG-001** | Checkout / DB | `charts` category order creation | Ordering any of the 18 live `charts` products creates an order & `order_items` row | `create_store_order` inserts `v_prod.category_slug = 'charts'` into `order_items.item_kind`, which **violates `order_items_item_kind_check`** and aborts checkout. Live probe confirmed 18 active `charts` products exist. | `supabase/migrations/20261223000001:488–489`, `20261226000001:452–467`, `supabase/sql/add_charts_category.sql:12` | Replace `order_items_item_kind_check` with a FK to `product_categories(slug)` (or allow `'charts'` + dynamic categories). |
| **BUG-002** | Admin CRM | Customer orders, CLV, AOV, segments & Contacts | `/admin/crm` loads all orders and associates them with customer profiles | `crm.js` selects nonexistent column `orders.user_id` and swallows `oRes.error` (`state.orders = oRes.data \|\| []`). Every customer shows **0 orders, ₹0 CLV, `Potential` segment, empty `Orders (0)` drawer, and empty `Order Contacts` tab**. | `js/admin/crm.js:206,214`; `supabase/migrations/20261221000004:106,141–165` | Remove `user_id` from select (or add nullable `orders.user_id` column populated in `create_store_order`) and surface `oRes.error` in UI. |
| **BUG-003** | Cart / Photo | Guest child photo durability at checkout | Uploaded child photo is durably saved or failure blocks clearing cart/IDB | For guests (`!authUser`), `child-photos` Storage upload is skipped (`child_photo_path: null`, confirmed in Playwright intercepted payload). Photos rely solely on FormSubmit AJAX whose `fetch` error is swallowed, then `_pendingFiles = {}; idbClearPhotos(); saveCart([]);` runs unconditionally. | `js/cart.js:1018–1037, 1115–1129` | Require Google sign-in for photo uploads or upload via an Edge Function / signed-upload token; do NOT clear IDB or hide failure if upload & email both fail. |

---

## P1 — High-Priority Bugs

| ID | Module | Feature | Root Cause / Source | Evidence & Impact | Suggested Fix |
|---|---|---|---|---|---|
| **BUG-004** | Orders / DB | Reopening cancelled/refunded orders | `20261225000007:208–227` | Reopening from `cancelled`/`refunded` re-deducts stock, but does **not** re-debit refunded Bee Points or re-apply reversed `coupon_usages` (`used_count + 1`). Grants free points & coupon reuse. | Re-deduct points & re-apply coupon usage atomically on reopen, or disallow reopening after refund. |
| **BUG-005** | Inventory / DB | Product-level `stock_qty` check & deduction | `20261226000001:422–437` | `create_store_order` checks/deducts `product_variations.stock_qty` only. Variationless Ocean Kits, Return Gifts & Charts with `stock_qty = 0` can still be ordered and never decrement stock. | Lock `products FOR UPDATE` when `v_found_var = false AND v_prod.stock_qty IS NOT NULL`; decrement & restore on cancel/refund. |
| **BUG-006** | Cart / Pricing | Coupon validation subtotal mismatch | `js/cart.js:582, 601` vs `20261226000001:491` | **Playwright live proof:** 5 Standard Divine Stories (`₹375`, combo `₹349`) sent `{"p_code":"WELCOME10","p_subtotal":375}` instead of `349`. Server validates against `after_combo` and silently drops coupon if below `min_order_amount`. | Pass `afterCombo` to `validate_coupon`; revalidate after `loadBundleRules()`; return explicit warning/error when dropped. |
| **BUG-007** | Admin CRM / Profile | CRM email editing & cooldown reset | `js/admin/crm.js:274, 308–323`; `20261229000001:158, 206–212` | 3 stacked bugs: (1) `crm.js:311` passes old `p.email` instead of `#cepEmail`; (2) `#cepEmail` only renders if a `bee_points_customers` row exists; (3) `admin_list_customer_profiles()` returns `u.email` (`auth.users`), NOT `cp.email`. Edits revert on reload. Also saving any profile field resets `mobile_updated_at = now()`, re-locking the 30-day cooldown. | Pass `#cepEmail` clearly labelled as Contact Email (distinct from read-only Google Auth email), return `coalesce(cp.email, u.email)`, and only update `mobile_updated_at` when mobile actually changes. |
| **BUG-008** | Orders / Loyalty | `bee_points_awarded` wallet disconnect | `js/admin/orders.js:409, 467`; `20261225000007:150–245` | Admin updating "Bee Points Added" only writes `orders.bee_points_awarded` and sends an email claiming points were added — never credits `bee_points_customers.points` or inserts into `bee_points_transactions`. | Sync `bee_points_awarded` deltas atomically into `bee_points_customers`/`bee_points_transactions` and reverse on cancel/refund. |
| **BUG-009** | Security / Profile | Anonymous `lookup_bee_points` PII oracle | `20261221000001:158–175`; `src/pages/profile.astro:553` | **Live probe confirmed `HTTP 200 []`** for `{"p_mobile":"0000000000"}` as `anon`. Any caller can enumerate customer names, balances, order counts & spend by phone number. | Revoke execute from `PUBLIC, anon, authenticated` and remove fallback in `profile.astro`. |
| **BUG-010** | Profile | Silent `localStorage` fallback fakes save success | `src/pages/profile.astro:629–667` | Any unexpected DB error from `update_my_profile_mobile` falls through to `localStorage` and still displays `"Mobile number saved!"`, losing server persistence. | Surface the actual error and return early on any server failure. |
| **BUG-011** | My Orders / Auth | Admin sees ALL customers' orders on `/my-orders.html` | `src/pages/my-orders.astro:622–625` | Query omits `.eq('customer_email', user.email.toLowerCase())`; RLS lets admins read all rows. | Add explicit `.eq('customer_email', user.email.toLowerCase())` filter. |
| **BUG-012** | Finance | P&L omits `combo_discount` AND double-counts `refunded` | `js/admin/finance.js:138, 165–178` | `combo_discount` is not selected/subtracted (overstates Net Sales & Operating Profit). Separately, `refunded` orders are excluded from `grossSales` yet still subtracted in `refunds`, driving Net Sales negative. | Add `combo_discount` to query/discounts; compute `grossSales` over all non-`cancelled` orders before subtracting `refunds`. |
| **BUG-013** | Dashboard / Orders | Stale status filters & `refunded` in revenue | `js/admin/orders.js:85–88`; `20261224000001:753–768, 862–869`; `20261221000004:775+` | Dashboard summary, `orders.js:renderStats()`, and `get_daily_business_metrics` ignore 7-stage statuses and include `'refunded'` in revenue/popular themes. | Standardize on `NOT IN ('cancelled','refunded')` and map all 7 Phase 3 stages. |
| **BUG-014** | Analytics BI | Drops `'product_view'` & ignores `p_source` in 7 subqueries | `js/product-dynamic.js:894` vs `20261225000009:69, 118, 127, 152, 185–306` | Dynamic product pages emit `'product_view'`, excluded by `get_v2_bi_analytics`. Also 7 subqueries ignore `p_source` and `conversion_rate` includes cancelled/refunded. | Add `'product_view'`, apply `v_src` to all subqueries, exclude cancelled/refunded from conversion rate. |
| **BUG-015** | Security / Edge Fn | Unauthenticated `order-notifications` fresh-order dispatch | `supabase/functions/order-notifications/index.ts:353–396, 620` | Deployed `--no-verify-jwt`; non-retry/non-status requests accept any `order_number` with no secret or token (existence oracle + trigger dispatch). | Require internal secret header or verified `idempotency_key` receipt token. |

---

## P2 — Medium-Priority Bugs

| ID | Module | Feature | Root Cause / Source | Summary & Fix |
|---|---|---|---|---|
| **BUG-016** | Loyalty / DB | `record_bee_points_transaction` `'refund'` sign conflict | `20261221000001:238–242` vs `20261225000005` | Forces `'refund'` negative (`-abs`) while `admin_update_order` inserts positive. Fix sign semantics & enforce `+abs` on `'earn'`. |
| **BUG-017** | Marketing / DB | Coupon `category_slug`/`product_id` ignored & silent drop | `20261226000001:509–542`; `20261225000011:21–23` | Neither `validate_coupon` nor `create_store_order` enforces scope; invalid coupons drop silently; `is_first_order_only` ignores `'refunded'`. |
| **BUG-018** | Pricing / DB | Greedy Divine Stories combo overcharges | `20261226000001:120–138` (live-verified) | 15 Std: `₹1,040` vs `₹1,028` (`+₹12`); 16 Std: `₹1,105` vs `₹1,098` (`+₹7`); 18 Std: `₹1,239` vs `₹1,228` (`+₹11`); 15 Cust: `₹1,265` vs `₹1,255` (`+₹10`). Replace greedy loop with bounded DP. |
| **BUG-019** | Inventory / Marketing | `charts` category missing in Admin UI & non-divine combos ignored | `js/admin/inventory.js:19`, `media-library.js:9`, `marketing.js:98,273` | Hardcoded arrays omit `'charts'` (18 live products). `bundle_pricing_rules` created for non-`divine_stories` are ignored in Cart & SQL. |
| **BUG-020** | Inventory | Bulk price update skips `product_variations` | `js/admin/inventory.js:398–457` | Always sends `kind: 'product'`, updating `base_price` rather than `product_variations.price_inr` used by Theme Books. |
| **BUG-021** | Orders / Edge Fn | `email_status_update` retry silently skipped | `js/admin/orders.js:273`; `order-notifications/index.ts:491` | Edge Function retry loop omits `email_status_update` yet returns HTTP 200 `{ ok: true }`. |
| **BUG-022** | CRM | Follow-up `datetime-local` shifts UTC→IST (-5h30m/save) | `js/admin/crm.js:414, 424` | `.slice(0,16)` strips UTC offset into local `<input type="datetime-local">`; saving converts back subtracting 5h30m each edit. |
| **BUG-023** | Media Library | False orphan `_thumb.webp` & missing `order_items` check | `media-library.js:61–85`; `20261223000001:521–560` | Paired `_thumb.webp` paths aren't stored on 3 tables (flagged as orphans & leaked on replace); `order_items.selected_image_url` unchecked. |
| **BUG-024** | Settings | Saving Telegram wipes 5 event-routing keys | `js/admin/settings.js:37–58, 367–380` | Overwrites `telegram_event_routing` with subset of keys, dropping `order_confirmed`, `customer_milestone`, `edge_function_error`, `supabase_error`, `telegram_failed`. |
| **BUG-025** | Cart / Product | Divine `#divQty` clear wipes Books 2+ & IDB silent add failure | `js/product-dynamic.js:537–555`; `js/cart.js:415, 548` | Transiently clearing `"3"` truncates `divineChildren` to 1 & revokes previews. Ignored `idbPutPhoto()` boolean return causes silent loss on add (confirmed in Playwright IDB-unavailable & QuotaExceeded runs). |
| **BUG-026** | Security / DB | `customer_reviews` policy, internal `orders` columns & archived child RLS | `20261221000001:1244`, `20261225000002:27`, `20261223000001:268–415` | Anon review insert can set `is_featured=true`; owning customer RLS exposes `admin_notes`/`production_notes`; archived products' child rows remain publicly readable. |
| **BUG-027** | Security / Edge Fn | Telegram HTML injection & delivery race / stuck `'sending'` | `telegram-notify/index.ts:347`; `_shared/telegram.ts:208,319,370,394` | `row.label` unescaped in HTML mode; SELECT-then-UPSERT allows duplicate sends; crashes leave `'sending'` stuck; unsafe char slicing. |
| **BUG-028** | Security / XSS | Unvalidated `href` schemes, `product-order.js` `innerHTML`, CSV formula injection | `reviews.js:111`, `home-themes.js:264`, `product-order.js:235`, `core.js:158` | Add `safeUrl()`, escape `syncDynamicGallery` attributes, and prefix `=+-@\t\r` with `'` in `csvExport`. |
| **BUG-029** | DB / Legacy | Broken orphaned `get_v2_admin_overview` + `customer_profiles` policy missing `TO authenticated` | `20261221000001:1182`; `20261229000001:129–133` | `get_v2_admin_overview` queries dropped tables/columns. `customer_profiles` anon SELECT returns `HTTP 401 permission denied for function is_hbl_admin` (live-confirmed). |

---

## P3 — Minor Functional & Hardening Bugs

- **BUG-030 (Mobile `+91` paste truncation):** `profile.astro:91` (`maxlength="10"`) & `cart.js:845` (`maxlength="12"`) truncate `+91` before stripping prefix.
- **BUG-031 (Abandoned cart & focus loss):** `cart.js:266–286` doesn't sync edits after checking consent; async `renderAll()` wipes active typing focus.
- **BUG-032 (Storefront stale strings & dead links):** `login.astro:65` links to dead `#book-builder`; `divine-stories.astro:167` hardcodes `₹86` instead of `₹75/₹90`; `charts-dynamic.js:104` leaks `supabase/sql/add_charts_category.sql`.
- **BUG-033 (Analytics event mismatch & spoofing):** `tracker.js:458` checks legacy `'product_details_viewed'`/`'order_form_submitted'`; `record_analytics_event` lets `anon` emit server-like events.
- **BUG-034 (Pagination, UTC Finance & Procurement clamp):** `production.js:32` (`ASC limit 500` drops newest), `finance.js:83` (UTC slice vs IST + orphaned receipts + `limit 1000`), `loyalty.js:21–22` (swallowed opening balance error + `limit 300/500`), `20261225000012:69` (`'adjustment'` unclamped delta), `inventory.js:1525` (non-transactional save).
- **BUG-035 (Edge Fn & Auth hardening):** Non-constant-time `CRON_SECRET` (`===`), wildcard `CORS_HEADERS = '*'`, `sanitizeReturnPath` (`\`, `data:`), `set_updated_at()` missing `search_path`, `orders.js` popup missing `w.opener = null`, `photo_token` using `Date.now()` without random suffix.
- **BUG-036 (Small UI defects):** `product-dynamic.js:843` wrong `q > 500` message; `write-review.astro:543` unescaped selector; `cart.js:509` `onerror` loop risk; `cart.js:542` doesn't clear invalid `inp.value`; `orders.js:454` no confirm on `refunded`; `orders.js:304` omits `combo_discount` on invoice; `index.astro` / `production.astro` bypass `withBase()`.

---

## P4 — Cosmetic, Dead Code & Drift

- **BUG-037 (Legacy `/product.html` + dead code):** `src/pages/product.astro` + `js/product.js` serve stale local JSON (`data/products_*.json`) with WhatsApp leftovers (`order-btn--wa`), garbled `"Your Email number"` copy, and unescaped `innerHTML`. `js/return-gifts-dynamic.js:223` (`bindCalculator`) is unused.
- **BUG-038 (Migration drift & stale `store_settings`):** `supabase/sql/` holds live category/catalog scripts not promoted to `supabase/migrations/`. Live `store_settings.loyalty_rules` still reads `"redemption_channel": "Order Form Notes"`. `product_categories` has both `activity` and `theme_books` at `sort_order=10`.
