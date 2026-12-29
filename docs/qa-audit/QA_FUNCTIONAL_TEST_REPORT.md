# HoneyBee Learning Store — Functional Test Report

**Allowed Statuses:** `PASS` · `FAIL` · `PARTIAL` · `BLOCKED` · `NOT TESTED`
**Method Column:** `Runtime` (Playwright / live read-only API / CLI) · `Static` (source & SQL contract audit) · `Both`

---

## Automated Baseline (3 Tests)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-01 | CI / Unit | `npm test` (41 tests) | **PASS** | Runtime | N/A | 41/41 passed, 158.9 ms |
| TC-02 | Build | `npm run check` (`astro check`) | **PASS** | Runtime | N/A | 0 errors, 0 warnings, 13 hints |
| TC-03 | Build | `npm run build` | **PASS** | Runtime | N/A | 53 static pages + `dist/` mirrors |

## Homepage & Navigation (7 Tests)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-04 | Storefront | Homepage load & 0 JS errors | **PASS** | Runtime | Yes | HTTP 200, 0 `pageErrors` |
| TC-05 | Storefront | Hero carousel tab switching | **PASS** | Runtime | Yes | 4 slides, click switched `0 → 1` |
| TC-06 | Storefront | Featured theme cards load | **PASS** | Runtime | Yes | 20 theme cards hydrated |
| TC-07 | Storefront | Header/footer/collection navigation | **PASS** | Runtime | N/A | 0 `failedReqs` across 20 routes |
| TC-08 | Storefront | Product images HTTP availability | **PASS** | Runtime | Yes | `brokenAllImgsCount=0`; `HEAD 200` on Storage & YouTube thumbs |
| TC-09 | Reviews | Approved reviews display on Home/`/reviews` | **NOT TESTED** | Runtime | Yes | Live DB has `0` approved reviews |
| TC-10 | Responsive | Viewports 320, 375, 430, 768, 1024, 1440px | **PASS** | Runtime | N/A | 0 horizontal overflows across 42 checks |

## Product Catalogue & Legacy Pages (7 Tests)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-11 | Catalog | Unified catalog loads live Supabase products | **PASS** | Runtime | Yes | 72 active items loaded |
| TC-12 | Catalog | Product search (`"dino"`) | **PASS** | Runtime | Yes | Filtered `72 → 1` card |
| TC-13 | Catalog | Category showcases (themes/ocean/divine/return/charts) | **PASS** | Runtime | Yes | All 5 pages HTTP 200, 0 `pageErrors` |
| TC-14 | Return Gifts | Custom gift builder renders | **PASS** | Runtime | Yes | Renders cleanly (`fallbackPacksRaw` hint is false positive) |
| TC-15 | Divine Stories | Player CTA button price accuracy | **FAIL** | Static | No | Hardcoded `₹86` vs `Std ₹75 / Cust ₹90` (BUG-032) |
| TC-16 | Charts | Empty/error UI copy hygiene | **FAIL** | Static | No | Leaks `supabase/sql/add_charts_category.sql` (BUG-032) |
| TC-17 | Legacy | `/product.html` (`js/product.js`) | **PARTIAL** | Both | No | Loads local JSON without 404, but disconnected from Supabase, WhatsApp leftovers, XSS (BUG-037) |

## Product Customization & Child Photo Persistence (12 Tests)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-18 | Product | Theme age, edition, child name & price UI | **PASS** | Runtime | Yes | `Standard ₹299` → `Customized ₹399`, photo input visible |
| TC-19 | Divine Stories | Qty input clear preserves Books 2+ data | **FAIL** | Static | No | `input` listener truncates `divineChildren` (BUG-025) |
| TC-20 | Photo | JPG upload → home → cart → reload persistence | **PASS** | Runtime | IDB Yes | `child_dino.jpg` persisted in `hbl_cart_photos_v1` |
| TC-21 | Photo | Multi-product JPG + PNG isolation | **PASS** | Runtime | IDB Yes | Distinct keys for `dino` & `krishna` |
| TC-22 | Photo | WebP upload & cart persistence | **PASS** | Runtime | IDB Yes | `child_dino.webp` stored & attached |
| TC-23 | Photo | Quantity `+` preserves photo association | **PASS** | Runtime | IDB Yes | Both IDB records intact |
| TC-24 | Photo | Remove first item keeps second item's photo | **PASS** | Runtime | IDB Yes | Only `krishna` PNG remained |
| TC-25 | Photo | Remove all items cleans up IndexedDB | **PASS** | Runtime | IDB Yes | `records: []` |
| TC-26 | Photo | Invalid MIME (`.txt`) & >5 MB rejection | **PASS** | Both | IDB Yes | Blocked via `accept` & JS checks (BUG-036 minor `inp.value` note) |
| TC-27 | Photo | IndexedDB unavailable graceful warning | **PARTIAL** | Runtime | N/A | No warning on Add to Cart; cart prompts re-select (BUG-025) |
| TC-28 | Photo | IndexedDB write failure (`QuotaExceededError`) | **PARTIAL** | Runtime | N/A | No warning on Add to Cart; cart prompts re-select (BUG-025) |
| TC-29 | Photo | Guest checkout photo durable storage | **FAIL** | Both | No | FormSubmit-only, errors swallowed, IDB wiped (BUG-003) |

