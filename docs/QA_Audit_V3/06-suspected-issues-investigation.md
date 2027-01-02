# 06 — Suspected Issues Investigation (`S-01`, `S-02`, `S-03`)

All three suspected items from `docs/QA-Audit_V2/02-complete-bug-report.md` were directly reproduced and tested. **All three are confirmed genuine bugs (zero false positives).**

## `S-01` — `client.rpc('upsert_abandoned_cart').catch()` on Supabase `PromiseLike`

- **Location:** `js/cart.js:334-343`
- **Verdict:** **GENUINE BUG (`BUG-V3-002`, High) — FIXED IN V3**
- **Direct Reproduction Evidence:**
  Loaded the live CDN bundle referenced by `BaseLayout.astro:116` (`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2` → `v2.121.0`) in Node `v20.20.2` and instantiated a client:
  ```
  S-01 typeof rpc().then: function
  S-01 typeof rpc().catch: undefined
  ```
  Because `js/cart.js:343` chained `.catch(function () { })` directly onto the `PostgrestFilterBuilder` inside a `try { ... } catch (_) { }` block, **every single abandoned-cart sync threw `TypeError: client.rpc(...).catch is not a function` and was silently swallowed.**
- **Repo-wide check:** `grep` confirmed no other `.rpc()`/`.from()` call chained `.catch()` directly.
- **Fix Applied:** Replaced `.catch(function () { })` with PromiseLike-safe `.then(function () { }, function () { })` in `js/cart.js:343`. Protected by unit test in `tests/qa-v3-fixes.test.mjs`.

---

## `S-02` — `js/tracker.js` `notifyTelegram()` Ignores `isOptedOut()`

- **Location:** `js/tracker.js:390-412`
- **Verdict:** **GENUINE BUG (`BUG-V3-005`, Low) — OPEN (Needs Privacy Policy Approval)**
- **Source Evidence:**
  - `track()` and `flushQueue()` (`js/tracker.js:428`) check `if (isOptedOut() || isAdminOrExcludedPage()) return;`.
  - `notifyTelegram()` (lines `390-412`) checks only `if (!eventType || !SUPABASE_URL || !SUPABASE_ANON_KEY) return;` and immediately sends `POST /functions/v1/telegram-notify`.
  - Callers include `login`, `logout`, `registration`, `profile_updated`, `checkout_started`, `order_failed`, `auth_error`, and `client_error`.
- **Recommendation (Awaiting Approval):** Confirm whether `isOptedOut()` should suppress **all** Telegram events or only non-security/behavioral events (`checkout_started`, `login`, `logout`, `profile_updated`) while keeping critical operational alerts (`order_failed`, `client_error`) active.

---

## `S-03` — `overflow-x: hidden` on `html` & `body` Breaks `position: sticky`

- **Locations:** `css/style.css:40,53`, `css/modern-responsive-fixes.css:9` (and transparent `.rg-table td:first-child` at `css/style.css:3869`)
- **Verdict:** **GENUINE BUG (`BUG-V3-004`, Medium) — FIXED IN V3**
- **Direct Reproduction Evidence (Headless Chromium `1260`, `behavior: 'instant'` scroll):**

| Route & Selector | `overflow-x` (Before) | `beforeTop` | `scrollY` | `afterTop` (Before) | `stuck` (Before) | `afterTop` (After `clip`) | `stuck` (After) |
|---|---|---|---|---|---|---|---|
| `/products.html .filter-hub` | `hidden` | `204px` | `600px` | `-396px` | `false` | **`66px`** (`top: 66px`) | **`true`** |
| `/reviews.html .rv-toolbar` | `hidden` | `491px` | `800px` | `-309px` | `false` | **`64px`** (`top: 64px`) | **`true`** |
| `/return-gifts.html .rgb-result-card` | `hidden` | `777px` | `2200px` | `-1423px` | `false` | `-1150px` *(scrolled past 876px parent)* | container ended |
| `/return-gifts.html .rg-table td:first-child` @ `375px` | `bg: rgba(0,0,0,0)` | `left: 21` | `scrollLeft: 200` | `left: 21` (transparent!) | visual bleed | **`bg: rgb(255,255,255)`** | **opaque** |

- **Fix Applied:** Added `overflow-x: clip;` after `overflow-x: hidden;` (progressive fallback for older browsers) on `html` & `body` in `css/style.css:40,53` and `css/modern-responsive-fixes.css:9`, and set explicit opaque `#fff` / `#f9f9f9` / `#fffbf0` backgrounds on `.rg-table td:first-child` in `css/style.css:3869-3871`.
