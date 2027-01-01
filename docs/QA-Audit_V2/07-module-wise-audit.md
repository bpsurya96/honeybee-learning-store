# 07 — Module-Wise Audit Summary (QA-Audit V2)

Each module below summarizes discovered features, what was executed vs blocked, confirmed bugs, severity breakdown, technical observations, and recommendations. *(Counts match `02-complete-bug-report.md` and `03-test-execution-matrix.md`.)*

---

### Module A: Homepage & Navigation
- **Features:** Hero carousel, 5 dynamic product shelves, Collections mega-dropdown, mobile slide-in drawer, footer, `sitemap.xml`, `robots.txt`, `llms.txt`, legacy `divine_stories.html` redirect.
- **Tested / Blocked:** 11 matrix tests (`3 PASS`, `8 FAIL`, `0 BLOCKED`). Tested live at `320–1440px` offline/write-blocked.
- **Bugs (Primary):** `BUG-034`, `BUG-040`, `BUG-042`, `BUG-043`, `BUG-048`, `BUG-050`, `BUG-052`, `BUG-053`, `BUG-060`.
- **Technical Observations:** Visually strong desktop & mobile drawer layout (`0/108` horizontal overflows), but offline resilience leaves shelves stuck `"Loading..."`, `320px` truncates wordmark to `"HoneyBee Le..."`, no `404.astro`, no `favicon.ico`, and wrong canonical domain on `public/divine_stories.html`.
- **Recommendation:** Add `404.astro` + `favicon.ico`, fix `withBase()` & `divine_stories.html` canonical, and add error/retry states for all 5 homepage shelves.

### Module B: Customer Registration & Authentication
- **Features:** Google OAuth via Supabase Auth (`js/auth.js`, `/login.html`), open-redirect sanitizer, header/drawer account menu. *(No email/password auth or reset.)*
- **Tested / Blocked:** 7 matrix tests (`1 PASS`, `4 FAIL`, `1 BLOCKED`, `1 N/A`). Live OAuth blocked (no test creds).
- **Bugs:** `BUG-005` (High), `BUG-036` (Medium), `BUG-053` (Low — dup `<h1>`).
- **Technical Observations:** `sanitizeReturnPath` is rock-solid, but `signOut()` leaves customer PII in browser storage and `getSiteBase()` uses naive `.indexOf('/admin')`.
- **Recommendation:** Assert `email_verified` in SQL/Edge checks and clear PII keys inside `signOut()`.

### Module C: Customer Profile & Bee Points
- **Features:** `/profile.html` (monthly-locked 10-digit mobile, billing address, Bee Points wallet & redemption rate `₹0.45/pt`).
- **Tested / Blocked:** 3 matrix tests (`1 PASS` static RPC, `2 BLOCKED` live auth).
- **Bugs (Shared):** `BUG-005` (email verification), `BUG-060` (`PT_VALUE_INR` duplicated in 3 files).
- **Recommendation:** Test live 30-day mobile lock and admin-to-customer sync with a dedicated test Google account.

