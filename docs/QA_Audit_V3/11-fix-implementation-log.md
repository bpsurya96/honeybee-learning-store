# 11 — Fix Implementation Log (QA_Audit_V3)

All fixes applied in V3 are minimal, targeted, isolated from business logic and Supabase schema, and remain **local/uncommitted** (no push, deploy, or merge).

| # | Bug / Issue | Files Modified | Exact Change | Verification |
|---:|---|---|---|---|
| 1 | **CI Failure (`BUG-V3-001`)** | `tests/qa-v2-tier1-fixes.test.mjs`, `.gitignore` | Replaced local-only `existsSync("assets-originals/images")` with recursive ASCII + WebP assertions on `images/`; trimmed trailing space from `assets-originals/ ` in `.gitignore:21`. | `npm test` passes **`111/111`** (`EXIT=0`). |
| 2 | **`S-01` (`BUG-V3-002`)** | `js/cart.js:343` | Replaced `client.rpc('upsert_abandoned_cart', ...).catch(...)` with PromiseLike-safe `.then(function () { }, function () { })`. | Verified against `@supabase/supabase-js@2.121.0` + unit test in `tests/qa-v3-fixes.test.mjs`. |
| 3 | **`BUG-035` regression (`BUG-V3-003`)** | `js/cart.js:1547-1548` | Replaced undeclared `_bpBalance = 0; _bpPointsLoaded = false;` with `_bpCustomer = null;` inside `onAuthChange()`. | Unit test in `tests/qa-v3-fixes.test.mjs` + `node --check`. |
| 4 | **`S-03` (`BUG-V3-004`)** | `css/style.css:40,53,3869`, `css/modern-responsive-fixes.css:9` | Added `overflow-x: clip;` progressive enhancement on `html`/`body` (keeping `overflow-x: hidden;` fallback); gave `.rg-table td:first-child` opaque `#fff` / `#f9f9f9` / `#fffbf0` background. | Chromium `1260`: `.filter-hub` stuck @ `66px`, `.rv-toolbar` stuck @ `64px`, `.rg-table td` bg `rgb(255,255,255)`. |
| 5 | **`BUG-050` regression** | `src/components/SiteHeader.astro:464-480` | Tuned mobile `.hb-logo-name`, `.hb-logo-img`, and nav padding at `<=480px` and `<=360px` so full `"HoneyBee Learning"` fits with zero truncation. | Chromium `1260`: `320px` `sw=cw=116`, `375px` `sw=cw=146`, `430px` `sw=cw=164`; screenshots verified. |
| 6 | **`BUG-054` drawer focus** | `src/components/SiteHeader.astro` | Added initial focus to `#hbDrawerClose`, `Tab`/`Shift+Tab` focus trap inside `#hbMobileMenu`, and focus restore to `#hbMenuBtn` on close. | Chromium `1260`: `openFocused: "hbDrawerClose"`, `closedFocused: "hbMenuBtn"`. |
| 7 | **`BUG-052` clearance & overlap** | `src/pages/products.astro:580`, `src/pages/ocean-kits.astro:618` | Changed `.filter-hub` `top: 56px` → `66px`; switched `.okm-hero-chip` to `position: static` at `<=580px`. | Chromium `1260`: `.filter-hub` clears `64px` header; screenshot `postfix_ocean-kits_375.png` verified. |
| 8 | **`BUG-V3-007` broken gallery ref** | `data/products_reusable.json:433` | Removed dead `"images/products/112/4.png"` entry (original was 0-byte empty file). | Unit test + local asset ref scan (`0` missing). |
| 9 | **`BUG-015`/`046`/`057` polish** | `js/admin/settings.js:256,260,373,405` | Added `if (!state.settingsLoaded)` guard in `setTelegramForm`, fixed falsy-`0` on `low_stock_default_threshold`, aligned default `redemption_channel` to `'Cart Checkout'`. | Unit test in `tests/qa-v3-fixes.test.mjs` + `node --check`. |
| 10 | **V3 Regression Test Suite** | `tests/qa-v3-fixes.test.mjs` *(new)* | Added 8 targeted static regression tests covering CI fix, `S-01`, `BUG-035`, `S-03`, `BUG-052`, `BUG-V3-007`, `BUG-015`/`046`, and `BUG-054`. | **`111 / 111 PASS`**. |

## Files Changed Summary
- `.gitignore`
- `css/modern-responsive-fixes.css`
- `css/style.css`
- `data/products_reusable.json`
- `js/admin/settings.js`
- `js/cart.js`
- `src/components/SiteHeader.astro`
- `src/pages/ocean-kits.astro`
- `src/pages/products.astro`
- `tests/qa-v2-tier1-fixes.test.mjs`
- `tests/qa-v3-fixes.test.mjs` *(new)*
- `docs/QA_Audit_V3/` *(new audit directory & evidence)*
