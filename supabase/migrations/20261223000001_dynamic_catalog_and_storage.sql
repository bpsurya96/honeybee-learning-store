-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Dynamic Product, Variation, Image & Content Schema
-- Migration: 20261223000001_dynamic_catalog_and_storage.sql
--
-- Reuses existing:
--   • public.admin_allowlist, public.is_hbl_admin(), public.is_hbl_owner()
--   • public.set_updated_at()
--   • public.orders, public.order_items, public.order_status_history,
--     public.notification_logs, public.order_daily_counters
--   • public.bee_points_customers, public.bee_points_transactions
--   • public.coupons, public.customer_reviews, public.store_settings
--   • public.analytics_sessions, public.analytics_events
--   • storage bucket 'child-photos' (STRICTLY PRIVATE — never public)
--
-- Introduces unified, extensible catalog & media system:
--   1. Supabase Storage bucket 'product-images' (public read, admin-only write)
--   2. Enhanced public.product_categories (4 core sections + future categories)
--   3. public.products (single table for Theme Books, Ocean Kits, Divine Stories,
--      Return Gifts & future categories)
--   4. public.product_age_groups (admin-configurable per product, not hardcoded)
--   5. public.product_variations (material/edition/age/price/discount/stock/SKU)
--   6. public.product_images (default, gallery, standard_*, customized_*, age_*, included_item)
--   7. public.product_included_items (configurable kit/pack contents with optional images)
--   8. public.site_content (dynamic homepage hero slides, banners, section headers)
--   9. Reference-safe storage path checking & safe product deletion RPCs
--  10. Updated create_store_order, admin_update_order, admin_adjust_variation_stock,
--      and get_v2_dashboard_summary RPCs (zero client-trusted pricing)
--
-- Starting fresh with catalog data: cleanly removes obsolete split tables
-- (public.product_variants, public.themes, public.legacy_catalog_items) after
-- detaching nullable FKs on public.order_items & public.inventory_adjustments.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. STORAGE BUCKETS & POLICIES
-- ───────────────────────────────────────────────────────────────────────────

-- Public bucket for storefront product & content images (CDN-friendly public read)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MB max (client optimizes to WebP well under this)
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

-- Ensure child-photos bucket ALWAYS remains PRIVATE (never public!)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'child-photos',
  'child-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- product-images policies: public READ, admin-only INSERT / UPDATE / DELETE
DROP POLICY IF EXISTS "Public read product images" ON storage.objects;
CREATE POLICY "Public read product images" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Admin upload product images" ON storage.objects;
CREATE POLICY "Admin upload product images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.is_hbl_admin());

DROP POLICY IF EXISTS "Admin update product images" ON storage.objects;
CREATE POLICY "Admin update product images" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_hbl_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_hbl_admin());

DROP POLICY IF EXISTS "Admin delete product images" ON storage.objects;
CREATE POLICY "Admin delete product images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_hbl_admin());

-- Re-verify strict child-photos policies (owner upload/read/delete, admin read/delete)
DROP POLICY IF EXISTS "Child photo owner upload" ON storage.objects;
CREATE POLICY "Child photo owner upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'child-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Child photo owner or admin read" ON storage.objects;
CREATE POLICY "Child photo owner or admin read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'child-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_hbl_admin()
    )
  );

DROP POLICY IF EXISTS "Child photo owner or admin delete" ON storage.objects;
CREATE POLICY "Child photo owner or admin delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'child-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_hbl_admin()
    )
  );

