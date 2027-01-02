-- QA_Audit_V3 BUG-022: Add server-side rate limiting to create_store_order()
-- ═══════════════════════════════════════════════════════════
-- QA-Audit V2 — Tier 1 create_store_order() Fixes:
--   BUG-003 (High): Enforce active variation lookup for ANY product
--     with active product_variations (fixes Divine Stories customized
--     ₹75 vs ₹90 price & stock bypass when variation_id is omitted).
--   BUG-004 (High): Compute scoped coupon min_order_amount and discount
--     against qualifying items subtotal only (net of combo discount),
--     not the entire cart subtotal.
--   BUG-007 (High): Normalize 0XXXXXXXXXX (11-digit), 91XXXXXXXXXX
--     (12-digit), and 0091XXXXXXXXXX (14-digit) Indian mobile numbers
--     instead of truncating the last digit.
--   BUG-019 (Medium): Strictly validate redeem_points & child_age as
--     non-negative integer strings (reject "-100", "10.5", > INT max).
--   BUG-022 (Medium): Bind idempotency replay PII to caller identity
--     and return non-oracle warnings for first-order / per-customer
--     coupon limits instead of distinct exceptions.
--   BUG-031 (Medium): Align effective discount_price check (< base)
--     with frontend catalog-api.js.
-- ═══════════════════════════════════════════════════════════

BEGIN;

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
  v_billing_addr TEXT := nullif(left(trim(coalesce(p_customer->>'billing_address', '')), 1000), '');
  v_coupon_in TEXT := upper(nullif(trim(coalesce(p_customer->>'coupon_code', '')), ''));
  v_pts_text TEXT := trim(coalesce(p_customer->>'redeem_points', '0'));
  v_pts_num NUMERIC;
  v_pts_req INTEGER := 0;

  v_auth_role TEXT := coalesce(auth.role(), '');
  v_auth_uid UUID := auth.uid();
  v_auth_email TEXT := lower(coalesce(auth.jwt()->>'email', ''));

  v_existing public.orders%ROWTYPE;
  v_idem_owner_ok BOOLEAN := false;
  v_order_id UUID;
  v_order_number TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_after_combo NUMERIC(10,2) := 0;
  v_combo_disc NUMERIC(10,2) := 0;
  v_div_std_combo_disc NUMERIC(10,2) := 0;
  v_div_cust_combo_disc NUMERIC(10,2) := 0;
  v_combo_parts TEXT[] := ARRAY[]::TEXT[];
  v_combo_summary TEXT := NULL;
  v_div_std_qty INTEGER := 0;
  v_div_std_sub NUMERIC(10,2) := 0;
  v_div_cust_qty INTEGER := 0;
  v_div_cust_sub NUMERIC(10,2) := 0;
  v_combo_res JSONB;

  v_coupon_row public.coupons%ROWTYPE;
  v_coupon_code TEXT := NULL;
  v_coupon_disc NUMERIC(10,2) := 0;
  v_coupon_warning TEXT := NULL;
  v_coupon_res JSONB;
  v_scope_cat TEXT;
  v_scope_ok BOOLEAN := true;
  v_qualifying_sub NUMERIC(10,2) := 0;
  v_q_std_sub NUMERIC(10,2) := 0;
  v_q_cust_sub NUMERIC(10,2) := 0;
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
  v_sub_type TEXT;
  v_age_label TEXT;
  v_child_age_text TEXT;
  v_child_age_num NUMERIC;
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
  v_has_active_vars BOOLEAN;
