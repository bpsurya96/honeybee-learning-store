-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — P3 & P4 Hardening and Drift Fixes
--
-- 1. BUG-033: Prevent unauthenticated callers from spoofing auth/profile
--    events ('login', 'logout', 'registration', 'profile_updated') in
--    record_analytics_event().
-- 2. BUG-034: Validate raw-material 'adjustment' deltas (reject 0 and reject
--    adjustments that would drop stock below 0 instead of silently clamping).
-- 3. BUG-035: Add SET search_path = public on public.set_updated_at().
-- 4. BUG-038: Update stale store_settings.loyalty_rules.redemption_channel
--    from 'Order Form Notes' to 'Cart Checkout' and separate duplicate
--    product_categories.sort_order = 10 between theme_books and activity.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. BUG-033: Block anon spoofing of auth/profile analytics events ──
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
  v_inserted UUID;
BEGIN
  IF v_event_id = '' OR v_session_id = '' OR v_visitor_id = '' OR v_event_name = '' THEN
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

  -- Require authenticated JWT for account-lifecycle analytics events
  IF v_event_name IN ('login', 'logout', 'registration', 'profile_updated') AND v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required for % event', v_event_name USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(v_meta) <> 'object' OR pg_column_size(v_meta) > 2048 THEN
    RAISE EXCEPTION 'Invalid metadata payload' USING ERRCODE = '22023';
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
    user_id = coalesce(user_id, v_auth_uid),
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

-- ── 2. BUG-034: Validate raw material adjustments (no silent clamping) ──
CREATE OR REPLACE FUNCTION public.admin_record_material_movement(
  p_material_id UUID,
  p_movement_type TEXT,
  p_qty NUMERIC,
  p_unit_cost NUMERIC DEFAULT 0,
  p_vendor TEXT DEFAULT NULL,
  p_reference TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mat public.raw_materials%ROWTYPE;
  v_type TEXT := lower(trim(coalesce(p_movement_type, '')));
  v_qty NUMERIC(12,2) := coalesce(p_qty, 0);
  v_delta NUMERIC(12,2);
  v_new NUMERIC(12,2);
  v_uc NUMERIC(12,2) := greatest(0, coalesce(p_unit_cost, 0));
  v_total NUMERIC(12,2);
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_type NOT IN ('purchase', 'consumption', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid movement type: %', v_type;
  END IF;
  IF v_type IN ('purchase', 'consumption') AND v_qty <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than 0';
  END IF;
  IF v_type = 'adjustment' AND v_qty = 0 THEN
    RAISE EXCEPTION 'Adjustment quantity cannot be 0';
  END IF;

  SELECT * INTO v_mat FROM public.raw_materials WHERE id = p_material_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raw material not found';
  END IF;

  IF v_type = 'purchase' THEN
    v_delta := abs(v_qty);
    v_new := v_mat.current_qty + v_delta;
    v_total := round(v_delta * v_uc, 2);
  ELSIF v_type = 'consumption' THEN
    v_delta := -abs(v_qty);
    v_new := v_mat.current_qty + v_delta;
    IF v_new < 0 THEN
      RAISE EXCEPTION 'Insufficient % stock (have %, trying to consume %)', v_mat.name, v_mat.current_qty, abs(v_delta);
    END IF;
    v_total := round(abs(v_delta) * coalesce(nullif(v_uc, 0), v_mat.unit_cost), 2);
  ELSE
    v_delta := v_qty;
    IF v_mat.current_qty + v_delta < 0 THEN
      RAISE EXCEPTION 'Adjustment would result in negative stock for % (have %, delta %)', v_mat.name, v_mat.current_qty, v_delta;
    END IF;
    v_new := v_mat.current_qty + v_delta;
    v_total := 0;
  END IF;

  UPDATE public.raw_materials
  SET current_qty = v_new,
      unit_cost = CASE WHEN v_type = 'purchase' AND v_uc > 0 THEN v_uc ELSE unit_cost END,
      supplier_name = CASE WHEN v_type = 'purchase' AND nullif(trim(coalesce(p_vendor, '')), '') IS NOT NULL THEN trim(p_vendor) ELSE supplier_name END,
      updated_at = now()
  WHERE id = p_material_id;

  INSERT INTO public.raw_material_movements (
    material_id, movement_type, qty_delta, previous_qty, new_qty,
    unit_cost, total_cost, vendor, reference, note, created_by
  ) VALUES (
    p_material_id, v_type, v_delta, v_mat.current_qty, v_new,
    v_uc, v_total, nullif(trim(coalesce(p_vendor, '')), ''),
    nullif(trim(coalesce(p_reference, '')), ''),
    nullif(trim(coalesce(p_note, '')), ''),
    v_email
  );

  RETURN jsonb_build_object(
    'ok', true,
    'material_id', p_material_id,
    'previous_qty', v_mat.current_qty,
    'new_qty', v_new,
    'delta', v_delta
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_material_movement(UUID, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_material_movement(UUID, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ── 3. BUG-035: Pin search_path on set_updated_at trigger helper ──
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ── 4. BUG-038: Update stale loyalty redemption_channel & category sort_order ──
UPDATE public.store_settings
SET value_json = jsonb_set(value_json, '{redemption_channel}', '"Cart Checkout"'::jsonb, true),
    updated_at = now()
WHERE key = 'loyalty_rules'
  AND coalesce(value_json->>'redemption_channel', '') IN ('', 'Order Form Notes');

UPDATE public.product_categories
SET sort_order = 11,
    updated_at = now()
WHERE slug = 'activity'
  AND sort_order = 10
  AND EXISTS (SELECT 1 FROM public.product_categories WHERE slug = 'theme_books' AND sort_order = 10);

COMMIT;