### Module D: Product Catalogue & Product Details
- **Features:** 5 categories (`theme_books`, `divine_stories`, `ocean_kits`, `charts`, `return_gifts`), `/products.html`, `/products/detail.html?slug=`, `/products/[slug]`, legacy `/product.html`.
- **Tested / Blocked:** 11 matrix tests (`1 PASS`, `9 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-010` (High), `BUG-011` (High), `BUG-012` (High), `BUG-018` (High), `BUG-031`, `BUG-038`, `BUG-039`, `BUG-041`, `BUG-042`, `BUG-048`, `BUG-056`.
- **Technical Observations:** Three overlapping PDP routes (`/product.html`, `/products/[slug]`, `/products/detail.html`) create drift, dropped-table queries, SEO canonical duplication, and broken legacy flows.
- **Recommendation:** Consolidate onto one PDP architecture, retire `/product.html`, fix `205/6.png` → `6.jpeg`, and always bind `/products.html` filters.

### Module E: Product Customization
- **Features:** Theme format/edition/age selector, live cover name+photo preview, IndexedDB photo persistence, Divine per-book child details, Return Gift `tag_option`.
- **Tested / Blocked:** 7 matrix tests (`0 PASS`, `6 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-003` (High), `BUG-009` (High), `BUG-033` (Medium), `BUG-056` (Low).
- **Recommendation:** Fix server variation enforcement (`BUG-003`), cap customized Divine qty at 30 (`BUG-009`), and preserve child DOM inputs while editing multi-digit quantities.

### Module F: Shopping Cart
- **Features:** Slide-over drawer + `/cart.html`, `localStorage` + IndexedDB persistence, DP combo preview, coupon validation, Bee Points redemption.
- **Tested / Blocked:** 8 matrix tests (`1 PASS`, `6 FAIL`, `1 N/A`).
- **Bugs:** `BUG-028` (Medium — live repro!), `BUG-029`, `BUG-030`, `BUG-034`, `BUG-035`, `BUG-055`, `BUG-056`.
- **Recommendation:** Include `customization_details` in `makeCartKey()` and render `tag_option`; refresh live DB prices on cart open; add coupon request sequencing.

### Module G: Checkout & Order Placement
- **Features:** Atomic server-priced `create_store_order` RPC (`HB-YYYYMMDD-XXXX`), idempotency key, abandoned cart conversion, Resend/Telegram notifications + FormSubmit photo email.
- **Tested / Blocked:** 10 matrix tests (`0 PASS`, `8 FAIL`, `1 BLOCKED`, `1 N/A`). Live order creation blocked.
- **Bugs:** **`BUG-001` (Critical)**, `BUG-004` (High), `BUG-007` (High), `BUG-008` (High), `BUG-019`, `BUG-022`, `BUG-032`, `BUG-048`.
- **Technical Observations:** Highest concentration of financial-integrity and data-integrity defects (`BUG-001`, `BUG-003`, `BUG-004`, `BUG-007`, `BUG-008`, `BUG-019`, `BUG-022`).
- **Recommendation:** Fix `BUG-001`, `BUG-003`, `BUG-004`, `BUG-007`, and `BUG-008` before accepting live high-volume orders.

### Module H: Customer Order Management
- **Features:** `/my-orders.html`, status timeline, tracking link validation, private signed `child-photos` URLs (300s).
- **Tested / Blocked:** 3 matrix tests (`1 PASS`, `1 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-020` (Medium — RLS exposes internal columns).
- **Recommendation:** Serve `/my-orders.html` via column-whitelisted RPC or revoke SELECT on internal columns.

### Module I: Admin Authentication & Dashboard
- **Features:** `AdminLayout.astro` 4-gate auth shell (`core.js`), server-verified `is_hbl_admin()`, 7-group sidebar, `/admin` dashboard KPIs.
- **Tested / Blocked:** 6 matrix tests (`2 PASS`, `3 FAIL`, `1 BLOCKED`).
- **Bugs:** **`BUG-002` (Critical)**, `BUG-017` (High), `BUG-046` (Medium), `BUG-051` (Low), `BUG-057` (Low).
- **Recommendation:** Fix `.hba-modal-backdrop` z-index immediately (`BUG-002`) — it blocks 5 critical admin drawer workflows.

### Module J: Admin Product, Inventory, Orders & Production
- **Features:** Full CRUD, CSV import/export, bulk price, Image Library, 7-stage orders, manual orders, Bill of Supply, packing slip, production queue.
- **Tested / Blocked:** 8 matrix tests (`1 PASS`, `6 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-016` (High), `BUG-021`, `BUG-026`, `BUG-045`, `BUG-046`, `BUG-057`.
- **Technical Observations:** `media.js` WebP re-encoding pipeline is strong; multi-table product save, order reopen points ledger, manual order stock symmetry, and >500-order truncation need hardening.

### Module K: Return Gifts (Deep Audit)
- **Features:** `/return-gifts.html`, 12 packs (`₹39–₹250`, MOQ 10), tier filter tabs, 3D gift box, Custom Builder (`ReturnGiftCustomBuilder.astro`), comparison table, 11 YT Shorts.
- **Tested / Blocked:** 5 matrix tests (`2 PASS`, `3 FAIL`, `0 BLOCKED`).
- **Bugs:** `BUG-028`, `BUG-029`, `BUG-041` (fake MRP on `/products.html`), `BUG-047` (12 PNGs `5.2–6.0 MB` + 7 non-ASCII names!), `BUG-048` (static `"Add 10 Sets"`), `BUG-055`.
- **Technical Observations:** Data comes from `return-gifts.json` (SSR) + 2 duplicate Supabase queries; tier filter works even offline (`12 → 2` under ₹50); lacks search/sort and hardcodes 12-slug `PACK_META`.

### Module L: CRM
- **Features:** `/admin/crm` — customers, CLV, 5 segments, enquiries, follow-ups, order contacts.
- **Tested / Blocked:** 3 matrix tests (`0 PASS`, `2 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-013` (High — `user_id` omitted & missing FK), `BUG-045` (truncation at 500/800/1000).
- **Recommendation:** Add `orders.user_id` FK and include it in `crm.js:218` to restore Google account unification.

### Module M: Analytics & Finance
- **Features:** `/admin/analytics` (`get_v2_bi_analytics`, funnel, AI attribution), `js/tracker.js`, `/admin/finance` (P&L, order costs, product profit, opex + private receipts).
- **Tested / Blocked:** 6 matrix tests (`1 PASS`, `4 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-014` (High — P&L revenue/cost mismatch), `BUG-024`, `BUG-037`, `BUG-044` (receipt MIME check), `BUG-045`, `BUG-046`.
- **Recommendation:** Align P&L accounting formula across all Finance tabs and add server-side protection against anon analytics spoofing.

### Module N: Notifications, Marketing, Procurement & Integrations
- **Features:** `order-notifications` (Resend + Telegram), `telegram-notify`, `daily-summary`, `/admin/marketing`, `/admin/procurement`, `/admin/settings`.
- **Tested / Blocked:** 5 matrix tests (`0 PASS`, `4 FAIL`, `1 BLOCKED`).
- **Bugs:** `BUG-006` (High), `BUG-015` (High), `BUG-023`, `BUG-025`, `BUG-045`, `BUG-046` (dead marketing search), `BUG-049` (FormSubmit PII), `BUG-059`.
- **Recommendation:** Secure `telegram-notify` against anon spam (`BUG-006`), guard `settings.js` loads (`BUG-015`), mask phones in Telegram (`BUG-025`), and add Resend timeout + atomic email lock (`BUG-023`).
