# 04 — Partially Fixed V2 Bugs Investigation (`BUG-052`, `BUG-054`, `BUG-060`)

## 1. `BUG-052` — CSS Cleanup, Dead Styles, `!important` & Visual Regressions

**V3 Status:** `PARTIALLY FIXED` *(improved further in V3)*

### Verified Fixed Items
- **Dead CSS removed:** `css/divine-stories.css`, `css/ocean-kits.css`, and `css/pages.css` (`73.2 KB` total) are deleted and absent from `dist/css/`.
- **Header clearance (`ocean-kits`, `return-gifts`, `charts`):** Measured in Chromium 1260: fixed header height `64px`; `.okm-page`, `.rg-page`, `.ch-page` all have `paddingTop: 66px`.
- **Fixed in V3 — `/products.html .filter-hub` offset:** Previously `top: 56px` (8px behind fixed `64px` header). Updated to `top: 66px` in `src/pages/products.astro:580`. Verified in Chromium 1260 (`after: 66px`, `stuck: true`).
- **Fixed in V3 — `ocean-kits` mobile hero badge overlap:** At `375px`, `.okm-hc-1` (`♻️ Reusable Book`) overlapped the `"OCEAN"` artwork and `.okm-hc-2` (`🎁 Free Stationery`) overlapped the bottom-right corner (`ocean-kits_375.png`). Updated `@media (max-width: 580px)` to flow `.okm-hero-chip` cleanly below the image (`postfix_ocean-kits_375.png`).
- **Fixed in V3 — `.rg-table td:first-child` transparent sticky background:** Measured `rgba(0, 0, 0, 0)` before V3. Updated `css/style.css:3869` to explicit opaque `#fff` (preserving `#f9f9f9` / `#fffbf0` for `.rg-table-bw` / `.rg-table-col`). Verified `rgb(255, 255, 255)` in Chromium.

### Remaining Open Items (Require Broader CSS Refactor — Approval Needed)
- **`!important` count is actually `527`** across 8 remaining CSS files (`296.8 KB` total):
  - `design-system.css`: `42.5 KB`, **`321`** `!important`
  - `modern-responsive-fixes.css`: `27.2 KB`, **`131`** `!important`
  - `product.css`: `29.8 KB`, **`52`** `!important`
  - `responsive.css`: `22.8 KB`, **`16`** `!important`
  - `style.css`: `98.4 KB`, **`4`** `!important`
  - `admin-portal.css`: `34.8 KB`, **`3`** `!important`
  - `storefront-redesign.css`: `31.1 KB`, `0` `!important`
  - `custom-order.css`: `10.2 KB`, `0` `!important`
- Legacy `.rg-hero` selectors remain in `css/style.css:3643,3855` alongside redesigned `.rg-hero` rules in `src/pages/return-gifts.astro:343,916`.

---

## 2. `BUG-054` — Accessibility, ARIA, Keyboard Navigation & Focus Management

**V3 Status:** `PARTIALLY FIXED` *(improved further in V3)*

### Verified Fixed Items
- Empty `src=""` removed from `product.astro` and `products/[slug].astro`. *(Remaining dynamic placeholder `src=""` on hidden/lightbox images: `login.astro:59`, `about.astro:224`, `product.astro:358`, `reviews.astro:386`.)*
- **Fixed in V3 — Mobile drawer focus management (`src/components/SiteHeader.astro`):**
  - Opening `#hbMobileMenu` moves focus to `#hbDrawerClose`.
  - Pressing `Tab` / `Shift+Tab` traps focus inside the open drawer's visible focusable controls.
  - Closing (via Escape, Close button, or backdrop) restores focus to `#hbMenuBtn`.
  - Verified live in Chromium 1260: `openFocused: "hbDrawerClose"`, `closedFocused: "hbMenuBtn"`.

### Remaining Open Items
- `role="tablist"` containers in `charts.astro`, `divine-stories.astro`, `reviews.astro`, `admin/loyalty.astro` need complete `role="tab"` + `aria-selected` + keyboard arrow-key handling.
- Only `return-gifts.astro:143` uses `aria-pressed` and only `write-review.astro:133` uses `role="radio"` / `aria-checked`; remaining filter chips and star buttons should be upgraded.
- Full form `<label for>` audit on `product.astro` and `products/[slug].astro` and `aria-controls` on `HeroCarousel` tabs.

---

## 3. `BUG-060` — Dev Middleware, Code Hygiene, Symlinks & SRI

**V3 Status:** `PARTIALLY FIXED`

### Verified Fixed Items
- `astro.config.mjs` `clean-url-dev-middleware` covers all 16 storefront clean routes, 13 admin routes, `/admin`, `/reviews` redirect, and `/products/:slug`.
- Dead empty `if` block removed from `js/tracker.js`.

### Remaining Open Items (Require Repo/Build Architecture Approval)
- **Unpinned CDN without SRI:** Both `src/layouts/BaseLayout.astro:116` and `src/layouts/AdminLayout.astro:451` load `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2` without a pinned patch version (currently resolves to `2.121.0`) or `integrity=` SRI hash. Recommend either pinning to exact version + SRI or bundling `@supabase/supabase-js` via npm.
- **POSIX symlinks in `public/`:** `css`, `data`, `images`, `js`, `reviews` remain POSIX symlinks (fragile on Windows checkouts without Developer Mode / symlink privilege).
- **Dead code still flagged by `astro check` (`30 hints`):** `js/auth.js:250` `escapeHtml()`, `js/auth.js:205` unused `base`, `js/cart.js:712` `couponMatchesCart()`, `js/divine-stories-dynamic.js:107` `renderGallery()`, `js/product.js` (`47`, `158`, `163`, `420`, `497`, `781`), `js/product-order.js:19` `themeId`, `js/tracker.js:613` `sessionInfo`.
- **Tracker offline queue:** `js/tracker.js:333,435` caps queue at `MAX_QUEUE_LEN = 25` but still retries immediately on every page navigation with no exponential backoff.
- **Helper duplication & monolithic `.astro` files:** `esc()`/`fmtINR()`/`basePath()` duplication and 8 large `.astro` files remain unchanged.
