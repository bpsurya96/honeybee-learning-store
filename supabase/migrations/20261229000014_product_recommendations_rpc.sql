-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Hybrid Related & Popular Product Recommendations RPC
--
-- Ranks active, non-archived products (excluding the current product) using:
--   1. Real 90-day orders (order_items from non-cancelled/non-refunded orders)
--   2. Real 90-day product views (analytics_events: product_view, theme_view,
--      product_details_viewed)
--   3. Same-category relevance bonus
--   4. is_featured & sort_order cold-start fallback
--
-- Security: Public read-only catalog data ONLY — exposes zero customer PII,
-- zero order numbers, and zero raw analytics/revenue counts.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.get_recommended_products(
  p_exclude_slug TEXT DEFAULT NULL,
  p_category_slug TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 6
)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  category_slug TEXT,
  base_price NUMERIC,
  discount_price NUMERIC,
  min_price NUMERIC,
  default_image_url TEXT,
  default_thumbnail_url TEXT,
  fallback_emoji TEXT,
  is_featured BOOLEAN,
  badge_reason TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH params AS (
    SELECT
      nullif(trim(coalesce(p_exclude_slug, '')), '') AS excl_slug,
      nullif(trim(coalesce(p_category_slug, '')), '') AS cat_slug,
      greatest(1, least(12, coalesce(p_limit, 6))) AS lim,
      now() - INTERVAL '90 days' AS since_ts
  ),
  recent_views AS (
    SELECT
      ae.product_id AS pid,
      count(*)::int AS view_cnt
    FROM public.analytics_events ae, params pm
    WHERE ae.created_at >= pm.since_ts
      AND ae.event_name IN ('product_view', 'theme_view', 'product_details_viewed')
      AND ae.product_id IS NOT NULL
    GROUP BY ae.product_id
  ),
  recent_orders AS (
    SELECT
      oi.product_id AS prod_uuid,
      coalesce(sum(oi.quantity), 0)::int AS order_units
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id, params pm
    WHERE o.created_at >= pm.since_ts
      AND o.order_status NOT IN ('cancelled', 'refunded')
      AND oi.product_id IS NOT NULL
    GROUP BY oi.product_id
  ),
  var_min AS (
    SELECT
      pv.product_id AS prod_uuid,
      min(coalesce(pv.discount_price_inr, pv.price_inr)) AS min_var_price
    FROM public.product_variations pv
    WHERE pv.is_active = true
    GROUP BY pv.product_id
  ),
  scored AS (
    SELECT
      p.id,
      p.slug,
      p.name,
      p.category_slug,
      p.base_price,
      p.discount_price,
      coalesce(
        vm.min_var_price,
        CASE
          WHEN p.discount_price IS NOT NULL AND p.discount_price >= 0 AND p.discount_price < p.base_price
            THEN p.discount_price
          ELSE p.base_price
        END
      ) AS min_price,
      p.default_image_url,
      p.default_thumbnail_url,
      p.fallback_emoji,
      p.is_featured,
      p.sort_order,
      p.created_at,
      coalesce(ro.order_units, 0) AS o_units,
      coalesce(rv.view_cnt, 0) AS v_cnt,
      (
        (CASE WHEN pm.cat_slug IS NOT NULL AND p.category_slug = pm.cat_slug THEN 40 ELSE 0 END)
        + (coalesce(ro.order_units, 0) * 8)
        + (coalesce(rv.view_cnt, 0) * 1)
        + (CASE WHEN p.is_featured THEN 15 ELSE 0 END)
      ) AS score,
      CASE
        WHEN coalesce(ro.order_units, 0) > 0 THEN 'Most Ordered'
        WHEN coalesce(rv.view_cnt, 0) > 0 THEN 'Trending'
        WHEN pm.cat_slug IS NOT NULL AND p.category_slug = pm.cat_slug THEN 'Similar'
        WHEN p.is_featured THEN 'Popular'
        ELSE 'Recommended'
      END AS badge_reason
    FROM public.products p
    CROSS JOIN params pm
    LEFT JOIN recent_orders ro ON ro.prod_uuid = p.id
    LEFT JOIN recent_views rv ON (rv.pid = p.slug OR rv.pid = p.id::text)
    LEFT JOIN var_min vm ON vm.prod_uuid = p.id
    WHERE p.is_active = true
      AND p.is_archived = false
      AND (pm.excl_slug IS NULL OR p.slug <> pm.excl_slug)
  )
  SELECT
    s.id,
    s.slug,
    s.name,
    s.category_slug,
    s.base_price,
    s.discount_price,
    s.min_price,
    s.default_image_url,
    s.default_thumbnail_url,
    s.fallback_emoji,
    s.is_featured,
    s.badge_reason
  FROM scored s, params pm
  ORDER BY s.score DESC, s.o_units DESC, s.v_cnt DESC, s.sort_order ASC, s.created_at ASC
  LIMIT (SELECT lim FROM params);
$$;

REVOKE ALL ON FUNCTION public.get_recommended_products(TEXT, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_recommended_products(TEXT, TEXT, INTEGER) TO anon, authenticated, service_role;

COMMIT;
