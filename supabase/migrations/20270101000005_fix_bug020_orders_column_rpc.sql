-- ═══════════════════════════════════════════════════════════
-- QA-Audit V2 — BUG-020 Fix: Stop exposing internal orders columns
--   (admin_notes, production_notes, production_assigned_to,
--    cancellation_reason, idempotency_key, traffic_source, utm_*,
--    landing_page) to customers via PostgREST.
-- Note: Admins also authenticate as Postgres role `authenticated`, so
-- column-level REVOKE would break Admin Portal. Instead, expose a
-- whitelisted SECURITY DEFINER RPC get_my_orders() for customers
-- and restrict direct public.orders SELECT RLS to admins.
-- ═══════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_orders()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := lower(trim(coalesce(auth.jwt()->>'email', '')));
  v_uid UUID := auth.uid();
  v_out JSONB;
BEGIN
  IF NOT public.is_auth_email_verified() OR v_email = '' THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT coalesce(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_out
  FROM (
    SELECT
      o.created_at,
      jsonb_build_object(
        'id', o.id,
        'order_number', o.order_number,
        'customer_name', o.customer_name,
        'customer_email', o.customer_email,
        'customer_phone', o.customer_phone,
        'billing_address', o.billing_address,
        'customer_notes', o.customer_notes,
        'order_status', o.order_status,
        'payment_status', o.payment_status,
        'payment_method', o.payment_method,
        'subtotal_amount', o.subtotal_amount,
        'combo_discount', o.combo_discount,
        'combo_summary', o.combo_summary,
        'coupon_code', o.coupon_code,
        'coupon_discount', o.coupon_discount,
        'manual_discount', o.manual_discount,
        'points_redeemed', o.points_redeemed,
        'points_discount', o.points_discount,
        'packing_amount', o.packing_amount,
        'shipping_amount', o.shipping_amount,
        'total_amount', o.total_amount,
        'bee_points_awarded', o.bee_points_awarded,
        'courier_name', o.courier_name,
        'tracking_number', o.tracking_number,
        'tracking_url', o.tracking_url,
        'estimated_dispatch_date', o.estimated_dispatch_date,
        'created_at', o.created_at,
        'order_items', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', oi.id,
            'item_kind', oi.item_kind,
            'product_name_snapshot', oi.product_name_snapshot,
            'material', oi.material,
            'product_type', oi.product_type,
            'age_band', oi.age_band,
            'child_age', oi.child_age,
            'child_name', oi.child_name,
            'child_photo_path', oi.child_photo_path,
            'has_photo_attachment', oi.has_photo_attachment,
            'quantity', oi.quantity,
            'unit_price', oi.unit_price,
            'total_price', oi.total_price,
            'customization_details', oi.customization_details
          ) ORDER BY oi.created_at ASC)
          FROM public.order_items oi
          WHERE oi.order_id = o.id
        ), '[]'::jsonb),
        'notification_logs', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'notification_type', nl.notification_type,
            'delivery_status', nl.delivery_status,
            'sent_at', nl.sent_at
          ))
          FROM public.notification_logs nl
          WHERE nl.order_id = o.id
            AND nl.notification_type IN ('email_customer', 'email_status_update')
        ), '[]'::jsonb)
      ) AS row_json
    FROM public.orders o
    WHERE (v_uid IS NOT NULL AND o.user_id = v_uid)
       OR lower(o.customer_email) = v_email
  ) sub;

  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_orders() TO authenticated, service_role;

-- Drop direct customer SELECT policy on public.orders so internal columns are never exposed via PostgREST
DROP POLICY IF EXISTS "Customer reads own orders" ON public.orders;

COMMIT;
