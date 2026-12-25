-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 3 Order Workflow & Production Management
-- Migration: 20261225000007_phase3_orders_and_production.sql
--
-- Forward-only, additive, backward-compatible migration:
--   1. Extends public.orders with dispatch/cancellation/production columns:
--      shipping_amount, estimated_dispatch_date, cancellation_reason,
--      production_stage, production_assigned_to, production_started_at,
--      production_completed_at, estimated_completion_date, production_notes.
--   2. Expands orders.order_status CHECK constraint to support the 7-stage
--      workflow + refunded while preserving all legacy statuses.
--   3. Creates admin-only public.production_history audit table (RLS enabled).
--   4. Adds RPCs:
--      • public.admin_update_production(...) — strictly separate from payment
--      • public.admin_update_order_dispatch_meta(...) — keeps 9-arg RPC intact
--      • public.admin_bulk_update_order_status(...) — safe batch updates
--   5. Updates public.admin_update_order(...) to accept extended statuses.
--
-- Rollback instructions:
--   • DROP TABLE IF EXISTS public.production_history;
--   • DROP FUNCTION IF EXISTS public.admin_update_production(...);
--   • DROP FUNCTION IF EXISTS public.admin_update_order_dispatch_meta(...);
--   • DROP FUNCTION IF EXISTS public.admin_bulk_update_order_status(...);
--   • Columns on public.orders are additive/nullable/defaulted and safe to keep.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Additive dispatch & production columns on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipping_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  ADD COLUMN IF NOT EXISTS estimated_dispatch_date DATE,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS production_stage TEXT NOT NULL DEFAULT 'awaiting'
    CHECK (production_stage IN ('awaiting', 'in_production', 'quality_check', 'packing', 'completed', 'on_hold')),
  ADD COLUMN IF NOT EXISTS production_assigned_to TEXT,
  ADD COLUMN IF NOT EXISTS production_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS production_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS estimated_completion_date DATE,
  ADD COLUMN IF NOT EXISTS production_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_production_stage
  ON public.orders (production_stage, created_at DESC)
  WHERE order_status NOT IN ('cancelled', 'refunded');

-- 2. Expand order_status constraint (backward-compatible with all legacy statuses)
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_order_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_order_status_check
  CHECK (order_status IN (
    'pending', 'confirmed', 'processing', 'ready', 'completed', 'cancelled',
    'order_received', 'payment_confirmed', 'production_started', 'quality_check',
    'packed', 'shipped', 'delivered', 'refunded'
  )) NOT VALID;

-- 3. Dedicated Production History audit table (strictly admin-only)
CREATE TABLE IF NOT EXISTS public.production_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  old_stage TEXT,
  new_stage TEXT NOT NULL,
  assigned_to TEXT,
  note TEXT,
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_production_history_order
  ON public.production_history (order_id, changed_at DESC);

ALTER TABLE public.production_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.production_history FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_history TO authenticated, service_role;

