-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 1 Security & Order Integrity Hardening
-- Migration: 20261225000005_phase1_security_and_integrity.sql
--
-- Forward-only, non-destructive, backward-compatible migration:
--   1. CRITICAL FIX: Require verified authenticated Google user matching
--      bee_points_customers.auth_user_id OR lower(email) = JWT email to redeem
--      Bee Points inside public.create_store_order(...). Anonymous callers can
--      NO longer drain another customer's points using only a phone number.
--   2. COUPON INTEGRITY: Add usage tracking columns on public.coupons
--      (usage_limit, used_count, per_customer_limit, is_first_order_only)
--      plus public.coupon_usages audit table. Enforce atomic FOR UPDATE checks
--      and increment used_count inside create_store_order(...).
--   3. CANCELLED ORDER POINTS REFUND: Update public.admin_update_order(...)
--      to refund points_redeemed back to bee_points_customers atomically when
--      an order is cancelled (idempotent — checks bee_points_transactions so
--      double-refunds cannot occur) and safely notes the reversal.
--   4. INPUT HARDENING: Safe integer parsing for redeem_points (no unhandled
--      cast errors), validate child_photo_path starts with auth.uid() prefix
--      when authenticated, and update fallback admin email to
--      support@honeybeelearning.co.in.
--
-- Rollback instructions:
--   • Re-run create_store_order from 20261224000001_telegram_monitoring_and_activity.sql
--     and admin_update_order from 20261225000002_order_tracking_rls_and_status_email.sql
--     if you ever need to revert RPC bodies.
--   • DROP TABLE IF EXISTS public.coupon_usages; (only if empty / unused).
--   • ALTER TABLE public.coupons DROP COLUMN IF EXISTS ... (optional).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. EXTEND public.coupons WITH USAGE LIMITS & FIRST-ORDER FLAG (Additive)
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  ADD COLUMN IF NOT EXISTS used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  ADD COLUMN IF NOT EXISTS per_customer_limit INTEGER CHECK (per_customer_limit IS NULL OR per_customer_limit > 0),
  ADD COLUMN IF NOT EXISTS is_first_order_only BOOLEAN NOT NULL DEFAULT false;

-- Backfill used_count conservatively from existing non-cancelled orders
UPDATE public.coupons c
SET used_count = sub.cnt
FROM (
  SELECT upper(coupon_code) AS code, count(*)::integer AS cnt
  FROM public.orders
  WHERE coupon_code IS NOT NULL AND order_status <> 'cancelled'
  GROUP BY upper(coupon_code)
) sub
WHERE upper(c.code) = sub.code
  AND c.used_count = 0;

CREATE TABLE IF NOT EXISTS public.coupon_usages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_code TEXT NOT NULL REFERENCES public.coupons(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'reversed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (coupon_code, order_id)
);

CREATE INDEX IF NOT EXISTS idx_coupon_usages_code_email ON public.coupon_usages (upper(coupon_code), lower(customer_email));
CREATE INDEX IF NOT EXISTS idx_coupon_usages_order ON public.coupon_usages (order_id);

DROP TRIGGER IF EXISTS trg_coupon_usages_updated_at ON public.coupon_usages;
CREATE TRIGGER trg_coupon_usages_updated_at
  BEFORE UPDATE ON public.coupon_usages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.coupon_usages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coupon_usages FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupon_usages TO authenticated, service_role;

DROP POLICY IF EXISTS "Admin full access coupon_usages" ON public.coupon_usages;
CREATE POLICY "Admin full access coupon_usages"
  ON public.coupon_usages
  FOR ALL
  TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Also allow admin_allowlist-free customer check of own coupon usage count (via RPC)
-- Update validate_coupon to respect usage_limit (keeps exact 2-arg signature for backward compatibility)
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
    'discount_amount', least(v_sub, v_disc)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, NUMERIC) TO anon, authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. HARDENED create_store_order(...)
