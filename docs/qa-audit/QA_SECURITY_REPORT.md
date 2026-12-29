# HoneyBee Learning Store — Security & Access Control Report

**Mode:** Static code/SQL/Edge-Function audit + live unauthenticated (`anon`) Supabase API probes + headless browser dry-run verification.
**Constraint:** Authenticated two-customer (`User A` vs `User B`) and Owner-vs-Admin runtime penetration tests were **BLOCKED** because no isolated QA credentials exist in this workspace (only production `ahoxenaspjpnddpnctss`).

---

## 1. Security Controls Verified Working

| Control | Verification Method | Result |
|---|---|---|
| No server secrets or `service_role` keys in frontend bundle | Automated test #35 + code review (`js/supabase-config.js`) | **PASS** — publishable key only (`sb_publishable_...`) |
| Server-side authoritative pricing against `localStorage` tampering | Playwright intercepted `create_store_order` after setting `unit_price: 1` | **PASS** — UI showed `₹1`, RPC payload sent **zero price fields** |
| All 38 active `public.*` tables have RLS enabled; zero `USING (true)` policies | Full SQL audit of 26 migrations | **PASS** |
| All `SECURITY DEFINER` RPCs explicitly set `SET search_path` | Automated test #37 + SQL audit | **PASS** (`set_updated_at()` is `SECURITY INVOKER` only) |
| Private finance & phase 3–8 tables reject `anon` (`HTTP 401 / 42501`) | Live read-only probe | **PASS** (`order_expenses`, `operating_expenses`, `coupon_usages`, `production_history`, `raw_materials`, `raw_material_movements`, `abandoned_carts`, `referral_codes`, `marketing_campaigns`, `automation_rules`, `customer_enquiries`, `enquiry_followups`) |
| Core private tables return 0 rows to `anon` | Live read-only probe | **PASS** (`orders`, `order_items`, `order_status_history`, `coupons`, `bee_points_customers`, `bee_points_transactions`, `admin_allowlist`, `notification_logs`, `telegram_notifications`, `analytics_sessions`, `analytics_events`, `inventory_adjustments`, `daily_summary_runs`) |
| Admin/private RPCs reject `anon` (`HTTP 401 / 42501`) | Live read-only probe | **PASS** (`admin_list_customer_profiles`, `admin_update_customer_profile`, `get_v2_dashboard_summary`, `get_my_profile`, `get_my_bee_points`, `is_hbl_admin`, `is_hbl_owner`, `get_v2_admin_overview`) |
| Admin portal tracking exclusion & signed-out gate | Playwright across all 14 `/admin/*` routes | **PASS** — Google sign-in wall shown, 0 rows rendered, `window.HBLTracker === undefined` |
| Private Storage bucket `child-photos` denies public read | Live read-only probe (`GET /object/public/child-photos/...`) | **PASS** (`HTTP 400 NoSuchBucket`) |
| `product-images` disallows SVG uploads | Migration `20261223000001:36` | **PASS** (prevents stored SVG XSS) |
| `orders` / `child_photo_path` rejects `..` & enforces `auth.uid()/` prefix | Migration `20261226000001` | **PASS** |

---

## 2. Confirmed Security Findings

