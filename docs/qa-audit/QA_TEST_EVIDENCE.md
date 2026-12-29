# HoneyBee Learning Store — Test Evidence Log

All evidence below was collected cleanly during this audit with **zero writes to production**, zero secrets exposed, and zero customer PII printed.

---

## 1. Automated Suite Evidence

| Command | Exit | Duration | Summary |
|---|---|---|---|
| `npm test` (`node --test tests/*.test.mjs`) | `0` | `158.9 ms` | **41 / 41 passed**, 0 failed, 0 skipped |
| `npm run check` (`astro check`) | `0` | ~3 s | **92 files, 0 errors, 0 warnings, 13 hints** *(Note: `ReturnGiftCustomBuilder.astro:290` `fallbackPacksRaw` hint verified FALSE POSITIVE at runtime because line 287 uses `define:vars`)* |
| `npm run build` (`astro build && node scripts/copy-assets.mjs`) | `0` | `3.16 s` | **53 static pages built** + clean-URL mirrors verified in `dist/` |

---

## 2. Live Read-Only Supabase API & RPC Probe Evidence

Project: `https://ahoxenaspjpnddpnctss.supabase.co` (anon publishable key only).

### 2.1 Public Table Counts
```
product_categories:     HTTP 206 | Content-Range=0-0/11
products:               HTTP 206 | Content-Range=0-0/72  (theme_books=20, ocean_kits=4, return_gifts=12, divine_stories=18, charts=18)
product_age_groups:     HTTP 206 | Content-Range=0-0/60
product_variations:     HTTP 206 | Content-Range=0-0/148
product_images:         HTTP 206 | Content-Range=0-0/115
product_included_items: HTTP 206 | Content-Range=0-0/100
site_content:           HTTP 206 | Content-Range=0-0/8
store_settings:         HTTP 206 | Content-Range=0-0/2   (loyalty_rules, store_profile)
bundle_pricing_rules:   HTTP 206 | Content-Range=0-0/10
customer_reviews:       HTTP 200 | Content-Range=*/0
```

### 2.2 Private Tables & RPCs (Anon Access)
- **HTTP 401 (`42501` — permission revoked):** `order_expenses`, `operating_expenses`, `coupon_usages`, `production_history`, `raw_materials`, `raw_material_movements`, `abandoned_carts`, `referral_codes`, `marketing_campaigns`, `automation_rules`, `customer_enquiries`, `enquiry_followups`
- **HTTP 401 (`42501` — bug in RLS policy missing `TO authenticated`):** `customer_profiles` → `{"code":"42501","message":"permission denied for function is_hbl_admin"}`
- **HTTP 200 (`0` rows via RLS):** `orders`, `order_items`, `order_status_history`, `coupons`, `bee_points_customers`, `bee_points_transactions`, `admin_allowlist`, `notification_logs`, `telegram_notifications`, `analytics_sessions`, `analytics_events`, `inventory_adjustments`, `daily_summary_runs`
- **HTTP 404 (dropped legacy names):** `crm_enquiries`, `crm_enquiry_followups`, `suppliers`, `finance_receipts`
- **RPC rejections (`HTTP 401`):** `admin_list_customer_profiles`, `admin_update_customer_profile`, `get_v2_dashboard_summary`, `get_my_profile`, `get_my_bee_points`, `is_hbl_admin`, `is_hbl_owner`, `get_v2_admin_overview`
- **RPC exposed (`HTTP 200`) — SECURITY FINDING BUG-009:**
  ```
  POST /rest/v1/rpc/lookup_bee_points {"p_mobile":"0000000000"} -> HTTP 200 []
  ```
- **Edge Functions `OPTIONS` reachability:**
  ```
  OPTIONS order-notifications -> HTTP 200 | CORS=*
  OPTIONS telegram-notify     -> HTTP 200 | CORS=*
  OPTIONS daily-summary       -> HTTP 200 | CORS=*
  ```
- **Storage check:**
  - `GET /storage/v1/object/public/child-photos/nonexistent-qa-test.jpg` → `HTTP 400 {"error":"Bucket not found","code":"NoSuchBucket"}` (private bucket confirmed)
  - Sample `product-images` public URLs (`HEAD`) → `HTTP 200 image/webp`
  - Live `products.default_image_url`: `48` Supabase Storage URLs, `24` local relative URLs, `0` null

### 2.3 Live `compute_bundle_discount` Proof (BUG-018)
```
standard   qty=5  reg=375  -> discount=26.0  final=349.0  (1× 5 Books Standard Combo)
standard   qty=15 reg=1125 -> discount=85.0  final=1040.0 (1× 13 Books)   [OPTIMAL: 1×10+1×5 = 1028, +₹12 overcharge]
standard   qty=16 reg=1200 -> discount=95.0  final=1105.0 (1× 13 + 1× 3)  [OPTIMAL: 2×8     = 1098, +₹7 overcharge]
standard   qty=18 reg=1350 -> discount=111.0 final=1239.0 (1× 13 + 1× 5)  [OPTIMAL: 1×10+1×8 = 1228, +₹11 overcharge]
customized qty=15 reg=1350 -> discount=85.0  final=1265.0 (1× 13 Books)   [OPTIMAL: 1×10+1×5 = 1255, +₹10 overcharge]
```

