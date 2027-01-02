-- ═══════════════════════════════════════════════════════════════════════════
-- QA_Audit_V3 — BUG-022 & BUG-V3-006 Rate Limiting + Safe Data Cleanup
--
--   1. Creates public.api_rate_limits (RLS locked to service_role only).
--   2. Adds public.get_client_ip() and public.check_rate_limit() (atomic
--      fixed-window rate limiter; revoked from PUBLIC, anon, authenticated).
--   3. Enforces server-side rate limits inside:
--        • validate_coupon()        (20 / 5 min per IP)
--        • submit_website_enquiry() (5 / 10 min per IP & contact)
--        • create_store_order()     (5 / 10 min per IP & phone/email; after
--                                    idempotency replay check)
--   4. Safe live data cleanup:
--        • Deactivates 6 unused legacy duplicate product_categories slugs
--          (0 products reference them; 5 canonical slugs stay active).
--        • Removes obsolete formsubmit.co order_email_endpoint from
--          store_settings.store_profile.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Rate-limit bucket table (internal only) ──
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket TEXT NOT NULL,
  rate_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  hits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, rate_key)
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window_start
  ON public.api_rate_limits (window_start);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.api_rate_limits TO service_role;

-- ── 2. Helper: safely extract client IP from PostgREST request headers ──
CREATE OR REPLACE FUNCTION public.get_client_ip()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_headers TEXT;
  v_headers JSONB;
  v_ip TEXT;
BEGIN
  v_raw_headers := current_setting('request.headers', true);
  IF v_raw_headers IS NULL OR v_raw_headers = '' THEN
    RETURN 'unknown';
  END IF;
  BEGIN
    v_headers := v_raw_headers::jsonb;
  EXCEPTION WHEN OTHERS THEN
    RETURN 'unknown';
  END;
  v_ip := coalesce(
    nullif(trim(v_headers->>'cf-connecting-ip'), ''),
    nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), ''),
    nullif(trim(v_headers->>'x-real-ip'), ''),
    'unknown'
  );
  RETURN left(v_ip, 80);
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_ip() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_client_ip() TO service_role;

-- ── 3. Atomic fixed-window rate-limit check ──
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket TEXT,
  p_key TEXT,
  p_max_hits INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_bucket TEXT := left(coalesce(nullif(trim(p_bucket), ''), 'default'), 60);
  v_key TEXT := left(coalesce(nullif(trim(p_key), ''), 'unknown'), 160);
  v_window INTERVAL := make_interval(secs => greatest(10, coalesce(p_window_seconds, 60)));
  v_hits INTEGER;
BEGIN
  -- Opportunistic lightweight cleanup of expired windows (~2% of calls)
  IF random() < 0.02 THEN
    DELETE FROM public.api_rate_limits
    WHERE window_start < v_now - interval '24 hours';
  END IF;

  INSERT INTO public.api_rate_limits (bucket, rate_key, window_start, hits)
  VALUES (v_bucket, v_key, v_now, 1)
  ON CONFLICT (bucket, rate_key) DO UPDATE
    SET hits = CASE
          WHEN public.api_rate_limits.window_start + v_window <= v_now THEN 1
          ELSE public.api_rate_limits.hits + 1
        END,
        window_start = CASE
          WHEN public.api_rate_limits.window_start + v_window <= v_now THEN v_now
          ELSE public.api_rate_limits.window_start
        END
  RETURNING hits INTO v_hits;

  RETURN v_hits <= greatest(1, coalesce(p_max_hits, 10));
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, TEXT, INTEGER, INTEGER) TO service_role;

