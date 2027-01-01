# 04 — Security & Data Integrity Audit (QA-Audit V2)

**Scope:** Static source audit of all 41 Supabase migrations, 4 Edge Function files, `supabase/config.jsonc`, 20 storefront JS files, 16 admin JS files, Astro templates, scripts, and secrets scan.  
**Safety rule enforced:** Non-destructive audit only. No penetration testing against live endpoints, no real customer PII accessed, no secrets logged or printed.

---

## 1. Secrets & Frontend Bundle Exposure

- **Git-tracked secrets check**: Only `.env.example` is tracked. Zero `service_role` keys, JWT secrets, Resend keys, Telegram bot tokens, or passwords were found anywhere in `src/`, `js/`, `scripts/`, or `supabase/`.
- **Public config in frontend (`js/supabase-config.js`, `src/pages/products/[slug].astro:8-9`)**: Contains only `SUPABASE_URL`, publishable key (`sb_publishable_…`), GA4/Meta IDs, and `ADMIN_EMAILS` (`3` admin email addresses publicly visible — minor enumeration exposure; auth itself is server-enforced).
- **Supply-chain / SRI (BUG-060)**: Both `BaseLayout.astro:111` and `AdminLayout.astro` load unpinned `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2` without Subresource Integrity (`integrity=`).

---

## 2. Authentication & Authorization Analysis

| Control | Implementation | Assessment |
|---|---|---|
| Admin portal gate | `js/admin/core.js:370` calls `is_hbl_admin()` RPC; `#hbaApp` stays hidden behind loading gate; no data fetched before RPC succeeds | **Strong** (weakness: no `onAuthStateChange` expiry lock; RPC network error shows "Access Denied") |
| Owner-only allowlist management | `admin_manage_allowlist()` checks `is_hbl_owner()` | **Good** (no guard preventing last-owner deactivation/removal) |
| **Email verification (`email_verified`)** | Missing in `is_hbl_admin()`, `is_hbl_owner()`, `get_my_bee_points()`, `orders` RLS, `create_store_order` email lock, and all 3 Edge Functions; local `config.jsonc:250` has `enable_confirmations = false` | **HIGH RISK (BUG-005)** — safe only if prod disables email/password auth or enforces confirmations |
| OAuth open-redirect protection | `js/auth.js:90-100` (`sanitizeReturnPath`) blocks `\`, control chars, `//`, schemes, leading `/`, `/login` loops | **Strong** |
| Customer order ownership | `orders` SELECT RLS matches `lower(customer_email) = jwt email`; `my-orders.astro` scopes admins to own email too | **Good** ownership isolation, **MEDIUM leak (BUG-020)** of internal columns |
| Shared-device logout hygiene | `js/auth.js:173-191` does not clear `hbl_saved_mobile`, `hbl_saved_address`, `hbl_last_order` | **MEDIUM (BUG-036)** — PII persists after logout |

---

## 3. Row-Level Security (RLS) & Storage Audit

