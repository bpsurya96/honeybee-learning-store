# HoneyBee Learning Store — Repository Cleanup Report

**Audit Date:** 2027-01-02  
**Target Branch:** `main`

> **QA Audit History Preserved:** All original audit reports, screenshots, and evidence in `docs/qa-audit/` (V1: 11 files), `docs/QA-Audit_V2/` (52 files), and `docs/QA_Audit_V3/` (48 files) were preserved untouched.

---

## 1. Summary

| Category | Count / Size | Status |
|---|---|---|
| Files reviewed across repo | ~1,060+ tracked files (+361 gitignored `assets-originals/`) | Completed |
| Files safely removed (this pass) | **16 tracked files** (`public/CNAME`, `supabase/sql/dynamic_catalog_setup.sql`, 11 `.gitkeep` files, 3 `details.txt` files) | Removed (uncommitted for user review) |
| References updated | **3 files** (`js/admin/content.js`, `js/admin/inventory.js`, `docs/dynamic-product-management.md`) | Updated |
| Dependencies removed | **0** (all 3 packages in `package.json` are actively used) | Verified |
| Items held for review | Legacy routes, `data/*.json`, local image staging copies, one-off scripts/SQL, overlapping docs | Listed below |

---

## 2. Files Removed (SAFE TO REMOVE — Executed)

| File(s) | Reason | Verification |
|---|---|---|
| `public/CNAME` | Exact byte-for-byte duplicate of root `CNAME`; `scripts/copy-assets.mjs` already copies root `CNAME` to `dist/` | Zero code/test refs |
| `supabase/sql/dynamic_catalog_setup.sql` (99.5 KB) | Superseded combined bundle of `20261223000001_dynamic_catalog_and_storage.sql` + `20261223000002_seed_dynamic_catalog.sql` (had drifted on legacy email/channel refs already fixed in later migrations) | Updated refs in `js/admin/content.js`, `js/admin/inventory.js`, `docs/dynamic-product-management.md` |
| `images/hero/.gitkeep`, `images/logo/.gitkeep`, `images/products/{0..8}/.gitkeep` (11 files) | Empty placeholder files inside already-populated directories | Zero refs |
| `images/charts/details.txt`, `images/divine/divine_other/calnder/details.txt`, `images/divine/divine_other/saravana bhava/details.txt` (3 files) | Raw product listing notes sitting inside `images/`, previously copied publicly into `dist/images/` on build | Zero code/test refs |

---

## 3. Files Retained & Flagged for Review (`REVIEW REQUIRED`)

### A. Legacy Routes & Code
- `src/pages/product.astro` + `js/product.js` + `css/custom-order.css` + `css/product.css` — Disallowed in `robots.txt` and unlinked from storefront nav, still fetches `/data/products_*.json` and contains legacy `buildDivineWALink` helper. **Retained** because `tests/qa-v2-tier1-fixes.test.mjs`, `tests/qa-p3-p4.test.mjs`, and `tests/qa-v3-fixes.test.mjs` assert on them. Recommend retiring to a redirect + removing `js/product.js` / `css/custom-order.css` after test updates.
- `public/divine_stories.html` — Legacy underscore URL redirect to `divine-stories.html` (asserted in `tests/qa-v2-tier1-fixes.test.mjs`).

### B. Local Business-Data JSON (`data/*.json` — 7 files, 216 KB) & `public/data` Symlink
- All 7 files (`products_activity.json`, `products_reusable.json`, `products_other.json`, `products_stories.json`, `return-gifts.json`, `reviews.json`, `v2_sample_catalog.json`) are **still imported/fetched** in SSR or fallback paths (`products.astro`, `products/[slug].astro`, `divine-stories.astro`, `return-gifts.astro`, `HomeReviews.astro`, `reviews.astro`, `ReturnGiftCustomBuilder.astro`, `js/product.js`).
- **Retained** until the Single-Source-of-Truth migration completes (see `docs/database/DATABASE_CLEANUP_PLAN.md` §6).

