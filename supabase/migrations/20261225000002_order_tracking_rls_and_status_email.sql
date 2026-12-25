-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Order Tracking, Bee Points Awarded, Customer RLS &
-- Status Update Email Support
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Add tracking, Bee Points awarded & last update email timestamp to orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS courier_name TEXT,
  ADD COLUMN IF NOT EXISTS tracking_number TEXT,
  ADD COLUMN IF NOT EXISTS tracking_url TEXT,
  ADD COLUMN IF NOT EXISTS bee_points_awarded INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_customer_email_sent_at TIMESTAMPTZ;

-- 2. Allow 'email_status_update' in notification_logs (NOT VALID preserves legacy rows)
ALTER TABLE public.notification_logs
  DROP CONSTRAINT IF EXISTS notification_logs_notification_type_check;
ALTER TABLE public.notification_logs
  ADD CONSTRAINT notification_logs_notification_type_check
  CHECK (notification_type = ANY (ARRAY[
    'email_admin'::text,
    'email_customer'::text,
    'email_status_update'::text,
    'telegram_orders'::text
  ])) NOT VALID;

-- 3. Customer read-own RLS policies (strictly SELECT, own orders only)
DROP POLICY IF EXISTS "Customer reads own orders" ON public.orders;
CREATE POLICY "Customer reads own orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Customer reads own order items" ON public.order_items;
CREATE POLICY "Customer reads own order items"
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