## Cart, Pricing, Checkout & Order Persistence (9 Tests)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-30 | Cart | Server-authoritative pricing (price tampering test) | **PASS** | Runtime | Intercepted | `unit_price: 1` UI ignored; RPC payload sent 0 price fields |
| TC-31 | Cart / Coupon | Coupon validation subtotal after combo | **FAIL** | Runtime | Intercepted | Sent `p_subtotal: 375` instead of `349` (BUG-006) |
| TC-32 | Pricing | Divine Stories optimal combo calculation | **FAIL** | Runtime | Live RPC | Greedy overcharges ₹7–₹12 at qty 15/16/18 (BUG-018) |
| TC-33 | Checkout | Ordering `charts` category products | **FAIL** | Both | Live catalog + SQL | 18 live charts rejected by `order_items_item_kind_check` (BUG-001) |
| TC-34 | Checkout | Product-level `products.stock_qty` deduction | **FAIL** | Static | SQL | `create_store_order` ignores `products.stock_qty` (BUG-005) |
| TC-35 | Coupon | `category_slug` / `product_id` scope enforcement | **FAIL** | Static | SQL | Ignored in `validate_coupon` & `create_store_order` (BUG-017) |
| TC-36 | Cart | Abandoned cart sync after consent + blur | **FAIL** | Static | No | Only fires on checkbox toggle & submit (BUG-031) |
| TC-37 | Orders | Live order write persistence & idempotency replay | **BLOCKED** | — | No | Single production DB; writes prohibited |
| TC-38 | Form | `+91` mobile paste normalization | **FAIL** | Static | No | `maxlength` truncates before cleaning (BUG-030) |

## Customer Auth, Profile, My Orders, Enquiry & Reviews (7 Tests)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-39 | Auth | Google OAuth & Customer A vs B isolation | **BLOCKED** | — | No | No QA Google accounts available |
| TC-40 | Auth | Post-login anchor redirect | **FAIL** | Static | No | Dead `index.html#book-builder` (BUG-032) |
| TC-41 | Profile | Mobile save server error handling | **FAIL** | Static | No | Silent `localStorage` fallback fakes success (BUG-010) |
| TC-42 | Profile | 30-day mobile edit cooldown (live round-trip) | **BLOCKED** | — | SQL only | RPC logic verified statically; live auth test blocked |
| TC-43 | My Orders | Admin account order scoping | **FAIL** | Static | No | Missing `.eq('customer_email', ...)` (BUG-011) |
| TC-44 | Enquiry | `submit_website_enquiry` RPC contract | **PASS** | Static | Contract | Clean validation, zero anon SELECT (write blocked) |
| TC-45 | Reviews | Public review insert RLS | **PARTIAL** | Static | SQL | Inserts pending; anon can set `is_featured=true` (BUG-026) |

## Admin Portal (18 Tests — Signed-Out Gate + Module Audits)

| ID | Module | Functionality | Result | Method | DB Verified | Evidence |
|---|---|---|---|---|---|---|
| TC-46 | Admin Core | 14/14 routes signed-out gate & no trackers | **PASS** | Runtime | N/A | Sign-in wall, 0 rows, `HBLTracker=false` |
| TC-47 | Dashboard | KPI status & revenue calculation | **FAIL** | Static | SQL | Misses 7-stage, includes `refunded` (BUG-013) |
| TC-48 | CRM | Orders, CLV, AOV & Contacts query | **FAIL** | Static | SQL | Selects nonexistent `orders.user_id` (BUG-002) |
| TC-49 | CRM | Email editing & cooldown behavior | **FAIL** | Static | SQL | 3 stacked bugs revert edits & re-lock mobile (BUG-007) |
| TC-50 | CRM | Follow-up `datetime-local` timezone handling | **FAIL** | Static | No | Shifts −5h30m IST per save (BUG-022) |
| TC-51 | CRM | Live CRM ↔ Profile round-trip | **BLOCKED** | — | No | Requires admin + QA customer sessions |
| TC-52 | Inventory | `charts` category & bulk variation pricing | **FAIL** | Static | SQL | `charts` missing; bulk skips `product_variations` (BUG-019, BUG-020) |
| TC-53 | Media | Orphan scan & safe deletion | **FAIL** | Static | SQL | `_thumb.webp` & `order_items` unchecked (BUG-023) |
| TC-54 | Orders | `bee_points_awarded` sync & cancel→reopen | **FAIL** | Static | SQL | Wallet disconnected; free pts/coupon on reopen (BUG-004, BUG-008) |
| TC-55 | Orders | `email_status_update` notification retry | **FAIL** | Static | Edge Fn | Silently skipped, returns HTTP 200 (BUG-021) |
| TC-56 | Production | Queue & stage history | **PARTIAL** | Static | SQL | Contracts match; `ASC limit 500` drops newest (BUG-034) |
| TC-57 | Procurement | Materials, movements & stock math | **PARTIAL** | Static | SQL | No delete/archive UI; `'adjustment'` clamp bug (BUG-034) |
| TC-58 | Marketing | Coupons, combos, referrals & automation | **PARTIAL** | Static | SQL | Non-divine combos ignored; referrals & automation unused (BUG-019) |
| TC-59 | Loyalty | Manual `'refund'` transaction sign | **FAIL** | Static | SQL | Negates `'refund'` (`-abs`) vs positive in orders (BUG-016) |
| TC-60 | Finance | P&L `combo_discount` & `refunded` totals | **FAIL** | Static | No | Omits `combo_discount`; double-counts `refunded` (BUG-012) |
| TC-61 | Analytics | BI `'product_view'` & `p_source` filter | **FAIL** | Static | SQL | Drops `'product_view'`, ignores `p_source` (BUG-014) |
| TC-62 | Content | Banners & homepage section card limits | **PARTIAL** | Static | No | CRUD wired; `metadata.limit` ignored on storefront |
| TC-63 | Settings | Telegram routing preservation | **FAIL** | Static | SQL | Saving wipes 5 routing keys (BUG-024) |

---

## Totals Check
- **PASS:** 24 · **FAIL:** 26 · **PARTIAL:** 8 · **BLOCKED:** 4 · **NOT TESTED:** 1 · **Total:** **63**