### C. Images & Assets (`images/` — 35 MB tracked; `assets-originals/` — 295 MB gitignored)
- **Must keep until DB Storage migration completes:**
  - `images/themes-ai/*` (19) + `images/products/108/1.webp` + `images/ocean-kits/{brain-booster-kit,genius-kit,skill-builder-kit,starter-kit}.webp` — **actively served by live DB URLs** for all 20 `theme_books` and 4 `ocean_kits`!
  - `images/logo/logo.png`, `images/hero/slide1..3.webp`, `images/record-holder-{1,2}.webp`, `images/shanmugi_PP.jpg.webp`.
  - `reviews/*` (14 media files, 13 MB — all referenced in `data/reviews.json`).
- **Review candidates (unreferenced in code, verify DB before removing):**
  - `images/age-guides/age-{2..12}.webp` (11 files, 0.75 MB) — zero refs anywhere.
  - `images/hero/{1,2,3,slide4,why-honeybee-thumb}.webp` (5 files, 0.48 MB) — zero refs anywhere.
  - `images/ocean-kits/*_1.webp` (4 files, 0.59 MB) — zero refs anywhere.
  - `images/products/208/{1..4}.webp` (4 files, 0.21 MB) + `images/products/0/2.jpg` + `images/products/2/2.png` (76 KB) — zero refs anywhere.
  - `images/charts/` (18 `.webp`), `images/divine/` (64 `.webp`, incl. 12 identical `4.webp` back covers), `images/divine_kits/` (42 `.webp`), `images/return_gifts/` (12 `.webp`) — ~20.9 MB local staging copies; live DB serves these from Supabase Storage.
  - `images/products/README.md` & `reviews/README.md` — contributor docs currently copied to `dist/`.
  - `assets-originals/images/products/112/4.png` — **0-byte corrupt local untracked file** (safe to delete locally; `assets-originals/` is gitignored and does not affect git or deploys).

### D. Scripts & Manual SQL
- `scripts/upload-{charts,divine-other,divine-stories,return-gifts}.py` — one-off uploaders with hardcoded external scratch manifest paths.
- `scripts/upload-existing-images-to-supabase.mjs` — reusable ops utility (useful for migrating the remaining 24 `theme_books`/`ocean_kits` covers to Supabase Storage!).
- `supabase/sql/{add_charts_category,add_divine_other_and_combos,clean_theme_book_names,fix_return_gift_price_tiers,update_return_gifts_images}.sql` — one-off/manual scripts; `rebuild_divine_stories.sql` and `telegram_cron_setup.sql` are **asserted by `tests/qa-v2-tier1-fixes.test.mjs`** so keep them.

### E. Documentation Overlap
- `docs/DATABASE.md` vs `docs/supabase-schema.md` (overlapping schema summaries — recommend consolidating to point at `docs/database/DATABASE_SCHEMA_REFERENCE.md`).
- `docs/ARCHITECTURE.md` vs `docs/admin-architecture.md` (minor overlap; update `ARCHITECTURE.md` to replace deprecated `get_v2_analytics_dashboard` mention with `get_v2_bi_analytics`).
- `docs/BEE_POINTS_MIGRATION.md`, `docs/ORDER_WORKFLOW.md`, `docs/HoneyBee_Learning_Admin_Operations_Manual.docx` — review for currency.

---

## 4. `package.json` Dependencies

All 3 packages are actively used (**no removals recommended**):
- `astro` (`^5.7.0`) — build/dev/preview framework.
- `@astrojs/check` (`^0.9.4`) — `npm run check` in CI.
- `typescript` (`^5.7.3`) — peer dependency for `astro check` and `tsconfig.json`.

*(Optional cosmetic note: all three are listed under `dependencies` rather than `devDependencies`, which has no runtime impact on a static Astro build.)*
