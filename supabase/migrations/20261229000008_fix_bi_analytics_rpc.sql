-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 4 Fix: BUG-014 (BI Analytics RPC)
--
-- Fixes inside public.get_v2_bi_analytics(p_from, p_to, p_source):
--   1. Adds 'product_view' (emitted by js/product-dynamic.js) to all 3 view
--      event filters so unified catalog product views are counted accurately.
--   2. Applies v_src (p_source) filter consistently across all subqueries
--      (ai_sources, products_sales, products_viewed, categories, age_groups,
--      editions, devices, browsers).
--   3. Excludes cancelled/refunded orders from summary.conversion_rate
--      numerator (v_total_orders - v_cancelled_orders).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.get_v2_bi_analytics(
  p_from TIMESTAMPTZ,
  p_to TIMESTAMPTZ,
  p_source TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_from TIMESTAMPTZ := coalesce(p_from, now() - interval '30 days');
  v_to TIMESTAMPTZ := coalesce(p_to, now());
  v_src TEXT := nullif(trim(coalesce(p_source, '')), '');

  v_visitors BIGINT;
  v_sessions BIGINT;
  v_returning_sessions BIGINT;
  v_product_views BIGINT;
  v_add_to_cart BIGINT;
  v_checkout_started BIGINT;

  v_total_orders BIGINT;
  v_valid_orders BIGINT;
  v_completed_orders BIGINT;
  v_pending_orders BIGINT;
  v_cancelled_orders BIGINT;
  v_revenue NUMERIC(12,2);
  v_revenue_paid NUMERIC(12,2);
  v_aov NUMERIC(12,2);

  v_unique_buyers BIGINT;
  v_repeat_buyers BIGINT;
  v_new_buyers BIGINT;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_src = 'all' THEN v_src := NULL; END IF;

  SELECT
    count(*),
    count(DISTINCT visitor_id),
    count(*) FILTER (WHERE is_returning = true)
  INTO v_sessions, v_visitors, v_returning_sessions
  FROM public.analytics_sessions
  WHERE started_at >= v_from AND started_at <= v_to
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT
    count(*) FILTER (WHERE event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view', 'theme_selected')),
    count(*) FILTER (WHERE event_name = 'add_to_cart'),
    count(*) FILTER (WHERE event_name IN ('checkout_started', 'order_form_started'))
  INTO v_product_views, v_add_to_cart, v_checkout_started
  FROM public.analytics_events
  WHERE created_at >= v_from AND created_at <= v_to
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT
    count(*),
    count(*) FILTER (WHERE order_status IN ('completed', 'delivered')),
    count(*) FILTER (WHERE order_status IN ('pending', 'order_received')),
    count(*) FILTER (WHERE order_status IN ('cancelled', 'refunded')),
    coalesce(sum(total_amount) FILTER (WHERE order_status NOT IN ('cancelled', 'refunded')), 0),
    coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid' AND order_status NOT IN ('cancelled', 'refunded')), 0)
  INTO v_total_orders, v_completed_orders, v_pending_orders, v_cancelled_orders, v_revenue, v_revenue_paid
  FROM public.orders
  WHERE created_at >= v_from AND created_at <= v_to
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  v_valid_orders := greatest(0, v_total_orders - v_cancelled_orders);
  v_aov := CASE WHEN v_valid_orders > 0
    THEN round(v_revenue / v_valid_orders, 2)
    ELSE 0 END;

  WITH buyer_counts AS (
    SELECT
      lower(coalesce(nullif(customer_phone, ''), customer_email)) AS buyer_key,
      count(*) AS ord_cnt
    FROM public.orders
    WHERE created_at >= v_from AND created_at <= v_to
      AND order_status NOT IN ('cancelled', 'refunded')
      AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
    GROUP BY 1
  ),
  prior_buyers AS (
    SELECT DISTINCT lower(coalesce(nullif(customer_phone, ''), customer_email)) AS buyer_key
    FROM public.orders
    WHERE created_at < v_from AND order_status NOT IN ('cancelled', 'refunded')
  )
  SELECT
    count(*),
    count(*) FILTER (WHERE bc.ord_cnt >= 2 OR pb.buyer_key IS NOT NULL),
    count(*) FILTER (WHERE bc.ord_cnt = 1 AND pb.buyer_key IS NULL)
  INTO v_unique_buyers, v_repeat_buyers, v_new_buyers
  FROM buyer_counts bc
  LEFT JOIN prior_buyers pb ON pb.buyer_key = bc.buyer_key;

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'visitors', v_visitors,
      'sessions', v_sessions,
      'returning_sessions', v_returning_sessions,
      'product_views', v_product_views,
      'add_to_cart', v_add_to_cart,
      'checkout_started', v_checkout_started,
      'total_orders', v_total_orders,
      'completed_orders', v_completed_orders,
      'pending_orders', v_pending_orders,
      'cancelled_orders', v_cancelled_orders,
      'revenue', v_revenue,
      'revenue_paid', v_revenue_paid,
      'aov', v_aov,
      'unique_buyers', v_unique_buyers,
      'new_buyers', v_new_buyers,
      'repeat_buyers', v_repeat_buyers,
      'repeat_pct', CASE WHEN v_unique_buyers > 0 THEN round((v_repeat_buyers::numeric / v_unique_buyers) * 100, 1) ELSE 0 END,
      'conversion_rate', CASE WHEN v_visitors > 0 THEN round((v_valid_orders::numeric / v_visitors) * 100, 2) ELSE 0 END,
      'avg_order_frequency', CASE WHEN v_unique_buyers > 0 THEN round((v_valid_orders::numeric / v_unique_buyers), 2) ELSE 0 END
    ),
    'funnel', jsonb_build_array(
      jsonb_build_object('stage', 'Website Visitors', 'count', v_visitors),
      jsonb_build_object('stage', 'Product Views', 'count', v_product_views),
      jsonb_build_object('stage', 'Add to Cart', 'count', v_add_to_cart),
      jsonb_build_object('stage', 'Checkout Started', 'count', v_checkout_started),
      jsonb_build_object('stage', 'Orders Completed', 'count', v_completed_orders)
    ),
    'sources', (
      SELECT coalesce(jsonb_agg(row_to_json(src_row) ORDER BY src_row.revenue DESC, src_row.visitors DESC), '[]'::jsonb)
      FROM (
        WITH sess AS (
          SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source,
                 count(DISTINCT visitor_id)::int AS visitors,
                 count(*)::int AS sessions
          FROM public.analytics_sessions
          WHERE started_at >= v_from AND started_at <= v_to
            AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
          GROUP BY 1
        ),
        ev AS (
          SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source,
                 count(*) FILTER (WHERE event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view', 'theme_selected'))::int AS views
          FROM public.analytics_events
          WHERE created_at >= v_from AND created_at <= v_to
            AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
          GROUP BY 1
        ),
        ord AS (
          SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source,
                 count(*) FILTER (WHERE order_status NOT IN ('cancelled', 'refunded'))::int AS orders,
                 coalesce(sum(total_amount) FILTER (WHERE order_status NOT IN ('cancelled', 'refunded')), 0)::numeric AS revenue
          FROM public.orders
          WHERE created_at >= v_from AND created_at <= v_to
            AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
          GROUP BY 1
        ),
        keys AS (
          SELECT source FROM sess UNION SELECT source FROM ev UNION SELECT source FROM ord
        )
        SELECT
          k.source,
          coalesce(s.visitors, 0) AS visitors,
          coalesce(s.sessions, 0) AS sessions,
          coalesce(e.views, 0) AS views,
          coalesce(o.orders, 0) AS orders,
          coalesce(o.revenue, 0) AS revenue,
          CASE WHEN coalesce(s.visitors, 0) > 0
            THEN round((coalesce(o.orders, 0)::numeric / s.visitors) * 100, 2)
            ELSE 0 END AS conv_rate
        FROM keys k
        LEFT JOIN sess s ON s.source = k.source
        LEFT JOIN ev e ON e.source = k.source
        LEFT JOIN ord o ON o.source = k.source
      ) src_row
    ),
    'ai_sources', (
      SELECT coalesce(jsonb_agg(row_to_json(ai) ORDER BY ai.visitors DESC), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(traffic_source, ''), 'Unknown') AS source,
          count(DISTINCT visitor_id)::int AS visitors,
          count(*)::int AS sessions,
          string_agg(DISTINCT nullif(referrer_domain, ''), ', ') AS referrers
        FROM public.analytics_sessions
        WHERE started_at >= v_from AND started_at <= v_to
          AND traffic_source IN ('ChatGPT Search', 'Gemini AI', 'Perplexity AI', 'Copilot AI', 'Claude AI')
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) ai
    ),
    'products_sales', (
      SELECT coalesce(jsonb_agg(row_to_json(pr) ORDER BY pr.revenue DESC), '[]'::jsonb)
      FROM (
        SELECT
          oi.product_name_snapshot AS product,
          coalesce(oi.item_kind, 'other') AS category,
          sum(oi.quantity)::int AS units,
          count(DISTINCT o.id)::int AS orders,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_from AND o.created_at <= v_to
          AND o.order_status NOT IN ('cancelled', 'refunded')
          AND (v_src IS NULL OR coalesce(nullif(o.traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1, 2
        LIMIT 20
      ) pr
    ),
    'products_viewed', (
      SELECT coalesce(jsonb_agg(row_to_json(pv) ORDER BY pv.views DESC), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(product_name, ''), product_id, 'Unknown') AS product,
          coalesce(nullif(product_category, ''), 'general') AS category,
          count(*)::int AS views
        FROM public.analytics_events
        WHERE created_at >= v_from AND created_at <= v_to
          AND event_name IN ('product_view', 'product_details_viewed', 'product_page_view', 'theme_view', 'theme_selected')
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1, 2
        LIMIT 15
      ) pv
    ),
    'categories', (
      SELECT coalesce(jsonb_agg(row_to_json(cat) ORDER BY cat.revenue DESC), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(oi.item_kind, 'other') AS category,
          sum(oi.quantity)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_from AND o.created_at <= v_to
          AND o.order_status NOT IN ('cancelled', 'refunded')
          AND (v_src IS NULL OR coalesce(nullif(o.traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) cat
    ),
    'age_groups', (
      SELECT coalesce(jsonb_agg(row_to_json(ag) ORDER BY ag.units DESC), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(oi.age_band, ''), 'Not specified') AS age_group,
          sum(oi.quantity)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_from AND o.created_at <= v_to
          AND o.order_status NOT IN ('cancelled', 'refunded')
          AND (v_src IS NULL OR coalesce(nullif(o.traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) ag
    ),
    'editions', (
      SELECT coalesce(jsonb_agg(row_to_json(ed) ORDER BY ed.revenue DESC), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(oi.product_type, ''), 'standard') AS edition,
          sum(oi.quantity)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_from AND o.created_at <= v_to
          AND o.order_status NOT IN ('cancelled', 'refunded')
          AND (v_src IS NULL OR coalesce(nullif(o.traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) ed
    ),
    'daily', (
      SELECT coalesce(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::jsonb)
      FROM (
        SELECT
          to_char(date_trunc('day', started_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS day,
          count(*)::int AS sessions,
          count(DISTINCT visitor_id)::int AS visitors,
          coalesce(sum(page_count), 0)::int AS page_views
        FROM public.analytics_sessions
        WHERE started_at >= v_from AND started_at <= v_to
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) d
    ),
    'devices', (
      SELECT coalesce(jsonb_agg(row_to_json(dv) ORDER BY dv.count DESC), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(device_type, ''), 'Unknown') AS name, count(*)::int AS count
        FROM public.analytics_sessions
        WHERE started_at >= v_from AND started_at <= v_to
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) dv
    ),
    'browsers', (
      SELECT coalesce(jsonb_agg(row_to_json(br) ORDER BY br.count DESC), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(browser, ''), 'Unknown') AS name, count(*)::int AS count
        FROM public.analytics_sessions
        WHERE started_at >= v_from AND started_at <= v_to
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
        LIMIT 8
      ) br
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_bi_analytics(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_bi_analytics(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated, service_role;

COMMIT;
