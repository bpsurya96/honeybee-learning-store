-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Sync Admin CRM Name/Email/Mobile to Customer Profile
--
-- Fixes:
--   1. Adds nullable full_name column to public.customer_profiles.
--   2. Extends get_my_profile() to return contact email & full_name so
--      /profile.html and /cart.html immediately reflect Admin CRM updates.
--   3. Preserves Admin-set contact email when update_my_profile_mobile() runs.
--   4. Updates admin_list_customer_profiles() to prefer cp.full_name over
--      Google OAuth metadata.
--   5. Replaces 3-arg admin_update_customer_profile with 4-arg version
--      accepting p_full_name (DEFAULT NULL) so Admin CRM edits persist cleanly
--      even for signed-in Google users without a bee_points_customers row.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS full_name TEXT;

-- Return email & full_name from get_my_profile() (must drop because OUT columns change)
DROP FUNCTION IF EXISTS public.get_my_profile();
CREATE FUNCTION public.get_my_profile()
RETURNS TABLE (
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  next_edit_at TIMESTAMPTZ,
  can_edit_mobile BOOLEAN,
  email TEXT,
  full_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.customer_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT cp.* INTO v_row
  FROM public.customer_profiles cp
  WHERE cp.auth_user_id = v_uid;

  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TIMESTAMPTZ, TRUE, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    v_row.mobile,
    v_row.mobile_updated_at,
    CASE
      WHEN v_row.mobile_updated_at IS NOT NULL AND v_row.mobile_updated_at > now() - INTERVAL '30 days'
        THEN v_row.mobile_updated_at + INTERVAL '30 days'
      ELSE NULL::TIMESTAMPTZ
    END,
    (v_row.mobile_updated_at IS NULL OR v_row.mobile_updated_at <= now() - INTERVAL '30 days'),
    v_row.email,
    v_row.full_name;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

-- Preserve Admin-set contact email if already stored on customer_profiles
CREATE OR REPLACE FUNCTION public.update_my_profile_mobile(p_mobile TEXT)
RETURNS TABLE (
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  next_edit_at TIMESTAMPTZ,
  can_edit_mobile BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := lower(trim(coalesce(auth.jwt()->>'email', '')));
  v_clean TEXT := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  v_existing public.customer_profiles%ROWTYPE;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to update your mobile number.';
  END IF;

  IF v_clean !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.';
  END IF;

  SELECT cp.* INTO v_existing
  FROM public.customer_profiles cp
  WHERE cp.auth_user_id = v_uid
  FOR UPDATE;

  IF FOUND
     AND v_existing.mobile IS NOT NULL
     AND v_existing.mobile_updated_at IS NOT NULL
     AND v_existing.mobile_updated_at > v_now - INTERVAL '30 days' THEN
    RAISE EXCEPTION 'Mobile number can only be edited once per month. Next edit available after %.',
      to_char(v_existing.mobile_updated_at + INTERVAL '30 days', 'DD Mon YYYY');
  END IF;

  INSERT INTO public.customer_profiles AS cp (auth_user_id, email, mobile, mobile_updated_at, updated_at)
  VALUES (v_uid, nullif(v_email, ''), v_clean, v_now, v_now)
  ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
    SET email = COALESCE(nullif(trim(cp.email), ''), nullif(v_email, '')),
        mobile = EXCLUDED.mobile,
        mobile_updated_at = v_now,
        updated_at = v_now;

  RETURN QUERY SELECT
    v_clean,
    v_now,
    v_now + INTERVAL '30 days',
    FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_profile_mobile(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile_mobile(TEXT) TO authenticated;

-- Prefer cp.full_name and cp.email in Admin CRM list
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
      nullif(trim(cp.full_name), ''),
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

-- Replace 3-arg overload cleanly to avoid PostgREST ambiguity
DROP FUNCTION IF EXISTS public.admin_update_customer_profile(UUID, TEXT, TEXT);
CREATE FUNCTION public.admin_update_customer_profile(
  p_auth_user_id UUID,
  p_mobile TEXT,
  p_email TEXT DEFAULT NULL,
  p_full_name TEXT DEFAULT NULL
)
RETURNS TABLE (
  auth_user_id UUID,
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  email TEXT,
  full_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := nullif(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g'), '');
  v_email TEXT := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_name TEXT := nullif(left(trim(coalesce(p_full_name, '')), 120), '');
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

  -- Updates customer_profiles (display name, contact email, mobile), NOT auth.users.email.
  -- Only resets mobile_updated_at when mobile actually changes.
  INSERT INTO public.customer_profiles AS cp (auth_user_id, full_name, email, mobile, mobile_updated_at, updated_at)
  VALUES (p_auth_user_id, v_name, v_email, v_clean, CASE WHEN v_clean IS NOT NULL THEN v_now ELSE NULL END, v_now)
  ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
    SET full_name = COALESCE(v_name, cp.full_name),
        email = COALESCE(v_email, cp.email),
        mobile = EXCLUDED.mobile,
        mobile_updated_at = CASE
          WHEN EXCLUDED.mobile IS NULL THEN NULL
          WHEN EXCLUDED.mobile IS DISTINCT FROM cp.mobile THEN v_now
          ELSE cp.mobile_updated_at
        END,
        updated_at = v_now;

  RETURN QUERY
  SELECT cp.auth_user_id, cp.mobile, cp.mobile_updated_at, cp.email, cp.full_name
  FROM public.customer_profiles cp
  WHERE cp.auth_user_id = p_auth_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_customer_profiles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_customer_profiles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT, TEXT) TO authenticated;

COMMIT;