DROP POLICY IF EXISTS "Admin full access production_history" ON public.production_history;
CREATE POLICY "Admin full access production_history"
  ON public.production_history
  FOR ALL
  TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- 4. Update admin_update_order to allow the extended 7-stage + refunded workflow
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
  v_redeem_tx public.bee_points_transactions%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_new_status TEXT;
  v_new_pay TEXT;
  v_new_courier TEXT;
  v_new_tracking_no TEXT;
  v_new_tracking_url TEXT;
  v_new_points INTEGER;
  v_note_parts TEXT[] := ARRAY[]::TEXT[];
  v_has_refund_tx BOOLEAN := false;
  v_is_cancel_like BOOLEAN;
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

  IF v_new_status NOT IN (
    'pending', 'confirmed', 'processing', 'ready', 'completed', 'cancelled',
    'order_received', 'payment_confirmed', 'production_started', 'quality_check',
    'packed', 'shipped', 'delivered', 'refunded'
  ) THEN
    RAISE EXCEPTION 'Invalid order status: %', v_new_status;
  END IF;
  IF v_new_pay NOT IN ('unpaid', 'pending', 'paid', 'refunded') THEN
    RAISE EXCEPTION 'Invalid payment status: %', v_new_pay;
  END IF;

  v_new_courier := CASE WHEN p_courier_name IS NOT NULL THEN nullif(trim(p_courier_name), '') ELSE v_ord.courier_name END;
  v_new_tracking_no := CASE WHEN p_tracking_number IS NOT NULL THEN nullif(trim(p_tracking_number), '') ELSE v_ord.tracking_number END;
  v_new_tracking_url := CASE WHEN p_tracking_url IS NOT NULL THEN nullif(trim(p_tracking_url), '') ELSE v_ord.tracking_url END;
  v_new_points := CASE WHEN p_bee_points_awarded IS NOT NULL THEN greatest(0, p_bee_points_awarded) ELSE coalesce(v_ord.bee_points_awarded, 0) END;

  IF v_new_tracking_url IS NOT NULL AND v_new_tracking_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Tracking URL must start with http:// or https://';
  END IF;

  v_is_cancel_like := v_new_status IN ('cancelled', 'refunded');

  -- On cancel/refund: restore stock, refund redeemed Bee Points (once), reverse coupon usage (once)
  IF v_is_cancel_like THEN
    IF v_ord.stock_deducted THEN
      FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND product_variation_id IS NOT NULL
      LOOP
        SELECT * INTO v_var FROM public.product_variations WHERE id = v_item.product_variation_id FOR UPDATE;
        IF FOUND THEN
          UPDATE public.product_variations SET stock_qty = stock_qty + v_item.quantity WHERE id = v_var.id;
          INSERT INTO public.inventory_adjustments (
            product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
          ) VALUES (
            v_var.id, v_item.quantity, v_var.stock_qty, v_var.stock_qty + v_item.quantity,
            'Order ' || v_new_status || ' — stock restored', v_ord.order_number, v_email
          );
        END IF;
      END LOOP;
      UPDATE public.orders SET stock_deducted = false WHERE id = p_order_id;
    END IF;

    IF coalesce(v_ord.points_redeemed, 0) > 0 THEN
      SELECT * INTO v_redeem_tx
      FROM public.bee_points_transactions
      WHERE order_id = p_order_id AND tx_type = 'redeem' AND points_delta < 0
      ORDER BY created_at DESC
      LIMIT 1;
      IF FOUND THEN
        SELECT EXISTS (
          SELECT 1 FROM public.bee_points_transactions
          WHERE order_id = p_order_id AND tx_type = 'refund' AND points_delta > 0
        ) INTO v_has_refund_tx;
        IF NOT v_has_refund_tx THEN
          UPDATE public.bee_points_customers
          SET points = points + abs(v_redeem_tx.points_delta), updated_at = now()
          WHERE id = v_redeem_tx.customer_id;
          INSERT INTO public.bee_points_transactions (
            customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
          ) VALUES (
            v_redeem_tx.customer_id, 'refund', abs(v_redeem_tx.points_delta), 0, v_ord.order_number, p_order_id,
            'Order ' || v_new_status || ' — redeemed Bee Points restored'
          );
          v_note_parts := array_append(v_note_parts, 'Bee Points restored: +' || abs(v_redeem_tx.points_delta));
        END IF;
      END IF;
    END IF;

    IF v_ord.coupon_code IS NOT NULL THEN
      UPDATE public.coupon_usages SET status = 'reversed', updated_at = now()
      WHERE order_id = p_order_id AND status = 'applied';
      IF FOUND THEN
        UPDATE public.coupons SET used_count = greatest(0, used_count - 1), updated_at = now()
        WHERE upper(code) = upper(v_ord.coupon_code);
        v_note_parts := array_append(v_note_parts, 'Coupon usage reversed: ' || v_ord.coupon_code);
      END IF;
    END IF;
  END IF;

  -- On reopen from cancel/refund: re-deduct stock
  IF v_ord.order_status IN ('cancelled', 'refunded') AND NOT v_is_cancel_like AND NOT v_ord.stock_deducted THEN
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