-- ───────────────────────────────────────────────────────────────────────────
-- 2. PRODUCT CATEGORIES (4 core sections + extensible future categories)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_categories (
  slug TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'unified',
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.product_categories
  ADD COLUMN IF NOT EXISTS banner_url TEXT,
  ADD COLUMN IF NOT EXISTS banner_path TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_path TEXT,
  ADD COLUMN IF NOT EXISTS icon TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Relax legacy kind check if present so unified categories are allowed
ALTER TABLE public.product_categories
  DROP CONSTRAINT IF EXISTS product_categories_kind_check;

ALTER TABLE public.product_categories
  ADD CONSTRAINT product_categories_kind_check
  CHECK (kind IN ('unified', 'builder', 'legacy'));

DROP TRIGGER IF EXISTS trg_product_categories_updated_at ON public.product_categories;
CREATE TRIGGER trg_product_categories_updated_at
  BEFORE UPDATE ON public.product_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active product categories" ON public.product_categories;
CREATE POLICY "Public read active product categories" ON public.product_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access product categories" ON public.product_categories;
CREATE POLICY "Admin full access product categories" ON public.product_categories
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Ensure the 4 core storefront management sections exist
INSERT INTO public.product_categories (slug, label, kind, description, icon, sort_order, is_active)
VALUES
  ('theme_books', 'Theme Based Books', 'unified', 'Personalised & standard themed activity and reusable wipe-and-clean books with age-wise previews.', '📚', 10, true),
  ('ocean_kits', 'Ocean Kits', 'unified', 'Screen-free marine-themed learning combo kits with configurable included items.', '🌊', 20, true),
  ('divine_stories', 'Divine Stories', 'unified', 'Personalised moral bedtime story series where divine characters speak your child''s name.', '🪔', 30, true),
  ('return_gifts', 'Return Gifts', 'unified', 'Educational birthday return gift packs with configurable contents, MOQ, and custom tags.', '🎁', 40, true)
ON CONFLICT (slug) DO UPDATE SET
  label = EXCLUDED.label,
  kind = EXCLUDED.kind,
  description = coalesce(public.product_categories.description, EXCLUDED.description),
  icon = coalesce(public.product_categories.icon, EXCLUDED.icon),
  sort_order = EXCLUDED.sort_order;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. UNIFIED PRODUCTS TABLE (All categories + future categories)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  category_slug TEXT NOT NULL REFERENCES public.product_categories(slug) ON UPDATE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 180),
  short_description TEXT,
  description TEXT,
  base_price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (base_price >= 0),
  discount_price NUMERIC(10,2) CHECK (discount_price IS NULL OR (discount_price >= 0 AND discount_price <= base_price)),
  badge TEXT,
  fallback_emoji TEXT DEFAULT '📚',
  is_featured BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  min_order_qty INTEGER NOT NULL DEFAULT 1 CHECK (min_order_qty >= 1 AND min_order_qty <= 500),
  is_customizable BOOLEAN NOT NULL DEFAULT false,
  default_image_url TEXT,
  default_thumbnail_url TEXT,
  default_image_path TEXT,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_category_active_sort
  ON public.products (category_slug, is_active, sort_order, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_featured
  ON public.products (is_featured, is_active, sort_order);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active products" ON public.products;
CREATE POLICY "Public read active products" ON public.products
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access products" ON public.products;
CREATE POLICY "Admin full access products" ON public.products
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 4. CONFIGURABLE AGE GROUPS (Per product — never permanently hardcoded!)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_age_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  label TEXT NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 60),
  min_age INTEGER CHECK (min_age IS NULL OR (min_age >= 0 AND min_age <= 18)),
  max_age INTEGER CHECK (max_age IS NULL OR (max_age >= 0 AND max_age <= 18)),
  sort_order INTEGER NOT NULL DEFAULT 10,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_product_age_groups_product
  ON public.product_age_groups (product_id, sort_order);

DROP TRIGGER IF EXISTS trg_product_age_groups_updated_at ON public.product_age_groups;
CREATE TRIGGER trg_product_age_groups_updated_at
  BEFORE UPDATE ON public.product_age_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_age_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active product_age_groups" ON public.product_age_groups;
CREATE POLICY "Public read active product_age_groups" ON public.product_age_groups
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active = true)
  );

