# 03 — Test Execution Matrix (QA-Audit V2)

**Repository:** `bpsurya96/honeybee-learning-store` (`4002827`)  
**Statuses:** `PASS` · `FAIL` · `BLOCKED` · `NOT TESTED` · `NOT APPLICABLE`  
*(Strict honesty rule: No untested functionality is marked `PASS`. Flows requiring live Google OAuth credentials, live Supabase mutations, real payments, or real emails/Telegram messages are marked `BLOCKED`.)*

| Test ID | Module | Test scenario | Expected result | Actual result | Status | Bug ID |
|---|---|---|---|---|---|---|
| TC-A-01 | A. Home & Nav | Homepage loads at 1440px & 375px with zero JS exceptions | Loads cleanly, no JS exceptions | Loaded (`dcl: 181ms`, 0 JS exceptions, 0 local 404s) | PASS | — |
| TC-A-02 | A. Home & Nav | Header brand wordmark fits cleanly at `320px` | Full legible wordmark | Truncates to `"HoneyBee Le..."` (`120 > 116px`) | FAIL | BUG-050 |
| TC-A-03 | A. Home & Nav | Mobile slide-in drawer opens and fits inside `375px` | Drawer opens with zero internal overflow | Opens cleanly (`scrollW: 330 === clientW: 330`) | PASS | — |
| TC-A-04 | A. Home & Nav | Homepage shelves handle offline/failed Supabase gracefully | Clear error/retry state, no stuck loaders | Shelves stay on `"Loading themes..."` / `"Loading Divine Stories..."` | FAIL | BUG-034, BUG-048 |
| TC-A-05 | A. Home & Nav | Invalid URL serves custom branded 404 page | Branded 404 with nav back to store | Raw server `"Error response"` 404 (no `404.astro`) | FAIL | BUG-042 |
| TC-A-06 | A. Home & Nav | `/favicon.ico` resolves cleanly | HTTP 200 icon | HTTP 404 on `/favicon.ico` | FAIL | BUG-053 |
| TC-A-07 | A. Home & Nav | `PUBLIC_BASE_PATH` subpath links/scripts resolve | All assets/links prefixed with `base` | 15 Astro pages, 17 `<script>` tags, `BaseLayout:67` omit `withBase()` | FAIL | BUG-040 |
| TC-A-08 | A. Home & Nav | Desktop Collections dropdown & navigation links | All internal links valid (0 broken internal `href`s) | 0 broken internal `href`s in static scan | PASS | — |
| TC-A-09 | A. Home & Nav | Clean URLs work in Vite dev middleware (`npm run dev`) | All storefront clean URLs resolve | 11 storefront clean routes omitted from `astro.config.mjs` | FAIL | BUG-060 |
| TC-A-10 | A. Home & Nav | `public/divine_stories.html` redirect & canonical domain | Canonical uses `honeybeelearning.co.in` | Canonical uses wrong domain `honeybeelearning.co` | FAIL | BUG-042 |
| TC-A-11 | A. Home & Nav | `sitemap.xml` covers all public routes with clean URLs | Complete clean-URL sitemap | Only 9 `.html` URLs; missing `/theme-books`, `/charts`, `/enquiry`, `[slug]` | FAIL | BUG-053 |
| TC-B-01 | B. Auth | Open-redirect protection in `sanitizeReturnPath()` | Rejects `//`, `https://`, `\`, schemes, `/login` | Properly rejects all unsafe redirects (`js/auth.js:90-100`) | PASS | — |
| TC-B-02 | B. Auth | `signOut()` clears customer PII from browser storage | No saved mobile/address/last order left | Leaves `hbl_saved_mobile`, `hbl_saved_address`, `hbl_last_order` | FAIL | BUG-036 |
| TC-B-03 | B. Auth | `getSiteBase()` handles slugs containing `/admin` | Returns site root accurately | Slices at first `/admin` (`idx > 0`) breaking URLs | FAIL | BUG-036 |
| TC-B-04 | B. Auth | Email verification enforced on auth/admin/RLS checks | `email_verified = true` checked everywhere | Missing in SQL helpers, RLS, RPCs & all Edge Functions | FAIL | BUG-005 |
| TC-B-05 | B. Auth | `/login.html` single semantic `<h1>` | Exactly 1 `<h1>` | 2 `<h1>` elements (`Welcome to HoneyBee` + `Signed In`) | FAIL | BUG-053 |
| TC-B-06 | B. Auth | Live Google OAuth login, session refresh & expiry | Successful OAuth sign-in & session persistence | No test Google OAuth credentials in audit env | BLOCKED | — |
| TC-B-07 | B. Auth | Traditional email/password registration & password reset | Registration & reset flows | Not implemented — Google OAuth only | NOT APPLICABLE | — |
| TC-C-01 | C. Profile | Mobile 30-day cooldown & server validation (static) | Enforced via `FOR UPDATE` RPC | Verified in `20261229000013:72` & `20261229000015:50,102` | PASS | — |
| TC-C-02 | C. Profile | Profile view/update live DB persistence | Changes persist across logout/login | Requires live authenticated Google session | BLOCKED | — |
| TC-C-03 | C. Profile | Bee Points balance display & savings rate | Authenticated `get_my_bee_points()` | Requires live authenticated session (rate `0.45` hardcoded x3) | BLOCKED | BUG-060 |
| TC-D-01 | D. Catalogue | All 7 `data/*.json` files parse validly | Zero JSON syntax errors | 7/7 valid JSON | PASS | — |
| TC-D-02 | D. Catalogue | All local product image paths match disk (case-sensitive) | 0 missing local files | `images/products/205/6.png` missing (disk has `6.jpeg`) | FAIL | BUG-018 |
| TC-D-03 | D. Catalogue | `/products.html` filters/search/sort work when Supabase fails | Graceful filtering over SSR cards | Early return at line 184 skips all event bindings (dead!) | FAIL | BUG-010 |
| TC-D-04 | D. Catalogue | `/products.html` MRPs, CSS hover & slug uniqueness | Real MRPs, valid CSS, unique slugs | Synthetic `price+20` MRP, invalid `:global(...)`, colliding slugs | FAIL | BUG-041 |
| TC-D-05 | D. Catalogue | `/charts.html` renders fallback when Supabase fails | Shows static fallback charts | Zero SSR fallback; stuck `"Loading reusable charts…"` | FAIL | BUG-048 |
| TC-D-06 | D. Catalogue | `/product.html?id=1` order & related links work | Valid slug links & working checkout | Numeric `slug=11,5,12,3` 404s; pops `/#themes`; dead WA vars | FAIL | BUG-011 |
| TC-D-07 | D. Catalogue | `/products/[slug]` queries existing tables only | Zero queries to dropped tables | Queries dropped `legacy_catalog_items` & `product_variants` | FAIL | BUG-012 |
| TC-D-08 | D. Catalogue | `/products/[slug]` valid `og:image` & `hulk` cover | Single valid HTTPS URL, all covers | Double-prefixes HTTPS URL; omits `hulk` | FAIL | BUG-039 |
| TC-D-09 | D. Catalogue | `/products/detail.html?slug=does-not-exist` handling | Shows clear "Product not found" offline | Stuck on `"Loading product details…"` (missing `try/catch`) | FAIL | BUG-048, BUG-056 |
| TC-D-10 | D. Catalogue | `discount_price` rule consistent client vs server | Identical `d < base` check | Server uses `coalesce(d, base)` without `< base` check | FAIL | BUG-031 |
| TC-D-11 | D. Catalogue | Live Supabase catalog hydration (`products`, `categories`) | Loads live DB products | External DB reads blocked to keep audit offline/safe | BLOCKED | — |
| TC-E-01 | E. Customization | Customized Divine Story qty capped at server limit (30) | Blocks >30 before checkout | Allows `max="50"`; cart accepts 33 lines (fails checkout!) | FAIL | BUG-009 |
| TC-E-02 | E. Customization | Divine Story Customized price & stock enforced server-side | ₹90 variation + stock decrement | Omitting `variation_id` charges ₹75 & skips stock | FAIL | BUG-003 |
| TC-E-03 | E. Customization | Divine Story fallback price & editing multi-digit qty | Accurate DB price; preserves child rows | Hardcoded `+₹15` fallback; typing `12` wipes rows 2–5 | FAIL | BUG-033 |
| TC-E-04 | E. Customization | Theme book auto-switches away from out-of-stock `standard` | Selects in-stock `customized` | Stays on disabled `"Unavailable"` standard option | FAIL | BUG-033 |
| TC-E-05 | E. Customization | Invalid photo re-upload clears previous preview/file | Clears old photo & hides preview | Keeps previous `state.photoFile` & preview visible | FAIL | BUG-056 |
| TC-E-06 | E. Customization | Live thumbnail selection updates live cover overlay | Updates `#pdLiveCoverImg` | Updates `#pdMainImg` only | FAIL | BUG-056 |
| TC-E-07 | E. Customization | Live child photo upload to private `child-photos` bucket | Uploads to `<uid>/*` | Requires live authenticated session & write permission | BLOCKED | — |
| TC-F-01 | F. Cart | Cart persists across page reload (`localStorage`) | Items & count survive reload | Reload preserved 33 items / 52 total qty | PASS | — |
| TC-F-02 | F. Cart | Distinct `tag_option` Return Gifts stay separate rows | 2 rows with distinct tag labels | Merged into 1 row (qty 20), 2nd tag lost, label hidden | FAIL | BUG-028 |
| TC-F-03 | F. Cart | Cart honors DB `min_order_qty` & plural `return_gifts` | Respects DB MOQ for all items | Hardcodes `10`/`1`; `changeQty` misses `'return_gifts'` | FAIL | BUG-029 |
| TC-F-04 | F. Cart | Category-scoped coupon client matching for singular kinds | Normalizes singular/plural | Rejects `'divine_story'`, `'ocean_kit'`, `'return_gift'` | FAIL | BUG-030 |
| TC-F-05 | F. Cart | Coupon race guard, live price refresh & auth-change sync | Latest response wins; live prices | No sequence ID; stale `localStorage` prices; no `onAuthChange` | FAIL | BUG-035 |
| TC-F-06 | F. Cart | Homepage quick-add preserves `sub_type` for combo calc | Accurate combo discount preview | Omits `sub_type` → false preview for new specials | FAIL | BUG-034 |
| TC-F-07 | F. Cart | Cart coupon hints reflect active DB coupons | Dynamic or generic hints | Hardcodes `"WELCOME10"` / `"BEE50"` | FAIL | BUG-055 |
| TC-F-08 | F. Cart | Delivery fee & tax calculation inside Cart | Transparent or explicit post-confirm | Explicitly post-confirmation (no fee calc in cart) | NOT APPLICABLE | — |
| TC-G-01 | G. Checkout | `compute_bundle_discount()` accuracy for qty > 500 | Correct bulk combo discount | 1,000 std books get ₹41,050 off (54.7% off!); 2,000 get ₹116,050 | FAIL | BUG-001 |
| TC-G-02 | G. Checkout | Scoped coupon applies only to qualifying items | Discounts only matching items | Discounts entire cart subtotal if 1 item matches | FAIL | BUG-004 |
| TC-G-03 | G. Checkout | `cleanMobile()` preserves `0...` and `0091...` numbers | Returns exact 10-digit mobile | `09876543210` → `0987654321` (last digit dropped!) | FAIL | BUG-007 |
| TC-G-04 | G. Checkout | `redeem_points` / `child_age` reject negative/decimal | Validation error on `-100` / `10.5` | `regexp_replace` strips `-` → redeems `+100` pts | FAIL | BUG-019 |
| TC-G-05 | G. Checkout | `create_store_order` idempotency, oracle & rate limit | Bound to caller; generic errors | Returns PII on key match; oracle warnings; no rate limit | FAIL | BUG-022 |
| TC-G-06 | G. Checkout | FormSubmit email payload completeness | Includes address, combos & custom fields | Drops `billing_address`, combos & all `customization_details` | FAIL | BUG-008 |
| TC-G-07 | G. Checkout | Guest photo failure recovery & duplicate retry warning | Download/retry UI; no false alert | Stranded in IDB; duplicate retry raises false alert | FAIL | BUG-032 |
| TC-G-08 | G. Checkout | `/order-confirmation.html` empty direct visit | Friendly "No order found" state | Displays `"🎉 Order Received! ... email queued"` | FAIL | BUG-048 |
| TC-G-09 | G. Checkout | Live end-to-end order submission to Supabase | Order saved atomically | Deliberately blocked (no real orders allowed) | BLOCKED | — |
| TC-G-10 | G. Checkout | Online payment gateway charge/webhook | Payment capture | Not implemented (manual UPI/GPay/Bank after confirm) | NOT APPLICABLE | — |
| TC-H-01 | H. My Orders | Customer order isolation (`my-orders.astro` & RLS) | Customer sees only own orders | Email-scoped RLS + client filter even for admins | PASS | — |
| TC-H-02 | H. My Orders | Internal admin columns hidden from customer RLS | Staff notes not exposed | Exposes `admin_notes`, `production_notes`, `idempotency_key`, UTMs | FAIL | BUG-020 |
| TC-H-03 | H. My Orders | Live order listing, tracking & signed photo display | Orders render with signed photo URL | Requires live authenticated session | BLOCKED | — |
| TC-I-01 | I. Admin Auth | Unauthenticated `/admin` hides app shell behind gate | Google OAuth gate only, no PII | Verified live at `320px` & `1440px` (`ui_admin_*.png`) | PASS | — |
| TC-I-02 | I. Admin Auth | Server-side `is_hbl_admin()` gate in `core.js` | Blocks non-admin data fetch | Calls `is_hbl_admin()` before loading any module data | PASS | — |
| TC-I-03 | I. Admin Auth | Network error vs Access Denied & session-expiry lock | Retry UI on error; locks on signout | Shows `"Access Denied"` on error; no `onAuthChange` | FAIL | BUG-046 |
| TC-I-04 | I. Admin Auth | Confirm modal renders above open slide-over drawer | Modal clickable over drawer | `z-index: 60 < 65` hides modal (5 workflows blocked!) | FAIL | BUG-002 |
| TC-I-05 | I. Admin Auth | Admin search bar usable on mobile/tablet (`<= 860px`) | Accessible search input | `display: none` across 9 modules at `375px` | FAIL | BUG-017 |
| TC-I-06 | I. Admin Auth | Admin dashboard live stats & authenticated navigation | Real metrics render | Requires live admin Google OAuth session | BLOCKED | — |
| TC-J-01 | J. Inventory | Multi-table product save atomicity & delete checks | Transactional save; errors surfaced | Non-atomic; ignores `.delete()` errors | FAIL | BUG-016 |
| TC-J-02 | J. Inventory | Stock input validation, falsy-`0`, CSV BOM & preview URL | Handles `0`/blank/BOM; dynamic URL | Sends `null`, falsy `0` overwritten, BOM bug, static preview | FAIL | BUG-046, BUG-057 |
| TC-J-03 | J. Inventory | Product image upload security (`media.js`) | MIME allowlist + WebP re-encode | Properly validates MIME, 20MB cap, `<canvas>` WebP | PASS | — |
| TC-J-04 | J. Inventory | Live product create/edit/archive/upload in Supabase | DB & Storage persist | Deliberately blocked (no prod mutations allowed) | BLOCKED | — |
| TC-J-05 | J. Orders/Prod | `admin_update_order` points & coupon reopen integrity | Exact ledger & expiry check | Reopen skips re-credit & expiry; double-drain possible | FAIL | BUG-021 |
| TC-J-06 | J. Orders/Prod | `admin_create_manual_order` stock symmetry | Tracks `stock_deducted` & variation | Never deducts stock; reopen deducts asymmetrically | FAIL | BUG-026 |
| TC-J-07 | J. Orders/Prod | Bulk selection cleared on tab change & notifications | Scoped selection; notifies user | Hidden off-tab orders mutated; no notification | FAIL | BUG-046 |
| TC-J-08 | J. Orders/Prod | Production queue >500 orders keeps oldest active | Oldest active stay visible | Queries newest 500 DESC then sorts ASC (drops oldest!) | FAIL | BUG-046 |
| TC-K-01 | K. Return Gifts | 12 Return Gift packs render & tier filter works offline | Under ₹50 shows 2 packs | Verified live (`cardsBefore: 12 → cardsAfter: 2`) | PASS | — |
| TC-K-02 | K. Return Gifts | Static SSR `"Add 10 Sets"` button adds to cart | Adds 10 sets to cart | Links to PDP until JS hydrates | FAIL | BUG-048 |
| TC-K-03 | K. Return Gifts | Search box, sort, dynamic `PACK_META`, single fetch | Search/sort; DB-driven; 1 query | No search/sort; 12 hardcoded slugs; 2 identical queries | FAIL | BUG-055 |
| TC-K-04 | K. Return Gifts | Return Gift image sizes & ASCII filenames | Optimized WebP, ASCII filenames | 12 PNGs `5.2–6.0 MB` each; 7 contain `–`/`₹` | FAIL | BUG-047 |
| TC-K-05 | K. Return Gifts | 3D box & hero responsive layout at `375px` | Clean hero with no overflow | Verified visually (`ui_return-gifts_375.png`) | PASS | — |
| TC-L-01 | L. CRM | Google account unification across different delivery emails | Merges orders by `user_id` | `orders` lacks FK & `crm.js:218` omits `user_id` | FAIL | BUG-013 |
| TC-L-02 | L. CRM | CRM live customer list / pagination >500–1000 rows | Full accurate list / pagination | Hard caps (500/800/1000) with silent truncation | FAIL | BUG-045 |
| TC-L-03 | L. CRM | Live enquiry submission & follow-up creation | Persists in DB | Deliberately blocked (no prod mutations allowed) | BLOCKED | — |
| TC-M-01 | M. Analytics | `get_v2_bi_analytics` admin guard (static) | Rejects non-admin callers | Guarded by `is_hbl_admin()` (`20261229000008:16`) | PASS | — |
| TC-M-02 | M. Analytics | `tracker.js` opt-out disables GA4 & exact category event | Sets `ga-disable-*`; no bogus PDP view | Wrong var (`global.GA4_MEASUREMENT_ID`); fires on PDPs | FAIL | BUG-037 |
| TC-M-03 | M. Analytics | Anon cannot spoof `order_created`/`product_view`/session | Server rejects anon spoof | Anon RPC allows spoofing & session hijack | FAIL | BUG-024 |
| TC-M-04 | M. Analytics | Live BI dashboard chart values match DB records | Exact reconciliation | Requires live admin session | BLOCKED | — |
| TC-M-05 | M. Finance | P&L reconciles shipping/packing revenue & costs | Net Sales & Contribution match | Excludes shipping/packing revenue, subtracts costs | FAIL | BUG-014 |
| TC-M-06 | M. Finance | Finance CSV refund filter & receipt MIME check | Matches P&L; allowlists MIME | Omits `payment_status='refunded'`; no JS MIME check | FAIL | BUG-044, BUG-046 |
| TC-N-01 | N. Integrations | `telegram-notify` blocks unauth account-event spam | Rejects anon `registration` / `profile_updated` | Anon can spam `crm`, `orders`, `system` channels | FAIL | BUG-006 |
| TC-N-02 | N. Integrations | Resend timeout, atomic email lock, retry & disabled flag | Bounded timeout, 1 email, honors disable | Deadlock `'sending'`, dup emails, `?? "orders"` bug | FAIL | BUG-023 |
| TC-N-03 | N. Integrations | Customer phone masked in Telegram notifications | Uses `maskPhone()` | Raw phone sent (`maskPhone()` unused) | FAIL | BUG-025 |
| TC-N-04 | N. Integrations | Settings error guard prevents wiping `notification_config` | Blocks save when load fails | Ignores `sRes.error`; overwrites full JSON with `{}` | FAIL | BUG-015 |
| TC-N-05 | N. Integrations | Live Resend email / Telegram / daily-summary delivery | Delivered to test inbox/chat | Deliberately blocked (no real alerts allowed) | BLOCKED | — |
| TC-R-01 | Responsive | Zero horizontal overflow across 18 routes × 6 viewports | `scrollW <= innerW` on all 108 | `0 / 108` horizontal overflows detected | PASS | — |
| TC-R-02 | Responsive | Admin `320px` layout & sticky table headers | Clean fit & working sticky headers | `minmax(300px)`, popover clip, button wrap, inert sticky | FAIL | BUG-051 |
| TC-R-03 | Responsive | `ocean-kits` hero badges & fixed header clearance | No badge/header overlap | Badges clip `"O"` in `"OCEAN"`; header `64-66 > 58px` | FAIL | BUG-052 |
| TC-S-01 | Security | Git-tracked secrets / `service_role` key scan | 0 secrets committed | Only `.env.example` tracked; 0 keys found | PASS | — |
| TC-S-02 | Security | RLS enabled on all 38 active tables, no `USING (true)` | 38/38 RLS ON | 38/38 active tables have RLS enabled | PASS | — |
| TC-S-03 | Security | All `SECURITY DEFINER` RPCs pin `SET search_path` | 100% pinned | Verified by `npm test` #86 + migration audit | PASS | — |
| TC-S-04 | Security | Zero unescaped `innerHTML` XSS sinks | All user/JSON fields escaped | Legacy `js/product.js` injects unescaped fields | FAIL | BUG-038 |
| TC-S-05 | Security | External CDN script integrity (SRI) | Pinned version + `integrity=` | Unpinned `@supabase/supabase-js@2` without SRI | FAIL | BUG-060 |
| TC-P-01 | Performance | Media payload optimization & WebP adoption | WebP + resized assets | 305.70 MB, 0 WebP, 97 files >1 MB, 13 >5 MB | FAIL | BUG-047 |
| TC-P-02 | Performance | `/product.html?id=dino` CLS `< 0.10` | Good CLS (`<= 0.10`) | Measured **CLS = `0.396`** (Poor) | FAIL | BUG-047 |
| TC-P-03 | Performance | Zero unused CSS shipped to `dist/` | No dead stylesheets | 73.2 KB dead CSS (3 files) + 472 `!important` | FAIL | BUG-052 |
| TC-Q-01 | Automated | `npm test` (`node --test tests/*.test.mjs`) | 0 failures | **90 / 90 PASS** (`189 ms`, static/unit only) | PASS | — |
| TC-Q-02 | Automated | `npm run check` (`astro check`) | 0 errors | **0 errors, 0 warnings, 14 hints** | PASS | — |
| TC-Q-03 | Automated | `node --check js/*.js js/admin/*.js` | 0 syntax errors | **36 / 36 PASS** | PASS | — |
| TC-Q-04 | Automated | Automated DB / E2E integration tests | Real DB & browser coverage | None exist in repository | NOT TESTED | — |
