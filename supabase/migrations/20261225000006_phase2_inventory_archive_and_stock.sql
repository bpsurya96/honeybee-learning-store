-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 2 Inventory, Archiving, Bulk Pricing & Duplication
-- Migration: 20261225000006_phase2_inventory_archive_and_stock.sql
--
-- Forward-only, additive, non-destructive migration:
--   1. Add archive & optional product-level stock tracking to public.products:
--      is_archived, archived_at, stock_qty (NULL = untracked until set),
--      low_stock_threshold.
--   2. Add optional product_id FK to public.inventory_adjustments so
--      Ocean Kits, Divine Stories & Return Gifts keep full stock audit trails.
--   3. RPC public.admin_adjust_product_stock(product_id, new_qty, reason)
--   4. RPC public.admin_duplicate_product(product_id, new_slug, new_name)
--   5. RPC public.admin_bulk_update_prices(updates JSONB)
--
-- Rollback instructions:
--   • DROP FUNCTION IF EXISTS public.admin_adjust_product_stock(UUID, INTEGER, TEXT);
--   • DROP FUNCTION IF EXISTS public.admin_duplicate_product(UUID, TEXT, TEXT);
--   • DROP FUNCTION IF EXISTS public.admin_bulk_update_prices(JSONB);
--   • New columns on products & inventory_adjustments are additive & nullable/defaulted.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Archive & product-level stock columns (additive, zero data loss)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stock_qty INTEGER CHECK (stock_qty IS NULL OR stock_qty >= 0),
  ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0);

CREATE INDEX IF NOT EXISTS idx_products_archived
  ON public.products (is_archived, is_active, category_slug);

-- Public read policy also excludes archived products explicitly
DROP POLICY IF EXISTS "Public read active products" ON public.products;
CREATE POLICY "Public read active products" ON public.products
  FOR SELECT TO anon, authenticated
  USING (is_active = true AND is_archived = false);

-- 2. Allow product-level stock audit trail entries in inventory_adjustments
ALTER TABLE public.inventory_adjustments
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_inv_adj_product
  ON public.inventory_adjustments (product_id, created_at DESC)
  WHERE product_id IS NOT NULL;