BEGIN
  -- Lock signed-in Google email server-side before idempotency ownership checks
  IF v_auth_uid IS NOT NULL AND v_auth_email <> '' THEN
    v_email := v_auth_email;
  END IF;

  -- BUG-007: Normalize Indian mobile formats safely (10, 0+10, 91+10, 0091+10)
  IF length(v_phone_raw) = 14 AND left(v_phone_raw, 4) = '0091' THEN
    v_phone := substr(v_phone_raw, 5);
  ELSIF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN
    v_phone := substr(v_phone_raw, 3);
  ELSIF length(v_phone_raw) = 11 AND left(v_phone_raw, 1) = '0' THEN
    v_phone := substr(v_phone_raw, 2);
  ELSE
    v_phone := v_phone_raw;
  END IF;

  -- 1. Idempotency check (BUG-022: only return PII when caller matches order owner)
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.orders WHERE idempotency_key = v_idem LIMIT 1;
    IF FOUND THEN
      v_idem_owner_ok := (
        v_auth_role = 'service_role'
        OR (v_auth_email <> '' AND lower(v_existing.customer_email) = v_auth_email)
        OR (v_email <> '' AND lower(v_existing.customer_email) = v_email AND v_phone <> '' AND v_existing.customer_phone = v_phone)
      );
      IF NOT v_idem_owner_ok THEN
        RETURN jsonb_build_object(
          'duplicate', true,
          'order_number', v_existing.order_number,
          'message', 'Order already submitted with this idempotency key.'
        );
      END IF;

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
        'combo_discount', coalesce(v_existing.combo_discount, 0),
        'combo_summary', v_existing.combo_summary,
        'coupon_code', v_existing.coupon_code,
        'coupon_discount', v_existing.coupon_discount,
        'points_redeemed', v_existing.points_redeemed,
        'points_discount', v_existing.points_discount,
        'total_amount', v_existing.total_amount,
        'customer_name', v_existing.customer_name,
        'customer_email', v_existing.customer_email,
        'customer_phone', v_existing.customer_phone,
        'billing_address', v_existing.billing_address,
        'customer_notes', v_existing.customer_notes,
        'created_at', v_existing.created_at,
        'items', v_items_out
      );
    END IF;
  END IF;

  -- BUG-019: Strictly validate redeem_points as non-negative integer
  IF v_pts_text = '' OR lower(v_pts_text) = 'null' THEN
    v_pts_req := 0;
  ELSIF v_pts_text !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'Bee Points to redeem must be a whole non-negative number.';
  ELSE
    v_pts_num := v_pts_text::numeric;
    IF v_pts_num > 1000000 THEN
      v_pts_req := 1000000;
    ELSE
      v_pts_req := v_pts_num::integer;
    END IF;
  END IF;

  -- 1.5 Rate limit new orders (BUG-022: 5 / 10 min per IP and per phone/email; skips service_role & idempotent replays)
  IF v_auth_role <> 'service_role' THEN
    IF NOT public.check_rate_limit('create_order_ip', public.get_client_ip(), 5, 600) THEN
      RAISE EXCEPTION 'Too many order attempts. Please wait a few minutes and try again.';
    END IF;
    IF v_phone <> '' AND NOT public.check_rate_limit('create_order_phone', v_phone, 5, 600) THEN
      RAISE EXCEPTION 'Too many order attempts for this mobile number. Please wait a few minutes.';
    END IF;
    IF v_email <> '' AND NOT public.check_rate_limit('create_order_email', v_email, 5, 600) THEN
      RAISE EXCEPTION 'Too many order attempts for this email. Please wait a few minutes.';
    END IF;
  END IF;

  -- 2. Strict customer validation
  IF v_name = '' THEN RAISE EXCEPTION 'Please enter your full name.'; END IF;
  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please enter a valid email address.'; END IF;
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Your cart is empty.'; END IF;
  IF jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Maximum 30 items per order.'; END IF;

  -- 3. Require verified Google sign-in to redeem Bee Points
  IF v_pts_req > 0 THEN
    IF v_auth_role <> 'authenticated' OR v_auth_uid IS NULL OR v_auth_email = '' THEN
      RAISE EXCEPTION 'Please sign in with Google to redeem Bee Points at checkout.';
    END IF;
  END IF;

  v_order_number := public.next_hb_order_number();

  INSERT INTO public.orders (
    order_number, idempotency_key,
    customer_name, customer_email, customer_phone, billing_address,
    order_source, subtotal_amount, total_amount, order_status, payment_status, customer_notes, stock_deducted,
    traffic_source, utm_source, utm_medium, utm_campaign, landing_page
  ) VALUES (
    v_order_number, v_idem,
    v_name, v_email, v_phone, v_billing_addr,
    'website', 0, 0, 'pending', 'unpaid', v_notes, true,
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_medium', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_order_id;

  -- Sync saved billing address (and initial full_name) to customer_profiles for signed-in users
  IF v_auth_uid IS NOT NULL AND v_billing_addr IS NOT NULL THEN
    INSERT INTO public.customer_profiles AS cp (auth_user_id, email, full_name, address, updated_at)
    VALUES (v_auth_uid, v_email, v_name, v_billing_addr, now())
    ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
      SET address = v_billing_addr,
          full_name = COALESCE(nullif(trim(cp.full_name), ''), v_name),
          updated_at = now();
  END IF;

  -- 4. Validate each item against unified products / product_variations
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(nullif(lower(trim(coalesce(v_item->>'item_kind', ''))), ''), 'theme_books');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);

    -- BUG-019: Strictly validate child_age as integer when supplied
    v_child_age_text := trim(coalesce(v_item->>'child_age', ''));
    IF v_child_age_text = '' OR lower(v_child_age_text) = 'null' THEN
      v_child_age := NULL;
    ELSIF v_child_age_text !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Child age must be a whole number between 1 and 14.';
    ELSE
      v_child_age_num := v_child_age_text::numeric;
      IF v_child_age_num < 1 OR v_child_age_num > 14 THEN
        RAISE EXCEPTION 'Child age must be between 1 and 14.';
      END IF;
      v_child_age := v_child_age_num::integer;
    END IF;

    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_selected_img := nullif(left(trim(coalesce(v_item->>'selected_image_url', '')), 600), '');
    v_photo_path := nullif(left(trim(coalesce(v_item->>'child_photo_path', '')), 400), '');
    IF v_photo_path IS NOT NULL AND v_auth_role <> 'service_role' THEN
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
    IF v_item->>'product_id' IS NOT NULL AND v_item->>'product_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::uuid AND is_active = true AND is_archived = false;
    END IF;
    IF v_prod.id IS NULL AND v_prod_slug IS NOT NULL THEN
      SELECT * INTO v_prod FROM public.products WHERE slug = v_prod_slug AND is_active = true AND is_archived = false;
    END IF;
    IF v_prod.id IS NULL THEN
      RAISE EXCEPTION 'Selected product (%) is no longer available.', coalesce(v_prod_slug, 'item');
    END IF;

    IF v_qty < v_prod.min_order_qty THEN
      RAISE EXCEPTION '% requires a minimum quantity of %.', v_prod.name, v_prod.min_order_qty;
    END IF;

    -- Check if this product defines ANY active variations (BUG-003: covers divine_stories, theme_books, etc.)
    SELECT EXISTS (
      SELECT 1 FROM public.product_variations
      WHERE product_id = v_prod.id AND is_active = true
    ) INTO v_has_active_vars;

    v_found_var := false;
    v_var := NULL;
    v_age := NULL;
    v_var_id := CASE
      WHEN (v_item->>'variation_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN (v_item->>'variation_id')::uuid
      ELSE NULL
    END;

    IF v_var_id IS NOT NULL THEN
      SELECT * INTO v_var FROM public.product_variations
      WHERE id = v_var_id AND product_id = v_prod.id AND is_active = true
      FOR UPDATE;
      IF FOUND THEN v_found_var := true; END IF;
    END IF;

    IF NOT v_found_var AND v_has_active_vars THEN
      v_material := nullif(lower(trim(coalesce(v_item->>'material', ''))), '');
      v_edition := lower(trim(coalesce(v_item->>'product_type', v_item->>'edition_type', '')));
      IF v_edition = '' OR v_edition NOT IN ('standard', 'customized') THEN
        v_edition := CASE WHEN v_child_name IS NOT NULL AND v_prod.is_customizable THEN 'customized' ELSE 'standard' END;
      ELSIF v_edition = 'standard' AND v_child_name IS NOT NULL AND v_prod.is_customizable THEN
        -- Prevent sending child_name with product_type='standard' to bypass customized pricing
        v_edition := 'customized';
      END IF;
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
      ORDER BY CASE WHEN material = 'paper' THEN 0 WHEN material = 'standard' THEN 1 ELSE 2 END, sort_order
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

      -- BUG-031: Match frontend effectivePrice() (discount only when strictly < price_inr)
      v_unit_price := CASE
        WHEN v_var.discount_price_inr IS NOT NULL AND v_var.discount_price_inr >= 0 AND v_var.discount_price_inr < v_var.price_inr
          THEN v_var.discount_price_inr
        ELSE v_var.price_inr
      END;
      v_snapshot_name := v_prod.name
        || CASE WHEN v_var.material IN ('paper', 'reusable') THEN ' (' || initcap(v_var.material) || ')' ELSE '' END;

      UPDATE public.product_variations SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_var.id;
      INSERT INTO public.inventory_adjustments (product_variation_id, delta, previous_qty, new_qty, reason, order_ref, changed_by)
      VALUES (v_var.id, -v_qty, v_var.stock_qty, v_var.stock_qty - v_qty, 'Order placed', v_order_number, coalesce(nullif(v_auth_email, ''), v_email));
    ELSE
      IF v_prod.category_slug = 'theme_books' OR v_has_active_vars THEN
        RAISE EXCEPTION 'Selected variation is not available for %.', v_prod.name;
      END IF;

      SELECT * INTO v_prod FROM public.products WHERE id = v_prod.id FOR UPDATE;
      IF v_prod.stock_qty IS NOT NULL THEN
        IF v_prod.stock_qty < v_qty THEN
          RAISE EXCEPTION 'Insufficient stock for %. Only % left.', v_prod.name, v_prod.stock_qty;
        END IF;
        UPDATE public.products SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_prod.id;
        INSERT INTO public.inventory_adjustments (product_id, delta, previous_qty, new_qty, reason, order_ref, changed_by)
        VALUES (v_prod.id, -v_qty, v_prod.stock_qty, v_prod.stock_qty - v_qty, 'Order placed', v_order_number, coalesce(nullif(v_auth_email, ''), v_email));
      END IF;

      -- BUG-031: Match frontend effectivePrice() (discount only when strictly < base_price)
      v_unit_price := CASE
        WHEN v_prod.discount_price IS NOT NULL AND v_prod.discount_price >= 0 AND v_prod.discount_price < v_prod.base_price
          THEN v_prod.discount_price
        ELSE v_prod.base_price
      END;
      v_edition := CASE WHEN v_child_name IS NOT NULL AND v_prod.is_customizable THEN 'customized' ELSE 'standard' END;
      v_material := NULL;
      v_age_label := nullif(trim(coalesce(v_prod.attributes->>'age_group', '')), '');
      v_snapshot_name := v_prod.name;
    END IF;

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;
    v_selected_img := coalesce(v_selected_img, v_prod.default_image_url);

    v_sub_type := coalesce(v_prod.attributes->>'sub_type', '');
    IF v_prod.category_slug = 'divine_stories' AND v_sub_type NOT IN ('devotional_special', 'devotional_combo') THEN
      IF coalesce(v_edition, 'standard') = 'customized' THEN
        v_div_cust_qty := v_div_cust_qty + v_qty;
        v_div_cust_sub := v_div_cust_sub + v_line_total;
      ELSE
        v_div_std_qty := v_div_std_qty + v_qty;
        v_div_std_sub := v_div_std_sub + v_line_total;
      END IF;
    END IF;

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

  -- 4.5 Server-side Divine Stories Combo Pricing (uses fixed exact DP compute_bundle_discount)
  IF v_div_std_qty >= 2 THEN
    v_combo_res := public.compute_bundle_discount('divine_stories', 'standard', v_div_std_qty, v_div_std_sub);
    IF coalesce((v_combo_res->>'discount')::numeric, 0) > 0 THEN
      v_div_std_combo_disc := (v_combo_res->>'discount')::numeric;
      v_combo_disc := v_combo_disc + v_div_std_combo_disc;
      IF v_combo_res->>'summary' IS NOT NULL THEN
        v_combo_parts := array_append(v_combo_parts, v_combo_res->>'summary');
      END IF;
    END IF;
  END IF;
  IF v_div_cust_qty >= 2 THEN
    v_combo_res := public.compute_bundle_discount('divine_stories', 'customized', v_div_cust_qty, v_div_cust_sub);
    IF coalesce((v_combo_res->>'discount')::numeric, 0) > 0 THEN
      v_div_cust_combo_disc := (v_combo_res->>'discount')::numeric;
      v_combo_disc := v_combo_disc + v_div_cust_combo_disc;
      IF v_combo_res->>'summary' IS NOT NULL THEN
        v_combo_parts := array_append(v_combo_parts, v_combo_res->>'summary');
      END IF;
    END IF;
  END IF;
  v_combo_disc := least(v_subtotal, round(v_combo_disc, 2));
  IF array_length(v_combo_parts, 1) > 0 THEN
    v_combo_summary := array_to_string(v_combo_parts, ' + ');
  END IF;
  v_after_combo := greatest(0, v_subtotal - v_combo_disc);

  -- 5. Atomic server-side coupon validation + scoped subtotal calculation (BUG-004)
  IF v_coupon_in IS NOT NULL THEN
    SELECT * INTO v_coupon_row FROM public.coupons WHERE upper(code) = v_coupon_in FOR UPDATE;
    IF NOT FOUND OR NOT v_coupon_row.is_active THEN
      v_coupon_warning := 'Coupon ' || v_coupon_in || ' was not applied (invalid or inactive).';
    ELSE
      v_scope_cat := nullif(trim(coalesce(v_coupon_row.category_slug, '')), '');
      IF v_scope_cat IS NULL AND v_coupon_row.product_id IS NULL THEN
        v_scope_ok := true;
        v_qualifying_sub := v_after_combo;
      ELSE
        SELECT
          coalesce(sum(oi.total_price), 0),
          coalesce(sum(oi.total_price) FILTER (
            WHERE oi.item_kind = 'divine_stories'
              AND coalesce(p.attributes->>'sub_type', '') NOT IN ('devotional_special', 'devotional_combo')
              AND coalesce(oi.product_type, 'standard') = 'standard'
          ), 0),
          coalesce(sum(oi.total_price) FILTER (
            WHERE oi.item_kind = 'divine_stories'
              AND coalesce(p.attributes->>'sub_type', '') NOT IN ('devotional_special', 'devotional_combo')
              AND coalesce(oi.product_type, 'standard') = 'customized'
          ), 0),
          count(*) > 0
        INTO v_qualifying_sub, v_q_std_sub, v_q_cust_sub, v_scope_ok
        FROM public.order_items oi
        LEFT JOIN public.products p ON p.id = oi.product_id
        WHERE oi.order_id = v_order_id
          AND (v_scope_cat IS NULL OR oi.item_kind = v_scope_cat)
          AND (v_coupon_row.product_id IS NULL OR oi.product_id = v_coupon_row.product_id);

        -- Deduct proportional share of divine combo discount on qualifying items
        IF v_div_std_sub > 0 AND v_q_std_sub > 0 AND v_div_std_combo_disc > 0 THEN
          v_qualifying_sub := v_qualifying_sub - round(v_div_std_combo_disc * (v_q_std_sub / v_div_std_sub), 2);
        END IF;
        IF v_div_cust_sub > 0 AND v_q_cust_sub > 0 AND v_div_cust_combo_disc > 0 THEN
          v_qualifying_sub := v_qualifying_sub - round(v_div_cust_combo_disc * (v_q_cust_sub / v_div_cust_sub), 2);
        END IF;
        v_qualifying_sub := least(v_after_combo, greatest(0, round(v_qualifying_sub, 2)));
      END IF;

      IF NOT v_scope_ok THEN
        v_coupon_warning := 'Coupon ' || v_coupon_row.code || ' does not apply to the items in your order.';
      ELSE
        v_coupon_res := public.validate_coupon(v_coupon_row.code, v_qualifying_sub);
        IF coalesce((v_coupon_res->>'valid')::boolean, false) THEN
          v_prior_orders := 0;
          v_cust_coupon_uses := 0;

          IF v_coupon_row.is_first_order_only THEN
            SELECT count(*)::integer INTO v_prior_orders
            FROM public.orders
            WHERE id <> v_order_id
              AND order_status NOT IN ('cancelled', 'refunded')
              AND (lower(customer_email) = v_email OR customer_phone = v_phone);
          END IF;

          IF v_coupon_row.per_customer_limit IS NOT NULL THEN
            SELECT count(*)::integer INTO v_cust_coupon_uses
            FROM public.coupon_usages
            WHERE upper(coupon_code) = upper(v_coupon_row.code)
              AND status = 'applied'
              AND (lower(customer_email) = v_email OR customer_phone = v_phone);
          END IF;

          -- BUG-022: Return non-oracle warning instead of distinct order-history exception
          IF (v_coupon_row.is_first_order_only AND v_prior_orders > 0)
             OR (v_coupon_row.per_customer_limit IS NOT NULL AND v_cust_coupon_uses >= v_coupon_row.per_customer_limit) THEN
            v_coupon_warning := 'Coupon ' || v_coupon_row.code || ' is not eligible for this order.';
          ELSE
            v_coupon_code := v_coupon_row.code;
            v_coupon_disc := least(v_qualifying_sub, coalesce((v_coupon_res->>'discount_amount')::numeric, 0));

            UPDATE public.coupons SET used_count = used_count + 1, updated_at = now() WHERE code = v_coupon_row.code;
            INSERT INTO public.coupon_usages (coupon_code, order_id, customer_email, customer_phone, discount_amount, status)
            VALUES (v_coupon_row.code, v_order_id, v_email, v_phone, v_coupon_disc, 'applied')
            ON CONFLICT (coupon_code, order_id) DO NOTHING;
          END IF;
        ELSE
          v_coupon_warning := coalesce(nullif(v_coupon_res->>'message', ''), 'Coupon ' || v_coupon_in || ' was not applied after combo discount.');
        END IF;
      END IF;
    END IF;
  END IF;

  -- 6. Authenticated Bee Points redemption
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

    IF v_bp_cust.auth_user_id IS NULL THEN
      UPDATE public.bee_points_customers SET auth_user_id = v_auth_uid, updated_at = now() WHERE id = v_bp_cust.id;
    END IF;

    IF v_bp_cust.points > 0 THEN
      v_pts_used := least(v_pts_req, v_bp_cust.points);
      v_pts_disc := round(v_pts_used * 0.45, 2);
      IF v_pts_disc > (v_after_combo - v_coupon_disc) THEN
        v_pts_disc := greatest(0, v_after_combo - v_coupon_disc);
        v_pts_used := ceil(v_pts_disc / 0.45)::integer;
        v_pts_used := least(v_pts_used, v_bp_cust.points);
      END IF;
      IF v_pts_used > 0 THEN
        UPDATE public.bee_points_customers SET points = greatest(0, points - v_pts_used), updated_at = now() WHERE id = v_bp_cust.id;
        INSERT INTO public.bee_points_transactions (customer_id, tx_type, points_delta, order_amount, order_ref, order_id, notes)
        VALUES (v_bp_cust.id, 'redeem', -v_pts_used, greatest(0, v_after_combo - v_coupon_disc - v_pts_disc), v_order_number, v_order_id, 'Redeemed on verified checkout (' || v_auth_email || ')');
      END IF;
    END IF;
  END IF;

  v_total := greatest(0, v_after_combo - v_coupon_disc - v_pts_disc);

  UPDATE public.orders
  SET subtotal_amount = v_subtotal,
      combo_discount = v_combo_disc,
      combo_summary = v_combo_summary,
      coupon_code = v_coupon_code,
      coupon_discount = v_coupon_disc,
      points_redeemed = v_pts_used,
      points_discount = v_pts_disc,
      total_amount = v_total
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (v_order_id, NULL, 'pending', 'Order placed via Cart' || CASE WHEN v_combo_summary IS NOT NULL THEN ' · Combo: ' || v_combo_summary ELSE '' END, coalesce(nullif(v_auth_email, ''), v_email));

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
    'combo_discount', v_combo_disc,
    'combo_summary', v_combo_summary,
    'coupon_code', v_coupon_code,
    'coupon_discount', v_coupon_disc,
    'coupon_warning', v_coupon_warning,
    'points_redeemed', v_pts_used,
    'points_discount', v_pts_disc,
    'total_amount', v_total,
    'customer_name', v_name,
    'customer_email', v_email,
    'customer_phone', v_phone,
    'billing_address', v_billing_addr,
    'customer_notes', v_notes,
    'created_at', now(),
    'items', v_items_out
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_store_order(TEXT, JSONB, JSONB, JSONB) TO anon, authenticated, service_role;

COMMIT;