-- 5. Dispatch & cancellation metadata RPC (keeps 9-arg admin_update_order intact)
CREATE OR REPLACE FUNCTION public.admin_update_order_dispatch_meta(
  p_order_id UUID,
  p_estimated_dispatch_date DATE DEFAULT NULL,
  p_cancellation_reason TEXT DEFAULT NULL,
  p_shipping_amount NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.orders
  SET
    estimated_dispatch_date = p_estimated_dispatch_date,
    cancellation_reason = nullif(trim(coalesce(p_cancellation_reason, '')), ''),
    shipping_amount = CASE WHEN p_shipping_amount IS NOT NULL THEN greatest(0, p_shipping_amount) ELSE shipping_amount END,
    updated_at = now()
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  RETURN jsonb_build_object('ok', true, 'order_id', p_order_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_order_dispatch_meta(UUID, DATE, TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order_dispatch_meta(UUID, DATE, TEXT, NUMERIC) TO authenticated, service_role;

-- 6. Dedicated production stage updater (strictly separate from payment status)
CREATE OR REPLACE FUNCTION public.admin_update_production(
  p_order_id UUID,
  p_stage TEXT,
  p_assigned_to TEXT DEFAULT NULL,
  p_estimated_completion_date DATE DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_history_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_stage TEXT := lower(trim(coalesce(p_stage, '')));
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_assigned TEXT := nullif(trim(coalesce(p_assigned_to, '')), '');
  v_started TIMESTAMPTZ;
  v_completed TIMESTAMPTZ;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_stage NOT IN ('awaiting', 'in_production', 'quality_check', 'packing', 'completed', 'on_hold') THEN
    RAISE EXCEPTION 'Invalid production stage: %', v_stage;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_started := CASE
    WHEN v_stage IN ('in_production', 'quality_check', 'packing', 'completed') AND v_ord.production_started_at IS NULL THEN now()
    ELSE v_ord.production_started_at
  END;
  v_completed := CASE
    WHEN v_stage = 'completed' AND v_ord.production_completed_at IS NULL THEN now()
    WHEN v_stage <> 'completed' THEN NULL
    ELSE v_ord.production_completed_at
  END;

  UPDATE public.orders
  SET
    production_stage = v_stage,
    production_assigned_to = v_assigned,
    estimated_completion_date = p_estimated_completion_date,
    production_notes = nullif(trim(coalesce(p_notes, '')), ''),
    production_started_at = v_started,
    production_completed_at = v_completed,
    updated_at = now()
  WHERE id = p_order_id;

  IF v_stage IS DISTINCT FROM v_ord.production_stage
     OR v_assigned IS DISTINCT FROM v_ord.production_assigned_to
     OR nullif(trim(coalesce(p_history_note, '')), '') IS NOT NULL THEN
    INSERT INTO public.production_history (order_id, old_stage, new_stage, assigned_to, note, changed_by)
    VALUES (
      p_order_id,
      v_ord.production_stage,
      v_stage,
      v_assigned,
      coalesce(nullif(trim(coalesce(p_history_note, '')), ''), 'Production updated'),
      v_email
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'production_stage', v_stage,
    'production_started_at', v_started,
    'production_completed_at', v_completed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_production(UUID, TEXT, TEXT, DATE, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_production(UUID, TEXT, TEXT, DATE, TEXT, TEXT) TO authenticated, service_role;

-- 7. Bulk order status update (delegates to admin_update_order so stock/points stay atomic)
CREATE OR REPLACE FUNCTION public.admin_bulk_update_order_status(
  p_order_ids UUID[],
  p_order_status TEXT,
  p_note TEXT DEFAULT 'Bulk status update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_oid UUID;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_order_ids IS NULL OR array_length(p_order_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'updated', 0);
  END IF;
  IF array_length(p_order_ids, 1) > 100 THEN
    RAISE EXCEPTION 'Maximum 100 orders per bulk update';
  END IF;

  FOREACH v_oid IN ARRAY p_order_ids
  LOOP
    PERFORM public.admin_update_order(
      p_order_id := v_oid,
      p_order_status := p_order_status,
      p_status_note := p_note
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'updated', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_bulk_update_order_status(UUID[], TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_update_order_status(UUID[], TEXT, TEXT) TO authenticated, service_role;

COMMIT;