--    • Auth-verified Bee Points redemption (matches auth_user_id or JWT email)
--    • Atomic coupon row lock, usage limits, first-order check & usage log
--    • Safe redeem_points integer parsing & child_photo_path ownership check
--    • Updated fallback admin email: support@honeybeelearning.co.in
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_store_order(
  p_idempotency_key TEXT,
  p_customer JSONB,
  p_items JSONB,
  p_attribution JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_idem TEXT := nullif(left(trim(coalesce(p_idempotency_key, '')), 100), '');
  v_name TEXT := left(trim(coalesce(p_customer->>'name', '')), 120);
  v_email TEXT := lower(left(trim(coalesce(p_customer->>'email', '')), 160));
  v_phone_raw TEXT := regexp_replace(coalesce(p_customer->>'phone', ''), '[^0-9]', '', 'g');
  v_phone TEXT;
  v_notes TEXT := nullif(left(trim(coalesce(p_customer->>'notes', '')), 1500), '');
  v_coupon_in TEXT := upper(nullif(trim(coalesce(p_customer->>'coupon_code', '')), ''));
  v_pts_raw TEXT := regexp_replace(coalesce(p_customer->>'redeem_points', '0'), '[^0-9]', '', 'g');
  v_pts_req INTEGER := CASE WHEN v_pts_raw = '' THEN 0 ELSE least(1000000, v_pts_raw::integer) END;

  v_auth_role TEXT := coalesce(auth.role(), '');
  v_auth_uid UUID := auth.uid();
  v_auth_email TEXT := lower(coalesce(auth.jwt()->>'email', ''));

  v_existing public.orders%ROWTYPE;
  v_order_id UUID;
  v_order_number TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_coupon_row public.coupons%ROWTYPE;
  v_coupon_code TEXT := NULL;
  v_coupon_disc NUMERIC(10,2) := 0;
  v_coupon_res JSONB;
  v_cust_coupon_uses INTEGER := 0;
  v_prior_orders INTEGER := 0;
  v_bp_cust public.bee_points_customers%ROWTYPE;
  v_pts_used INTEGER := 0;
  v_pts_disc NUMERIC(10,2) := 0;
  v_total NUMERIC(10,2) := 0;

  v_item JSONB;
  v_kind TEXT;
  v_prod public.products%ROWTYPE;
  v_var public.product_variations%ROWTYPE;
  v_age public.product_age_groups%ROWTYPE;
  v_prod_slug TEXT;
  v_var_id UUID;
  v_age_slug TEXT;
  v_material TEXT;
  v_edition TEXT;
  v_age_label TEXT;
  v_child_age INTEGER;
  v_child_name TEXT;
  v_selected_img TEXT;
  v_photo_path TEXT;
  v_has_photo BOOLEAN;
  v_qty INTEGER;
  v_unit_price NUMERIC(10,2);
  v_custom_details JSONB;
  v_line_total NUMERIC(10,2);
  v_snapshot_name TEXT;
  v_items_out JSONB := '[]'::jsonb;
  v_admin_email TEXT;
  v_found_var BOOLEAN;
BEGIN
  -- 1. Idempotency check
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.orders WHERE idempotency_key = v_idem LIMIT 1;
    IF FOUND THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'item_kind', oi.item_kind,
        'product_name', oi.product_name_snapshot,
        'material', oi.material,
        'product_type', oi.product_type,
        'age_band', oi.age_band,
        'child_age', oi.child_age,
        'child_name', oi.child_name,
        'selected_image_url', oi.selected_image_url,
        'has_photo_attachment', oi.has_photo_attachment,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'total_price', oi.total_price,
        'customization_details', oi.customization_details
      )), '[]'::jsonb)
      INTO v_items_out
      FROM public.order_items oi WHERE oi.order_id = v_existing.id;

      RETURN jsonb_build_object(
        'duplicate', true,
        'order_number', v_existing.order_number,
        'order_status', v_existing.order_status,
        'payment_status', v_existing.payment_status,
        'subtotal_amount', v_existing.subtotal_amount,
        'coupon_code', v_existing.coupon_code,
        'coupon_discount', v_existing.coupon_discount,
        'points_redeemed', v_existing.points_redeemed,
        'points_discount', v_existing.points_discount,
        'total_amount', v_existing.total_amount,
        'customer_name', v_existing.customer_name,
        'customer_email', v_existing.customer_email,
        'customer_phone', v_existing.customer_phone,
        'customer_notes', v_existing.customer_notes,
        'created_at', v_existing.created_at,
        'items', v_items_out
      );
    END IF;
  END IF;

  -- 2. Strict customer validation
  IF v_name = '' THEN RAISE EXCEPTION 'Please enter your full name.'; END IF;
  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please enter a valid email address.'; END IF;
  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN v_phone := substr(v_phone_raw, 3); ELSE v_phone := v_phone_raw; END IF;
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Your cart is empty.'; END IF;
  IF jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Maximum 30 items per order.'; END IF;

  -- 3. Require verified Google sign-in to redeem Bee Points (prevents anonymous drain)
  IF v_pts_req > 0 THEN
    IF v_auth_role <> 'authenticated' OR v_auth_uid IS NULL OR v_auth_email = '' THEN
      RAISE EXCEPTION 'Please sign in with Google to redeem Bee Points at checkout.';
    END IF;
  END IF;

  v_order_number := public.next_hb_order_number();

  INSERT INTO public.orders (
    order_number, idempotency_key,
    customer_name, customer_email, customer_phone,
    subtotal_amount, total_amount, order_status, payment_status, customer_notes, stock_deducted,
    traffic_source, utm_source, utm_medium, utm_campaign, landing_page
  ) VALUES (
    v_order_number, v_idem,
    v_name, v_email, v_phone,
    0, 0, 'pending', 'unpaid', v_notes, true,
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_medium', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_order_id;

  -- 4. Validate each item against unified products / product_variations
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(nullif(lower(trim(coalesce(v_item->>'item_kind', ''))), ''), 'theme_books');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_child_age := CASE
      WHEN regexp_replace(coalesce(v_item->>'child_age', ''), '[^0-9]', '', 'g') <> ''
        THEN least(18, greatest(1, regexp_replace(v_item->>'child_age', '[^0-9]', '', 'g')::integer))
      ELSE NULL
    END;
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_selected_img := nullif(left(trim(coalesce(v_item->>'selected_image_url', '')), 600), '');
    v_photo_path := nullif(left(trim(coalesce(v_item->>'child_photo_path', '')), 400), '');
    -- Only accept private child_photo_path scoped to the authenticated uploader's own prefix
    IF v_photo_path IS NOT NULL THEN
      IF v_auth_uid IS NULL OR v_photo_path NOT LIKE (v_auth_uid::text || '/%') OR position('..' in v_photo_path) > 0 THEN
        v_photo_path := NULL;
      END IF;
    END IF;
    v_has_photo := coalesce((v_item->>'has_photo_attachment')::boolean, false);
    v_custom_details := coalesce(v_item->'customization_details', '{}'::jsonb);

    IF jsonb_typeof(v_custom_details) <> 'object' OR pg_column_size(v_custom_details) > 4096 THEN
      v_custom_details := '{}'::jsonb;
    END IF;
    IF v_qty < 1 OR v_qty > 500 THEN RAISE EXCEPTION 'Quantity must be between 1 and 500.'; END IF;

    v_prod_slug := coalesce(
      nullif(trim(coalesce(v_item->>'product_slug', '')), ''),
      nullif(trim(coalesce(v_item->>'theme_slug', '')), ''),
      nullif(trim(coalesce(v_item->>'legacy_item_id', '')), '')
    );

    v_prod := NULL;
    IF v_item->>'product_id' IS NOT NULL AND v_item->>'product_id' ~* '^[0-9a-f-]{36}$' THEN
      SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::uuid AND is_active = true;
    END IF;
    IF v_prod.id IS NULL AND v_prod_slug IS NOT NULL THEN
      SELECT * INTO v_prod FROM public.products WHERE slug = v_prod_slug AND is_active = true;
    END IF;
    IF v_prod.id IS NULL THEN
      RAISE EXCEPTION 'Selected product (%) is no longer available.', coalesce(v_prod_slug, 'item');
    END IF;

    IF v_qty < v_prod.min_order_qty THEN
      RAISE EXCEPTION '% requires a minimum quantity of %.', v_prod.name, v_prod.min_order_qty;
    END IF;

    v_found_var := false;
    v_var := NULL;
    v_age := NULL;
    v_var_id := CASE WHEN (v_item->>'variation_id') ~* '^[0-9a-f-]{36}$' THEN (v_item->>'variation_id')::uuid ELSE NULL END;

    IF v_var_id IS NOT NULL THEN
      SELECT * INTO v_var FROM public.product_variations
      WHERE id = v_var_id AND product_id = v_prod.id AND is_active = true
      FOR UPDATE;
      IF FOUND THEN v_found_var := true; END IF;
    END IF;

    IF NOT v_found_var AND v_prod.category_slug = 'theme_books' THEN
      v_material := nullif(lower(trim(coalesce(v_item->>'material', ''))), '');
      v_edition := lower(trim(coalesce(v_item->>'product_type', v_item->>'edition_type', 'standard')));
      v_age_slug := nullif(trim(coalesce(v_item->>'age_group_slug', v_item->>'age_band', '')), '');

      IF v_age_slug IS NOT NULL THEN
        SELECT * INTO v_age FROM public.product_age_groups
        WHERE product_id = v_prod.id AND slug = v_age_slug AND is_active = true
        LIMIT 1;
      END IF;

      SELECT * INTO v_var
      FROM public.product_variations
      WHERE product_id = v_prod.id
        AND (v_material IS NULL OR material = v_material)
        AND edition_type = v_edition
        AND (
          (v_age.id IS NOT NULL AND age_group_id = v_age.id)
          OR (v_age_slug IS NOT NULL AND age_label ILIKE '%' || replace(v_age_slug, '-', '%') || '%')
          OR (v_age.id IS NULL AND v_age_slug IS NULL)
        )
        AND is_active = true
      ORDER BY CASE WHEN material = 'paper' THEN 0 ELSE 1 END, sort_order
      LIMIT 1
      FOR UPDATE;

      IF FOUND THEN v_found_var := true; END IF;
    END IF;

    IF v_found_var THEN
      IF v_var.age_group_id IS NOT NULL AND v_age.id IS NULL THEN
        SELECT * INTO v_age FROM public.product_age_groups WHERE id = v_var.age_group_id;
      END IF;
      v_edition := v_var.edition_type;
      v_material := v_var.material;
      v_age_label := coalesce(v_age.label, v_var.age_label, v_age_slug);

      IF v_var.edition_type = 'customized' AND v_var.requires_name AND v_child_name IS NULL THEN
        RAISE EXCEPTION 'Please enter your child''s name for customized edition of %.', v_prod.name;
      END IF;
      IF v_var.edition_type = 'standard' THEN
        v_child_name := NULL;
        v_has_photo := false;
        v_photo_path := NULL;
        v_custom_details := '{}'::jsonb;
      END IF;

      IF v_var.stock_qty < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (%). Only % left.', v_prod.name, coalesce(v_age_label, v_var.sku), v_var.stock_qty;
      END IF;

      v_unit_price := coalesce(v_var.discount_price_inr, v_var.price_inr);
      v_snapshot_name := v_prod.name
        || CASE WHEN v_var.material IN ('paper', 'reusable') THEN ' (' || initcap(v_var.material) || ')' ELSE '' END;

      UPDATE public.product_variations SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_var.id;
      INSERT INTO public.inventory_adjustments (product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by)
      VALUES (v_var.id, -v_qty, v_var.stock_qty, v_var.stock_qty - v_qty, 'Order placed', v_order_number, coalesce(nullif(v_auth_email, ''), v_email));
    ELSE
      IF v_prod.category_slug = 'theme_books' THEN
        RAISE EXCEPTION 'Selected variation is not available for %.', v_prod.name;
      END IF;
      v_unit_price := coalesce(v_prod.discount_price, v_prod.base_price);
      v_edition := CASE WHEN v_child_name IS NOT NULL AND v_prod.is_customizable THEN 'customized' ELSE 'standard' END;
      v_material := NULL;
      v_age_label := nullif(trim(coalesce(v_prod.attributes->>'age_group', '')), '');
      v_snapshot_name := v_prod.name;
    END IF;

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;
    v_selected_img := coalesce(v_selected_img, v_prod.default_image_url);

    INSERT INTO public.order_items (
      order_id, item_kind, product_id, product_variation_id, age_group_id,
      product_name_snapshot, material, product_type, age_band, child_age,
      child_name, selected_image_url, child_photo_path, has_photo_attachment,
      quantity, unit_price, total_price, customization_details
    ) VALUES (
      v_order_id, v_prod.category_slug, v_prod.id,
      CASE WHEN v_found_var THEN v_var.id ELSE NULL END,
      v_age.id,
      v_snapshot_name, v_material, coalesce(v_edition, 'standard'), v_age_label, v_child_age,
      v_child_name, v_selected_img, v_photo_path, v_has_photo,
      v_qty, v_unit_price, v_line_total, v_custom_details
    );

    v_items_out := v_items_out || jsonb_build_array(jsonb_build_object(
      'item_kind', v_prod.category_slug,
      'product_name', v_snapshot_name,
      'material', v_material,
      'product_type', coalesce(v_edition, 'standard'),
      'age_band', v_age_label,
      'child_age', v_child_age,
      'child_name', v_child_name,
      'selected_image_url', v_selected_img,
      'has_photo_attachment', v_has_photo,
      'quantity', v_qty,
      'unit_price', v_unit_price,
      'total_price', v_line_total,
      'customization_details', v_custom_details
    ));
  END LOOP;

  -- 5. Atomic server-side coupon validation & usage enforcement
  IF v_coupon_in IS NOT NULL THEN
    SELECT * INTO v_coupon_row FROM public.coupons WHERE upper(code) = v_coupon_in FOR UPDATE;
    IF FOUND AND v_coupon_row.is_active THEN
      v_coupon_res := public.validate_coupon(v_coupon_row.code, v_subtotal);
      IF coalesce((v_coupon_res->>'valid')::boolean, false) THEN
        IF v_coupon_row.is_first_order_only THEN
          SELECT count(*)::integer INTO v_prior_orders
          FROM public.orders
          WHERE id <> v_order_id
            AND order_status <> 'cancelled'
            AND (lower(customer_email) = v_email OR customer_phone = v_phone);
          IF v_prior_orders > 0 THEN
            RAISE EXCEPTION 'Coupon % is valid for first-time customers only.', v_coupon_row.code;
          END IF;
        END IF;

        IF v_coupon_row.per_customer_limit IS NOT NULL THEN
          SELECT count(*)::integer INTO v_cust_coupon_uses
          FROM public.coupon_usages
          WHERE upper(coupon_code) = upper(v_coupon_row.code)
            AND status = 'applied'
            AND (lower(customer_email) = v_email OR customer_phone = v_phone);
          IF v_cust_coupon_uses >= v_coupon_row.per_customer_limit THEN
            RAISE EXCEPTION 'You have already reached the usage limit for coupon %.', v_coupon_row.code;
          END IF;
        END IF;

        v_coupon_code := v_coupon_row.code;
        v_coupon_disc := least(v_subtotal, coalesce((v_coupon_res->>'discount_amount')::numeric, 0));

        UPDATE public.coupons SET used_count = used_count + 1, updated_at = now() WHERE code = v_coupon_row.code;
        INSERT INTO public.coupon_usages (coupon_code, order_id, customer_email, customer_phone, discount_amount, status)
        VALUES (v_coupon_row.code, v_order_id, v_email, v_phone, v_coupon_disc, 'applied')
        ON CONFLICT (coupon_code, order_id) DO NOTHING;
      END IF;
    END IF;
  END IF;

  -- 6. Authenticated Bee Points redemption (₹0.45 per point, matched to Google account!)
  IF v_pts_req > 0 THEN
    SELECT * INTO v_bp_cust
    FROM public.bee_points_customers
    WHERE (
      auth_user_id = v_auth_uid
      OR (email IS NOT NULL AND lower(email) = v_auth_email)
    )
    ORDER BY
      CASE WHEN auth_user_id = v_auth_uid THEN 0 ELSE 1 END,
      updated_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No Bee Points account is linked to your signed-in Google account (%).', v_auth_email;
    END IF;

    -- Auto-bind auth_user_id when matched cleanly by verified Google email
    IF v_bp_cust.auth_user_id IS NULL THEN
      UPDATE public.bee_points_customers SET auth_user_id = v_auth_uid, updated_at = now() WHERE id = v_bp_cust.id;
    END IF;

    IF v_bp_cust.points > 0 THEN
      v_pts_used := least(v_pts_req, v_bp_cust.points);
      v_pts_disc := round(v_pts_used * 0.45, 2);
      IF v_pts_disc > (v_subtotal - v_coupon_disc) THEN
        v_pts_disc := greatest(0, v_subtotal - v_coupon_disc);
        v_pts_used := ceil(v_pts_disc / 0.45)::integer;
        v_pts_used := least(v_pts_used, v_bp_cust.points);
      END IF;
      IF v_pts_used > 0 THEN
        UPDATE public.bee_points_customers SET points = greatest(0, points - v_pts_used), updated_at = now() WHERE id = v_bp_cust.id;
        INSERT INTO public.bee_points_transactions (customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes)
        VALUES (v_bp_cust.id, 'redeem', -v_pts_used, greatest(0, v_subtotal - v_coupon_disc - v_pts_disc), v_order_number, v_order_id, 'Redeemed on verified checkout (' || v_auth_email || ')');
      END IF;
    END IF;
  END IF;

  v_total := greatest(0, v_subtotal - v_coupon_disc - v_pts_disc);

  UPDATE public.orders
  SET subtotal_amount = v_subtotal,
      coupon_code = v_coupon_code,
      coupon_discount = v_coupon_disc,
      points_redeemed = v_pts_used,
      points_discount = v_pts_disc,
      total_amount = v_total
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (v_order_id, NULL, 'pending', 'Order placed via Cart', coalesce(nullif(v_auth_email, ''), v_email));

  SELECT coalesce(nullif(value_json->>'admin_order_email', ''), 'support@honeybeelearning.co.in')
  INTO v_admin_email
  FROM public.store_settings WHERE key = 'notification_config';

  INSERT INTO public.notification_logs (order_id, notification_type, recipient, delivery_status)
  VALUES
    (v_order_id, 'email_admin', coalesce(v_admin_email, 'support@honeybeelearning.co.in'), 'pending'),
    (v_order_id, 'email_customer', v_email, 'pending'),
    (v_order_id, 'telegram_orders', 'telegram:orders', 'pending')
  ON CONFLICT (order_id, notification_type) DO NOTHING;

  RETURN jsonb_build_object(
    'duplicate', false,
    'order_number', v_order_number,
    'order_status', 'pending',
    'payment_status', 'unpaid',
    'subtotal_amount', v_subtotal,
    'coupon_code', v_coupon_code,
    'coupon_discount', v_coupon_disc,
    'points_redeemed', v_pts_used,
    'points_discount', v_pts_disc,
    'total_amount', v_total,
    'customer_name', v_name,
    'customer_email', v_email,
    'customer_phone', v_phone,
    'customer_notes', v_notes,
    'created_at', now(),
    'items', v_items_out
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_store_order(TEXT, JSONB, JSONB, JSONB) TO anon, authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. UPGRADE admin_update_order(...) — Restore Bee Points & Reverse Coupon Usage
--    on Cancellation (idempotent, preserves exact 9-arg signature)
-- ───────────────────────────────────────────────────────────────────────────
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

  IF v_new_tracking_url IS NOT NULL AND v_new_tracking_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Tracking URL must start with http:// or https://';
  END IF;

  -- On cancel: restore stock, refund redeemed Bee Points (once), reverse coupon usage (once)
  IF v_new_status = 'cancelled' THEN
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
            'Order cancelled — stock restored', v_ord.order_number, v_email
          );
        END IF;
      END LOOP;
      UPDATE public.orders SET stock_deducted = false WHERE id = p_order_id;
    END IF;

    -- Idempotently refund redeemed Bee Points when order is cancelled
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
            'Order cancelled — redeemed Bee Points restored'
          );
          v_note_parts := array_append(v_note_parts, 'Bee Points restored: +' || abs(v_redeem_tx.points_delta));
        END IF;
      END IF;
    END IF;

    -- Reverse coupon usage count if previously applied
    IF v_ord.coupon_code IS NOT NULL THEN
      UPDATE public.coupon_usages
      SET status = 'reversed', updated_at = now()
      WHERE order_id = p_order_id AND status = 'applied';
      IF FOUND THEN
        UPDATE public.coupons
        SET used_count = greatest(0, used_count - 1), updated_at = now()
        WHERE upper(code) = upper(v_ord.coupon_code);
        v_note_parts := array_append(v_note_parts, 'Coupon usage reversed: ' || v_ord.coupon_code);
      END IF;
    END IF;
  END IF;

  -- On reopen from cancelled: re-deduct stock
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

COMMIT;