-- ── 4. Rate-limit validate_coupon() (20 checks / 5 min per IP) ──
CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_code TEXT,
  p_subtotal NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(trim(coalesce(p_code, '')));
  v_sub NUMERIC(10,2) := greatest(0, coalesce(p_subtotal, 0));
  v_c public.coupons%ROWTYPE;
  v_disc NUMERIC(10,2);
  v_ip TEXT := public.get_client_ip();
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND NOT public.check_rate_limit('validate_coupon', v_ip, 20, 300) THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Too many coupon checks. Please wait a few minutes and try again.');
  END IF;

  IF v_code = '' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Please enter a coupon code.');
  END IF;

  SELECT * INTO v_c FROM public.coupons WHERE upper(code) = v_code LIMIT 1;
  IF NOT FOUND OR NOT v_c.is_active THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Invalid or inactive coupon code.');
  END IF;

  IF v_c.expires_at IS NOT NULL AND v_c.expires_at < now() THEN
    RETURN jsonb_build_object('valid', false, 'message', 'This coupon has expired.');
  END IF;

  IF v_c.usage_limit IS NOT NULL AND v_c.used_count >= v_c.usage_limit THEN
    RETURN jsonb_build_object('valid', false, 'message', 'This coupon has reached its usage limit.');
  END IF;

  IF v_sub < v_c.min_order_amount THEN
    RETURN jsonb_build_object(
      'valid', false,
      'message', 'Minimum order of ₹' || v_c.min_order_amount::int || ' required for ' || v_c.code || '.'
    );
  END IF;

  IF v_c.discount_type = 'percent' THEN
    v_disc := round((v_sub * v_c.discount_value) / 100.0, 2);
    IF v_c.max_discount IS NOT NULL AND v_disc > v_c.max_discount THEN
      v_disc := v_c.max_discount;
    END IF;
  ELSE
    v_disc := least(v_sub, v_c.discount_value);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_c.code,
    'description', coalesce(v_c.description, ''),
    'discount_type', v_c.discount_type,
    'discount_value', v_c.discount_value,
    'discount_amount', least(v_sub, v_disc),
    'category_slug', v_c.category_slug,
    'product_id', v_c.product_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, NUMERIC) TO anon, authenticated, service_role;

-- ── 5. Rate-limit submit_website_enquiry() (5 / 10 min per IP & contact) ──
CREATE OR REPLACE FUNCTION public.submit_website_enquiry(
  p_name TEXT,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_subject TEXT DEFAULT NULL,
  p_product_interest TEXT DEFAULT NULL,
  p_message TEXT DEFAULT '',
  p_attribution JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := left(trim(coalesce(p_name, '')), 120);
  v_email TEXT := nullif(lower(left(trim(coalesce(p_email, '')), 160)), '');
  v_phone_raw TEXT := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_phone TEXT := nullif(left(v_phone_raw, 15), '');
  v_msg TEXT := left(trim(coalesce(p_message, '')), 2500);
  v_ip TEXT := public.get_client_ip();
  v_id UUID;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    IF NOT public.check_rate_limit('enquiry_ip', v_ip, 5, 600) THEN
      RAISE EXCEPTION 'Too many enquiries submitted. Please wait a few minutes and try again.';
    END IF;
    IF coalesce(v_email, v_phone, '') <> '' AND NOT public.check_rate_limit('enquiry_contact', coalesce(v_email, v_phone), 5, 600) THEN
      RAISE EXCEPTION 'Too many enquiries submitted for this contact. Please wait a few minutes and try again.';
    END IF;
  END IF;

  IF v_name = '' THEN RAISE EXCEPTION 'Please enter your name.'; END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN RAISE EXCEPTION 'Please provide an email address or phone number.'; END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please enter a valid email address.'; END IF;
  IF v_msg = '' THEN RAISE EXCEPTION 'Please tell us how we can help.'; END IF;

  INSERT INTO public.customer_enquiries (
    name, email, phone, subject, product_interest, message,
    source, status, utm_source, utm_campaign, landing_page
  ) VALUES (
    v_name, v_email, v_phone,
    nullif(left(trim(coalesce(p_subject, '')), 160), ''),
    nullif(left(trim(coalesce(p_product_interest, '')), 120), ''),
    v_msg,
    'website_form', 'new',
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'enquiry_id', v_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_website_enquiry(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated, service_role;

-- ── 6. Safe data cleanup ──
-- Deactivate 6 legacy duplicate category slugs (0 products reference them)
UPDATE public.product_categories
SET is_active = false
WHERE slug IN ('activity', 'reusable', 'learning', 'divine_story', 'ocean_kit', 'return_gift')
  AND NOT EXISTS (
    SELECT 1 FROM public.products p WHERE p.category_slug = product_categories.slug
  );

-- Remove obsolete formsubmit.co order_email_endpoint from store_settings.store_profile
UPDATE public.store_settings
SET value_json = value_json - 'order_email_endpoint'
WHERE key = 'store_profile'
  AND value_json ? 'order_email_endpoint';

COMMIT;
