# 06 — Responsive UI & Visual Audit (QA-Audit V2)

**Methodology:** Headless Chromium (`chromium-1260`) automated viewport sweep across **18 key routes × 6 viewports (`320px`, `375px`, `430px`, `768px`, `1024px`, `1440px`) = 108 checks**, **37 routes at `1440px`**, **37 PNG screenshots** saved in `docs/QA-Audit_V2/evidence/ui/`, visual inspection of captured screenshots, plus CSS breakpoint audit across all 11 stylesheets.

*(Supabase, GA4, and Meta Pixel were blocked during the sweep to prevent polluting live analytics/DB; local assets and SSR layouts rendered live.)*

---

## 1. Automated Horizontal Overflow Summary (108 Checks)

| Viewport | Size | Routes Tested | Horizontal Overflow (`scrollW > innerW`) | Header Clipping |
|---|---:|---:|---:|---:|
| Small mobile | `320×640` | 18 | **0** | 0 *(wordmark truncated via ellipsis — see below)* |
| Mobile | `375×812` | 18 | **0** | 0 |
| Large mobile | `430×932` | 18 | **0** | 0 |
| Tablet | `768×1024` | 18 | **0** | 0 |
| Small desktop | `1024×768` | 18 | **0** | 0 |
| Desktop | `1440×900` | 18 | **0** | 0 |

*(Header height on `/`: `64px` at 320–768px, `66px` at 1024–1440px. Note: `html, body { overflow-x: hidden }` in `style.css:38-54` and `modern-responsive-fixes.css:7-9` masks overflow rather than eliminating tight widths — see Section 3!)*

---

## 2. Visual Screenshot Findings (Inspected Live)

| Screenshot | Viewport | Observation | Linked Bug |
|---|---|---|---|
| [ui_home_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_home_320.png) | `320×640` | Brand wordmark truncates to **`"HoneyBee Le..."`** (`scrollW: 120 > clientW: 116`). Hero tabs collapse cleanly to dots. | **BUG-050** |
| [ui_cart_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_cart_320.png) | `320×640` | Header wordmark truncates to **`"HoneyBee Le..."`**; empty cart card & CTA otherwise clean. | **BUG-050** |
| [ui_products_dino_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_products_dino_320.png) | `320×640` | Header wordmark truncates; sticky mobile ATC bar (`₹299 \| Add to Cart`) aligns cleanly. | **BUG-050** |
| [ui_home_1440.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_home_1440.png) | `1440×900` | Hero layout crisp; when Supabase is unreachable, shelves stay on `"Loading themes..."` / `"Loading Divine Stories..."`. | **BUG-048** |
| [ui_products_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_products_375.png) | `375×812` | Clean 2-col product grid; search input placeholder slightly truncated (`"...Ocean, Dino, Ta"`). | Low polish |
| [ui_ocean-kits_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_ocean-kits_375.png) | `375×812` | Floating badges `"Reusable Book"` and `"Free Stationery"` overlap the top/bottom corners of the hero image (slightly clipping `"O"` in `"OCEAN"`). | **BUG-052** |
| [ui_divine-stories_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_divine-stories_375.png) | `375×812` | SSR hero cards point to remote Supabase Storage `.webp` URLs without local fallback → blank broken-image icons offline. | **BUG-048** |
| [ui_charts_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_charts_375.png) | `375×812` | Zero static fallback; remote hero image fails with white alt text on cream card (~1:1 contrast). | **BUG-048** |
| [ui_return-gifts_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_return-gifts_375.png) | `375×812` | Clean hero typography and 3D gift box; 12-pack filter works even offline. | — |
| [ui_mobile_drawer_375.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_mobile_drawer_375.png) | `375×812` | Slide-in mobile drawer opens cleanly (`isOpen: true`, `scrollW: 330 === clientW: 330`), crisp dark header/footer. | — |
| [ui_admin_320.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_admin_320.png) | `320×640` | Auth gate cleanly hides admin shell; `"Continue with Google"` button wraps onto two lines. | **BUG-051** |
| [ui_admin_1440.png](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/ui/ui_admin_1440.png) | `1440×900` | Clean centered Google OAuth gate. *(Authenticated admin dashboard/tables could not be rendered without OAuth session — audited via CSS/source below.)* | — |

---

## 3. CSS & Authenticated Admin Responsive Findings

### Storefront
- **Header touch targets `< 44×44px` at `<=480px` (BUG-050)**: `.hb-menu-btn` (`34×34px`), `.hb-avatar-btn` (`36×36px`), `#hbAuthLink` (`min-width: 34px`).
- **Fixed header clearance (`64–66px` measured vs `58px` top padding)**: Pages with `padding-top: 58px` and `products.astro:577` sticky `.filter-hub` (`top: 56px`) sit **6–10px** under the fixed header (BUG-052).
- **Sticky vs `overflow-x: hidden` (Suspected S-03, linked to BUG-052)**: `style.css:38-54` & `modern-responsive-fixes.css:7-9` apply `overflow-x: hidden` on both `html` and `body`, risking broken `position: sticky` on `.filter-hub`, `.rv-toolbar`, `.rgb-result-card`, and `.rg-table td:first-child`.
- **Legacy `.rg-hero` leak (`css/style.css:3643,3855`)** affects `return-gifts.astro`, plus `.rg-table td:first-child` uses `background: inherit` (transparent rows can bleed text behind sticky first column during horizontal table scroll at 320–430px).
- **Invalid CSS selector (`src/pages/products.astro:751`, BUG-041)**: `:global(.filter-chip-remove:hover)` inside `<style is:global>` is ignored by browsers.
- **Tight 3D coverflow (`theme-books.astro`)**: `<=960px` places `150px` cards at `translateX(±88px)` — very tight at `320px`.
- **Console errors & local 404s**: Zero JS exceptions or local asset 404s on storefront routes; `/favicon.ico` and `/nonexistent-page-check` return 404 (no custom `404.astro`). *(Note: `public/divine_stories.html` uses `'Nunito'` without loading Google Fonts.)*

### Admin Portal (`css/admin-portal.css` + module inline styles — unauthenticated shell tested live; inner layouts audited via CSS)
- **CRITICAL (`css/admin-portal.css:698,713` — BUG-002)**: `.hba-modal-backdrop` (`z-index: 60`) renders **behind** `.hba-drawer` (`z-index: 65`) — live computed CSS confirmed `modalHiddenBehindDrawer: true`!
- **HIGH (`css/admin-portal.css:811` — BUG-017)**: `.hba-global-search { display: none; }` at `<= 860px` removes search across **9 modules** with no mobile fallback (live confirmed `display: none` at `375px`).
- **LOW (`BUG-051`)**:
  - `src/pages/admin/finance.astro:43`: `grid-template-columns: repeat(auto-fit, minmax(300px, 1fr))` exceeds `292px` inner width at `320px`.
  - `js/admin/orders.js:612`: Manual order item row inline `grid-template-columns: 1fr 74px 96px auto` lacks mobile wrapping.
  - `css/admin-portal.css:379`: `.hba-popover` (`width: 300px; right: 0;`) can clip off the left edge of `320px` screens.
  - `css/admin-portal.css:813-814`: `.hba-bar-row` / `.hba-funnel-step` leave only ~48–75px for bars at `320px`.
  - `css/admin-portal.css:591`: `.hba-table th { position: sticky; top: 0; }` has no effect without `max-height` on `.hba-table-wrap`.

*All 37 captured UI screenshots live in `docs/QA-Audit_V2/evidence/ui/` (36 viewport shots + `ui_mobile_drawer_375.png`).*
