# 07 — New & Newly-Confirmed Bugs Report (QA_Audit_V3)

Summary of **8 new / newly-confirmed bugs** identified during QA_Audit_V3 (`5` fixed in V3, `3` open awaiting approval/polish).

| Bug ID | Severity | Source | Location | Summary | V3 Status |
|---|---|---|---|---|---|
| **BUG-V3-001** | High | CI Run `53155447636` | `tests/qa-v2-tier1-fixes.test.mjs:446`, `.gitignore:21` | Test asserted existence of local-only gitignored `assets-originals/images/` backup directory, breaking CI (`102/103`). | **VERIFIED FIXED** (replaced with WebP + ASCII filename checks; trailing space trimmed in `.gitignore`) |
| **BUG-V3-002** | High | V2 `S-01` | `js/cart.js:343` | Chained `.catch()` directly on Supabase `PostgrestFilterBuilder` (`typeof q.catch === "undefined"` in `@supabase/supabase-js@2.121.0`). Silently threw `TypeError` on every `upsert_abandoned_cart` sync. | **VERIFIED FIXED** (uses `.then(fn, fn)`) |
| **BUG-V3-003** | Medium | V2 `BUG-035` regression | `js/cart.js:1547-1548` | `onAuthChange()` assigned undeclared `_bpBalance = 0; _bpPointsLoaded = false;` in `'use strict'` mode — throws `ReferenceError` on cross-tab sign-out and leaves `_bpCustomer` stale. | **VERIFIED FIXED** (replaced with `_bpCustomer = null;`) |
| **BUG-V3-004** | Medium | V2 `S-03` | `css/style.css:40,53,3869`, `css/modern-responsive-fixes.css:9` | `overflow-x: hidden` on `html`/`body` broke `position: sticky` on `.filter-hub`, `.rv-toolbar`, `.rgb-result-card` (verified live in Chromium 1260). `.rg-table td:first-child` was transparent `rgba(0,0,0,0)`. | **VERIFIED FIXED** (`overflow-x: clip` + opaque `#fff`) |
| **BUG-V3-005** | Low | V2 `S-02` | `js/tracker.js:390-412` | `notifyTelegram()` bypasses `isOptedOut()`. Opted-out users still trigger outbound Telegram monitoring POST requests. | **NEW BUG** *(Open — needs privacy policy approval)* |
| **BUG-V3-006** | Medium | V2 `BUG-049` new fn | `supabase/functions/review-notify/index.ts` | Newly added Edge Function accepts unauthenticated public POSTs and triggers Resend emails with zero rate limit, honeypot, or CAPTCHA (quota exhaustion / inbox flooding). | **NEW BUG** *(Open — track with `BUG-022`, needs approval)* |
| **BUG-V3-007** | Low | V2 `BUG-047` conversion | `data/products_reusable.json:433` | Referenced missing `images/products/112/4.png`. Original `assets-originals/images/products/112/4.png` is `0` bytes and was skipped by `sharp` during WebP conversion. | **VERIFIED FIXED** (dead gallery reference removed) |
| **BUG-V3-008** | Low | `astro check` hints | `js/cart.js:712`, `js/auth.js:205,250`, `js/product.js`, `js/tracker.js:613` | Dead wrapper `couponMatchesCart()` and additional unused declarations (`astro check` hints rose from `14` in V2 to `30` in V3). | **NEW BUG** *(Open — Low cleanup)* |

## Also Caught During Regression Checks (Tracked Under Existing V2 IDs)
- **`BUG-012`:** `src/pages/products/[slug].astro:18-19` still queries dropped `product_variants` and `legacy_catalog_items` tables at build time.
- **`BUG-015` / `BUG-046` / `BUG-057`:** `js/admin/settings.js` lacked `if (!state.settingsLoaded)` inside `setTelegramForm`, had falsy-`0` `|| 5` on `low_stock_default_threshold`, and defaulted `redemption_channel` to `'Order Form Notes'` instead of `'Cart Checkout'`. **All 3 fixed in V3.**
- **`BUG-050`:** Header wordmark still truncated at `320px` (`"HoneyBee Lear..."`) AND `375px` (`"HoneyBee Learni..."`). **Fixed & visually verified in V3.**
- **`BUG-052`:** `/products.html .filter-hub` was `top: 56px` (behind `64px` fixed header) and `ocean-kits` floating chips overlapped hero artwork at `375px`. **Both fixed & visually verified in V3.**
- **`BUG-054`:** Mobile drawer lacked focus trap and trigger focus restore. **Fixed & verified in Chromium in V3.**