-- 3. Atomic product-level stock adjustment (Ocean Kits, Divine Stories, Return Gifts)
CREATE OR REPLACE FUNCTION public.admin_adjust_product_stock(
  p_product_id UUID,
  p_new_qty INTEGER,
  p_reason TEXT DEFAULT 'Manual product stock update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod public.products%ROWTYPE;
  v_prev INTEGER;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_new_qty IS NULL OR p_new_qty < 0 THEN
    RAISE EXCEPTION 'Stock quantity must be 0 or greater';
  END IF;

  SELECT * INTO v_prod FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  v_prev := coalesce(v_prod.stock_qty, 0);

  UPDATE public.products
  SET stock_qty = p_new_qty, updated_at = now()
  WHERE id = p_product_id;

  INSERT INTO public.inventory_adjustments (
    product_id, delta, previous_qty, new_qty, reason, changed_by
  ) VALUES (
    p_product_id,
    p_new_qty - v_prev,
    v_prev,
    p_new_qty,
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Manual product stock update'),
    v_email
  );

  RETURN jsonb_build_object(
    'product_id', p_product_id,
    'previous_qty', v_prev,
    'new_qty', p_new_qty,
    'delta', p_new_qty - v_prev
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_product_stock(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_product_stock(UUID, INTEGER, TEXT) TO authenticated, service_role;

-- 4. Transactional product duplication (creates hidden draft copy w/ unique slug & SKU)
CREATE OR REPLACE FUNCTION public.admin_duplicate_product(
  p_product_id UUID,
  p_new_slug TEXT DEFAULT NULL,
  p_new_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_src public.products%ROWTYPE;
  v_new_id UUID;
  v_name TEXT;
  v_base_slug TEXT;
  v_slug TEXT;
  v_suffix INTEGER := 1;
  v_ag public.product_age_groups%ROWTYPE;
  v_new_ag_id UUID;
  v_ag_map JSONB := '{}'::jsonb;
  v_var public.product_variations%ROWTYPE;
  v_img public.product_images%ROWTYPE;
  v_item public.product_included_items%ROWTYPE;
  v_sku TEXT;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_src FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  v_name := coalesce(nullif(trim(coalesce(p_new_name, '')), ''), v_src.name || ' (Copy)');
  v_base_slug := lower(regexp_replace(coalesce(nullif(trim(coalesce(p_new_slug, '')), ''), v_src.slug || '-copy'), '[^a-z0-9]+', '-', 'g'));
  v_base_slug := trim(both '-' from left(v_base_slug, 56));
  IF v_base_slug = '' THEN v_base_slug := 'product-copy'; END IF;

  v_slug := v_base_slug;
  WHILE EXISTS (SELECT 1 FROM public.products WHERE slug = v_slug) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix;
  END LOOP;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable, stock_qty, low_stock_threshold,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    v_slug, v_src.category_slug, v_name, v_src.short_description, v_src.description,
    v_src.base_price, v_src.discount_price, v_src.badge, v_src.fallback_emoji,
    false, false, false, coalesce(v_src.sort_order, 100) + 1,
    v_src.min_order_qty, v_src.is_customizable, v_src.stock_qty, v_src.low_stock_threshold,
    v_src.default_image_url, v_src.default_thumbnail_url, v_src.default_image_path, v_src.attributes
  )
  RETURNING id INTO v_new_id;

  -- Clone age groups & keep old->new ID mapping
  FOR v_ag IN SELECT * FROM public.product_age_groups WHERE product_id = p_product_id ORDER BY sort_order
  LOOP
    INSERT INTO public.product_age_groups (product_id, slug, label, min_age, max_age, sort_order, is_active)
    VALUES (v_new_id, v_ag.slug, v_ag.label, v_ag.min_age, v_ag.max_age, v_ag.sort_order, v_ag.is_active)
    RETURNING id INTO v_new_ag_id;
    v_ag_map := jsonb_set(v_ag_map, ARRAY[v_ag.id::text], to_jsonb(v_new_ag_id::text), true);
  END LOOP;

  -- Clone variations with unique SKUs
  FOR v_var IN SELECT * FROM public.product_variations WHERE product_id = p_product_id ORDER BY sort_order
  LOOP
    v_sku := upper(left(v_slug, 28) || '-' || substr(md5(random()::text || v_var.id::text), 1, 6));
    INSERT INTO public.product_variations (
      product_id, age_group_id, sku, material, edition_type, age_label, label,
      price_inr, discount_price_inr, stock_qty, low_stock_threshold,
      requires_name, requires_photo, is_active, sort_order
    ) VALUES (
      v_new_id,
      CASE WHEN v_var.age_group_id IS NOT NULL AND v_ag_map ? v_var.age_group_id::text
        THEN (v_ag_map->>v_var.age_group_id::text)::uuid ELSE NULL END,
      v_sku, v_var.material, v_var.edition_type, v_var.age_label, v_var.label,
      v_var.price_inr, v_var.discount_price_inr, v_var.stock_qty, v_var.low_stock_threshold,
      v_var.requires_name, v_var.requires_photo, v_var.is_active, v_var.sort_order
    );
  END LOOP;

  -- Clone image metadata (safe because is_storage_path_referenced prevents orphan removal)
  FOR v_img IN SELECT * FROM public.product_images WHERE product_id = p_product_id ORDER BY sort_order
  LOOP
    INSERT INTO public.product_images (
      product_id, age_group_id, image_role, storage_bucket, storage_path, thumbnail_path,
      public_url, thumbnail_url, alt_text, width, height, file_size_bytes, mime_type,
      sort_order, is_primary
    ) VALUES (
      v_new_id,
      CASE WHEN v_img.age_group_id IS NOT NULL AND v_ag_map ? v_img.age_group_id::text
        THEN (v_ag_map->>v_img.age_group_id::text)::uuid ELSE NULL END,
      v_img.image_role, v_img.storage_bucket, v_img.storage_path, v_img.thumbnail_path,
      v_img.public_url, v_img.thumbnail_url, v_img.alt_text, v_img.width, v_img.height,
      v_img.file_size_bytes, v_img.mime_type, v_img.sort_order, v_img.is_primary
    );
  END LOOP;

  -- Clone included items
  FOR v_item IN SELECT * FROM public.product_included_items WHERE product_id = p_product_id ORDER BY sort_order
  LOOP
    INSERT INTO public.product_included_items (
      product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
    ) VALUES (
      v_new_id, v_item.name, v_item.description, v_item.quantity,
      v_item.image_url, v_item.thumbnail_url, v_item.image_path, v_item.sort_order
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'product_id', v_new_id,
    'slug', v_slug,
    'name', v_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_duplicate_product(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_duplicate_product(UUID, TEXT, TEXT) TO authenticated, service_role;

-- 5. Transactional bulk price update (products & variations)
CREATE OR REPLACE FUNCTION public.admin_bulk_update_prices(p_updates JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row JSONB;
  v_kind TEXT;
  v_id UUID;
  v_price NUMERIC(10,2);
  v_disc NUMERIC(10,2);
  v_updated INTEGER := 0;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF jsonb_typeof(p_updates) <> 'array' THEN
    RAISE EXCEPTION 'p_updates must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_updates)
  LOOP
    v_kind := lower(coalesce(v_row->>'kind', 'product'));
    IF (v_row->>'id') !~* '^[0-9a-f-]{36}$' THEN CONTINUE; END IF;
    v_id := (v_row->>'id')::uuid;
    v_price := round(greatest(0, (v_row->>'price')::numeric), 2);
    v_disc := CASE
      WHEN v_row->>'discount_price' IS NULL OR trim(v_row->>'discount_price') = '' THEN NULL
      ELSE round(greatest(0, (v_row->>'discount_price')::numeric), 2)
    END;
    IF v_disc IS NOT NULL AND v_disc > v_price THEN
      RAISE EXCEPTION 'Discount price (%) cannot exceed base price (%) for %', v_disc, v_price, v_id;
    END IF;

    IF v_kind = 'variation' THEN
      UPDATE public.product_variations
      SET price_inr = greatest(1, v_price),
          discount_price_inr = v_disc,
          updated_at = now()
      WHERE id = v_id;
    ELSE
      UPDATE public.products
      SET base_price = v_price,
          discount_price = v_disc,
          updated_at = now()
      WHERE id = v_id;
    END IF;
    IF FOUND THEN v_updated := v_updated + 1; END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'updated', v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_bulk_update_prices(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_update_prices(JSONB) TO authenticated, service_role;

COMMIT;
