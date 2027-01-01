-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Bill of Supply, Saved Customer Address & Manual Orders
--
-- Adds:
--   1. customer_profiles.address (+ idempotent full_name)
--   2. orders.billing_address, packing_amount, shipping_amount, manual_discount,
--      payment_method, order_source
--   3. get_my_profile() returning address, email, full_name, mobile & cooldown
--   4. update_my_profile_address(p_address) (no 30-day lock)
--   5. admin_list_customer_profiles() & admin_update_customer_profile() w/ address
--   6. create_store_order() persisting orders.billing_address & syncing to
--      customer_profiles.address for signed-in users
--   7. admin_create_manual_order(p_payload) for WhatsApp / Instagram / Phone /
--      Direct orders (supports catalog & custom line items, packing, shipping,
--      discount, payment method, queues email_customer + email_admin + telegram)
--   8. auth_user_exists_by_email(p_email) helper (service_role only) for
--      deciding login-to-track copy in order-notifications Edge Function
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Customer Profiles: add address (+ idempotent full_name) ──
ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT;

-- ── 2. Orders: Bill of Supply & Manual/WhatsApp order fields ──
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS billing_address TEXT,
  ADD COLUMN IF NOT EXISTS packing_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (packing_amount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  ADD COLUMN IF NOT EXISTS manual_discount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (manual_discount >= 0),
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS order_source TEXT NOT NULL DEFAULT 'website';

-- Ensure order_items.product_id allows NULL for custom manual line items
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'order_items'
      AND column_name = 'product_id' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.order_items ALTER COLUMN product_id DROP NOT NULL;
  END IF;
END $$;

-- ── 3. get_my_profile() with email, full_name, and address ──
DROP FUNCTION IF EXISTS public.get_my_profile();
CREATE FUNCTION public.get_my_profile()
RETURNS TABLE (
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  next_edit_at TIMESTAMPTZ,
  can_edit_mobile BOOLEAN,
  email TEXT,
  full_name TEXT,
  address TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.customer_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT cp.* INTO v_row
  FROM public.customer_profiles cp
  WHERE cp.auth_user_id = v_uid;

  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TIMESTAMPTZ, TRUE, NULL::TEXT, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    v_row.mobile,
    v_row.mobile_updated_at,
    CASE
      WHEN v_row.mobile_updated_at IS NOT NULL AND v_row.mobile_updated_at > now() - INTERVAL '30 days'
        THEN v_row.mobile_updated_at + INTERVAL '30 days'
      ELSE NULL::TIMESTAMPTZ
    END,
    (v_row.mobile_updated_at IS NULL OR v_row.mobile_updated_at <= now() - INTERVAL '30 days'),
    v_row.email,
    v_row.full_name,
    v_row.address;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

-- ── 4. Customer self-service address update (no 30-day cooldown) ──
CREATE OR REPLACE FUNCTION public.update_my_profile_address(p_address TEXT)
RETURNS TABLE (
  address TEXT,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := lower(trim(coalesce(auth.jwt()->>'email', '')));
  v_addr TEXT := nullif(left(trim(coalesce(p_address, '')), 1000), '');
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to save your billing address.';
  END IF;

  IF v_addr IS NOT NULL AND char_length(v_addr) < 10 THEN
    RAISE EXCEPTION 'Please enter your complete billing / delivery address (including city & pincode).';
  END IF;

  INSERT INTO public.customer_profiles AS cp (auth_user_id, email, address, updated_at)
  VALUES (v_uid, nullif(v_email, ''), v_addr, v_now)
  ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
    SET email = COALESCE(nullif(trim(cp.email), ''), nullif(v_email, '')),
        address = v_addr,
        updated_at = v_now;

  RETURN QUERY SELECT v_addr, v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_profile_address(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile_address(TEXT) TO authenticated;

-- ── 5. Admin CRM profile list & update with address ──
DROP FUNCTION IF EXISTS public.admin_list_customer_profiles();
CREATE FUNCTION public.admin_list_customer_profiles()
RETURNS TABLE (
  auth_user_id UUID,
  email TEXT,
  full_name TEXT,
  mobile TEXT,
  address TEXT,
  mobile_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  RETURN QUERY
  SELECT
    u.id AS auth_user_id,
    coalesce(nullif(lower(trim(cp.email)), ''), u.email::TEXT) AS email,
    coalesce(
      nullif(trim(cp.full_name), ''),
      nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(u.raw_user_meta_data->>'name'), ''),
      split_part(coalesce(u.email::TEXT, ''), '@', 1)
    ) AS full_name,
    cp.mobile,
    cp.address,
    cp.mobile_updated_at,
    u.created_at,
    u.last_sign_in_at
  FROM auth.users u
  LEFT JOIN public.customer_profiles cp ON cp.auth_user_id = u.id
  ORDER BY coalesce(u.last_sign_in_at, u.created_at) DESC
  LIMIT 1000;
END;
$$;

DROP FUNCTION IF EXISTS public.admin_update_customer_profile(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_update_customer_profile(UUID, TEXT, TEXT, TEXT);
CREATE FUNCTION public.admin_update_customer_profile(
  p_auth_user_id UUID,
  p_mobile TEXT,
  p_email TEXT DEFAULT NULL,
  p_full_name TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL
)
RETURNS TABLE (
  auth_user_id UUID,
  mobile TEXT,
  mobile_updated_at TIMESTAMPTZ,
  email TEXT,
  full_name TEXT,
  address TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := nullif(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g'), '');
  v_email TEXT := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_name TEXT := nullif(left(trim(coalesce(p_full_name, '')), 120), '');
  v_addr TEXT := nullif(left(trim(coalesce(p_address, '')), 1000), '');
  v_now TIMESTAMPTZ := now();
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Missing customer account ID.';
  END IF;

  IF v_clean IS NOT NULL AND v_clean !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'Enter a valid 10-digit mobile number (or leave blank to clear).';
  END IF;

  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Enter a valid contact email address.';
  END IF;

  INSERT INTO public.customer_profiles AS cp (auth_user_id, full_name, email, mobile, address, mobile_updated_at, updated_at)
  VALUES (p_auth_user_id, v_name, v_email, v_clean, v_addr, CASE WHEN v_clean IS NOT NULL THEN v_now ELSE NULL END, v_now)
  ON CONFLICT ON CONSTRAINT customer_profiles_pkey DO UPDATE
    SET full_name = COALESCE(v_name, cp.full_name),
        email = COALESCE(v_email, cp.email),
        address = COALESCE(v_addr, cp.address),
        mobile = EXCLUDED.mobile,
        mobile_updated_at = CASE
          WHEN EXCLUDED.mobile IS NULL THEN NULL
          WHEN EXCLUDED.mobile IS DISTINCT FROM cp.mobile THEN v_now
          ELSE cp.mobile_updated_at
        END,
        updated_at = v_now;

  RETURN QUERY
  SELECT cp.auth_user_id, cp.mobile, cp.mobile_updated_at, cp.email, cp.full_name, cp.address
  FROM public.customer_profiles cp
  WHERE cp.auth_user_id = p_auth_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_customer_profiles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_customer_profiles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_profile(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- ── 6. Helper for Edge Function (service_role only): check if Google account exists ──
CREATE OR REPLACE FUNCTION public.auth_user_exists_by_email(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE lower(email) = lower(trim(coalesce(p_email, '')))
  );
$$;

REVOKE ALL ON FUNCTION public.auth_user_exists_by_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_exists_by_email(TEXT) TO service_role;

-- ── 7. Update create_store_order() to store billing_address & sync to customer_profiles ──
-- Preserves full pricing/stock/combo/coupon/points logic from 20261229000010.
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
  v_pts_raw TEXT := regexp_replace(coalesce(p_customer->>'redeem_points', '0'), '[^0-9]', '', 'g');
  v_pts_req INTEGER := CASE WHEN v_pts_raw = '' THEN 0 ELSE least(1000000, v_pts_raw::integer) END;

  v_auth_role TEXT := coalesce(auth.role(), '');
  v_auth_uid UUID := auth.uid();
  v_auth_email TEXT := lower(coalesce(auth.jwt()->>'email', ''));

  v_existing public.orders%ROWTYPE;
  v_order_id UUID;
  v_order_number TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_after_combo NUMERIC(10,2) := 0;
  v_combo_disc NUMERIC(10,2) := 0;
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
  v_scope_ok BOOLEAN := true;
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
        'combo_discount', v_existing.combo_discount,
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

  -- Lock signed-in Google email server-side
  IF v_auth_uid IS NOT NULL AND v_auth_email <> '' THEN
    v_email := v_auth_email;
  END IF;

  IF v_name = '' THEN RAISE EXCEPTION 'Please enter your full name.'; END IF;
  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please enter a valid email address.'; END IF;
  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN v_phone := substr(v_phone_raw, 3); ELSE v_phone := v_phone_raw; END IF;
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Your cart is empty.'; END IF;
  IF jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Maximum 30 items per order.'; END IF;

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

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(nullif(lower(trim(coalesce(v_item->>'item_kind', ''))), ''), 'theme_books');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_child_age := nullif(trim(coalesce(v_item->>'child_age', '')), '')::integer;
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_selected_img := nullif(left(trim(coalesce(v_item->>'selected_image_url', '')), 600), '');
    v_photo_path := nullif(left(trim(coalesce(v_item->>'child_photo_path', '')), 400), '');
    v_has_photo := coalesce((v_item->>'has_photo_attachment')::boolean, false);
    v_custom_details := coalesce(v_item->'customization_details', '{}'::jsonb);

    IF jsonb_typeof(v_custom_details) <> 'object' OR pg_column_size(v_custom_details) > 4096 THEN
      v_custom_details := '{}'::jsonb;
    END IF;
    IF v_qty < 1 OR v_qty > 500 THEN RAISE EXCEPTION 'Quantity must be between 1 and 500.'; END IF;

    IF v_auth_role <> 'service_role' THEN
      IF v_photo_path IS NOT NULL THEN
        IF v_auth_uid IS NULL OR v_photo_path NOT LIKE (v_auth_uid::text || '/%') THEN
          v_photo_path := NULL;
        END IF;
      END IF;
    END IF;

    v_prod_slug := coalesce(
      nullif(trim(coalesce(v_item->>'product_slug', '')), ''),
      nullif(trim(coalesce(v_item->>'theme_slug', '')), ''),
      nullif(trim(coalesce(v_item->>'legacy_item_id', '')), '')
    );

    v_prod := NULL;
    IF v_item->>'product_id' IS NOT NULL AND v_item->>'product_id' ~* '^[0-9a-f-]{36}$' THEN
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

      SELECT * INTO v_prod FROM public.products WHERE id = v_prod.id FOR UPDATE;
      IF v_prod.stock_qty IS NOT NULL THEN
        IF v_prod.stock_qty < v_qty THEN
          RAISE EXCEPTION 'Insufficient stock for %. Only % left.', v_prod.name, v_prod.stock_qty;
        END IF;
        UPDATE public.products SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_prod.id;
        INSERT INTO public.inventory_adjustments (product_id, delta, previous_qty, new_qty, reason, order_ref, changed_by)
        VALUES (v_prod.id, -v_qty, v_prod.stock_qty, v_prod.stock_qty - v_qty, 'Order placed', v_order_number, coalesce(nullif(v_auth_email, ''), v_email));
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

  -- Server-side Divine Stories Combo Pricing (exact DP)
  IF v_div_std_qty >= 2 THEN
    v_combo_res := public.compute_bundle_discount('divine_stories', 'standard', v_div_std_qty, v_div_std_sub);
    IF coalesce((v_combo_res->>'discount')::numeric, 0) > 0 THEN
      v_combo_disc := v_combo_disc + (v_combo_res->>'discount')::numeric;
      IF v_combo_res->>'summary' IS NOT NULL THEN
        v_combo_parts := array_append(v_combo_parts, v_combo_res->>'summary');
      END IF;
    END IF;
  END IF;
  IF v_div_cust_qty >= 2 THEN
    v_combo_res := public.compute_bundle_discount('divine_stories', 'customized', v_div_cust_qty, v_div_cust_sub);
    IF coalesce((v_combo_res->>'discount')::numeric, 0) > 0 THEN
      v_combo_disc := v_combo_disc + (v_combo_res->>'discount')::numeric;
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

  -- Coupon validation with category_slug / product_id scope
  IF v_coupon_in IS NOT NULL THEN
    SELECT * INTO v_coupon_row FROM public.coupons WHERE upper(code) = v_coupon_in FOR UPDATE;
    IF NOT FOUND OR NOT v_coupon_row.is_active THEN
      v_coupon_warning := 'Coupon ' || v_coupon_in || ' is invalid or inactive and was not applied.';
    ELSE
      v_scope_ok := true;
      IF v_coupon_row.product_id IS NOT NULL THEN
        SELECT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_order_id AND product_id = v_coupon_row.product_id) INTO v_scope_ok;
        IF NOT v_scope_ok THEN
          v_coupon_warning := 'Coupon ' || v_coupon_in || ' does not apply to the selected product(s).';
        END IF;
      ELSIF nullif(trim(coalesce(v_coupon_row.category_slug, '')), '') IS NOT NULL THEN
        SELECT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_order_id AND item_kind = trim(v_coupon_row.category_slug)) INTO v_scope_ok;
        IF NOT v_scope_ok THEN
          v_coupon_warning := 'Coupon ' || v_coupon_in || ' applies only to ' || replace(trim(v_coupon_row.category_slug), '_', ' ') || '.';
        END IF;
      END IF;

      IF v_scope_ok THEN
        IF v_coupon_row.usage_limit IS NOT NULL AND v_coupon_row.used_count >= v_coupon_row.usage_limit THEN
          RAISE EXCEPTION 'Coupon % has reached its usage limit.', v_coupon_in;
        END IF;
        IF v_coupon_row.per_customer_limit IS NOT NULL THEN
          SELECT count(*) INTO v_cust_coupon_uses
          FROM public.coupon_usages cu
          WHERE cu.coupon_id = v_coupon_row.id
            AND (lower(coalesce(cu.customer_email, '')) = v_email OR (length(v_phone) = 10 AND cu.customer_phone = v_phone));
          IF v_cust_coupon_uses >= v_coupon_row.per_customer_limit THEN
            RAISE EXCEPTION 'You have already used coupon %.', v_coupon_in;
          END IF;
        END IF;
        IF v_coupon_row.is_first_order_only THEN
          SELECT count(*) INTO v_prior_orders
          FROM public.orders o
          WHERE o.id <> v_order_id
            AND o.order_status NOT IN ('cancelled', 'refunded')
            AND (lower(o.customer_email) = v_email OR (length(v_phone) = 10 AND o.customer_phone = v_phone));
          IF v_prior_orders > 0 THEN
            RAISE EXCEPTION 'Coupon % is valid only on your first order.', v_coupon_in;
          END IF;
        END IF;

        v_coupon_res := public.validate_coupon(v_coupon_in, v_after_combo);
        IF coalesce((v_coupon_res->>'valid')::boolean, false) THEN
          v_coupon_code := v_coupon_res->>'code';
          v_coupon_disc := least(v_after_combo, coalesce((v_coupon_res->>'discount_amount')::numeric, 0));
          UPDATE public.coupons SET used_count = used_count + 1, updated_at = now() WHERE id = v_coupon_row.id;
          INSERT INTO public.coupon_usages (coupon_id, order_id, order_number, customer_email, customer_phone, discount_amount)
          VALUES (v_coupon_row.id, v_order_id, v_order_number, v_email, v_phone, v_coupon_disc);
        ELSE
          v_coupon_warning := coalesce(nullif(trim(coalesce(v_coupon_res->>'message', '')), ''), 'Coupon ' || v_coupon_in || ' could not be applied to this order total.');
        END IF;
      END IF;
    END IF;
  END IF;

  -- Bee Points redemption
  IF v_pts_req > 0 THEN
    IF v_auth_uid IS NULL OR v_auth_email = '' THEN
      RAISE EXCEPTION 'Please sign in with Google to redeem Bee Points.';
    END IF;

    SELECT * INTO v_bp_cust
    FROM public.bee_points_customers
    WHERE auth_user_id = v_auth_uid
       OR (lower(coalesce(email, '')) = v_auth_email AND auth_user_id IS NULL)
    ORDER BY CASE WHEN auth_user_id = v_auth_uid THEN 0 ELSE 1 END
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

-- ── 8. Admin Manual / WhatsApp Order Creation RPC ──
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
  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN v_phone := substr(v_phone_raw, 3); ELSE v_phone := v_phone_raw; END IF;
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
    order_number, idempotency_key,
    customer_name, customer_email, customer_phone, billing_address,
    payment_method, order_source, traffic_source,
    subtotal_amount, manual_discount, packing_amount, shipping_amount, total_amount,
    order_status, payment_status, customer_notes, stock_deducted
  ) VALUES (
    v_order_number, v_idem,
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
    v_edition := CASE WHEN lower(trim(coalesce(v_item->>'product_type', ''))) = 'customized' THEN 'customized' ELSE 'standard' END;
    v_age_band := nullif(left(trim(coalesce(v_item->>'age_band', '')), 40), '');
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_unit_price := round(coalesce((v_item->>'unit_price')::numeric, -1), 2);
    IF v_qty < 1 OR v_qty > 500 THEN RAISE EXCEPTION 'Item quantity must be between 1 and 500.'; END IF;
    IF v_unit_price < 0 THEN RAISE EXCEPTION 'Item unit price must be 0 or greater.'; END IF;

    v_line_total := round(v_qty * v_unit_price, 2);
    v_subtotal := v_subtotal + v_line_total;

    INSERT INTO public.order_items (
      order_id, item_kind, product_id,
      product_name_snapshot, product_type, age_band, child_name,
      quantity, unit_price, total_price, customization_details
    ) VALUES (
      v_order_id, v_item_kind, v_prod_id,
      v_item_name, v_edition, v_age_band, v_child_name,
      v_qty, v_unit_price, v_line_total, '{}'::jsonb
    );
  END LOOP;

  v_discount := least(v_subtotal, v_discount);
  v_total := greatest(0, v_subtotal - v_discount + v_packing + v_shipping);

  UPDATE public.orders
  SET subtotal_amount = v_subtotal,
      manual_discount = v_discount,
      total_amount = v_total
  WHERE id = v_order_id;

  -- If customer already has a Google account, sync their billing address (and fill empty name/mobile)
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
  VALUES (v_order_id, NULL, v_status, 'Manual order created (' || initcap(v_source) || ')', v_admin_email);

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

COMMIT;
