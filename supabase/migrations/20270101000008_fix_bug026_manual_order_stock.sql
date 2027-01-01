-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — QA-Audit V2 Fix: BUG-026 (Manual Order Stock Symmetry)
--
-- Fixes:
--   1. admin_create_manual_order(p_payload JSONB):
--      - Accepts optional product_variation_id per item.
--      - Accepts optional deduct_stock boolean (default false so custom quotes
--        do not fail on stock). When true, deducts variation/product stock,
--        writes inventory_adjustments, and sets orders.stock_deducted = true.
--   2. admin_update_order(...):
--      - On reopen from cancelled/refunded, skips stock re-deduction for manual
--        orders (whatsapp/instagram/phone/direct/other) that never had stock
--        deducted/restored (prevents phantom stock drain on cancel -> reopen).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_create_manual_order(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_admin_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_name TEXT := left(trim(coalesce(p_payload->>'customer_name', '')), 120);
  v_email TEXT := lower(left(trim(coalesce(p_payload->>'customer_email', '')), 160));
  v_phone_raw TEXT := regexp_replace(coalesce(p_payload->>'customer_phone', ''), '[^0-9]', '', 'g');
  v_phone TEXT;
  v_billing_addr TEXT := nullif(left(trim(coalesce(p_payload->>'billing_address', '')), 1000), '');
  v_notes TEXT := nullif(left(trim(coalesce(p_payload->>'customer_notes', '')), 1500), '');
  v_pay_method TEXT := nullif(left(trim(coalesce(p_payload->>'payment_method', 'UPI TRANSACTION')), 120), '');
  v_source TEXT := lower(trim(coalesce(p_payload->>'order_source', 'whatsapp')));
  v_status TEXT := lower(trim(coalesce(p_payload->>'order_status', 'order_received')));
  v_pay_status TEXT := lower(trim(coalesce(p_payload->>'payment_status', 'unpaid')));
  v_packing NUMERIC(10,2) := greatest(0, round(coalesce(nullif(p_payload->>'packing_amount', '')::numeric, 0), 2));
  v_shipping NUMERIC(10,2) := greatest(0, round(coalesce(nullif(p_payload->>'shipping_amount', '')::numeric, 0), 2));
  v_discount NUMERIC(10,2) := greatest(0, round(coalesce(nullif(p_payload->>'manual_discount', '')::numeric, 0), 2));
  v_deduct_stock BOOLEAN := coalesce((p_payload->>'deduct_stock')::boolean, false);
  v_did_deduct BOOLEAN := false;
  v_items JSONB := p_payload->'items';

  v_order_id UUID;
  v_order_number TEXT;
  v_idem TEXT := 'admin-' || gen_random_uuid()::text;
  v_subtotal NUMERIC(10,2) := 0;
  v_total NUMERIC(10,2) := 0;
  v_item JSONB;
  v_item_name TEXT;
  v_item_kind TEXT;
  v_prod_id UUID;
  v_var_id UUID;
  v_var public.product_variations%ROWTYPE;
  v_prod public.products%ROWTYPE;
  v_edition TEXT;
  v_age_band TEXT;
  v_child_name TEXT;
  v_qty INTEGER;
  v_unit_price NUMERIC(10,2);
  v_line_total NUMERIC(10,2);
  v_existing_uid UUID;
  v_account_exists BOOLEAN := false;
  v_notif_admin TEXT;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  IF v_name = '' THEN RAISE EXCEPTION 'Customer name is required.'; END IF;
  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Valid customer Gmail / email is required.'; END IF;
  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN v_phone := substr(v_phone_raw, 3);
  ELSIF length(v_phone_raw) = 14 AND left(v_phone_raw, 4) = '0091' THEN v_phone := substr(v_phone_raw, 5);
  ELSIF length(v_phone_raw) = 11 AND left(v_phone_raw, 1) = '0' THEN v_phone := substr(v_phone_raw, 2);
  ELSE v_phone := v_phone_raw;
  END IF;
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN RAISE EXCEPTION 'Valid 10-digit mobile number is required.'; END IF;
  IF v_billing_addr IS NULL THEN RAISE EXCEPTION 'Billing address is required.'; END IF;
  IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN RAISE EXCEPTION 'Add at least one order item.'; END IF;
  IF jsonb_array_length(v_items) > 30 THEN RAISE EXCEPTION 'Maximum 30 items per order.'; END IF;

  IF v_source NOT IN ('whatsapp', 'instagram', 'phone', 'direct', 'other') THEN
    v_source := 'whatsapp';
  END IF;
  IF v_status NOT IN ('pending', 'order_received', 'payment_confirmed', 'confirmed', 'processing', 'production_started', 'quality_check', 'packed', 'ready', 'shipped', 'delivered', 'completed') THEN
    v_status := 'order_received';
  END IF;
  IF v_pay_status NOT IN ('unpaid', 'pending', 'paid', 'refunded') THEN
    v_pay_status := 'unpaid';
  END IF;

  SELECT id INTO v_existing_uid FROM auth.users WHERE lower(email) = v_email LIMIT 1;
  v_account_exists := (v_existing_uid IS NOT NULL);

  v_order_number := public.next_hb_order_number();

  INSERT INTO public.orders (
    order_number, idempotency_key, user_id,
    customer_name, customer_email, customer_phone, billing_address,
    payment_method, order_source, traffic_source,
    subtotal_amount, manual_discount, packing_amount, shipping_amount, total_amount,
    order_status, payment_status, customer_notes, stock_deducted
  ) VALUES (
    v_order_number, v_idem, v_existing_uid,
    v_name, v_email, v_phone, v_billing_addr,
    v_pay_method, v_source, initcap(v_source),
    0, v_discount, v_packing, v_shipping, 0,
    v_status, v_pay_status, v_notes, false
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
  LOOP
    v_item_name := left(trim(coalesce(v_item->>'name', '')), 200);
    IF v_item_name = '' THEN
      RAISE EXCEPTION 'Each order item must have a product name.';
    END IF;
    v_item_kind := lower(trim(coalesce(nullif(v_item->>'item_kind', ''), 'custom')));
    IF v_item_kind !~ '^[a-z0-9][a-z0-9_-]{0,63}$' THEN v_item_kind := 'custom'; END IF;
    v_prod_id := CASE WHEN (v_item->>'product_id') ~* '^[0-9a-f-]{36}$' THEN (v_item->>'product_id')::uuid ELSE NULL END;
    v_var_id := CASE WHEN (v_item->>'product_variation_id') ~* '^[0-9a-f-]{36}$' THEN (v_item->>'product_variation_id')::uuid ELSE NULL END;
    v_edition := CASE WHEN lower(trim(coalesce(v_item->>'product_type', ''))) = 'customized' THEN 'customized' ELSE 'standard' END;
    v_age_band := nullif(left(trim(coalesce(v_item->>'age_band', '')), 40), '');
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_unit_price := round(coalesce((v_item->>'unit_price')::numeric, -1), 2);
    IF v_qty < 1 OR v_qty > 500 THEN RAISE EXCEPTION 'Item quantity must be between 1 and 500.'; END IF;
    IF v_unit_price < 0 THEN RAISE EXCEPTION 'Item unit price must be 0 or greater.'; END IF;

    -- Optional stock deduction when explicitly requested
    IF v_deduct_stock THEN
      IF v_var_id IS NOT NULL THEN
        SELECT * INTO v_var FROM public.product_variations WHERE id = v_var_id FOR UPDATE;
        IF FOUND THEN
          IF v_var.stock_qty < v_qty THEN
            RAISE EXCEPTION 'Insufficient stock for % (have %, need %).', v_item_name, v_var.stock_qty, v_qty;
          END IF;
          UPDATE public.product_variations SET stock_qty = stock_qty - v_qty WHERE id = v_var.id;
          INSERT INTO public.inventory_adjustments (
            product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
          ) VALUES (
            v_var.id, -v_qty, v_var.stock_qty, v_var.stock_qty - v_qty,
            'Manual order created — stock deducted', v_order_number, v_admin_email
          );
          v_did_deduct := true;
          IF v_prod_id IS NULL THEN v_prod_id := v_var.product_id; END IF;
        END IF;
      ELSIF v_prod_id IS NOT NULL THEN
        SELECT * INTO v_prod FROM public.products WHERE id = v_prod_id FOR UPDATE;
        IF FOUND AND v_prod.stock_qty IS NOT NULL THEN
          IF v_prod.stock_qty < v_qty THEN
            RAISE EXCEPTION 'Insufficient stock for % (have %, need %).', v_item_name, v_prod.stock_qty, v_qty;
          END IF;
          UPDATE public.products SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_prod.id;
          INSERT INTO public.inventory_adjustments (
            product_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
          ) VALUES (
            v_prod.id, -v_qty, v_prod.stock_qty, v_prod.stock_qty - v_qty,
            'Manual order created — stock deducted', v_order_number, v_admin_email
          );
          v_did_deduct := true;
        END IF;
      END IF;
    END IF;

    v_line_total := round(v_qty * v_unit_price, 2);
    v_subtotal := v_subtotal + v_line_total;

    INSERT INTO public.order_items (
      order_id, item_kind, product_id, product_variation_id,
      product_name_snapshot, product_type, age_band, child_name,
      quantity, unit_price, total_price, customization_details
    ) VALUES (
      v_order_id, v_item_kind, v_prod_id, v_var_id,
      v_item_name, v_edition, v_age_band, v_child_name,
      v_qty, v_unit_price, v_line_total, '{}'::jsonb
    );
  END LOOP;

  v_discount := least(v_subtotal, v_discount);
  v_total := greatest(0, v_subtotal - v_discount + v_packing + v_shipping);

  UPDATE public.orders
  SET subtotal_amount = v_subtotal,
      manual_discount = v_discount,
      total_amount = v_total,
      stock_deducted = v_did_deduct
  WHERE id = v_order_id;

  IF v_existing_uid IS NOT NULL THEN
    INSERT INTO public.customer_profiles AS cp (auth_user_id, email, full_name, mobile, address, mobile_updated_at, updated_at)
    VALUES (
      v_existing_uid,
      v_email,
      v_name,
      CASE WHEN v_phone ~ '^[0-9]{10}$' THEN v_phone ELSE NULL END,
      v_billing_addr,
      CASE WHEN v_phone ~ '^[0-9]{10}$' THEN now() ELSE NULL END,
      now()
    )
    ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
      SET address = v_billing_addr,
          full_name = COALESCE(nullif(trim(cp.full_name), ''), v_name),
          mobile = COALESCE(nullif(trim(cp.mobile), ''), CASE WHEN v_phone ~ '^[0-9]{10}$' THEN v_phone ELSE NULL END),
          updated_at = now();
  END IF;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (
    v_order_id, NULL, v_status,
    'Manual order created (' || initcap(v_source) || CASE WHEN v_did_deduct THEN ', stock deducted' ELSE '' END || ')',
    v_admin_email
  );

  SELECT coalesce(nullif(value_json->>'admin_order_email', ''), 'support@honeybeelearning.co.in')
  INTO v_notif_admin
  FROM public.store_settings WHERE key = 'notification_config';

  INSERT INTO public.notification_logs (order_id, notification_type, recipient, delivery_status)
  VALUES
    (v_order_id, 'email_admin', coalesce(v_notif_admin, 'support@honeybeelearning.co.in'), 'pending'),
    (v_order_id, 'email_customer', v_email, 'pending'),
    (v_order_id, 'telegram_orders', 'telegram:orders', 'pending')
  ON CONFLICT (order_id, notification_type) DO NOTHING;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'idempotency_key', v_idem,
    'account_exists', v_account_exists,
    'stock_deducted', v_did_deduct,
    'subtotal_amount', v_subtotal,
    'manual_discount', v_discount,
    'packing_amount', v_packing,
    'shipping_amount', v_shipping,
    'total_amount', v_total,
    'created_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_manual_order(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_manual_order(JSONB) TO authenticated, service_role;

-- Patch reopen block in admin_update_order to skip stock deduction on non-deducted manual orders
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
  v_unrecredited INTEGER := 0;
  v_deduct INTEGER := 0;
  v_cust_coupon_uses INTEGER := 0;
  v_should_rededuct BOOLEAN := true;
  v_note_parts TEXT[] := ARRAY[]::TEXT[];
  v_is_cancel_like BOOLEAN;
  v_was_cancel_like BOOLEAN;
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

  v_was_cancel_like := v_ord.order_status IN ('cancelled', 'refunded');
  v_is_cancel_like := v_new_status IN ('cancelled', 'refunded');
  v_clean_phone := regexp_replace(coalesce(v_ord.customer_phone, ''), '[^0-9]', '', 'g');
  IF length(v_clean_phone) = 12 AND left(v_clean_phone, 2) = '91' THEN
    v_clean_phone := substr(v_clean_phone, 3);
  END IF;

  IF v_is_cancel_like THEN
    v_new_points := 0;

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

    IF NOT v_was_cancel_like THEN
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

  IF v_was_cancel_like AND NOT v_is_cancel_like THEN
    IF NOT v_ord.stock_deducted THEN
      -- BUG-026: Skip stock re-deduction for manual orders that never deducted stock
      v_should_rededuct := true;
      IF coalesce(v_ord.order_source, '') IN ('whatsapp', 'instagram', 'phone', 'direct', 'other') THEN
        SELECT EXISTS (
          SELECT 1 FROM public.inventory_adjustments
          WHERE order_ref = v_ord.order_number
            AND reason LIKE 'Order % — stock restored'
        ) INTO v_should_rededuct;
      END IF;

      IF v_should_rededuct THEN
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
    END IF;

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

    SELECT -coalesce(sum(points_delta), 0)::integer INTO v_unrecredited
    FROM public.bee_points_transactions
    WHERE order_id = p_order_id
      AND (
        (tx_type = 'reversal' AND notes LIKE 'Order % — awarded Bee Points reversed')
        OR (tx_type = 'earn' AND notes LIKE 'Order reopened — awarded Bee Points re-credited')
      );

    IF v_unrecredited > 0 THEN
      SELECT c.* INTO v_bp_cust
      FROM public.bee_points_transactions t
      JOIN public.bee_points_customers c ON c.id = t.customer_id
      WHERE t.order_id = p_order_id AND t.tx_type = 'reversal'
        AND t.notes LIKE 'Order % — awarded Bee Points reversed'
      ORDER BY t.created_at DESC
      LIMIT 1
      FOR UPDATE OF c;

      IF FOUND THEN
        UPDATE public.bee_points_customers
        SET points = points + v_unrecredited, updated_at = now()
        WHERE id = v_bp_cust.id;
        INSERT INTO public.bee_points_transactions (
          customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes
        ) VALUES (
          v_bp_cust.id, 'earn', v_unrecredited, v_ord.total_amount, v_ord.order_number, p_order_id,
          'Order reopened — awarded Bee Points re-credited'
        );
        v_note_parts := array_append(v_note_parts, 'Awarded Bee Points re-credited: +' || v_unrecredited);
        IF p_bee_points_awarded IS NULL OR p_bee_points_awarded = v_old_awarded THEN
          v_new_points := v_unrecredited;
        END IF;
        v_old_awarded := v_unrecredited;
      END IF;
    END IF;

    IF v_ord.coupon_code IS NOT NULL THEN
      SELECT * INTO v_coupon_row FROM public.coupons WHERE upper(code) = upper(v_ord.coupon_code) FOR UPDATE;
      IF FOUND THEN
        IF EXISTS (SELECT 1 FROM public.coupon_usages WHERE order_id = p_order_id AND status = 'reversed') THEN
          IF v_coupon_row.expires_at IS NOT NULL AND v_coupon_row.expires_at < now() THEN
            RAISE EXCEPTION 'Cannot reopen order: coupon % has expired.', v_coupon_row.code;
          END IF;
          IF v_coupon_row.usage_limit IS NOT NULL AND v_coupon_row.used_count >= v_coupon_row.usage_limit THEN
            RAISE EXCEPTION 'Cannot reopen order: coupon % usage limit has been reached.', v_coupon_row.code;
          END IF;
          IF v_coupon_row.per_customer_limit IS NOT NULL THEN
            SELECT count(*)::integer INTO v_cust_coupon_uses
            FROM public.coupon_usages
            WHERE upper(coupon_code) = upper(v_coupon_row.code)
              AND status = 'applied'
              AND (
                (v_ord.customer_email IS NOT NULL AND lower(customer_email) = lower(v_ord.customer_email))
                OR (length(v_clean_phone) = 10 AND customer_phone = v_clean_phone)
              );
            IF v_cust_coupon_uses >= v_coupon_row.per_customer_limit THEN
              RAISE EXCEPTION 'Cannot reopen order: customer has already reached the per-customer limit (%) for coupon %.',
                v_coupon_row.per_customer_limit, v_coupon_row.code;
            END IF;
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
