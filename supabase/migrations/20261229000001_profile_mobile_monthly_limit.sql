-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Customer Profile Saved Mobile (Once Per Month Limit)
-- Stores each authenticated user's saved mobile number and enforces a strict
-- server-side 30-day cooldown between edits.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.customer_profiles (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  mobile TEXT CHECK (mobile IS NULL OR mobile ~ '^[0-9]{10}$'),
  mobile_updated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own customer profile" ON public.customer_profiles;
CREATE POLICY "Users read own customer profile"
  ON public.customer_profiles
  FOR SELECT
  USING (auth.uid() = auth_user_id);

-- No direct client INSERT/UPDATE/DELETE policies: all writes go through RPC
-- so the 30-day edit limit cannot be bypassed from the browser.

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS TABLE (
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  next_edit_at TIMESTAMPTZ,
  can_edit_mobile BOOLEAN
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
    RETURN QUERY SELECT NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TIMESTAMPTZ, TRUE;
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
    (v_row.mobile_updated_at IS NULL OR v_row.mobile_updated_at <= now() - INTERVAL '30 days');
END;
$$;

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
    SET email = COALESCE(nullif(v_email, ''), cp.email),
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

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_my_profile_mobile(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_my_profile_mobile(TEXT) TO authenticated;

-- ─── Admin Policies & RPCs (Read & Override Cooldown) ───

DROP POLICY IF EXISTS "Admins read all customer profiles" ON public.customer_profiles;
CREATE POLICY "Admins read all customer profiles"
  ON public.customer_profiles
  FOR SELECT
  USING (public.is_hbl_admin());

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
    u.email::TEXT AS email,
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

  INSERT INTO public.customer_profiles AS cp (auth_user_id, email, mobile, mobile_updated_at, updated_at)
  VALUES (p_auth_user_id, v_email, v_clean, CASE WHEN v_clean IS NOT NULL THEN v_now ELSE NULL END, v_now)
  ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
    SET email = COALESCE(v_email, cp.email),
        mobile = EXCLUDED.mobile,
        mobile_updated_at = CASE WHEN EXCLUDED.mobile IS NOT NULL THEN v_now ELSE NULL END,
        updated_at = v_now;

  RETURN QUERY SELECT p_auth_user_id, v_clean, CASE WHEN v_clean IS NOT NULL THEN v_now ELSE NULL END;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_customer_profiles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_customer_profiles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT) TO authenticated;
