-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Dynamic Bundle / Combo Pricing Rules (Server-Priced)
-- Migration: 20261226000001_divine_combo_pricing_rules.sql
--
-- Forward-only, additive, non-destructive migration:
--   1. Creates public.bundle_pricing_rules (public read active; admin CRUD).
--      Editable from Admin → Marketing → Combo Rules (/admin/marketing#combos).
--   2. Seeds the 10 Divine Stories combo rules (Standard ₹75 & Customized ₹90
--      for 3, 5, 8, 10, and 13 books).
--   3. Adds combo_discount & combo_summary columns to public.orders.
--   4. Upgrades public.create_store_order(...) to apply bundle_pricing_rules
--      server-side (greedy largest-pack decomposition) for qualifying
--      divine_stories bedtime books (excluding devotional_special &
--      devotional_combo items), preserving ALL Phase 1 security checks
--      (verified Google Bee Points, coupon row locking, usage caps).
--
-- Rollback instructions:
--   • Re-run create_store_order from 20261225000005_phase1_security_and_integrity.sql
--   • DROP TABLE IF EXISTS public.bundle_pricing_rules;
--   • combo_discount / combo_summary on public.orders are additive & defaulted.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Dynamic Bundle / Combo Pricing Rules table
CREATE TABLE IF NOT EXISTS public.bundle_pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_slug TEXT NOT NULL REFERENCES public.product_categories(slug) ON UPDATE CASCADE ON DELETE CASCADE,
  edition_type TEXT NOT NULL DEFAULT 'standard' CHECK (edition_type IN ('standard', 'customized', 'any')),
  label TEXT NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 120),
  min_qty INTEGER NOT NULL CHECK (min_qty >= 2 AND min_qty <= 100),
  combo_price NUMERIC(10,2) NOT NULL CHECK (combo_price >= 0),
  savings_hint NUMERIC(10,2) CHECK (savings_hint IS NULL OR savings_hint >= 0),
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (category_slug, edition_type, min_qty)
);

CREATE INDEX IF NOT EXISTS idx_bundle_rules_cat_active
  ON public.bundle_pricing_rules (category_slug, edition_type, is_active, min_qty DESC);

DROP TRIGGER IF EXISTS trg_bundle_pricing_rules_updated_at ON public.bundle_pricing_rules;
CREATE TRIGGER trg_bundle_pricing_rules_updated_at
  BEFORE UPDATE ON public.bundle_pricing_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.bundle_pricing_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active bundle_pricing_rules" ON public.bundle_pricing_rules;
CREATE POLICY "Public read active bundle_pricing_rules" ON public.bundle_pricing_rules
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access bundle_pricing_rules" ON public.bundle_pricing_rules;
CREATE POLICY "Admin full access bundle_pricing_rules" ON public.bundle_pricing_rules
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

GRANT SELECT ON public.bundle_pricing_rules TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.bundle_pricing_rules TO authenticated, service_role;

-- 2. Seed Divine Stories Combo Rules (Standard ₹75 & Customized ₹90)
INSERT INTO public.bundle_pricing_rules (category_slug, edition_type, label, min_qty, combo_price, savings_hint, notes, is_active, sort_order)
VALUES
  ('divine_stories', 'standard',   '3 Books Standard Combo',    3,  215.00, 10.00, '3 × ₹75 = ₹225 → ₹215 (Save ₹10)',    true, 10),
  ('divine_stories', 'standard',   '5 Books Standard Combo',    5,  349.00, 26.00, '5 × ₹75 = ₹375 → ₹349 (Save ₹26)',    true, 20),
  ('divine_stories', 'standard',   '8 Books Standard Combo',    8,  549.00, 51.00, '8 × ₹75 = ₹600 → ₹549 (Save ₹51)',    true, 30),
  ('divine_stories', 'standard',   '10 Books Standard Combo',  10,  679.00, 71.00, '10 × ₹75 = ₹750 → ₹679 (Save ₹71)',   true, 40),
  ('divine_stories', 'standard',   '13 Books Standard Combo',  13,  890.00, 85.00, '13 × ₹75 = ₹975 → ₹890 (Save ₹85)',   true, 50),
  ('divine_stories', 'customized', '3 Books Customized Combo',  3,  259.00, 11.00, '3 × ₹90 = ₹270 → ₹259 (Save ₹11)',    true, 60),
  ('divine_stories', 'customized', '5 Books Customized Combo',  5,  425.00, 25.00, '5 × ₹90 = ₹450 → ₹425 (Save ₹25)',    true, 70),
  ('divine_stories', 'customized', '8 Books Customized Combo',  8,  669.00, 51.00, '8 × ₹90 = ₹720 → ₹669 (Save ₹51)',    true, 80),
  ('divine_stories', 'customized', '10 Books Customized Combo',10,  830.00, 70.00, '10 × ₹90 = ₹900 → ₹830 (Save ₹70)',   true, 90),
  ('divine_stories', 'customized', '13 Books Customized Combo',13, 1085.00, 85.00, '13 × ₹90 = ₹1,170 → ₹1,085 (Save ₹85)', true, 100)
