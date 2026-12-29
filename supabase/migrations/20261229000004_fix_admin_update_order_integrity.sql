-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 3 Fix: BUG-004, BUG-008 & BUG-005 (admin_update_order)
--
-- Fixes inside public.admin_update_order(...):
--   1. BUG-004: On reopen from cancelled/refunded, re-debits refunded redeemed
--      Bee Points (checks sufficient balance; uses net ledger sum so repeated
--      cancel/reopen cycles stay exact) and re-applies reversed coupon_usages
--      (respecting usage_limit and incrementing coupons.used_count).
--   2. BUG-008: Syncs p_bee_points_awarded deltas atomically to
--      bee_points_customers.points + bee_points_transactions ('earn'/'reversal').
--      Reverses net awarded points on cancel/refund (clamped to current balance).
--   3. BUG-005: Restores/re-deducts product-level products.stock_qty for
--      variationless items (Ocean Kits, Return Gifts, Charts, etc.) and logs
--      to inventory_adjustments(product_id, ...).
--
-- Preserves exact 9-arg signature, SECURITY DEFINER, SET search_path = public,
-- is_hbl_admin() check, and REVOKE FROM PUBLIC, anon.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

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
  v_prod public.products%ROWTYPE;
  v_redeem_tx public.bee_points_transactions%ROWTYPE;
  v_bp_cust public.bee_points_customers%ROWTYPE;
  v_coupon_row public.coupons%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_new_status TEXT;
  v_new_pay TEXT;
  v_new_courier TEXT;
  v_new_tracking_no TEXT;
  v_new_tracking_url TEXT;
  v_new_points INTEGER;
  v_old_awarded INTEGER;
  v_award_delta INTEGER;
  v_net_redeem INTEGER := 0;
  v_net_earned INTEGER := 0;
  v_deduct INTEGER := 0;
  v_note_parts TEXT[] := ARRAY[]::TEXT[];
  v_is_cancel_like BOOLEAN;
  v_clean_phone TEXT;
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
  v_old_awarded := coalesce(v_ord.bee_points_awarded, 0);
  v_new_points := CASE WHEN p_bee_points_awarded IS NOT NULL THEN greatest(0, p_bee_points_awarded) ELSE v_old_awarded END;

  IF v_new_tracking_url IS NOT NULL AND v_new_tracking_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Tracking URL must start with http:// or https://';
  END IF;

  v_is_cancel_like := v_new_status IN ('cancelled', 'refunded');
  v_clean_phone := regexp_replace(coalesce(v_ord.customer_phone, ''), '[^0-9]', '', 'g');
  IF length(v_clean_phone) = 12 AND left(v_clean_phone, 2) = '91' THEN
    v_clean_phone := substr(v_clean_phone, 3);
  END IF;

  -- On cancel/refund: restore variation + product stock, refund redeemed points (net ledger),
  -- reverse earned bonus points (net ledger), and reverse coupon usage (once)
  IF v_is_cancel_like THEN
    IF v_ord.stock_deducted THEN
      FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id
      LOOP
        IF v_item.product_variation_id IS NOT NULL THEN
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
        ELSIF v_item.product_id IS NOT NULL THEN
          SELECT * INTO v_prod FROM public.products WHERE id = v_item.product_id FOR UPDATE;
          IF FOUND AND v_prod.stock_qty IS NOT NULL THEN
            UPDATE public.products SET stock_qty = stock_qty + v_item.quantity, updated_at = now() WHERE id = v_prod.id;
            INSERT INTO public.inventory_adjustments (
              product_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
            ) VALUES (
              v_prod.id, v_item.quantity, v_prod.stock_qty, v_prod.stock_qty + v_item.quantity,
              'Order ' || v_new_status || ' — stock restored', v_ord.order_number, v_email
            );
          END IF;
        END IF;
      END LOOP;
      UPDATE public.orders SET stock_deducted = false WHERE id = p_order_id;
    END IF;

    -- Restore net redeemed Bee Points (supports unlimited cancel/reopen cycles)
    IF coalesce(v_ord.points_redeemed, 0) > 0 THEN
      SELECT coalesce(sum(points_delta), 0)::integer INTO v_net_redeem
      FROM public.bee_points_transactions
      WHERE order_id = p_order_id AND tx_type IN ('redeem', 'refund');

      IF v_net_redeem < 0 THEN
        SELECT * INTO v_redeem_tx
        FROM public.bee_points_transactions
        WHERE order_id = p_order_id AND tx_type = 'redeem' AND points_delta < 0
        ORDER BY created_at DESC
        LIMIT 1;
        IF FOUND THEN
          UPDATE public.bee_points_customers
          SET points = points + abs(v_net_redeem), updated_at = now()
          WHERE id = v_redeem_tx.customer_id;
          INSERT INTO public.bee_points_transactions (
            customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
          ) VALUES (
            v_redeem_tx.customer_id, 'refund', abs(v_net_redeem), 0, v_ord.order_number, p_order_id,
            'Order ' || v_new_status || ' — redeemed Bee Points restored'
          );
          v_note_parts := array_append(v_note_parts, 'Bee Points restored: +' || abs(v_net_redeem));
        END IF;
      END IF;
    END IF;

    -- Reverse net earned bonus Bee Points linked to this order (clamped safely to balance)
    SELECT coalesce(sum(points_delta), 0)::integer INTO v_net_earned
    FROM public.bee_points_transactions
    WHERE order_id = p_order_id AND tx_type IN ('earn', 'reversal');
    IF v_net_earned > 0 THEN
      SELECT c.* INTO v_bp_cust
      FROM public.bee_points_transactions t
      JOIN public.bee_points_customers c ON c.id = t.customer_id
      WHERE t.order_id = p_order_id AND t.tx_type = 'earn'
      ORDER BY t.created_at DESC
      LIMIT 1
      FOR UPDATE OF c;
      IF FOUND THEN
        v_deduct := least(v_bp_cust.points, v_net_earned);
        IF v_deduct > 0 THEN
          UPDATE public.bee_points_customers
          SET points = points - v_deduct, updated_at = now()
          WHERE id = v_bp_cust.id;
          INSERT INTO public.bee_points_transactions (
            customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
          ) VALUES (
            v_bp_cust.id, 'reversal', -v_deduct, 0, v_ord.order_number, p_order_id,
            'Order ' || v_new_status || ' — awarded Bee Points reversed'
          );
          v_note_parts := array_append(v_note_parts, 'Awarded Bee Points reversed: -' || v_deduct);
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

  -- On reopen from cancel/refund: re-deduct stock, re-debit refunded redeemed points, re-apply coupon usage
  IF v_ord.order_status IN ('cancelled', 'refunded') AND NOT v_is_cancel_like THEN
    IF NOT v_ord.stock_deducted THEN
      FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id
      LOOP
        IF v_item.product_variation_id IS NOT NULL THEN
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
        ELSIF v_item.product_id IS NOT NULL THEN
          SELECT * INTO v_prod FROM public.products WHERE id = v_item.product_id FOR UPDATE;
          IF FOUND AND v_prod.stock_qty IS NOT NULL THEN
            IF v_prod.stock_qty < v_item.quantity THEN
              RAISE EXCEPTION 'Insufficient stock to reopen order for %', v_item.product_name_snapshot;
            END IF;
            UPDATE public.products SET stock_qty = stock_qty - v_item.quantity, updated_at = now() WHERE id = v_prod.id;
            INSERT INTO public.inventory_adjustments (
              product_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
            ) VALUES (
              v_prod.id, -v_item.quantity, v_prod.stock_qty, v_prod.stock_qty - v_item.quantity,
              'Order reopened — stock re-deducted', v_ord.order_number, v_email
            );
          END IF;
        END IF;
      END LOOP;
      UPDATE public.orders SET stock_deducted = true WHERE id = p_order_id;
    END IF;

    -- Re-debit refunded redeemed Bee Points (BUG-004)
    IF coalesce(v_ord.points_redeemed, 0) > 0 THEN
      SELECT coalesce(sum(points_delta), 0)::integer INTO v_net_redeem
      FROM public.bee_points_transactions
      WHERE order_id = p_order_id AND tx_type IN ('redeem', 'refund');

      IF v_net_redeem = 0 THEN
        SELECT * INTO v_redeem_tx
        FROM public.bee_points_transactions
        WHERE order_id = p_order_id AND tx_type = 'redeem' AND points_delta < 0
        ORDER BY created_at DESC
        LIMIT 1;
        IF FOUND THEN
          SELECT * INTO v_bp_cust FROM public.bee_points_customers WHERE id = v_redeem_tx.customer_id FOR UPDATE;
          IF FOUND THEN
            IF v_bp_cust.points < v_ord.points_redeemed THEN
              RAISE EXCEPTION 'Cannot reopen order: customer has insufficient Bee Points (%) to re-debit % redeemed points.',
                v_bp_cust.points, v_ord.points_redeemed;
            END IF;
            UPDATE public.bee_points_customers
            SET points = points - v_ord.points_redeemed, updated_at = now()
            WHERE id = v_bp_cust.id;
            INSERT INTO public.bee_points_transactions (
              customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
            ) VALUES (
              v_bp_cust.id, 'redeem', -v_ord.points_redeemed, v_ord.total_amount, v_ord.order_number, p_order_id,
              'Order reopened — redeemed Bee Points re-debited'
            );
            v_note_parts := array_append(v_note_parts, 'Bee Points re-debited: -' || v_ord.points_redeemed);
          END IF;
        END IF;
      END IF;
    END IF;

    -- Re-apply reversed coupon usage (BUG-004)
    IF v_ord.coupon_code IS NOT NULL THEN
      SELECT * INTO v_coupon_row FROM public.coupons WHERE upper(code) = upper(v_ord.coupon_code) FOR UPDATE;
      IF FOUND THEN
        IF EXISTS (SELECT 1 FROM public.coupon_usages WHERE order_id = p_order_id AND status = 'reversed') THEN
          IF v_coupon_row.usage_limit IS NOT NULL AND v_coupon_row.used_count >= v_coupon_row.usage_limit THEN
            RAISE EXCEPTION 'Cannot reopen order: coupon % usage limit has been reached.', v_coupon_row.code;
          END IF;
          UPDATE public.coupon_usages SET status = 'applied', updated_at = now()
          WHERE order_id = p_order_id AND status = 'reversed';
          UPDATE public.coupons SET used_count = used_count + 1, updated_at = now()
          WHERE code = v_coupon_row.code;
          v_note_parts := array_append(v_note_parts, 'Coupon usage re-applied: ' || v_coupon_row.code);
        END IF;
      END IF;
    END IF;
  END IF;

  -- Sync Bee Points Awarded deltas to bee_points_customers & bee_points_transactions (BUG-008)
  v_award_delta := v_new_points - v_old_awarded;
  IF NOT v_is_cancel_like AND v_award_delta <> 0 THEN
    SELECT * INTO v_bp_cust
    FROM public.bee_points_customers
    WHERE (v_ord.customer_email IS NOT NULL AND lower(email) = lower(v_ord.customer_email))
       OR (length(v_clean_phone) = 10 AND mobile = v_clean_phone)
    ORDER BY CASE WHEN v_ord.customer_email IS NOT NULL AND lower(email) = lower(v_ord.customer_email) THEN 0 ELSE 1 END,
             updated_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND AND v_award_delta > 0 AND length(v_clean_phone) = 10 THEN
      INSERT INTO public.bee_points_customers (name, mobile, email, points, total_orders, total_spent)
      VALUES (coalesce(nullif(trim(v_ord.customer_name), ''), 'Customer'), v_clean_phone, nullif(lower(trim(v_ord.customer_email)), ''), 0, 0, 0)
      RETURNING * INTO v_bp_cust;
    END IF;

    IF v_bp_cust.id IS NOT NULL THEN
      IF v_award_delta > 0 THEN
        UPDATE public.bee_points_customers
        SET points = points + v_award_delta, updated_at = now()
        WHERE id = v_bp_cust.id;
        INSERT INTO public.bee_points_transactions (
          customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
        ) VALUES (
          v_bp_cust.id, 'earn', v_award_delta, v_ord.total_amount, v_ord.order_number, p_order_id,
          'Awarded via Admin Orders (' || v_email || ')'
        );
        v_note_parts := array_append(v_note_parts, 'Bee Points credited: +' || v_award_delta);
      ELSE
        v_deduct := least(v_bp_cust.points, abs(v_award_delta));
        IF v_deduct > 0 THEN
          UPDATE public.bee_points_customers
          SET points = points - v_deduct, updated_at = now()
          WHERE id = v_bp_cust.id;
          INSERT INTO public.bee_points_transactions (
            customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
          ) VALUES (
            v_bp_cust.id, 'reversal', -v_deduct, 0, v_ord.order_number, p_order_id,
            'Awarded Bee Points adjusted via Admin Orders (' || v_email || ')'
          );
          v_note_parts := array_append(v_note_parts, 'Bee Points adjusted: -' || v_deduct);
        END IF;
      END IF;
    ELSIF v_award_delta > 0 THEN
      -- Do not claim points were awarded if no wallet exists / phone invalid
      RAISE EXCEPTION 'Cannot award Bee Points: no Bee Points customer found and order phone is not a valid 10-digit mobile.';
    END IF;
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

COMMIT;
