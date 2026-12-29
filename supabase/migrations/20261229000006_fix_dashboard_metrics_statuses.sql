-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 3 Fix: BUG-013 (Dashboard & Daily Metrics Statuses)
--
-- Root Cause:
--   get_v2_dashboard_summary and get_daily_business_metrics only counted legacy
--   statuses (pending/confirmed/processing/ready/completed/cancelled), missing
--   Phase 3's 7-stage statuses and including 'refunded' orders in revenue,
--   valid_orders, and popular_themes / most_ordered_products.
--
-- Safe Fix:
--   Standardize status buckets across both RPCs, exclude ('cancelled','refunded')
--   from revenue/order totals/popular products, and exclude archived products
--   from active/total product counts.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.get_v2_dashboard_summary(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := greatest(1, least(365, coalesce(p_days, 30)));
  v_since TIMESTAMPTZ := now() - make_interval(days => v_days);
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jsonb_build_object(
    'days', v_days,
    'total_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since),
    'pending_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('pending', 'order_received')),
    'confirmed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('confirmed', 'processing', 'ready', 'payment_confirmed', 'production_started', 'quality_check', 'packed', 'shipped', 'completed', 'delivered')),
    'completed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('completed', 'delivered')),
    'cancelled_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('cancelled', 'refunded')),
    'revenue_paid', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND payment_status = 'paid' AND order_status NOT IN ('cancelled', 'refunded')),
    'revenue_pipeline', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND order_status NOT IN ('cancelled', 'refunded')),
    'failed_notifications', (
      (SELECT count(*) FROM public.notification_logs WHERE delivery_status = 'failed')
      + (SELECT count(*) FROM public.telegram_notifications WHERE status = 'failed')
    ),
    'total_customers', (SELECT count(*) FROM public.bee_points_customers),
    'total_bee_points', (SELECT coalesce(sum(points), 0) FROM public.bee_points_customers),
    'active_themes', (SELECT count(*) FROM public.products WHERE is_active = true AND is_archived = false AND category_slug = 'theme_books'),
    'total_themes', (SELECT count(*) FROM public.products WHERE is_archived = false AND category_slug = 'theme_books'),
    'active_products', (SELECT count(*) FROM public.products WHERE is_active = true AND is_archived = false),
    'total_products', (SELECT count(*) FROM public.products WHERE is_archived = false),
    'active_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true),
    'low_stock_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true AND stock_qty > 0 AND stock_qty <= low_stock_threshold),
    'out_of_stock_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true AND stock_qty = 0),
    'pending_reviews', (SELECT count(*) FROM public.customer_reviews WHERE status = 'pending'),
    'sessions', (SELECT count(*) FROM public.analytics_sessions WHERE started_at >= v_since),
    'unique_visitors', (SELECT count(DISTINCT visitor_id) FROM public.analytics_sessions WHERE started_at >= v_since),
    'page_views', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'page_view'),
    'form_submissions', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name IN ('order_form_submitted', 'order_created', 'order_placed')),
    'recent_orders', (
      SELECT coalesce(jsonb_agg(row_to_json(o)), '[]'::jsonb)
      FROM (
        SELECT id, order_number, customer_name, customer_phone, customer_email, order_status, payment_status, total_amount, traffic_source, created_at
        FROM public.orders
        ORDER BY created_at DESC
        LIMIT 6
      ) o
    ),
    'popular_themes', (
      SELECT coalesce(jsonb_agg(row_to_json(pt)), '[]'::jsonb)
      FROM (
        SELECT
          oi.product_name_snapshot AS name,
          count(*)::int AS orders,
          coalesce(sum(oi.quantity), 0)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_since AND o.order_status NOT IN ('cancelled', 'refunded')
        GROUP BY 1
        ORDER BY 3 DESC, 4 DESC
        LIMIT 6
      ) pt
    ),
    'top_sources', (
      SELECT coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source, count(*)::int AS visits
        FROM public.analytics_sessions
        WHERE started_at >= v_since
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 6
      ) s
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_dashboard_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_dashboard_summary(INTEGER) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_daily_business_metrics(p_date DATE DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date DATE := coalesce(p_date, ((now() AT TIME ZONE 'Asia/Kolkata')::date));
  v_start TIMESTAMPTZ := (v_date::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end TIMESTAMPTZ := ((v_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  v_total_orders BIGINT := 0;
  v_valid_orders BIGINT := 0;
  v_cancelled_orders BIGINT := 0;
  v_total_revenue NUMERIC(12,2) := 0;
  v_paid_revenue NUMERIC(12,2) := 0;
  v_new_customers BIGINT := 0;
  v_returning_customers BIGINT := 0;

  v_unique_visitors BIGINT := 0;
  v_total_sessions BIGINT := 0;
  v_logged_in_users BIGINT := 0;
  v_registrations BIGINT := 0;
  v_logins BIGINT := 0;
  v_product_views BIGINT := 0;
  v_add_to_cart BIGINT := 0;
  v_checkout_started BIGINT := 0;
  v_cart_sessions BIGINT := 0;
  v_converted_sessions BIGINT := 0;
  v_abandoned_carts BIGINT := 0;
  v_top_viewed JSONB := '[]'::jsonb;
  v_top_ordered JSONB := '[]'::jsonb;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE order_status NOT IN ('cancelled', 'refunded')),
    count(*) FILTER (WHERE order_status IN ('cancelled', 'refunded')),
    coalesce(sum(total_amount) FILTER (WHERE order_status NOT IN ('cancelled', 'refunded')), 0),
    coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid' AND order_status NOT IN ('cancelled', 'refunded')), 0)
  INTO v_total_orders, v_valid_orders, v_cancelled_orders, v_total_revenue, v_paid_revenue
  FROM public.orders
  WHERE created_at >= v_start AND created_at < v_end;

  WITH todays_customers AS (
    SELECT DISTINCT lower(customer_email) AS email
    FROM public.orders
    WHERE created_at >= v_start AND created_at < v_end AND order_status NOT IN ('cancelled', 'refunded')
  )
  SELECT
    count(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM public.orders p
      WHERE lower(p.customer_email) = tc.email
        AND p.created_at < v_start
        AND p.order_status NOT IN ('cancelled', 'refunded')
    )),
    count(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM public.orders p
      WHERE lower(p.customer_email) = tc.email
        AND p.created_at < v_start
        AND p.order_status NOT IN ('cancelled', 'refunded')
    ))
  INTO v_new_customers, v_returning_customers
  FROM todays_customers tc;

  SELECT
    count(DISTINCT visitor_id),
    count(DISTINCT session_id),
    count(DISTINCT user_id) FILTER (WHERE user_id IS NOT NULL)
  INTO v_unique_visitors, v_total_sessions, v_logged_in_users
  FROM public.analytics_sessions
  WHERE started_at >= v_start AND started_at < v_end;

  SELECT
    count(*) FILTER (WHERE event_name = 'registration'),
    count(*) FILTER (WHERE event_name = 'login'),
    count(*) FILTER (WHERE event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view')),
    count(*) FILTER (WHERE event_name IN ('add_to_cart') OR (event_name = 'cart_updated' AND coalesce(metadata->>'action', 'add') = 'add')),
    count(*) FILTER (WHERE event_name IN ('checkout_started', 'order_form_started'))
  INTO v_registrations, v_logins, v_product_views, v_add_to_cart, v_checkout_started
  FROM public.analytics_events
  WHERE created_at >= v_start AND created_at < v_end;

  WITH cart_s AS (
    SELECT DISTINCT session_id
    FROM public.analytics_events
    WHERE created_at >= v_start AND created_at < v_end
      AND (
        event_name IN ('add_to_cart', 'checkout_started')
        OR (event_name = 'cart_updated' AND coalesce(metadata->>'action', 'add') = 'add')
      )
  ),
  ordered_s AS (
    SELECT DISTINCT session_id
    FROM public.analytics_events
    WHERE created_at >= v_start AND created_at < v_end
      AND event_name IN ('order_created', 'order_placed', 'order_form_submitted')
  )
  SELECT
    (SELECT count(*) FROM cart_s),
    (SELECT count(*) FROM cart_s cs JOIN ordered_s os ON os.session_id = cs.session_id),
    (SELECT count(*) FROM cart_s cs WHERE NOT EXISTS (SELECT 1 FROM ordered_s os WHERE os.session_id = cs.session_id))
  INTO v_cart_sessions, v_converted_sessions, v_abandoned_carts;

  SELECT coalesce(jsonb_agg(row_to_json(tv)), '[]'::jsonb)
  INTO v_top_viewed
  FROM (
    SELECT
      coalesce(nullif(product_name, ''), nullif(product_id, ''), 'Unknown') AS name,
      count(*)::int AS views
    FROM public.analytics_events
    WHERE created_at >= v_start AND created_at < v_end
      AND event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view')
      AND coalesce(nullif(product_name, ''), nullif(product_id, '')) IS NOT NULL
    GROUP BY 1
    ORDER BY 2 DESC
    LIMIT 5
  ) tv;

  SELECT coalesce(jsonb_agg(row_to_json(tord)), '[]'::jsonb)
  INTO v_top_ordered
  FROM (
    SELECT
      oi.product_name_snapshot AS name,
      coalesce(sum(oi.quantity), 0)::int AS units,
      coalesce(sum(oi.total_price), 0)::numeric AS revenue
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.created_at >= v_start AND o.created_at < v_end
      AND o.order_status NOT IN ('cancelled', 'refunded')
    GROUP BY 1
    ORDER BY 2 DESC, 3 DESC
    LIMIT 5
  ) tord;

  RETURN jsonb_build_object(
    'report_date', v_date,
    'timezone', 'Asia/Kolkata',
    'total_orders', v_total_orders,
    'valid_orders', v_valid_orders,
    'cancelled_orders', v_cancelled_orders,
    'total_revenue', v_total_revenue,
    'paid_revenue', v_paid_revenue,
    'new_customers', v_new_customers,
    'returning_customers', v_returning_customers,
    'unique_visitors', v_unique_visitors,
    'total_sessions', v_total_sessions,
    'logged_in_users', v_logged_in_users,
    'logins', v_logins,
    'registrations', v_registrations,
    'product_views', v_product_views,
    'add_to_cart', v_add_to_cart,
    'checkout_started', v_checkout_started,
    'cart_sessions', v_cart_sessions,
    'converted_sessions', v_converted_sessions,
    'abandoned_carts', v_abandoned_carts,
    'visitor_to_cart_pct', CASE WHEN v_unique_visitors > 0 THEN round((v_cart_sessions::numeric / v_unique_visitors::numeric) * 100, 1) ELSE 0 END,
    'cart_to_order_pct', CASE WHEN v_cart_sessions > 0 THEN round((v_converted_sessions::numeric / v_cart_sessions::numeric) * 100, 1) ELSE 0 END,
    'checkout_conversion_pct', CASE WHEN v_checkout_started > 0 THEN round((v_valid_orders::numeric / v_checkout_started::numeric) * 100, 1) ELSE 0 END,
    'most_viewed_products', v_top_viewed,
    'most_ordered_products', v_top_ordered
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_daily_business_metrics(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_business_metrics(DATE) TO authenticated, service_role;

COMMIT;