ON CONFLICT (category_slug, edition_type, min_qty) DO UPDATE SET
  label = EXCLUDED.label,
  combo_price = EXCLUDED.combo_price,
  savings_hint = EXCLUDED.savings_hint,
  notes = EXCLUDED.notes,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order;

-- 3. Additive combo tracking columns on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS combo_discount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (combo_discount >= 0),
  ADD COLUMN IF NOT EXISTS combo_summary TEXT;

-- 4. Pure server-side helper: compute combo discount for a given category/edition qty & unit price
CREATE OR REPLACE FUNCTION public.compute_bundle_discount(
  p_category_slug TEXT,
  p_edition_type TEXT,
  p_total_qty INTEGER,
  p_regular_subtotal NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rem INTEGER := greatest(0, coalesce(p_total_qty, 0));
  v_avg_unit NUMERIC(10,4);
  v_rule RECORD;
  v_packs INTEGER;
  v_total_disc NUMERIC(10,2) := 0;
  v_parts TEXT[] := ARRAY[]::TEXT[];
  v_pack_disc NUMERIC(10,2);
BEGIN
  IF v_rem < 2 OR coalesce(p_regular_subtotal, 0) <= 0 THEN
    RETURN jsonb_build_object('discount', 0, 'summary', NULL);
  END IF;

  v_avg_unit := p_regular_subtotal / v_rem;

  FOR v_rule IN
    SELECT min_qty, combo_price, label
    FROM public.bundle_pricing_rules
    WHERE category_slug = p_category_slug
      AND (edition_type = p_edition_type OR edition_type = 'any')
      AND is_active = true
      AND min_qty <= v_rem
    ORDER BY min_qty DESC, combo_price ASC
  LOOP
    IF v_rem >= v_rule.min_qty THEN
      v_packs := v_rem / v_rule.min_qty;
      v_pack_disc := round(greatest(0, (v_avg_unit * v_rule.min_qty) - v_rule.combo_price), 2);
      IF v_pack_disc > 0 THEN
        v_total_disc := v_total_disc + (v_pack_disc * v_packs);
        v_parts := array_append(v_parts, v_packs || '× ' || v_rule.label);
      END IF;
      v_rem := v_rem % v_rule.min_qty;
    END IF;
  END LOOP;

  v_total_disc := least(p_regular_subtotal, round(v_total_disc, 2));
  RETURN jsonb_build_object(
    'discount', v_total_disc,
    'summary', CASE WHEN array_length(v_parts, 1) > 0 THEN array_to_string(v_parts, ' + ') ELSE NULL END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.compute_bundle_discount(TEXT, TEXT, INTEGER, NUMERIC) TO anon, authenticated, service_role;

-- 5. Upgraded create_store_order(...) — applies bundle_pricing_rules server-side
--    Preserves ALL Phase 1 security hardening (verified Google Bee Points, coupon locking, limits)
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
      v_unit_price := coalesce(v_prod.discount_price, v_prod.base_price);
      v_edition := CASE WHEN v_child_name IS NOT NULL AND v_prod.is_customizable THEN 'customized' ELSE 'standard' END;
      v_material := NULL;
      v_age_label := nullif(trim(coalesce(v_prod.attributes->>'age_group', '')), '');
      v_snapshot_name := v_prod.name;
    END IF;

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;
    v_selected_img := coalesce(v_selected_img, v_prod.default_image_url);

    -- Accumulate qualifying Divine Stories bedtime books for combo pricing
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

  -- 4.5 Server-side Divine Stories Combo Pricing (from public.bundle_pricing_rules)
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

  -- 5. Atomic server-side coupon validation & usage enforcement (applied after combo discount)
  IF v_coupon_in IS NOT NULL THEN
    SELECT * INTO v_coupon_row FROM public.coupons WHERE upper(code) = v_coupon_in FOR UPDATE;
    IF FOUND AND v_coupon_row.is_active THEN
      v_coupon_res := public.validate_coupon(v_coupon_row.code, v_after_combo);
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
        v_coupon_disc := least(v_after_combo, coalesce((v_coupon_res->>'discount_amount')::numeric, 0));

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

COMMIT;