DROP POLICY IF EXISTS "Admin full access product_age_groups" ON public.product_age_groups;
CREATE POLICY "Admin full access product_age_groups" ON public.product_age_groups
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 5. PRODUCT VARIATIONS (Material / Edition / Age Group / Price / Stock)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_variations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  age_group_id UUID REFERENCES public.product_age_groups(id) ON DELETE SET NULL,
  sku TEXT UNIQUE NOT NULL,
  material TEXT NOT NULL DEFAULT 'standard' CHECK (material IN ('standard', 'paper', 'reusable', 'bundle')),
  edition_type TEXT NOT NULL DEFAULT 'standard' CHECK (edition_type IN ('standard', 'customized')),
  age_label TEXT,
  label TEXT,
  pages_info TEXT,
  price_inr NUMERIC(10,2) NOT NULL CHECK (price_inr > 0),
  discount_price_inr NUMERIC(10,2) CHECK (discount_price_inr IS NULL OR (discount_price_inr > 0 AND discount_price_inr <= price_inr)),
  mrp_inr NUMERIC(10,2) CHECK (mrp_inr IS NULL OR mrp_inr >= price_inr),
  stock_qty INTEGER NOT NULL DEFAULT 15 CHECK (stock_qty >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  requires_name BOOLEAN NOT NULL DEFAULT false,
  requires_photo BOOLEAN NOT NULL DEFAULT false,
  freebies JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_variations_combo
  ON public.product_variations (
    product_id,
    material,
    coalesce(age_group_id, '00000000-0000-0000-0000-000000000000'::uuid),
    edition_type
  );

CREATE INDEX IF NOT EXISTS idx_product_variations_product
  ON public.product_variations (product_id, is_active, sort_order);

DROP TRIGGER IF EXISTS trg_product_variations_updated_at ON public.product_variations;
CREATE TRIGGER trg_product_variations_updated_at
  BEFORE UPDATE ON public.product_variations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_variations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active product_variations" ON public.product_variations;
CREATE POLICY "Public read active product_variations" ON public.product_variations
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active = true)
  );

DROP POLICY IF EXISTS "Admin full access product_variations" ON public.product_variations;
CREATE POLICY "Admin full access product_variations" ON public.product_variations
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 6. PRODUCT IMAGES (Standard / Customized / Age-wise / Gallery / Included)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variation_id UUID REFERENCES public.product_variations(id) ON DELETE SET NULL,
  age_group_id UUID REFERENCES public.product_age_groups(id) ON DELETE CASCADE,
  image_role TEXT NOT NULL CHECK (image_role IN (
    'default',
    'gallery',
    'standard_main',
    'standard_gallery',
    'customized_main',
    'customized_gallery',
    'age_main',
    'age_gallery',
    'included_item'
  )),
  storage_bucket TEXT NOT NULL DEFAULT 'product-images',
  storage_path TEXT NOT NULL,
  thumbnail_path TEXT,
  public_url TEXT NOT NULL,
  thumbnail_url TEXT,
  alt_text TEXT,
  width INTEGER,
  height INTEGER,
  file_size_bytes INTEGER,
  mime_type TEXT DEFAULT 'image/webp',
  sort_order INTEGER NOT NULL DEFAULT 10,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_role
  ON public.product_images (product_id, image_role, sort_order);
CREATE INDEX IF NOT EXISTS idx_product_images_age_group
  ON public.product_images (age_group_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_product_images_storage_path
  ON public.product_images (storage_bucket, storage_path);

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active product_images" ON public.product_images;
CREATE POLICY "Public read active product_images" ON public.product_images
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active = true)
  );

DROP POLICY IF EXISTS "Admin full access product_images" ON public.product_images;
CREATE POLICY "Admin full access product_images" ON public.product_images
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 7. PRODUCT INCLUDED ITEMS (Ocean Kits, Return Gifts, etc.)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_included_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 200),
  description TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  image_url TEXT,
  thumbnail_url TEXT,
  image_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_included_items_product
  ON public.product_included_items (product_id, sort_order);