DROP POLICY IF EXISTS "Customer reads own email status" ON public.notification_logs;
CREATE POLICY "Customer reads own email status"
  ON public.notification_logs
  FOR SELECT
  TO authenticated
  USING (
    notification_type IN ('email_customer', 'email_status_update')
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = notification_logs.order_id
        AND lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- 4. Upgrade admin_update_order to persist tracking & Bee Points awarded
--    Drop the old 5-arg signature so PostgREST resolves cleanly without overload ambiguity.
DROP FUNCTION IF EXISTS public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.admin_update_order(
  p_order_id UUID,
  p_order_status TEXT DEFAULT NULL,
  p_payment_status TEXT DEFAULT NULL,
  p_admin_notes TEXT DEFAULT NULL,
  p_status_note TEXT DEFAULT NULL,
  p_courier_name TEXT DEFAULT NULL,
  p_tracking_number TEXT DEFAULT NULL,
  p_tracking_url TEXT DEFAULT NULL,
  p_bee_points_awarded INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_item public.order_items%ROWTYPE;
  v_var public.product_variations%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_new_status TEXT;
  v_new_pay TEXT;
  v_new_courier TEXT;
  v_new_tracking_no TEXT;
  v_new_tracking_url TEXT;
  v_new_points INTEGER;
  v_note_parts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_new_status := coalesce(nullif(lower(trim(coalesce(p_order_status, ''))), ''), v_ord.order_status);
  v_new_pay := coalesce(nullif(lower(trim(coalesce(p_payment_status, ''))), ''), v_ord.payment_status);

  IF v_new_status NOT IN ('pending', 'confirmed', 'processing', 'ready', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid order status: %', v_new_status;
  END IF;
  IF v_new_pay NOT IN ('unpaid', 'pending', 'paid', 'refunded') THEN
    RAISE EXCEPTION 'Invalid payment status: %', v_new_pay;
  END IF;

  v_new_courier := CASE WHEN p_courier_name IS NOT NULL THEN nullif(trim(p_courier_name), '') ELSE v_ord.courier_name END;
  v_new_tracking_no := CASE WHEN p_tracking_number IS NOT NULL THEN nullif(trim(p_tracking_number), '') ELSE v_ord.tracking_number END;
  v_new_tracking_url := CASE WHEN p_tracking_url IS NOT NULL THEN nullif(trim(p_tracking_url), '') ELSE v_ord.tracking_url END;
  v_new_points := CASE WHEN p_bee_points_awarded IS NOT NULL THEN greatest(0, p_bee_points_awarded) ELSE coalesce(v_ord.bee_points_awarded, 0) END;

  -- Block non-http(s) tracking URLs defensively
  IF v_new_tracking_url IS NOT NULL AND v_new_tracking_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Tracking URL must start with http:// or https://';
  END IF;

  IF v_new_status = 'cancelled' AND v_ord.stock_deducted THEN
    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND product_variation_id IS NOT NULL
    LOOP
      SELECT * INTO v_var FROM public.product_variations WHERE id = v_item.product_variation_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.product_variations SET stock_qty = stock_qty + v_item.quantity WHERE id = v_var.id;
        INSERT INTO public.inventory_adjustments (
          product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
        ) VALUES (
          v_var.id, v_item.quantity, v_var.stock_qty, v_var.stock_qty + v_item.quantity,
          'Order cancelled — stock restored', v_ord.order_number, v_email
        );
      END IF;
    END LOOP;
    UPDATE public.orders SET stock_deducted = false WHERE id = p_order_id;
  END IF;

  IF v_ord.order_status = 'cancelled' AND v_new_status <> 'cancelled' AND NOT v_ord.stock_deducted THEN
    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND product_variation_id IS NOT NULL
    LOOP
      SELECT * INTO v_var FROM public.product_variations WHERE id = v_item.product_variation_id FOR UPDATE;
      IF FOUND THEN
        IF v_var.stock_qty < v_item.quantity THEN
          RAISE EXCEPTION 'Insufficient stock to reopen order for %', v_item.product_name_snapshot;
        END IF;
        UPDATE public.product_variations SET stock_qty = stock_qty - v_item.quantity WHERE id = v_var.id;
        INSERT INTO public.inventory_adjustments (
          product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
        ) VALUES (
          v_var.id, -v_item.quantity, v_var.stock_qty, v_var.stock_qty - v_item.quantity,
          'Order reopened — stock re-deducted', v_ord.order_number, v_email
        );
      END IF;
    END LOOP;
    UPDATE public.orders SET stock_deducted = true WHERE id = p_order_id;
  END IF;

  UPDATE public.orders
  SET
    order_status = v_new_status,
    payment_status = v_new_pay,
    admin_notes = CASE WHEN p_admin_notes IS NOT NULL THEN nullif(trim(p_admin_notes), '') ELSE admin_notes END,
    courier_name = v_new_courier,
    tracking_number = v_new_tracking_no,
    tracking_url = v_new_tracking_url,
    bee_points_awarded = v_new_points,
    updated_at = now()
  WHERE id = p_order_id;

  IF v_new_status IS DISTINCT FROM v_ord.order_status THEN
    v_note_parts := array_append(v_note_parts, coalesce(nullif(trim(coalesce(p_status_note, '')), ''), 'Status updated'));
  END IF;
  IF v_new_pay IS DISTINCT FROM v_ord.payment_status THEN
    v_note_parts := array_append(v_note_parts, 'Payment: ' || v_ord.payment_status || ' → ' || v_new_pay);
  END IF;
  IF v_new_tracking_no IS DISTINCT FROM v_ord.tracking_number AND v_new_tracking_no IS NOT NULL THEN
    v_note_parts := array_append(v_note_parts, 'Tracking: ' || coalesce(v_new_courier || ' ', '') || v_new_tracking_no);
  END IF;
  IF v_new_points IS DISTINCT FROM coalesce(v_ord.bee_points_awarded, 0) AND v_new_points > 0 THEN
    v_note_parts := array_append(v_note_parts, 'Bee Points awarded: ' || v_new_points);
  END IF;

  IF array_length(v_note_parts, 1) IS NOT NULL THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
    VALUES (p_order_id, v_ord.order_status, v_new_status, array_to_string(v_note_parts, ' · '), v_email);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'order_status', v_new_status,
    'payment_status', v_new_pay,
    'courier_name', v_new_courier,
    'tracking_number', v_new_tracking_no,
    'tracking_url', v_new_tracking_url,
    'bee_points_awarded', v_new_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO authenticated, service_role;