### 2.4 Live `charts` Category Product Proof (BUG-001)
```
Live active charts products: 18
Sample: {"slug":"chart-english-ocean-alphabet","name":"Ocean Alphabet Tracing Chart","category_slug":"charts","is_active":true,"is_archived":false,"stock_qty":null,"base_price":60.0}
```

---

## 3. Playwright Headless Chromium Evidence (`chromium-1248`)

### 3.1 Storefront & Admin Crawl
- **20 / 20 customer routes:** HTTP `200`, **`0` uncaught `pageErrors`**, **`0` `failedReqs`**, **`0` broken eager images** (`brokenAllImgsCount: 0`). Below-fold `loading="lazy"` URLs flagged pre-scroll were independently verified `HTTP 200` via `HEAD` (including `i.ytimg.com` and `product-images/*.webp`).
  - *Note:* 2 `net::ERR_FAILED` console entries per page were caused by the test harness aborting GA4 and Meta Pixel requests.
- **14 / 14 admin routes (signed out):** HTTP `200`, Google sign-in wall displayed, `0` admin table rows, `window.HBLTracker === false`, `0` console errors, `0` `pageErrors`.
- **Responsive Viewports (`320`, `375`, `430`, `768`, `1024`, `1440` × `844`):** **`0` horizontal overflow issues** across all 7 key routes (`42 / 42` checks).
- **Homepage interactivity:** 4 hero slides, tab click switched `0 → 1`, 20 theme cards rendered.
- **Catalog interactivity:** `72` live cards loaded; search `"dino"` narrowed `72 → 1`.
- **Return Gifts:** Custom builder rendered with `0` `pageErrors`.

### 3.2 Child Photo Persistence Lifecycle (Real IndexedDB `hbl_cart_photos_v1`)
```json
"idbAfterAddDino": [
  { "store": "files", "key": "theme_books:dino:paper:2-5:customized:Aarav QA:1798519974710", "type": "image/jpeg", "size": 134, "name": "child_dino.jpg" }
]
"idbAfterReloadCart": [
  { "store": "files", "key": "theme_books:dino:paper:2-5:customized:Aarav QA:1798519974710", "type": "image/jpeg", "size": 134, "name": "child_dino.jpg" },
  { "store": "files", "key": "theme_books:krishna:paper:2-5:customized:Diya QA:1798519978403", "type": "image/png", "size": 70, "name": "child_krishna.png" }
]
"idbAfterRemoveFirst": [
  { "store": "files", "key": "theme_books:krishna:paper:2-5:customized:Diya QA:1798519978403", "type": "image/png", "size": 70, "name": "child_krishna.png" }
]
"idbAfterRemoveAll": []
"webpAfterAdd": [
  { "key": "theme_books:dino:paper:2-5:customized:Vihaan WebP:1798520181143", "type": "image/webp", "name": "child_dino.webp" }
]
```
- **IndexedDB unavailable simulation (`window.indexedDB = undefined`):** `warningsBeforeNav: []`, cart after nav showed `"Photo missing (re-select before placing order): Choose Photo"`.
- **IndexedDB write failure simulation (`QuotaExceededError`):** zero persistence warning on Add to Cart, `idbRows: []`, cart after nav showed `"Photo missing (re-select before placing order): Choose Photo"`.

### 3.3 Server-Side Pricing Anti-Tampering Dry-Run
Mutated `localStorage.hbl_v3_cart[0].unit_price = 1` → UI displayed `Subtotal ₹1 / Total Payable ₹1` → intercepted `POST /rest/v1/rpc/create_store_order` sent:
```json
{
  "p_idempotency_key": "cart-2f65c1fc-480f-4797-b25b-d767b97c7935",
  "p_customer": { "name": "QA Tester", "email": "qa@example.com", "phone": "9876543210", "notes": "123 Test St, Chennai 600100", "coupon_code": "", "redeem_points": 0 },
  "p_items": [{ "item_kind": "theme_books", "product_id": "c29398ac-e715-4a39-953d-e88e5a6d70d3", "product_slug": "dino", "variation_id": "7fcba99d-d75a-47b7-825b-c10606968138", "material": "paper", "product_type": "customized", "child_name": "Vihaan WebP", "child_photo_path": null, "has_photo_attachment": true, "quantity": 1 }]
}
```
Zero price fields transmitted; `child_photo_path: null` confirms guest reliance on FormSubmit (BUG-003).

### 3.4 Coupon Pre-Combo Subtotal Proof (BUG-006)
Cart held 5 Standard Divine Stories (`5 × ₹75 = ₹375`, combo price `₹349`). Clicking Apply sent:
```json
{ "p_code": "WELCOME10", "p_subtotal": 375 }
```

### 3.5 Legacy `/product.html?id=1` Check
`dist/data/products_activity.json` exists via `public/data -> ../data` symlink; page returned `0` 404s and `0` `pageErrors`, confirming legacy data still loads (BUG-037 is stale JSON + WhatsApp leftovers + XSS, not a 404).

### 3.6 Captured Screenshots (Session Scratch Artifacts)
Saved outside repo in conversation scratch folder (`.../scratch/screenshots/`): `home_1440.png`, `home_375.png`, `product_dino_1440.png`, `cart_with_photos_1440.png`, and crawl captures.
