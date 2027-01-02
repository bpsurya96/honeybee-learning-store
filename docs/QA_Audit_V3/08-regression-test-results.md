# 08 — Regression Test Results (QA_Audit_V3)

All browser tests ran against the built `dist/` output served locally on `127.0.0.1` via headless Chromium `1260` with Supabase, GA4, Meta Pixel, Fonts, and jsDelivr blocked (zero live DB/analytics side effects).

## 1. Module-by-Module Regression Summary

| Module | Coverage Method | Result | Notes |
|---|---|---|---|
| Homepage & Navigation | Chromium `320–1440px`, visual PNG, focus trap | **PASS** *(after V3 fixes)* | `0` overflows; `"HoneyBee Learning"` fits cleanly @ `320px`/`375px`/`430px` (`BUG-050`); drawer traps Tab & restores focus (`BUG-054`); `h1Count=1`. Note: if `cdn.jsdelivr.net` itself is blocked, `home-themes.js:257` exits early leaving `"Loading themes..."`. |
| Authentication | Static + source audit (`auth.js`, `login.astro`, Edge) | **PASS** *(live OAuth N/A)* | `is_auth_email_verified()` checks `email_confirmed_at`; `signOut()` clears PII storage (`BUG-036`); `login.html` has `h1Count=1`. |
| Customer Profile & Bee Points | Static + RPC migration (`get_my_orders`, `get_my_profile`) | **PASS** *(live auth NOT VERIFIED)* | Verified `email_verified` guards, Bee Points strict integer validation (`BUG-019`). |
| Product Catalogue | Chromium offline sweep + static disk asset check | **PASS w/ note** | `BUG-010` verified live: `60` SSR cards → search `'dino'` (`1`) → `categoryFilter` (`25`). `208/209` local refs exist after removing dead `112/4.png` (`BUG-V3-007`). Note: `products/[slug].astro:18-19` still fetches dropped tables (`BUG-012`). |
| Product Customization | Static + unit tests (`product-dynamic.js`, `product.js`) | **PASS w/ note** | Customized Divine cap `30` (`BUG-009`), `+₹15` fallback removed (`BUG-033`), invalid photo clears preview (`BUG-056`). Note: `/product.html?id=dino` CLS remains `0.3961` (`BUG-047`). |
| Age-Group Selection | Static + SQL (`20270101000002`, `product-dynamic.js`) | **PASS** | `child_age` validated strictly (`1..14` integer); age-group variation lookup enforced. |
| Cart | Unit tests + SDK check (`cart.js`) | **PASS** *(after V3 fixes)* | `S-01` (`upsert_abandoned_cart`) fixed; `BUG-035` cross-tab sign-out `ReferenceError` fixed; `cleanMobile()`, `couponScopeSubtotal()`, `makeCartKey()` tags, Enter redeem verified. Live price refresh remains open (`BUG-035`). |
| Checkout & Order Creation | SQL audit (`20270101000001`–`000002`) | **PASS** *(live write NOT VERIFIED)* | Exact DP bundle pricing (`BUG-001`), variation bypass closed (`BUG-003`), scoped coupons (`BUG-004`), backend price authority verified, non-oracle warnings (`BUG-022`). Rate limit open. |
| Orders (`/my-orders`) | SQL + source audit (`get_my_orders`) | **PASS** *(live auth NOT VERIFIED)* | Direct customer SELECT policy replaced by whitelisted `get_my_orders()` RPC (`BUG-020`). |
| Admin Dashboard | Chromium gate `320–1440px` + CSS rule audit | **PASS w/ minor note** | `modalZ: 80 > drawerZ: 65` (`BUG-002`); mobile search visible `<=860px` (`BUG-017`); `"Continue with Google"` wraps to 2 lines at `320px` (`BUG-051`). |
| Inventory | Source + unit tests (`inventory.js`, `20270101000008`) | **PASS** | `d.isNew`/`d.id` early update, delete error checks (`BUG-016`), UTF-8 BOM strip & product stock KPI (`BUG-057`), `coDeductStock` (`BUG-026`). |
| Return Gifts | Chromium `320–1440px`, visual PNG, sticky test | **PASS** | `0` overflows, `padding-top: 66px`, `__hblReturnGiftsPromise` dedupe (`BUG-055`), opaque sticky column bg `rgb(255,255,255)` (`S-03`). |
| CRM | Source audit (`crm.js`, `20270101000004`) | **PASS** | `orders.user_id` FK + backfill trigger + `uid:` unification (`BUG-013`). |
| Analytics & Finance | Source audit (`finance.js`, `tracker.js`, `20270101000007`) | **PASS w/ note** | P&L includes shipping+packing revenue (`BUG-014`); server-side analytics trigger (`BUG-024`); `ga-disable-*` opt-out (`BUG-037`). `S-02` `notifyTelegram()` opt-out open. |
| Notification Integrations | Source audit (4 Edge Functions, `_shared/telegram.ts`) | **PASS w/ note** | `email_confirmed_at` (`BUG-005`), `AUTH_REQUIRED_EVENTS` (`BUG-006`), atomic lock/timeout (`BUG-023`), `maskPhone()` (`BUG-025`), CORS allowlist (`BUG-059`). `review-notify` lacks rate limit (`BUG-V3-006`). |
| Image Uploads & Optimization | Disk audit + `data/` ref scan | **PASS w/ note** | `images/` = `35 MB`, `reviews/` = `13 MB`, `dist/` = `53 MB`, `0` non-ASCII names, dead `112/4.png` removed. `11` small referenced PNGs unconverted (`5–101 KB`). |
| Database Interactions & Permissions | Static migration audit (`20270101000001`–`000011`) | **PASS** *(live DB NOT VERIFIED)* | 11 FK indexes, `ESCAPE '\'`, min-1-active-owner guard (`BUG-058`), catalog seed baseline (`BUG-027`). |

## 2. Automated Suite Execution (`After V3 Fixes`)

- **`npm test`:** `111 / 111 PASS` · `0 fail` · `194 ms` · Exit code `0` (`tests/qa-v3-fixes.test.mjs` adds 8 targeted tests).
- **`npx astro check`:** `110 files` · `0 errors` · `0 warnings` · `30 hints` · Exit code `0`.
- **`npm run build`:** `54 page(s) built in 1.70s` + static assets copied · Exit code `0`.
- **`node --check js/*.js js/admin/*.js`:** `36 / 36 OK` · `0 FAIL`.
- **HTTP Checks:** `/favicon.ico` → `200`, `/nonexistent-qa-v3-check` → `404` (`404.html`).

Evidence files: [browser-sweep-v3.json](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/performance/browser-sweep-v3.json), [npm-test-after.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ci/npm-test-after.txt), [astro-check-after.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ci/astro-check-after.txt), [build-after.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA_Audit_V3/evidence/ci/build-after.txt).
