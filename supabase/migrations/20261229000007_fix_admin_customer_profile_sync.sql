-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 4 Fix: BUG-007 (CRM Contact Email & Cooldown Reset)
--
-- Fixes:
--   1. admin_list_customer_profiles() returns coalesce(cp.email, u.email) so
--      contact email updates persist visibly after reload (does NOT alter
--      Google OAuth login email in auth.users).
--   2. admin_update_customer_profile() only updates mobile_updated_at when the
--      mobile number actually changes (IS DISTINCT FROM cp.mobile), preventing
--      unrelated edits from accidentally re-locking the 30-day customer cooldown.
--
-- Preserves exact signatures, SECURITY DEFINER, search_path, is_hbl_admin(),
-- and REVOKE FROM PUBLIC, anon.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_list_customer_profiles()
RETURNS TABLE (
  auth_user_id UUID,
  email TEXT,
  full_name TEXT,
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  RETURN QUERY
  SELECT
    u.id AS auth_user_id,
    coalesce(nullif(lower(trim(cp.email)), ''), u.email::TEXT) AS email,
    coalesce(
      nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(u.raw_user_meta_data->>'name'), ''),
      split_part(coalesce(u.email::TEXT, ''), '@', 1)
    ) AS full_name,
    cp.mobile,
    cp.mobile_updated_at,
    u.created_at,
    u.last_sign_in_at
  FROM auth.users u
  LEFT JOIN public.customer_profiles cp ON cp.auth_user_id = u.id
  ORDER BY coalesce(u.last_sign_in_at, u.created_at) DESC
  LIMIT 1000;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_customer_profile(
  p_auth_user_id UUID,
  p_mobile TEXT,
  p_email TEXT DEFAULT NULL
)
RETURNS TABLE (
  auth_user_id UUID,
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := nullif(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g'), '');
  v_email TEXT := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_now TIMESTAMPTZ := now();
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Missing customer account ID.';
  END IF;

  IF v_clean IS NOT NULL AND v_clean !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'Enter a valid 10-digit mobile number (or leave blank to clear).';
  END IF;

  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Enter a valid contact email address.';
  END IF;

  -- Updates customer_profiles.email (contact email), NOT auth.users.email (Google OAuth login email).
  -- Only resets mobile_updated_at when mobile actually changes.
  INSERT INTO public.customer_profiles AS cp (auth_user_id, email, mobile, mobile_updated_at, updated_at)
  VALUES (p_auth_user_id, v_email, v_clean, CASE WHEN v_clean IS NOT NULL THEN v_now ELSE NULL END, v_now)
  ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
    SET email = COALESCE(v_email, cp.email),
        mobile = EXCLUDED.mobile,
        mobile_updated_at = CASE
          WHEN EXCLUDED.mobile IS NULL THEN NULL
          WHEN EXCLUDED.mobile IS DISTINCT FROM cp.mobile THEN v_now
          ELSE cp.mobile_updated_at
        END,
        updated_at = v_now;

  RETURN QUERY
  SELECT cp.auth_user_id, cp.mobile, cp.mobile_updated_at
  FROM public.customer_profiles cp
  WHERE cp.auth_user_id = p_auth_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_customer_profiles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_customer_profiles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT) TO authenticated;

COMMIT;
