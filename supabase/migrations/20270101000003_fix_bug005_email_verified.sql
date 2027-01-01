-- ═══════════════════════════════════════════════════════════
-- QA-Audit V2 — BUG-005 Fix: Enforce email verification across
--   is_hbl_admin(), is_hbl_owner(), get_my_bee_points(), and
--   customer order-tracking RLS policies.
-- Uses auth.users.email_confirmed_at IS NOT NULL (immune to JWT
-- claim nesting differences between email_verified and user_metadata).
-- Verified pre-apply: 3/3 auth.users (2/2 active admins) have
-- email_confirmed_at IS NOT NULL and provider='google'.
-- ═══════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.is_auth_email_verified()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.role() = 'authenticated'
    AND auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM auth.users u
      WHERE u.id = auth.uid()
        AND u.email_confirmed_at IS NOT NULL
    );
$$;

REVOKE ALL ON FUNCTION public.is_auth_email_verified() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_auth_email_verified() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_hbl_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_auth_email_verified()
    AND EXISTS (
      SELECT 1
      FROM public.admin_allowlist a
      WHERE lower(a.email) = lower(coalesce(auth.jwt()->>'email', ''))
        AND a.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_hbl_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_auth_email_verified()
    AND EXISTS (
      SELECT 1
      FROM public.admin_allowlist a
      WHERE lower(a.email) = lower(coalesce(auth.jwt()->>'email', ''))
        AND a.role = 'owner'
        AND a.is_active = true
    );
$$;

REVOKE ALL ON FUNCTION public.is_hbl_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hbl_admin() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_hbl_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hbl_owner() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_bee_points()
RETURNS TABLE (
  name TEXT,
  mobile TEXT,
  points INTEGER,
  total_orders INTEGER,
  total_spent NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.name, c.mobile, c.points, c.total_orders, c.total_spent
  FROM public.bee_points_customers c
  WHERE public.is_auth_email_verified()
    AND (
      c.auth_user_id = auth.uid()
      OR (
        c.email IS NOT NULL
        AND lower(c.email) = lower(coalesce(auth.jwt()->>'email', ''))
      )
    )
  ORDER BY c.updated_at DESC
  LIMIT 1;
$$;

DROP POLICY IF EXISTS "Customer reads own orders" ON public.orders;
CREATE POLICY "Customer reads own orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    public.is_auth_email_verified()
    AND lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Customer reads own order items" ON public.order_items;
CREATE POLICY "Customer reads own order items"
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    public.is_auth_email_verified()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

DROP POLICY IF EXISTS "Customer reads own email status" ON public.notification_logs;
CREATE POLICY "Customer reads own email status"
  ON public.notification_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_auth_email_verified()
    AND notification_type IN ('email_customer', 'email_status_update')
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = notification_logs.order_id
        AND lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

COMMIT;
