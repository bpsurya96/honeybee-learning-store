# 05 — Excluded V2 Bugs Investigation (`BUG-022` & `BUG-035`)

## 1. `BUG-022` — Rate Limiting & Abuse Protection

**V3 Status:** `PARTIALLY FIXED` *(Idempotency PII & coupon oracle fixed; rate limiting NOT implemented)*

### Already Fixed & Independently Verified
- **`create_store_order` idempotency PII guard** (`20270101000002_fix_create_store_order_tier1.sql:131-147`): Replays return order PII only when caller matches `service_role`, verified `auth.jwt()->>'email'`, or matching `email + phone`. Otherwise returns minimal `{ duplicate: true, order_number, message }`.
- **Non-oracle coupon warnings** (`20270101000002:443-446`): First-order and per-customer limit failures return generic `'Coupon ... is not eligible for this order.'` instead of leaking order history.

### Confirmed Missing Rate Limiting Across Surfaces

| Surface | Current Rate Limit | Risk |
|---|---|---|
| Supabase Auth (`config.jsonc:229`) | Platform `[auth.rate_limit]` only | Low (managed by Supabase Auth) |
| `create_store_order` RPC (anon/auth) | **None** | Order spam, temporary stock exhaustion, coupon trial |
| `validate_coupon` RPC (anon/auth) | **None** | Unlimited coupon code enumeration |
| `submit_enquiry` RPC / `/enquiry.html` | **None** | CRM spam flooding |
| `review-notify` Edge Function (**`BUG-V3-006`**) | **None + Unauthenticated** | Resend email quota exhaustion & inbox flooding |
| `telegram-notify` Edge Function (public events: `client_error`, `auth_error`, `checkout_started`, `order_failed`) | Client session cap only (`MAX_ERR_ALERTS_PER_SESSION = 3`); **zero server-side limit** | External curl can spam system/orders Telegram channels |
| `order-notifications` Edge Function | Atomic status lock prevents duplicates, **no IP/call rate limit** | Repeated probing |
| Admin RPCs / endpoints | Protected by `is_hbl_admin()` + `email_confirmed_at` | Low (authenticated admins only) |

### Recommended Solution (Awaiting User Approval)
Implement a minimal, atomic Postgres sliding/fixed-window rate-limit table (`public.api_rate_limits`) + `check_rate_limit(p_bucket, p_key, p_max, p_window_sec)` `SECURITY DEFINER` function (or Edge-layer KV/Upstash + Cloudflare Turnstile for unauthenticated forms `review-notify`, `submit_enquiry`, `create_store_order`). Requires DB schema / Edge deployment approval.

---

## 2. `BUG-035` — Live Product Price Refresh, Race Conditions & Backend Price Validation

**V3 Status:** `PARTIALLY FIXED` *(Race guard + V3 cross-tab sign-out fix verified; live price refresh NOT implemented)*

### Backend Price Manipulation Check — **SAFE**
Inspected `supabase/migrations/20270101000002_fix_create_store_order_tier1.sql`:
- **Client `unit_price` / `total_amount` / `discount` are NEVER read or trusted.**
- Every item is fetched from `public.products` and `public.product_variations` (`FOR UPDATE`).
- `BUG-003` guard forces variation lookup whenever `v_has_active_vars = true` and forces `edition_type = 'customized'` when `v_child_name IS NOT NULL` on customizable products.
- `BUG-031` guard enforces `discount_price < base_price` and `discount_price_inr < price_inr` server-side.
- `compute_bundle_discount()` (`BUG-001`), scoped `validate_coupon()` (`BUG-004`), and Bee Points redemption (`0.45 INR/pt`, `BUG-019`) are all computed atomically server-side before updating `public.orders`.
- **Verdict:** Client-side price manipulation in `localStorage` or modified API payloads **cannot** alter the billed order total.

### Verified Client Behavior & V3 Regression Fix
- **Race guard:** `_couponReqSeq` (`js/cart.js:716,719,735,749,772,785`) drops stale out-of-order coupon responses.
- **NEW V3 Regression Found & Fixed (`BUG-V3-003`):** `js/cart.js:1547-1548` inside `HBLAuth.onAuthChange()` executed:
  ```js
  _bpBalance = 0;
  _bpPointsLoaded = false;
  ```
  Neither variable exists in `js/cart.js` (the real variable is `_bpCustomer`). Under `'use strict'`, cross-tab sign-out threw `ReferenceError: _bpBalance is not defined`, crashing the handler and leaving the signed-out user's Bee Points balance visible. **Fixed to `_bpCustomer = null;`** with unit test in `tests/qa-v3-fixes.test.mjs`.

### Remaining Gap (Awaiting UX Approval)
- `js/cart.js` does **not** re-fetch live product/variation prices from Supabase when opening `/cart.html` or before submitting checkout. If an admin updates a price while a customer has an item in `hbl_cart`, the cart UI displays the stale cached price until order creation charges the current DB price.
- **Proposed Solution:** On `/cart.html` boot and before `handlePlaceOrder`, fetch live prices for items in `hbl_cart`, update `unit_price`, and display a clear amber notice banner listing any changed item prices before the customer confirms the order.
