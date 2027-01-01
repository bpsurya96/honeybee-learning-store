# 05 — Performance Audit (QA-Audit V2)

**Methodology:** Static asset inventory (`du`, `find`, `md5sum`), CSS/JS bundle measurements, code-level network/rendering inspection, and headless Chromium (`chromium-1260`) navigation/resource/CLS measurements against `dist/` (offline/write-blocked mode so measurements isolate local asset weight without external network jitter).

---

## 1. Media & Asset Bloat (Primary Bottleneck — BUG-047)

| Metric | Measured Value |
|---|---|
| `images/` directory size | **295 MB** (`377` files) |
| `reviews/` directory size | **13 MB** (`15` files) |
| Total media (`images/` + `reviews/`) | **305.70 MB** (copied verbatim into `dist/` = **313 MB**) |
| Image format split (`images/`) | **280 PNG** · **82 JPG/JPEG** · **0 WebP** · **15 other** |
| Files > 1 MB | **97 files** (**237.98 MB** combined) |
| Files > 2 MB | **39 files** |
| Files > 5 MB | **13 files** |
| Non-ASCII filenames (`images/return_gifts/`) | **7 files** (en-dash `–` + `₹` currency symbol) |
| Duplicate image MD5 groups | **2** (`images/divine/Jesus/4.png` + `.gitkeep` empty files) |

**Largest 10 local assets:**
1. `reviews/videos/honeybee_reel.mp4` — **7.12 MB**
2. `images/divine/divine_other/calnder/1.png` — **6.18 MB**
3. `images/return_gifts/12. HoneyBee Premium Celebration Pack – ₹250.png` — **6.00 MB**
4. `images/return_gifts/8. HoneyBee Little Learner Fun Pack – ₹109.png` — **5.73 MB**
5. `images/return_gifts/9. HoneyBee Learning Gift Pack – ₹125.png` — **5.68 MB**
6. `images/return_gifts/6. HoneyBee Mini Activity Pack – ₹99.png` — **5.62 MB**
7. `images/return_gifts/10. HoneyBee Creative Gift Pack – ₹150.png` — **5.61 MB**
8. `images/return_gifts/11. HoneyBee Celebration Pack – ₹175.png` — **5.56 MB**
9. `images/return_gifts/HoneyBee Colour Fun Pack_49.png` — **5.56 MB**
10. `images/return_gifts/4. HoneyBee Creative Fun Pack _69.png` — **5.48 MB**

*(Additionally, `images/themes-ai/*.jpg` holds 19 covers totaling **13.6 MB** — 571 KB to 877 KB each — and `ocean-kits` serves `2000×1410` images into `163×177` / `286×215` cards!)*

---

## 2. CSS & JavaScript Payload Breakdown

- **Global CSS loaded on every storefront page (`BaseLayout.astro`)**: **9,300 lines / 222.0 KB uncompressed** across 5 stylesheets (`style.css` 98.4 KB, `design-system.css` 42.5 KB w/ 321 `!important`, `storefront-redesign.css` 31.1 KB, `modern-responsive-fixes.css` 27.2 KB w/ 131 `!important`, `responsive.css` 22.8 KB) — **472 `!important` rules total** before page-level styles!
- **Dead CSS shipped to `dist/` (BUG-052)**: **73.2 KB** across 3 unreferenced files (`css/divine-stories.css` 45.0 KB, `css/ocean-kits.css` 25.1 KB, `css/pages.css` 3.1 KB).
- **Large unminified JS files served verbatim from `/js/`** (copied directly by `copy-assets.mjs`, bypassing Vite bundling/minification):
  - `js/admin/inventory.js` — **120.1 KB**
  - `js/admin/orders.js` — **71.3 KB**
  - `js/cart.js` — **65.4 KB**
  - `js/product-dynamic.js` — **53.5 KB**
  - `js/product.js` — **37.9 KB**
  - `js/admin/crm.js` — **37.2 KB**
  - `js/admin/finance.js` — **34.3 KB**
  - `js/admin/marketing.js` — **28.8 KB**
  - `js/tracker.js` — **25.1 KB**

---

## 3. Measured Route Performance (Headless Chromium, 1440×900, Offline/Write-Blocked)

