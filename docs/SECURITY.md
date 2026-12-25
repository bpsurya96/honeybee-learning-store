# HoneyBee Learning Store — Security & RLS

## Authentication & Authorization
- **Admin access:** Google OAuth only. UI checks in `js/supabase-config.js` / `js/auth.js` are convenience-only; real authorization is enforced server-side in PostgreSQL via `public.is_hbl_admin()`, `public.is_hbl_owner()`, and `public.admin_allowlist`.
- **Customer self-service:** Authenticated customers read only their own orders, items, and customer email logs via RLS matching `auth.jwt()->>'email'`.
- **Bee Points redemption:** Requires verified Google sign-in matching `bee_points_customers.auth_user_id` or JWT email inside `create_store_order` (`20261225000005`). Anonymous callers cannot redeem points by phone number.

## Secrets Management
- **Frontend (`js/supabase-config.js`):** Contains only `SUPABASE_URL` and the publishable/anon key. Never place `service_role`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN`, or `CRON_SECRET` in frontend code or `PUBLIC_*` variables.
- **Backend (Supabase Edge Function Secrets):** Set via `supabase secrets set` or Dashboard → Edge Functions → Secrets.

## Storage Privacy
- `product-images`: Public read, admin-only write/update/delete. Safe deletion verifies DB references via `is_storage_path_referenced`.
- `child-photos`: Private bucket only; read strictly via short-lived signed URLs. `create_store_order` accepts `child_photo_path` only when prefixed by the authenticated uploader's `auth.uid()/`.

## Database Hardening
- RLS enabled on all public tables.
- Private admin finance tables (`order_expenses`, `operating_expenses`) and `coupon_usages` revoke all privileges from `PUBLIC` and `anon`.
- Every `SECURITY DEFINER` function explicitly sets `SET search_path = public` (enforced by `tests/security-and-migrations.test.mjs`).
- Admin pages (`src/layouts/AdminLayout.astro`) exclude GA4, Meta Pixel, and `js/tracker.js`.
