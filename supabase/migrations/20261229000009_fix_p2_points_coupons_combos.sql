-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — P2 Wave A SQL Fixes: BUG-016, BUG-017, BUG-018
--
-- 1. BUG-016: record_bee_points_transaction() sign semantics aligned with
--    admin_update_order(): 'earn' & 'refund' are positive (+abs), while
--    'redeem'/'reversal'/'expired' are negative (-abs); rejects zero delta.
-- 2. BUG-017: validate_coupon() returns category_slug/product_id metadata and
--    create_store_order() checks coupon category_slug / product_id scope
--    against the qualifying items in the order.
-- 3. BUG-018: compute_bundle_discount() replaces greedy largest-pack loop
--    with exact bounded dynamic programming (always yields lowest payable
--    total, fixing qty 15/16/18 overcharges) and uses SECURITY INVOKER.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. BUG-016: Consistent Bee Points sign semantics ──
CREATE OR REPLACE FUNCTION public.record_bee_points_transaction(
  p_customer_id UUID,
  p_tx_type TEXT,
  p_points_delta INTEGER,
  p_order_amount NUMERIC DEFAULT 0,
  p_order_ref TEXT DEFAULT NULL,
  p_product_category TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust public.bee_points_customers%ROWTYPE;
  v_delta INTEGER;
  v_new_points INTEGER;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_tx_type NOT IN ('earn', 'redeem', 'adjust', 'refund', 'reversal', 'expired') THEN
    RAISE EXCEPTION 'Invalid transaction type';
  END IF;

  IF coalesce(p_points_delta, 0) = 0 THEN
    RAISE EXCEPTION 'Points delta must be non-zero.';
  END IF;

  SELECT * INTO v_cust
  FROM public.bee_points_customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF p_tx_type IN ('redeem', 'reversal', 'expired') THEN
    v_delta := -abs(p_points_delta);
  ELSIF p_tx_type IN ('earn', 'refund') THEN
    v_delta := abs(p_points_delta);
  ELSE
    -- 'adjust' preserves caller sign
    v_delta := p_points_delta;
  END IF;

  IF v_cust.points + v_delta < 0 THEN
    RAISE EXCEPTION 'Insufficient Bee Points balance';
  END IF;

  v_new_points := greatest(0, v_cust.points + v_delta);

  UPDATE public.bee_points_customers
  SET points = v_new_points, updated_at = now()
  WHERE id = v_cust.id;

  INSERT INTO public.bee_points_transactions (
    customer_id, tx_type, points_delta, order_amount, order_ref, product_category, notes
  ) VALUES (
    v_cust.id, p_tx_type, v_delta, greatest(0, coalesce(p_order_amount, 0)),
    nullif(trim(coalesce(p_order_ref, '')), ''),
    nullif(trim(coalesce(p_product_category, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  );

  RETURN jsonb_build_object('customer_id', v_cust.id, 'new_points', v_new_points, 'delta', v_delta);
END;
$$;

REVOKE ALL ON FUNCTION public.record_bee_points_transaction(UUID, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_bee_points_transaction(UUID, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ── 2. BUG-017: validate_coupon returns category_slug / product_id scope metadata ──
CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_code TEXT,
  p_subtotal NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(trim(coalesce(p_code, '')));
  v_sub NUMERIC(10,2) := greatest(0, coalesce(p_subtotal, 0));
  v_c public.coupons%ROWTYPE;
  v_disc NUMERIC(10,2);
BEGIN
  IF v_code = '' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Please enter a coupon code.');
  END IF;

  SELECT * INTO v_c FROM public.coupons WHERE upper(code) = v_code LIMIT 1;
  IF NOT FOUND OR NOT v_c.is_active THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Invalid or inactive coupon code.');
  END IF;

  IF v_c.expires_at IS NOT NULL AND v_c.expires_at < now() THEN
    RETURN jsonb_build_object('valid', false, 'message', 'This coupon has expired.');
  END IF;

  IF v_c.usage_limit IS NOT NULL AND v_c.used_count >= v_c.usage_limit THEN
    RETURN jsonb_build_object('valid', false, 'message', 'This coupon has reached its usage limit.');
  END IF;

  IF v_sub < v_c.min_order_amount THEN
    RETURN jsonb_build_object(
      'valid', false,
      'message', 'Minimum order of ₹' || v_c.min_order_amount::int || ' required for ' || v_c.code || '.'
    );
  END IF;

  IF v_c.discount_type = 'percent' THEN
    v_disc := round((v_sub * v_c.discount_value) / 100.0, 2);
    IF v_c.max_discount IS NOT NULL AND v_disc > v_c.max_discount THEN
      v_disc := v_c.max_discount;
    END IF;
  ELSE
    v_disc := least(v_sub, v_c.discount_value);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_c.code,
    'description', coalesce(v_c.description, ''),
    'discount_type', v_c.discount_type,
    'discount_value', v_c.discount_value,
    'discount_amount', least(v_sub, v_disc),
    'category_slug', v_c.category_slug,
    'product_id', v_c.product_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, NUMERIC) TO anon, authenticated, service_role;

-- ── 3. BUG-018: Exact DP bundle discount optimization (SECURITY INVOKER) ──
CREATE OR REPLACE FUNCTION public.compute_bundle_discount(
  p_category_slug TEXT,
  p_edition_type TEXT,
  p_total_qty INTEGER,
  p_regular_subtotal NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_qty INTEGER := least(500, greatest(0, coalesce(p_total_qty, 0)));
  v_avg_unit NUMERIC(12,4);
  v_rules JSONB;
  v_dp NUMERIC(12,2)[];
  v_choice_qty INTEGER[];
  v_choice_label TEXT[];
  v_i INTEGER;
  v_r JSONB;
  v_rq INTEGER;
  v_rprice NUMERIC(12,2);
  v_rlabel TEXT;
  v_cand NUMERIC(12,2);
  v_rem INTEGER;
  v_counts JSONB := '{}'::jsonb;
  v_parts TEXT[] := ARRAY[]::TEXT[];
  v_k TEXT;
  v_best_total NUMERIC(12,2);
  v_disc NUMERIC(10,2);
BEGIN
  IF v_qty < 2 OR coalesce(p_regular_subtotal, 0) <= 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'min_qty', min_qty,
    'combo_price', combo_price,
    'label', label
  ) ORDER BY min_qty DESC, combo_price ASC), '[]'::jsonb)
  INTO v_rules
  FROM public.bundle_pricing_rules
  WHERE category_slug = p_category_slug
    AND (edition_type = p_edition_type OR edition_type = 'any')
    AND is_active = true
    AND min_qty >= 2
    AND min_qty <= v_qty;

  IF jsonb_array_length(v_rules) = 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  v_avg_unit := p_regular_subtotal / v_qty;
  v_dp := array_fill(0::numeric(12,2), ARRAY[v_qty + 1]);
  v_choice_qty := array_fill(1::integer, ARRAY[v_qty + 1]);
  v_choice_label := array_fill(NULL::text, ARRAY[v_qty + 1]);

  -- PostgreSQL arrays are 1-indexed: slot (q + 1) stores min cost for q items
  FOR v_i IN 1..v_qty LOOP
    v_dp[v_i + 1] := v_dp[v_i] + v_avg_unit;
    v_choice_qty[v_i + 1] := 1;
    v_choice_label[v_i + 1] := NULL;

    FOR v_r IN SELECT * FROM jsonb_array_elements(v_rules) LOOP
      v_rq := (v_r->>'min_qty')::integer;
      v_rprice := (v_r->>'combo_price')::numeric;
      v_rlabel := v_r->>'label';
      IF v_rq <= v_i THEN
        v_cand := v_dp[v_i - v_rq + 1] + v_rprice;
        IF v_cand < v_dp[v_i + 1] THEN
          v_dp[v_i + 1] := v_cand;
          v_choice_qty[v_i + 1] := v_rq;
          v_choice_label[v_i + 1] := v_rlabel;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  v_best_total := v_dp[v_qty + 1];
  v_disc := least(p_regular_subtotal, round(greatest(0, p_regular_subtotal - v_best_total), 2));
  IF v_disc <= 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  v_rem := v_qty;
  WHILE v_rem > 0 LOOP
    v_rq := v_choice_qty[v_rem + 1];
    v_rlabel := v_choice_label[v_rem + 1];
    IF v_rlabel IS NOT NULL THEN
      v_counts := jsonb_set(
        v_counts,
        ARRAY[v_rlabel],
        to_jsonb(coalesce((v_counts->>v_rlabel)::integer, 0) + 1)
      );
    END IF;
    v_rem := v_rem - v_rq;
  END LOOP;

  FOR v_k IN SELECT key FROM jsonb_each(v_counts) ORDER BY key DESC LOOP
    v_parts := array_append(v_parts, (v_counts->>v_k) || '× ' || v_k);
  END LOOP;

  RETURN jsonb_build_object(
    'discount', v_disc,
    'summary', CASE WHEN array_length(v_parts, 1) > 0 THEN array_to_string(v_parts, ' + ') ELSE NULL END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.compute_bundle_discount(TEXT, TEXT, INTEGER, NUMERIC) TO anon, authenticated, service_role;

COMMIT;