| Route | `<img>` Count | Req Count | Transfer Size | DCL (local) | CLS | Notable Finding |
|---|---:|---:|---:|---:|---:|---|
| `/` | 15 | 40 | **6,652 KB** | 181 ms | 0.000 | Oversized `ocean-kits` `2000×1410` in `163×177` cards |
| `/products.html` | 64 | 45 | **8,930 KB** | 83 ms | 0.000 | Huge PNG/JPG transfer even before remaining lazy images load |
| `/ocean-kits.html` | 8 | 40 | **810 KB** | 51 ms | 0.000 | All 4 `2000×1410` images rendered at `286×215` |
| `/product.html?id=dino` | 15 | 55 | **740 KB** | 57 ms | **0.396** | **Poor CLS (>0.25)** — dynamic JSON render shifts layout |
| `/about.html` | 7 | 49 | **314 KB** | 48 ms | 0.000 | Clean |
| `/products/dino.html` | 7 | 46 | **101 KB** | 58 ms | 0.000 | Clean |
| `/admin/inventory` | 2 | 10 | **118 KB** | 26 ms | 0.000 | Unminified `inventory.js` (unauth gate only) |
| `/theme-books.html` | 28 | 44 | 27 KB* | 56 ms | 0.000 | *Lazy/below-fold images not yet decoded at 1.4s |
| `/divine-stories.html` | 23 | 44 | 43 KB* | 56 ms | 0.000 | *Supabase Storage images blocked in offline audit |
| `/return-gifts.html` | 27 | 41 | 38 KB* | 65 ms | 0.000 | *Supabase Storage images blocked in offline audit |

*(Note: Local DCL reflects loopback HTTP serving; real-world mobile 4G load time on `6.65–8.93 MB` pages would be severely impacted without WebP conversion and responsive `srcset`.)*

---

## 4. Network, Rendering & Database Performance Findings

- **No caching / request deduplication in `js/catalog-api.js`**: Always executes full relational join `select('*, product_age_groups(*), product_variations(*), product_images(*), product_included_items(*)')` even on simple listing pages and recommendation fallbacks.
- **Duplicate Supabase query on `/return-gifts.html` (BUG-055)**: Both `return-gifts-dynamic.js:294` and `ReturnGiftCustomBuilder.astro:526` independently fetch `products?category_slug=eq.return_gifts`.
- **`js/tracker.js` offline queue flush amplification (BUG-060)**: Failed `record_analytics_event` calls accumulate in `localStorage` (`KEY_QUEUE`) and re-attempt on every page navigation. During our ~145 offline navigations, `OPTIONS .../rpc/record_analytics_event` fired **3,045 times** (~21 calls/page).
- **Potential infinite image retry loop (BUG-034, BUG-057)**: `onerror="this.src='...'"` lacks `this.onerror=null;` in `js/home-themes.js:119,170` and `js/admin/inventory.js:267`.
- **Un-debounced/un-throttled listeners**: `products-catalog-dynamic.js:115` calls `history.replaceState` on every keystroke; `home-themes.js:236` attaches 5 separate `window.resize` listeners.
- **Admin N+1 loops & missing pagination (BUG-045)**:
  - `js/admin/media.js:302-310`: sequential `is_storage_path_referenced` RPC per path.
  - `js/admin/media-library.js:19-43`: sequential recursive Storage `.list()` calls.
  - `js/admin/inventory.js:1546-1709`: sequential per-row DB writes on product save.
  - Full-table client loads (`orders`, `crm`, `finance`, `inventory`, `loyalty`) with hardcoded `.limit()` caps and no server-side pagination/search.
- **Missing database indexes (BUG-058)**: Foreign keys and hot filters missing indexes on `order_items(product_id, product_variation_id, age_group_id)`, `bee_points_transactions(order_id)`, `product_variations(age_group_id)`, `product_images(variation_id)`, `orders(coupon_code)`, `orders(order_status, created_at)`, `coupons(category_slug, product_id, upper(code))`, `inventory_adjustments(order_ref)`, `automation_logs(rule_key)`, `telegram_notifications(related_user_id)`.
- **Uncompressed PNG upload script (`scripts/upload-existing-images-to-supabase.mjs`)**: Uploads raw PNG/JPG without WebP conversion.

*Supporting evidence:* [media-and-route-metrics.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/performance/media-and-route-metrics.txt)