| ID | Severity | Finding | Evidence / Location | Remediation |
|---|---|---|---|---|
| SEC-01 | **P1** | **Unauthenticated Bee Points PII Enumeration (`lookup_bee_points`)** — Returns `name`, `points`, `total_orders`, and `total_spent` for any 10-digit phone number with zero auth or rate limit. | Live probe: `POST /rpc/lookup_bee_points {"p_mobile":"0000000000"}` → **`HTTP 200 []`**; `20261221000001:158–175`; `src/pages/profile.astro:553` | `REVOKE EXECUTE ON FUNCTION public.lookup_bee_points(TEXT) FROM PUBLIC, anon, authenticated;` and remove fallback from `profile.astro`. Use `get_my_bee_points()` only. |
| SEC-02 | **P1** | **Unauthenticated `order-notifications` Edge Function (fresh-order mode)** — When `!isRetry && !isStatusUpdate`, accepts any `order_number` without JWT or internal secret; acts as order-existence oracle (404 vs 200) and triggers pending notification dispatch. | `supabase/functions/order-notifications/index.ts:353–396, 620` (deployed with `--no-verify-jwt`) | Require an internal secret header (DB trigger/webhook) or verify matching `idempotency_key` receipt token before dispatching. |
| SEC-03 | **P1** | **Admin sees ALL customers' orders on `/my-orders.html`** — Query omits `.eq('customer_email', user.email.toLowerCase())`; RLS allows admins full `SELECT`. | `src/pages/my-orders.astro:622–625` | Add explicit `.eq('customer_email', user.email.toLowerCase())` filter on `/my-orders.html`. |
| SEC-04 | **P2** | **`Customer reads own orders` RLS exposes internal admin columns** — Owning customers can read `admin_notes`, `production_notes`, and `production_assigned_to` via PostgREST. Also email check lacks `nullif(..., '')` / `email_verified` guard. | `supabase/migrations/20261225000002:27–33` | Expose customer order tracking via a safe view/RPC excluding internal columns, or move internal notes to an admin-only table. |
| SEC-05 | **P2** | **Telegram HTML injection & unauthenticated event spam** — `row.label` in `low_stock_alert` is interpolated without `escHtml()` into HTML parse mode; `profile_updated` has no `dedupeKey`; `client_error`/`auth_error`/`order_failed` accept arbitrary unauthenticated text. | `supabase/functions/telegram-notify/index.ts:277–291, 347, 353` | Escape `row.label` with `escHtml()`, add dedupe bucket for `profile_updated`, require auth or rate limit `action="event"`. |
| SEC-06 | **P2** | **`customer_reviews` INSERT policy allows anon to set `is_featured=true` & unvalidated `media_link`** — `WITH CHECK (status = 'pending')` does not lock moderation columns. | `supabase/migrations/20261221000001:1244–1246` | Enforce `is_featured = false AND is_visible = true AND moderated_by IS NULL AND moderated_at IS NULL` in `WITH CHECK` + CHECK `media_link ~ '^https?://'`. |
| SEC-07 | **P2** | **Unvalidated `href` URL schemes (`javascript:` / `data:` XSS)** — `A.esc()` escapes HTML entities but does not reject dangerous protocols on customer-submitted `r.media_link` and admin `promo.cta_url`. | `js/admin/reviews.js:111`, `js/home-themes.js:264`, `src/pages/write-review.astro:610` | Add `safeUrl()` enforcing `/^https?:\/\//i` (or relative `/`) before rendering `href`. |
| SEC-08 | **P2** | **Unescaped `innerHTML` in `js/product-order.js:235` (`syncDynamicGallery`) & legacy `js/product.js`** — DB image alt/URL/themeName (and legacy JSON fields) interpolated raw. | `js/product-order.js:235`, `js/product.js` | Escape all attributes/text with `esc()` in `product-order.js`; retire `js/product.js`. |
| SEC-09 | **P2** | **CSV Formula Injection in Admin exports** — `csvExport` quotes RFC-4180 delimiters but does not neutralize cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`. | `js/admin/core.js:158–174` | Prefix leading formula characters with `'` before quoting. |
| SEC-10 | **P3** | **Non-constant-time `CRON_SECRET` comparison** (`===` instead of timing-safe compare) & wildcard `CORS_HEADERS = '*'` on Edge Functions. | `daily-summary/index.ts:47–51`, `telegram-notify/index.ts:90–95`, `_shared/telegram.ts:24` | Use timing-safe comparison; restrict CORS origins for admin actions. |
| SEC-11 | **P3** | **Unauthenticated analytics/abandoned-cart spoofing** — `anon` can emit server-like events (`registration`, `login`, `order_created`, `order_placed`) or overwrite arbitrary `session_key` in `abandoned_carts`. | `20261224000001:573`, `20261225000011:109` | Restrict server events to `service_role`/authenticated triggers; validate session ownership and block client-set `p_converted_order_number`. |
| SEC-12 | **P3** | **`customer_profiles` SELECT policy omits `TO authenticated`** — Calling `is_hbl_admin()` as `anon` throws `HTTP 401 permission denied for function is_hbl_admin` rather than silently returning 0 rows. | Live probe + `20261229000001:129–133` | Add `TO authenticated` to both policies on `customer_profiles`. |
| SEC-13 | **P3** | **Missing defense-in-depth hardening** — `sanitizeReturnPath` (`js/auth.js:96`) doesn't reject `\`, `data:`, `vbscript:`; `orders.js` printable popup omits `w.opener = null`; `set_updated_at()` lacks `SET search_path = public`; older admin tables rely on RLS without explicit `REVOKE ALL FROM anon`; `is_hbl_admin()`/`get_my_bee_points()` omit `nullif(jwt email,'')` / `email_verified`. | Multiple files | Apply hardening bundle in next security migration. |
| SEC-14 | **P4** | **Local `supabase/config.jsonc` has `auth.email.enable_confirmations = false`** — Verify production keeps email/password disabled (Google OAuth only) or confirmations ON so unverified signups cannot match email-based RLS policies. | `supabase/config.jsonc:266` | Confirm production Auth settings in Supabase Dashboard. |