DROP TRIGGER IF EXISTS trg_product_included_items_updated_at ON public.product_included_items;
CREATE TRIGGER trg_product_included_items_updated_at
  BEFORE UPDATE ON public.product_included_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_included_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active product_included_items" ON public.product_included_items;
CREATE POLICY "Public read active product_included_items" ON public.product_included_items
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active = true)
  );

DROP POLICY IF EXISTS "Admin full access product_included_items" ON public.product_included_items;
CREATE POLICY "Admin full access product_included_items" ON public.product_included_items
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 8. DYNAMIC SITE CONTENT (Homepage Hero Slides, Banners, Section Headers)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.site_content (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_key TEXT UNIQUE NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('hero_slide', 'promo_banner', 'section_header', 'featured_config')),
  title TEXT,
  subtitle TEXT,
  eyebrow TEXT,
  badge_text TEXT,
  cta_label TEXT,
  cta_url TEXT,
  secondary_cta_label TEXT,
  secondary_cta_url TEXT,
  image_url TEXT,
  image_path TEXT,
  gallery JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 10,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_site_content_updated_at ON public.site_content;
CREATE TRIGGER trg_site_content_updated_at
  BEFORE UPDATE ON public.site_content
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active site_content" ON public.site_content;
CREATE POLICY "Public read active site_content" ON public.site_content
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access site_content" ON public.site_content;
CREATE POLICY "Admin full access site_content" ON public.site_content
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- ───────────────────────────────────────────────────────────────────────────
-- 9. ORDER ITEMS & INVENTORY ADJUSTMENTS — LINK TO UNIFIED PRODUCTS
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS product_variation_id UUID REFERENCES public.product_variations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS age_group_id UUID REFERENCES public.product_age_groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS selected_image_url TEXT,
  ADD COLUMN IF NOT EXISTS child_photo_path TEXT;

-- Relax legacy item_kind / product_type / age_band checks to allow unified categories & dynamic age groups
ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_item_kind_check;
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_item_kind_check
  CHECK (item_kind IN ('theme', 'theme_books', 'ocean_kit', 'ocean_kits', 'divine_story', 'divine_stories', 'return_gift', 'return_gifts', 'product'));

ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_age_band_check;

-- Inventory adjustments: support new product_variation_id cleanly
ALTER TABLE public.inventory_adjustments
  ADD COLUMN IF NOT EXISTS product_variation_id UUID REFERENCES public.product_variations(id) ON DELETE CASCADE;
ALTER TABLE public.inventory_adjustments
  ALTER COLUMN variant_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inv_adj_product_variation
  ON public.inventory_adjustments (product_variation_id, created_at DESC);

-- Detach legacy FKs and remove obsolete catalog tables (fresh catalog data)
ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_theme_id_fkey,
  DROP CONSTRAINT IF EXISTS order_items_variant_id_fkey,
  DROP CONSTRAINT IF EXISTS order_items_legacy_item_id_fkey;

ALTER TABLE public.inventory_adjustments
  DROP CONSTRAINT IF EXISTS inventory_adjustments_variant_id_fkey;

DROP FUNCTION IF EXISTS public.admin_adjust_stock(UUID, INTEGER, TEXT);

DROP TABLE IF EXISTS public.product_variants;
DROP TABLE IF EXISTS public.themes;
DROP TABLE IF EXISTS public.legacy_catalog_items;