- **Coverage**: All **38 active tables** have `ENABLE ROW LEVEL SECURITY`. Zero `USING (true)` or `WITH CHECK (true)` policies exist.
- **Storage buckets**:
  - `product-images`: Public read (standard for catalog), admin write (`5 MB`, webp/jpeg/png).
  - `child-photos`: Private (`5 MB`, jpeg/png/webp), user `<uid>/*` insert/select/delete, admin select/delete.
  - `expense-receipts`: Private (`10 MB`, jpeg/png/webp/pdf), admin-only (`ON CONFLICT DO NOTHING` won't reset `public=false` if manually altered — BUG-058).
- **Confirmed RLS & Data-Exposure Issues**:
  1. **BUG-020 (Medium)**: `orders` customer SELECT policy (`20261225000002:28-35`) exposes the entire row via PostgREST, including `admin_notes`, `production_notes`, `production_assigned_to`, `cancellation_reason`, `idempotency_key`, `traffic_source`, `utm_*`, `landing_page`.
  2. **BUG-058 (Low)**: Pre-`20261225000003` tables rely on RLS without explicit `REVOKE ALL FROM PUBLIC, anon` defense-in-depth.
  3. **BUG-058 (Low)**: `customer_reviews` anon INSERT allows unbounded `ratings_json`/`choices_json` payloads, unvalidated phone format, and no rate limit.
  4. **BUG-005 (High)**: Missing `email_verified` assertion across email-matched RLS policies.

---

## 4. `SECURITY DEFINER` Functions & Business-Logic Integrity

Every active `SECURITY DEFINER` function pins `SET search_path` (all `public`, except `admin_list_customer_profiles` & `admin_create_manual_order` use `public, auth`, and `auth_user_exists_by_email` uses `auth`).

| Finding | Function / File | Severity |
|---|---|---|
| `v_qty := least(500, ...)` divides full subtotal by 500 -> **₹41,050 off 1,000 books** (54.7% off) / **₹116,050 off 2,000 books** (77.4% off) | `compute_bundle_discount()` (`20261229000009:172,212,239`) | **Critical (BUG-001)** |
| Omitting `variation_id` with `child_name` sells Customized Divine Stories at ₹75 instead of ₹90, skips stock deduction & combo floor | `create_store_order()` (`20261229000016:376,435-451`) | **High (BUG-003)** |
| Scoped coupon checks `EXISTS` on 1 matching item, then discounts entire cart subtotal | `create_store_order()` (`20261229000016:533-550`) | **High (BUG-004)** |
| `regexp_replace(..., '[^0-9]', '', 'g')` turns `"-100"` into `"100"` for `redeem_points` and `child_age`; >2^31 crashes cast | `create_store_order()` (`20261229000016:162-163,319-324`) | **Medium (BUG-019)** |
| Idempotency check runs before auth check (returns full PII for known key); distinct coupon exceptions leak order history; no anon rate limit | `create_store_order()` (`20261229000016:220-264,552-571`) | **Medium (BUG-022)** |
| Reopen skips re-crediting reversed earned points; cancel+re-cancel drains unrelated points; coupon reopen skips expiry/per-customer check | `admin_update_order()` (`20261229000004:162-187,240-350`) | **Medium (BUG-021)** |
| Anon overwrite/conversion hijack of `abandoned_carts.session_key`; anon spoofing of `order_created`/`product_view` & `session_id` hijack | `upsert_abandoned_cart`, `record_analytics_event`, `update_analytics_heartbeat` | **Medium (BUG-024)** |
| `is_storage_path_referenced` unescaped `LIKE` wildcards (`%`, `_`); unvalidated `selected_image_url` | `20261229000011:49-50`, `20261229000016:328` | **Low (BUG-058)** |

---

## 5. XSS, Injection, File Uploads & Third-Party Data Flows

- **XSS Audit (All 36 JS files)**:
  - Zero `eval()`, `new Function()`, or `outerHTML` sinks.
  - All 14 active storefront dynamic modules and all 14 admin modules consistently pass user-supplied fields through `esc()` / `A.esc()`.
  - **Confirmed XSS sink pattern (BUG-038, Medium)**: Legacy `js/product.js:171,204,261-264,274,455-456` injects `freebies`, `tags`, image `src`, `godColor`, `lessonEmoji`, and `lesson` straight into `innerHTML` without escaping.
  - **Admin printable windows (`js/admin/orders.js:385,549`)**: Set `opener = null` and escape dynamic text via `A.esc()`, though still use deprecated `document.write()` with inline `onclick="window.print()"`.
  - **Inline CSS color interpolation**: `divine-stories-dynamic.js:81,156` and `charts-dynamic.js:76` interpolate admin-controlled `series_color` into `style="background:..."` (HTML-escaped, no CSS hex regex check).
- **Unvalidated URL Schemes (BUG-044, Medium)**: `js/admin/content.js:158-159,305` (`cta_url`) and `js/admin/orders.js:814` (`tracking_url`) persist URLs without JS scheme validation (`https:`/`http:`/relative). Storefront (`home-themes.js`, `my-orders.astro`) defensively validates on read.
- **CSV Formula Injection (`js/admin/core.js:160-165`)**: Prefixes values matching `/^[=+\-@\t\r]/` with `'` (good; minor edge case for leading space + `=` or `|`).
- **File Uploads**:
  - `product-images` (`js/admin/media.js:56-68,136-184`): **Strong** — MIME allowlist (`jpeg/png/webp`), rejects PDFs, 20 MB in / 5 MB out, re-encodes via `<canvas>` to WebP (strips EXIF/payloads).
  - `expense-receipts` (`js/admin/finance.js:516-525`): **Medium (BUG-044)** — no JS MIME/extension allowlist (HTML `accept=` only).
- **Third-Party PII Transmission**:
  - `js/cart.js:1061` & `src/pages/write-review.astro:441` & `js/product.js:819`: POST customer contact details, phone, child info, and review text from browser directly to `formsubmit.co` (BUG-008, BUG-049).
  - `supabase/functions/_shared/telegram.ts:134,566`: Sends unmasked `customer_phone` to Telegram while `maskPhone()` is unused (BUG-025).

---

## 6. Edge Functions Security

- **`telegram-notify` (BUG-006, High)**: Unauthenticated callers can trigger `registration`, `profile_updated` (still routed to `crm`), `order_failed`, `auth_error`, and `client_error` spam using caller-chosen `session_id` / error text.
- **`order-notifications` (BUG-023, Medium; BUG-044, Medium)**: `CORS *`, no `AbortController` timeout on Resend, non-atomic lock on status emails, `?? "orders"` ignores explicit `disabled`, raw error body returned; manual order drawer sends `SUPABASE_ANON_KEY` instead of admin JWT (`orders.js:705`).
- **`supabase/config.jsonc` (BUG-059, Low)**: Missing `[functions.*] verify_jwt = false` declarations (relies on CLI deploy flag).
- **HTML / SSRF safety**: `escHtml()` escapes Telegram & Resend templates; target URLs hardcoded to `api.telegram.org` and `api.resend.com` (no SSRF); `sanitizeText()` redacts Bearer/Bot/Resend/Supabase tokens.

*Supporting evidence:* [static-checks-summary.txt](file:///home/bpsurya96/projects/honeybee_learning_store/docs/QA-Audit_V2/evidence/security/static-checks-summary.txt)
