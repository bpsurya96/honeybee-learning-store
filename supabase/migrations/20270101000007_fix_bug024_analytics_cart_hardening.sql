-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — QA-Audit V2 Fix: BUG-024 (Analytics & Abandoned Cart Hardening)
--
-- Fixes:
--   1. record_analytics_event():
--      - Blocks untrusted callers (anon / non-admin authenticated) from spoofing
--        server-only events ('order_created', 'order_placed').
--      - Requires min 16-char session_id / visitor_id.
--      - Blocks hijacking an existing analytics_sessions row belonging to a
--        different user_id or visitor_id (prevents cross-user session binding).
--   2. update_analytics_heartbeat():
--      - Requires min 16-char session_id.
--      - Validates exit_page starts with '/' when provided.
--      - Refuses to update ended sessions or another authenticated user's session.
--   3. upsert_abandoned_cart():
--      - Requires min 16-char session_key.
--      - Prevents overwriting already-converted carts or clobbering another
--        consented customer's email/contact info via an unauthenticated call.
--      - Only accepts p_converted_order_number when matching a real recent order
--        (created within the last 2 hours).
--   4. Adds AFTER INSERT trigger on public.orders to emit 'order_created'
--      server-side when an existing matching user session is present (no phantom
--      analytics_sessions created).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Hardened record_analytics_event ──
CREATE OR REPLACE FUNCTION public.record_analytics_event(
  p_event_id TEXT,
  p_session_id TEXT,
  p_visitor_id TEXT,
  p_event_name TEXT,
  p_is_returning BOOLEAN DEFAULT false,
  p_page_path TEXT DEFAULT NULL,
  p_page_title TEXT DEFAULT NULL,
  p_landing_page TEXT DEFAULT NULL,
  p_referrer TEXT DEFAULT NULL,
  p_referrer_domain TEXT DEFAULT NULL,
  p_traffic_source TEXT DEFAULT 'Direct',
  p_utm_source TEXT DEFAULT NULL,
  p_utm_medium TEXT DEFAULT NULL,
  p_utm_campaign TEXT DEFAULT NULL,
  p_utm_content TEXT DEFAULT NULL,
  p_utm_term TEXT DEFAULT NULL,
  p_device_type TEXT DEFAULT 'Desktop',
  p_browser TEXT DEFAULT NULL,
  p_os TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT NULL,
  p_region_hint TEXT DEFAULT NULL,
  p_duration_seconds INTEGER DEFAULT 0,
  p_product_id TEXT DEFAULT NULL,
  p_product_name TEXT DEFAULT NULL,
  p_product_category TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id TEXT := left(trim(coalesce(p_event_id, '')), 128);
  v_session_id TEXT := left(trim(coalesce(p_session_id, '')), 64);
  v_visitor_id TEXT := left(trim(coalesce(p_visitor_id, '')), 64);
  v_event_name TEXT := trim(coalesce(p_event_name, ''));
  v_clean_path TEXT := nullif(left(trim(coalesce(p_page_path, '')), 250), '');
  v_dur INTEGER := least(86400, greatest(0, coalesce(p_duration_seconds, 0)));
  v_meta JSONB := coalesce(p_metadata, '{}'::jsonb);
  v_auth_uid UUID := auth.uid();
  v_jwt_role TEXT := coalesce(auth.role(), '');
  v_is_privileged BOOLEAN := (v_jwt_role = 'service_role') OR (v_auth_uid IS NOT NULL AND public.is_hbl_admin());
  v_existing_uid UUID;
  v_existing_vid TEXT;
  v_inserted UUID;
BEGIN
  IF v_event_id = '' OR length(v_session_id) < 16 OR length(v_visitor_id) < 16 OR v_event_name = '' THEN
    RETURN;
  END IF;

  IF v_event_name NOT IN (
    'website_opened',
    'page_view',
    'home_page_viewed',
    'product_category_viewed',
    'product_details_viewed',
    'product_view',
    'theme_view',
    'product_page_view',
    'order_form_started',
    'order_form_submitted',
    'order_created',
    'order_placed',
    'theme_selected',
    'age_group_selected',
    'book_type_selected',
    'personalisation_started',
    'personalisation_completed',
    'cart_updated',
    'add_to_cart',
    'remove_from_cart',
    'checkout_started',
    'search',
    'form_submitted',
    'login',
    'logout',
    'registration',
    'profile_updated',
    'client_error',
    'review_page_visited',
    'review_submitted',
    'bee_points_page_visited',
    'bee_points_lookup_performed'
  ) THEN
    RAISE EXCEPTION 'Invalid analytics event name' USING ERRCODE = '22023';
  END IF;

  -- Server-only order conversion events cannot be spoofed by untrusted client callers
  IF v_event_name IN ('order_created', 'order_placed') AND NOT v_is_privileged THEN
    RAISE EXCEPTION 'Event % can only be recorded server-side', v_event_name USING ERRCODE = '42501';
  END IF;

  -- Require authenticated JWT for account-lifecycle analytics events
  IF v_event_name IN ('login', 'logout', 'registration', 'profile_updated') AND v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required for % event', v_event_name USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(v_meta) <> 'object' OR pg_column_size(v_meta) > 2048 THEN
    RAISE EXCEPTION 'Invalid metadata payload' USING ERRCODE = '22023';
  END IF;

  -- Reject session hijacking or cross-user session binding
  SELECT user_id, visitor_id INTO v_existing_uid, v_existing_vid
  FROM public.analytics_sessions
  WHERE session_id = v_session_id;

  IF FOUND THEN
    IF v_existing_uid IS NOT NULL AND v_existing_uid IS DISTINCT FROM v_auth_uid AND NOT v_is_privileged THEN
      RAISE EXCEPTION 'Session ownership mismatch' USING ERRCODE = '42501';
    END IF;
    IF v_existing_uid IS NULL AND v_existing_vid IS DISTINCT FROM v_visitor_id AND NOT v_is_privileged THEN
      RAISE EXCEPTION 'Session visitor mismatch' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_meta := v_meta - 'password' - 'token' - 'access_token' - 'refresh_token' - 'api_key' - 'secret' - 'bot_token' - 'card_number' - 'cvv';

  INSERT INTO public.analytics_sessions (
    session_id, visitor_id, user_id, is_returning, duration_seconds, landing_page, exit_page,
    referrer, referrer_domain, traffic_source, utm_source, utm_medium, utm_campaign,
    utm_content, utm_term, device_type, browser, os, timezone, region_hint
  ) VALUES (
    v_session_id, v_visitor_id, v_auth_uid, coalesce(p_is_returning, false), v_dur,
    coalesce(nullif(left(trim(coalesce(p_landing_page, '')), 250), ''), v_clean_path, '/'),
    coalesce(v_clean_path, '/'),
    nullif(left(p_referrer, 300), ''),
    nullif(left(p_referrer_domain, 120), ''),
    coalesce(nullif(left(p_traffic_source, 60), ''), 'Direct'),
    nullif(left(p_utm_source, 100), ''),
    nullif(left(p_utm_medium, 100), ''),
    nullif(left(p_utm_campaign, 120), ''),
    nullif(left(p_utm_content, 120), ''),
    nullif(left(p_utm_term, 120), ''),
    CASE WHEN p_device_type IN ('Mobile', 'Tablet', 'Desktop') THEN p_device_type ELSE 'Desktop' END,
    nullif(left(p_browser, 60), ''),
    nullif(left(p_os, 60), ''),
    nullif(left(p_timezone, 80), ''),
    nullif(left(p_region_hint, 80), '')
  )
  ON CONFLICT (session_id) DO NOTHING;

  INSERT INTO public.analytics_events (
    event_id, session_id, visitor_id, user_id, event_name, page_path, page_title,
    product_id, product_name, product_category, traffic_source,
    utm_source, utm_medium, utm_campaign, metadata
  ) VALUES (
    v_event_id, v_session_id, v_visitor_id, v_auth_uid, v_event_name, v_clean_path,
    nullif(left(p_page_title, 160), ''),
    nullif(left(p_product_id, 80), ''),
    nullif(left(p_product_name, 160), ''),
    nullif(left(p_product_category, 80), ''),
    coalesce(nullif(left(p_traffic_source, 60), ''), 'Direct'),
    nullif(left(p_utm_source, 100), ''),
    nullif(left(p_utm_medium, 100), ''),
    nullif(left(p_utm_campaign, 120), ''),
    v_meta
  )
  ON CONFLICT (event_id) DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN RETURN; END IF;

  UPDATE public.analytics_sessions
  SET
    user_id = CASE
      WHEN user_id IS NULL AND v_auth_uid IS NOT NULL AND visitor_id = v_visitor_id THEN v_auth_uid
      ELSE user_id
    END,
    last_seen_at = now(),
    ended_at = CASE WHEN v_event_name = 'logout' THEN now() ELSE ended_at END,
    duration_seconds = greatest(duration_seconds, v_dur),
    exit_page = coalesce(v_clean_path, exit_page),
    page_count = CASE WHEN v_event_name = 'page_view' THEN page_count + 1 ELSE page_count END,
    pages_visited = CASE
      WHEN v_event_name = 'page_view' AND v_clean_path IS NOT NULL AND jsonb_array_length(pages_visited) < 50
        THEN pages_visited || jsonb_build_array(v_clean_path)
      ELSE pages_visited
    END
  WHERE session_id = v_session_id;
END;
$$;

-- ── 2. Hardened update_analytics_heartbeat ──
CREATE OR REPLACE FUNCTION public.update_analytics_heartbeat(
  p_session_id TEXT,
  p_exit_page TEXT DEFAULT NULL,
  p_duration_seconds INTEGER DEFAULT 0
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session_id TEXT := left(trim(coalesce(p_session_id, '')), 64);
  v_exit_page TEXT := nullif(left(trim(coalesce(p_exit_page, '')), 250), '');
  v_auth_uid UUID := auth.uid();
  v_jwt_role TEXT := coalesce(auth.role(), '');
  v_is_privileged BOOLEAN := (v_jwt_role = 'service_role') OR (v_auth_uid IS NOT NULL AND public.is_hbl_admin());
BEGIN
  IF length(v_session_id) < 16 THEN
    RETURN;
  END IF;

  IF v_exit_page IS NOT NULL AND left(v_exit_page, 1) <> '/' THEN
    v_exit_page := NULL;
  END IF;

  UPDATE public.analytics_sessions
  SET
    last_seen_at = now(),
    exit_page = coalesce(v_exit_page, exit_page),
    duration_seconds = greatest(duration_seconds, least(86400, greatest(0, coalesce(p_duration_seconds, 0))))
  WHERE session_id = v_session_id
    AND ended_at IS NULL
    AND (
      user_id IS NULL
      OR user_id = v_auth_uid
      OR v_is_privileged
    );
END;
$$;

-- ── 3. Hardened upsert_abandoned_cart ──
CREATE OR REPLACE FUNCTION public.upsert_abandoned_cart(
  p_session_key TEXT,
  p_items JSONB,
  p_cart_value NUMERIC,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_email TEXT DEFAULT NULL,
  p_customer_phone TEXT DEFAULT NULL,
  p_consent BOOLEAN DEFAULT false,
  p_converted_order_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key TEXT := left(trim(coalesce(p_session_key, '')), 100);
  v_consent BOOLEAN := coalesce(p_consent, false);
  v_items JSONB := CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END;
  v_count INTEGER := coalesce(jsonb_array_length(v_items), 0);
  v_val NUMERIC(12,2) := greatest(0, coalesce(p_cart_value, 0));
  v_ord TEXT := nullif(left(trim(coalesce(p_converted_order_number, '')), 40), '');
  v_email TEXT := CASE WHEN v_consent THEN nullif(lower(left(trim(coalesce(p_customer_email, '')), 160)), '') ELSE NULL END;
  v_existing public.abandoned_carts%ROWTYPE;
  v_order_valid BOOLEAN := false;
  v_jwt_role TEXT := coalesce(auth.role(), '');
  v_auth_uid UUID := auth.uid();
  v_is_privileged BOOLEAN := (v_jwt_role = 'service_role') OR (v_auth_uid IS NOT NULL AND public.is_hbl_admin());
BEGIN
  IF length(v_key) < 16 THEN
    RETURN jsonb_build_object('ok', false);
  END IF;
  IF pg_column_size(v_items) > 16384 THEN
    v_items := '[]'::jsonb;
  END IF;

  -- Only allow marking a cart converted when referencing a real recent order
  IF v_ord IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.orders
      WHERE order_number = v_ord
        AND (v_is_privileged OR created_at >= now() - interval '2 hours')
    ) INTO v_order_valid;
    IF NOT v_order_valid THEN
      v_ord := NULL;
    END IF;
  END IF;

  SELECT * INTO v_existing FROM public.abandoned_carts WHERE session_key = v_key FOR UPDATE;
  IF FOUND THEN
    -- Never let untrusted callers modify an already-converted cart
    IF v_existing.status = 'converted' AND NOT v_is_privileged THEN
      RETURN jsonb_build_object('ok', true);
    END IF;
    -- Never let an unauthenticated caller clobber another consented customer's contact details
    IF NOT v_is_privileged
       AND v_existing.communication_consent
       AND v_existing.customer_email IS NOT NULL
       AND v_email IS NOT NULL
       AND lower(v_existing.customer_email) <> v_email THEN
      RETURN jsonb_build_object('ok', false);
    END IF;
  END IF;

  INSERT INTO public.abandoned_carts (
    session_key, customer_name, customer_email, customer_phone,
    communication_consent, items, item_count, cart_value,
    status, converted_order_number, last_activity_at
  ) VALUES (
    v_key,
    CASE WHEN v_consent THEN nullif(left(trim(coalesce(p_customer_name, '')), 120), '') ELSE NULL END,
    v_email,
    CASE WHEN v_consent THEN nullif(left(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g'), 15), '') ELSE NULL END,
    v_consent,
    v_items, v_count, v_val,
    CASE WHEN v_ord IS NOT NULL THEN 'converted' ELSE 'open' END,
    v_ord,
    now()
  )
  ON CONFLICT (session_key) DO UPDATE SET
    customer_name = CASE WHEN v_consent THEN coalesce(EXCLUDED.customer_name, abandoned_carts.customer_name) ELSE NULL END,
    customer_email = CASE WHEN v_consent THEN coalesce(EXCLUDED.customer_email, abandoned_carts.customer_email) ELSE NULL END,
    customer_phone = CASE WHEN v_consent THEN coalesce(EXCLUDED.customer_phone, abandoned_carts.customer_phone) ELSE NULL END,
    communication_consent = EXCLUDED.communication_consent,
    items = CASE WHEN v_ord IS NOT NULL THEN abandoned_carts.items ELSE EXCLUDED.items END,
    item_count = CASE WHEN v_ord IS NOT NULL THEN abandoned_carts.item_count ELSE EXCLUDED.item_count END,
    cart_value = CASE WHEN v_ord IS NOT NULL THEN abandoned_carts.cart_value ELSE EXCLUDED.cart_value END,
    status = CASE WHEN v_ord IS NOT NULL THEN 'converted' WHEN abandoned_carts.status = 'converted' THEN 'converted' ELSE abandoned_carts.status END,
    converted_order_number = coalesce(v_ord, abandoned_carts.converted_order_number),
    last_activity_at = now(),
    updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ── 4. Server-side 'order_created' analytics emission on real orders ──
CREATE OR REPLACE FUNCTION public.trg_fn_orders_emit_analytics()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session_id TEXT;
  v_visitor_id TEXT;
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    SELECT session_id, visitor_id INTO v_session_id, v_visitor_id
    FROM public.analytics_sessions
    WHERE user_id = NEW.user_id
    ORDER BY last_seen_at DESC
    LIMIT 1;

    IF FOUND THEN
      INSERT INTO public.analytics_events (
        event_id, session_id, visitor_id, user_id, event_name, page_path,
        traffic_source, utm_source, utm_medium, utm_campaign, metadata
      ) VALUES (
        'srv_ord_' || NEW.order_number,
        v_session_id,
        v_visitor_id,
        NEW.user_id,
        'order_created',
        '/cart.html',
        coalesce(nullif(NEW.traffic_source, ''), 'Direct'),
        nullif(NEW.utm_source, ''),
        nullif(NEW.utm_medium, ''),
        nullif(NEW.utm_campaign, ''),
        jsonb_build_object('order_number', NEW.order_number, 'total_amount', NEW.total_amount)
      )
      ON CONFLICT (event_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_emit_analytics ON public.orders;
CREATE TRIGGER trg_orders_emit_analytics
AFTER INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.trg_fn_orders_emit_analytics();

REVOKE ALL ON FUNCTION public.trg_fn_orders_emit_analytics() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_analytics_event(
  TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER,
  TEXT, TEXT, TEXT, JSONB
) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_analytics_heartbeat(TEXT, TEXT, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.upsert_abandoned_cart(TEXT, JSONB, NUMERIC, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO anon, authenticated, service_role;

COMMIT;