-- ───────────────────────────────────────────────────────────────────────────
-- 10. STORAGE REFERENCE CHECK & SAFE PRODUCT DELETION RPCS
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_storage_path_referenced(
  p_bucket TEXT,
  p_path TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_path TEXT := trim(coalesce(p_path, ''));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_path = '' THEN
    RETURN false;
  END IF;

  RETURN (
    EXISTS (SELECT 1 FROM public.products WHERE default_image_path = v_path)
    OR EXISTS (
      SELECT 1 FROM public.product_images
      WHERE storage_bucket = coalesce(nullif(trim(p_bucket), ''), 'product-images')
        AND (storage_path = v_path OR thumbnail_path = v_path)
    )
    OR EXISTS (SELECT 1 FROM public.product_included_items WHERE image_path = v_path)
    OR EXISTS (SELECT 1 FROM public.product_categories WHERE banner_path = v_path OR thumbnail_path = v_path)
    OR EXISTS (
      SELECT 1 FROM public.site_content
      WHERE image_path = v_path
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(coalesce(gallery, '[]'::jsonb)) elem
          WHERE elem->>'path' = v_path OR elem->>'thumbnail_path' = v_path
        )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_storage_path_referenced(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_storage_path_referenced(TEXT, TEXT) TO authenticated, service_role;

-- Safe delete product RPC: blocks deletion if referenced in orders, returns unreferenced paths for cleanup
CREATE OR REPLACE FUNCTION public.admin_delete_product_safe(p_product_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod public.products%ROWTYPE;
  v_order_ref_count BIGINT := 0;
  v_candidate_paths TEXT[];
  v_orphaned_paths TEXT[] := ARRAY[]::TEXT[];
  v_p TEXT;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_prod FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  SELECT count(*) INTO v_order_ref_count
  FROM public.order_items
  WHERE product_id = p_product_id;

  IF v_order_ref_count > 0 THEN
    RAISE EXCEPTION 'This product is referenced by % order item(s). Deactivate it instead of deleting so order history stays intact.', v_order_ref_count;
  END IF;

  -- Gather all candidate storage paths belonging to this product before cascading delete
  SELECT array_agg(DISTINCT p) INTO v_candidate_paths
  FROM (
    SELECT v_prod.default_image_path AS p
    UNION ALL
    SELECT pi.storage_path FROM public.product_images pi
    WHERE pi.product_id = p_product_id AND pi.storage_bucket = 'product-images'
    UNION ALL
    SELECT pi.thumbnail_path FROM public.product_images pi
    WHERE pi.product_id = p_product_id AND pi.storage_bucket = 'product-images'
    UNION ALL
    SELECT pii.image_path FROM public.product_included_items pii
    WHERE pii.product_id = p_product_id
  ) s
  WHERE p IS NOT NULL AND trim(p) <> '';

  DELETE FROM public.products WHERE id = p_product_id;

  IF v_candidate_paths IS NOT NULL THEN
    FOREACH v_p IN ARRAY v_candidate_paths
    LOOP
      IF NOT public.is_storage_path_referenced('product-images', v_p) THEN
        v_orphaned_paths := array_append(v_orphaned_paths, v_p);
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'deleted', true,
    'product_id', p_product_id,
    'product_name', v_prod.name,
    'unreferenced_storage_paths', to_jsonb(coalesce(v_orphaned_paths, ARRAY[]::TEXT[]))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_product_safe(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_product_safe(UUID) TO authenticated, service_role;

-- Atomic stock adjustment RPC for unified product_variations
CREATE OR REPLACE FUNCTION public.admin_adjust_variation_stock(
  p_variation_id UUID,
  p_new_qty INTEGER,
  p_reason TEXT DEFAULT 'Manual inventory update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_var public.product_variations%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_new_qty < 0 THEN
    RAISE EXCEPTION 'Stock quantity cannot be negative';
  END IF;

  SELECT * INTO v_var FROM public.product_variations WHERE id = p_variation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variation not found';
  END IF;

  UPDATE public.product_variations
  SET stock_qty = p_new_qty, updated_at = now()
  WHERE id = p_variation_id;

  INSERT INTO public.inventory_adjustments (
    product_variation_id, delta, previous_qty, new_qty, reason, changed_by
  ) VALUES (
    p_variation_id, p_new_qty - v_var.stock_qty, v_var.stock_qty, p_new_qty,
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Manual inventory update'),
    v_email
  );

  RETURN jsonb_build_object(
    'variation_id', p_variation_id,
    'previous_qty', v_var.stock_qty,
    'new_qty', p_new_qty,
    'delta', p_new_qty - v_var.stock_qty
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_variation_stock(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_variation_stock(UUID, INTEGER, TEXT) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 11. AUTHORITATIVE SERVER-PRICED ORDER CREATION (Unified Catalog)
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
  v_pts_req INTEGER := greatest(0, coalesce(nullif(p_customer->>'redeem_points', '')::integer, 0));

  v_existing public.orders%ROWTYPE;
  v_order_id UUID;
  v_order_number TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_coupon_code TEXT := NULL;
  v_coupon_disc NUMERIC(10,2) := 0;
  v_coupon_res JSONB;
  v_bp_cust public.bee_points_customers%ROWTYPE;
  v_pts_used INTEGER := 0;
  v_pts_disc NUMERIC(10,2) := 0;
  v_total NUMERIC(10,2) := 0;

  v_item JSONB;
  v_kind TEXT;
  v_prod public.products%ROWTYPE;
  v_var public.product_variations%ROWTYPE;
  v_age public.product_age_groups%ROWTYPE;
  v_slug_lookup TEXT;
  v_material TEXT;
  v_edition TEXT;
  v_age_slug TEXT;
  v_age_label TEXT;
  v_child_age INTEGER;
  v_child_name TEXT;
  v_has_photo BOOLEAN;
  v_photo_path TEXT;
  v_selected_img TEXT;
  v_qty INTEGER;
  v_unit_price NUMERIC(10,2);
  v_line_total NUMERIC(10,2);
  v_custom_details JSONB;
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

  -- 3. Authoritative server-side pricing & stock validation
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(nullif(lower(trim(coalesce(v_item->>'item_kind', ''))), ''), 'product');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_child_age := nullif(trim(coalesce(v_item->>'child_age', '')), '')::integer;
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_has_photo := coalesce((v_item->>'has_photo_attachment')::boolean, false);
    v_photo_path := nullif(trim(coalesce(v_item->>'child_photo_path', '')), '');
    v_selected_img := nullif(left(trim(coalesce(v_item->>'selected_image_url', '')), 600), '');
    v_custom_details := coalesce(v_item->'customization_details', '{}'::jsonb);

    IF jsonb_typeof(v_custom_details) <> 'object' OR pg_column_size(v_custom_details) > 4096 THEN
      v_custom_details := '{}'::jsonb;
    END IF;
    IF v_qty < 1 OR v_qty > 500 THEN RAISE EXCEPTION 'Quantity must be between 1 and 500.'; END IF;

    -- Resolve active product by product_id OR product_slug / theme_slug / legacy_item_id
    v_prod := NULL;
    IF nullif(trim(coalesce(v_item->>'product_id', '')), '') IS NOT NULL THEN
      SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::uuid AND is_active = true;
    ELSE
      v_slug_lookup := coalesce(
        nullif(trim(coalesce(v_item->>'product_slug', '')), ''),
        nullif(trim(coalesce(v_item->>'theme_slug', '')), ''),
        nullif(trim(coalesce(v_item->>'legacy_item_id', '')), '')
      );
      IF v_slug_lookup IS NOT NULL THEN
        SELECT * INTO v_prod FROM public.products WHERE slug = v_slug_lookup AND is_active = true;
      END IF;
    END IF;

    IF v_prod.id IS NULL THEN
      RAISE EXCEPTION 'Selected product is no longer available.';
    END IF;

    IF v_qty < coalesce(v_prod.min_order_qty, 1) THEN
      RAISE EXCEPTION '% requires a minimum quantity of %.', v_prod.name, v_prod.min_order_qty;
    END IF;

    -- Validate private child_photo_path if provided
    IF v_photo_path IS NOT NULL THEN
      IF auth.uid() IS NULL OR split_part(v_photo_path, '/', 1) <> auth.uid()::text THEN
        RAISE EXCEPTION 'Invalid private photo upload path.';
      END IF;
    END IF;

    -- Resolve variation (if product uses variations or one was specified)
    v_found_var := false;
    v_var := NULL;
    v_age := NULL;
    v_material := nullif(lower(trim(coalesce(v_item->>'material', ''))), '');
    v_edition := nullif(lower(trim(coalesce(v_item->>'product_type', coalesce(v_item->>'edition_type', '')))), '');
    v_age_slug := nullif(lower(trim(coalesce(v_item->>'age_group_slug', coalesce(v_item->>'age_band', '')))), '');

    IF nullif(trim(coalesce(v_item->>'variation_id', '')), '') IS NOT NULL THEN
      SELECT * INTO v_var
      FROM public.product_variations
      WHERE id = (v_item->>'variation_id')::uuid AND product_id = v_prod.id AND is_active = true
      FOR UPDATE;
      v_found_var := FOUND;
    ELSIF v_prod.category_slug = 'theme_books' OR v_edition IS NOT NULL OR v_age_slug IS NOT NULL THEN
      IF nullif(trim(coalesce(v_item->>'age_group_id', '')), '') IS NOT NULL THEN
        SELECT * INTO v_age FROM public.product_age_groups WHERE id = (v_item->>'age_group_id')::uuid AND product_id = v_prod.id;
      ELSIF v_age_slug IS NOT NULL THEN
        SELECT * INTO v_age FROM public.product_age_groups WHERE product_id = v_prod.id AND slug = v_age_slug;
      END IF;

      SELECT * INTO v_var
      FROM public.product_variations
      WHERE product_id = v_prod.id
        AND is_active = true
        AND (v_material IS NULL OR material = v_material)
        AND (v_edition IS NULL OR edition_type = v_edition)
        AND (v_age.id IS NULL OR age_group_id = v_age.id)
      ORDER BY CASE WHEN material IN ('paper', 'standard') THEN 0 ELSE 1 END, sort_order ASC
      LIMIT 1
      FOR UPDATE;
      v_found_var := FOUND;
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
      VALUES (v_var.id, -v_qty, v_var.stock_qty, v_var.stock_qty - v_qty, 'Order placed', v_order_number, v_email);
    ELSE
      -- Variationless product (Ocean Kits, Divine Stories, Return Gifts, etc.)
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

  -- 4. Server-side coupon validation
  IF v_coupon_in IS NOT NULL THEN
    v_coupon_res := public.validate_coupon(v_coupon_in, v_subtotal);
    IF coalesce((v_coupon_res->>'valid')::boolean, false) THEN
      v_coupon_code := v_coupon_res->>'code';
      v_coupon_disc := least(v_subtotal, coalesce((v_coupon_res->>'discount_amount')::numeric, 0));
    END IF;
  END IF;

  -- 5. Server-side Bee Points redemption (₹0.45 per point)
  IF v_pts_req > 0 AND length(v_phone) = 10 THEN
    SELECT * INTO v_bp_cust FROM public.bee_points_customers WHERE mobile = v_phone FOR UPDATE;
    IF FOUND AND v_bp_cust.points > 0 THEN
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
        VALUES (v_bp_cust.id, 'redeem', -v_pts_used, greatest(0, v_subtotal - v_coupon_disc - v_pts_disc), v_order_number, v_order_id, 'Redeemed on cart checkout');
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
-- 12. UPDATE ADMIN ORDER STATUS RPC (Restores product_variations stock)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_update_order(
  p_order_id UUID,
  p_order_status TEXT DEFAULT NULL,
  p_payment_status TEXT DEFAULT NULL,
  p_admin_notes TEXT DEFAULT NULL,
  p_status_note TEXT DEFAULT NULL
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
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_new_status TEXT;
  v_new_pay TEXT;
  v_note_parts TEXT[] := ARRAY[]::TEXT[];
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

  IF v_new_status = 'cancelled' AND v_ord.stock_deducted THEN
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
    updated_at = now()
  WHERE id = p_order_id;

  IF v_new_status IS DISTINCT FROM v_ord.order_status THEN
    v_note_parts := array_append(v_note_parts, coalesce(nullif(trim(coalesce(p_status_note, '')), ''), 'Status updated'));
  END IF;
  IF v_new_pay IS DISTINCT FROM v_ord.payment_status THEN
    v_note_parts := array_append(v_note_parts, 'Payment: ' || v_ord.payment_status || ' → ' || v_new_pay);
  END IF;

  IF array_length(v_note_parts, 1) IS NOT NULL THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
    VALUES (p_order_id, v_ord.order_status, v_new_status, array_to_string(v_note_parts, ' · '), v_email);
  END IF;

  RETURN jsonb_build_object('ok', true, 'order_id', p_order_id, 'order_status', v_new_status, 'payment_status', v_new_pay);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 13. UPDATE DASHBOARD SUMMARY RPC (Reads unified products & variations)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_v2_dashboard_summary(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := greatest(1, least(365, coalesce(p_days, 30)));
  v_since TIMESTAMPTZ := now() - make_interval(days => v_days);
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jsonb_build_object(
    'days', v_days,
    'total_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since),
    'pending_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'pending'),
    'confirmed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('confirmed', 'processing', 'ready', 'completed')),
    'completed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'completed'),
    'cancelled_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'cancelled'),
    'revenue_paid', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND payment_status = 'paid' AND order_status <> 'cancelled'),
    'revenue_pipeline', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND order_status <> 'cancelled'),
    'failed_notifications', (SELECT count(*) FROM public.notification_logs WHERE delivery_status = 'failed'),
    'total_customers', (SELECT count(*) FROM public.bee_points_customers),
    'total_bee_points', (SELECT coalesce(sum(points), 0) FROM public.bee_points_customers),
    'active_themes', (SELECT count(*) FROM public.products WHERE is_active = true AND category_slug = 'theme_books'),
    'total_themes', (SELECT count(*) FROM public.products WHERE category_slug = 'theme_books'),
    'active_products', (SELECT count(*) FROM public.products WHERE is_active = true),
    'total_products', (SELECT count(*) FROM public.products),
    'active_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true),
    'low_stock_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true AND stock_qty > 0 AND stock_qty <= low_stock_threshold),
    'out_of_stock_variants', (SELECT count(*) FROM public.product_variations WHERE is_active = true AND stock_qty = 0),
    'pending_reviews', (SELECT count(*) FROM public.customer_reviews WHERE status = 'pending'),
    'sessions', (SELECT count(*) FROM public.analytics_sessions WHERE started_at >= v_since),
    'unique_visitors', (SELECT count(DISTINCT visitor_id) FROM public.analytics_sessions WHERE started_at >= v_since),
    'page_views', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'page_view'),
    'form_submissions', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name IN ('order_form_submitted', 'order_created')),
    'recent_orders', (
      SELECT coalesce(jsonb_agg(row_to_json(o)), '[]'::jsonb)
      FROM (
        SELECT id, order_number, customer_name, customer_phone, customer_email, order_status, payment_status, total_amount, traffic_source, created_at
        FROM public.orders
        ORDER BY created_at DESC
        LIMIT 6
      ) o
    ),
    'popular_themes', (
      SELECT coalesce(jsonb_agg(row_to_json(pt)), '[]'::jsonb)
      FROM (
        SELECT
          oi.product_name_snapshot AS name,
          count(*)::int AS orders,
          coalesce(sum(oi.quantity), 0)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_since AND o.order_status <> 'cancelled'
        GROUP BY 1
        ORDER BY 3 DESC, 4 DESC
        LIMIT 6
      ) pt
    ),
    'top_sources', (
      SELECT coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source, count(*)::int AS visits
        FROM public.analytics_sessions
        WHERE started_at >= v_since
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 6
      ) s
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_dashboard_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_dashboard_summary(INTEGER) TO authenticated, service_role;

COMMIT;
