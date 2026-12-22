-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Add material (paper/reusable) to product_variants
-- & order_items, and update create_store_order RPC for multi-item carts.
-- Migration: 20261222000001_material_and_cart_orders.sql
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Add material column on product_variants (paper | reusable)
ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS material TEXT NOT NULL DEFAULT 'paper';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'product_variants'
      AND constraint_name = 'product_variants_material_check'
  ) THEN
    ALTER TABLE public.product_variants
      ADD CONSTRAINT product_variants_material_check
      CHECK (material IN ('paper', 'reusable'));
  END IF;
END $$;

-- Backfill material from parent theme category
UPDATE public.product_variants pv
SET material = CASE WHEN t.category = 'reusable' THEN 'reusable' ELSE 'paper' END
FROM public.themes t
WHERE t.id = pv.theme_id;

-- Replace unique constraint (theme_id, age_band, book_type) -> (theme_id, material, age_band, book_type)
ALTER TABLE public.product_variants
  DROP CONSTRAINT IF EXISTS product_variants_theme_id_age_band_book_type_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'product_variants'
      AND constraint_name = 'product_variants_theme_material_age_type_key'
  ) THEN
    ALTER TABLE public.product_variants
      ADD CONSTRAINT product_variants_theme_material_age_type_key
      UNIQUE (theme_id, material, age_band, book_type);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_variants_theme_material
  ON public.product_variants (theme_id, material, age_band, book_type);

-- 2. Add material snapshot & photo flag on order_items
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS material TEXT,
  ADD COLUMN IF NOT EXISTS has_photo_attachment BOOLEAN NOT NULL DEFAULT false;

-- 3. Update create_store_order to accept material + multi-item mixed carts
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

  v_existing public.orders%ROWTYPE;
  v_order_id UUID;
  v_order_number TEXT;
  v_total NUMERIC(10,2) := 0;

  v_item JSONB;
  v_kind TEXT;
  v_theme public.themes%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_legacy public.legacy_catalog_items%ROWTYPE;
  v_theme_slug TEXT;
  v_material TEXT;
  v_product_type TEXT;
  v_child_age INTEGER;
  v_age_band TEXT;
  v_child_name TEXT;
  v_has_photo BOOLEAN;
  v_qty INTEGER;
  v_custom_details JSONB;
  v_line_total NUMERIC(10,2);
  v_snapshot_name TEXT;
  v_items_out JSONB := '[]'::jsonb;
  v_admin_email TEXT;
BEGIN
  -- Idempotency check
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

  -- Validate customer fields
  IF v_name = '' THEN
    RAISE EXCEPTION 'Please enter your full name.';
  END IF;
  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.';
  END IF;
  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN
    v_phone := substr(v_phone_raw, 3);
  ELSE
    v_phone := v_phone_raw;
  END IF;
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty.';
  END IF;
  IF jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'Maximum 30 items per order.';
  END IF;

  v_order_number := public.next_hb_order_number();

  INSERT INTO public.orders (
    order_number, idempotency_key,
    customer_name, customer_email, customer_phone,
    total_amount, order_status, payment_status, customer_notes, stock_deducted,
    traffic_source, utm_source, utm_medium, utm_campaign, landing_page
  ) VALUES (
    v_order_number, v_idem,
    v_name, v_email, v_phone,
    0, 'pending', 'unpaid', v_notes, true,
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_medium', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(nullif(lower(trim(coalesce(v_item->>'item_kind', ''))), ''), 'theme');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_child_age := nullif(trim(coalesce(v_item->>'child_age', '')), '')::integer;
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_has_photo := coalesce((v_item->>'has_photo_attachment')::boolean, false);
    v_custom_details := coalesce(v_item->'customization_details', '{}'::jsonb);

    IF jsonb_typeof(v_custom_details) <> 'object' OR pg_column_size(v_custom_details) > 4096 THEN
      v_custom_details := '{}'::jsonb;
    END IF;
    IF v_qty < 1 OR v_qty > 500 THEN
      RAISE EXCEPTION 'Quantity must be between 1 and 500.';
    END IF;

    IF v_kind = 'theme' THEN
      v_theme_slug := nullif(trim(coalesce(v_item->>'theme_slug', '')), '');
      v_material := nullif(lower(trim(coalesce(v_item->>'material', ''))), '');
      v_product_type := lower(trim(coalesce(v_item->>'product_type', '')));
      v_age_band := nullif(trim(coalesce(v_item->>'age_band', '')), '');

      IF v_material IS NOT NULL AND v_material NOT IN ('paper', 'reusable') THEN
        RAISE EXCEPTION 'Invalid format. Please choose Paper or Reusable.';
      END IF;
      IF v_product_type NOT IN ('standard', 'customized') THEN
        RAISE EXCEPTION 'Please select Standard or Customized edition.';
      END IF;
      IF v_age_band IS NULL AND v_child_age IS NOT NULL THEN
        IF v_child_age <= 5 THEN v_age_band := '2-5';
        ELSIF v_child_age <= 8 THEN v_age_band := '5-8';
        ELSE v_age_band := '8-12';
        END IF;
      END IF;
      IF v_age_band NOT IN ('2-5', '5-8', '8-12') THEN
        RAISE EXCEPTION 'Please select a valid age band (2–5, 5–8, or 8–12 years).';
      END IF;
      IF v_product_type = 'customized' AND v_child_name IS NULL THEN
        RAISE EXCEPTION 'Please enter your child''s name for Customized edition.';
      END IF;
      IF v_product_type = 'standard' THEN
        v_child_name := NULL;
        v_has_photo := false;
        v_custom_details := '{}'::jsonb;
      END IF;

      IF v_item->>'theme_id' IS NOT NULL AND v_item->>'theme_id' <> '' THEN
        SELECT * INTO v_theme FROM public.themes WHERE id = (v_item->>'theme_id')::uuid AND is_active = true;
      ELSIF v_theme_slug IS NOT NULL THEN
        SELECT * INTO v_theme FROM public.themes WHERE slug = v_theme_slug AND is_active = true;
      ELSE
        RAISE EXCEPTION 'Product theme is required.';
      END IF;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected theme is no longer available.';
      END IF;

      -- Match variant by (theme, optional material, age_band, book_type)
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE theme_id = v_theme.id
        AND (v_material IS NULL OR material = v_material)
        AND age_band = v_age_band
        AND book_type = v_product_type
        AND is_active = true
      ORDER BY CASE WHEN material = 'paper' THEN 0 ELSE 1 END
      LIMIT 1
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected option (% · % yrs · %) is not available for %.',
          coalesce(v_material, 'default'), v_age_band, v_product_type, v_theme.name;
      END IF;
      IF v_variant.stock_qty < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (% · % yrs · %). Only % left.',
          v_theme.name, v_variant.material, v_age_band, v_product_type, v_variant.stock_qty;
      END IF;

      v_line_total := v_variant.price_inr * v_qty;
      v_total := v_total + v_line_total;
      v_snapshot_name := v_theme.name || ' (' || initcap(v_variant.material) || ')';

      UPDATE public.product_variants SET stock_qty = stock_qty - v_qty, updated_at = now() WHERE id = v_variant.id;

      INSERT INTO public.inventory_adjustments (
        variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
      ) VALUES (
        v_variant.id, -v_qty, v_variant.stock_qty, v_variant.stock_qty - v_qty,
        'Order placed', v_order_number, v_email
      );

      INSERT INTO public.order_items (
        order_id, item_kind, theme_id, variant_id, product_name_snapshot,
        material, product_type, age_band, child_age, child_name, has_photo_attachment,
        quantity, unit_price, total_price, customization_details
      ) VALUES (
        v_order_id, 'theme', v_theme.id, v_variant.id, v_snapshot_name,
        v_variant.material, v_product_type, v_age_band, v_child_age, v_child_name, v_has_photo,
        v_qty, v_variant.price_inr, v_line_total, v_custom_details
      );

      v_items_out := v_items_out || jsonb_build_array(jsonb_build_object(
        'item_kind', 'theme',
        'product_name', v_snapshot_name,
        'material', v_variant.material,
        'product_type', v_product_type,
        'age_band', v_age_band,
        'child_age', v_child_age,
        'child_name', v_child_name,
        'has_photo_attachment', v_has_photo,
        'quantity', v_qty,
        'unit_price', v_variant.price_inr,
        'total_price', v_line_total,
        'customization_details', v_custom_details
      ));

    ELSIF v_kind IN ('divine_story', 'ocean_kit', 'return_gift') THEN
      SELECT * INTO v_legacy
      FROM public.legacy_catalog_items
      WHERE id = trim(coalesce(v_item->>'legacy_item_id', ''))
        AND item_kind = v_kind
        AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected item is no longer available.';
      END IF;
      IF v_kind = 'return_gift' AND v_qty < 10 THEN
        RAISE EXCEPTION 'Birthday Return Gift packs require a minimum quantity of 10 sets.';
      END IF;

      v_product_type := CASE
        WHEN v_kind = 'ocean_kit' THEN 'standard'
        WHEN v_child_name IS NOT NULL THEN 'customized'
        ELSE 'standard'
      END;

      v_line_total := v_legacy.price_inr * v_qty;
      v_total := v_total + v_line_total;
      v_snapshot_name := v_legacy.title;

      INSERT INTO public.order_items (
        order_id, item_kind, legacy_item_id, product_name_snapshot,
        material, product_type, age_band, child_age, child_name, has_photo_attachment,
        quantity, unit_price, total_price, customization_details
      ) VALUES (
        v_order_id, v_kind, v_legacy.id, v_snapshot_name,
        NULL, v_product_type, NULL, v_child_age, v_child_name, false,
        v_qty, v_legacy.price_inr, v_line_total, v_custom_details
      );

      v_items_out := v_items_out || jsonb_build_array(jsonb_build_object(
        'item_kind', v_kind,
        'product_name', v_snapshot_name,
        'material', NULL,
        'product_type', v_product_type,
        'age_band', NULL,
        'child_age', v_child_age,
        'child_name', v_child_name,
        'has_photo_attachment', false,
        'quantity', v_qty,
        'unit_price', v_legacy.price_inr,
        'total_price', v_line_total,
        'customization_details', v_custom_details
      ));
    ELSE
      RAISE EXCEPTION 'Unsupported item kind: %', v_kind;
    END IF;
  END LOOP;

  UPDATE public.orders SET total_amount = v_total WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (v_order_id, NULL, 'pending', 'Order placed via Cart', v_email);

  SELECT coalesce(value_json->>'admin_order_email', 'honeybeelearning.co@gmail.com')
  INTO v_admin_email
  FROM public.store_settings WHERE key = 'notification_config';

  INSERT INTO public.notification_logs (order_id, notification_type, recipient, delivery_status)
  VALUES
    (v_order_id, 'email_admin', coalesce(v_admin_email, 'honeybeelearning.co@gmail.com'), 'pending'),
    (v_order_id, 'email_customer', v_email, 'pending'),
    (v_order_id, 'slack', '#honeybee-orders', 'pending')
  ON CONFLICT (order_id, notification_type) DO NOTHING;

  RETURN jsonb_build_object(
    'duplicate', false,
    'order_number', v_order_number,
    'order_status', 'pending',
    'payment_status', 'unpaid',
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
