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

  SELECT coalesce(value_json->>'admin_order_email', 'support@honeybeelearning.co.in')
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
-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Initial Dynamic Catalog Seed
-- Migration: 20261223000002_seed_dynamic_catalog.sql
--
-- Seeds starter records for all 4 categories & homepage content.
-- Initial image URLs point to existing repository assets temporarily; run
-- scripts/upload-existing-images-to-supabase.mjs to migrate every image to
-- Supabase Storage ('product-images' bucket) as optimised WebP + thumbnails.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. SITE CONTENT (Homepage Hero Carousel Slides & Section Headers)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.site_content (
  content_key, content_type, eyebrow, title, subtitle, badge_text,
  cta_label, cta_url, secondary_cta_label, secondary_cta_url,
  gallery, metadata, sort_order, is_active
)
VALUES
  (
    'hero_slide_themes', 'hero_slide',
    '20+ Themes · Ages 2–12',
    'Personalised Activity Books Made for Your Child',
    'Choose Paper or Reusable Wipe & Clean, Standard or Customized with your child''s name and photo.',
    '✨ Name + Photo Customized',
    'Explore Themes →', '/products.html?category=theme_books',
    'Jump Below', '#themes',
    '[
      {"url":"images/themes-ai/unicorn.jpg","path":"","alt":"Unicorn Magic themed activity book cover"},
      {"url":"images/themes-ai/dino.jpg","path":"","alt":"Dino Theme personalised activity book cover"},
      {"url":"images/themes-ai/thomas.jpg","path":"","alt":"Train themed reusable activity book cover"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-honey","decor":["⭐","✏️","🧩"],"tabLabel":"Themes"}'::jsonb,
    10, true
  ),
  (
    'hero_slide_divine', 'hero_slide',
    '13 Personalised Moral Tales · ₹86 Each',
    'Bedtime Stories Where Gods Speak Your Child''s Name',
    'Gentle tales of Krishna, Ganesha, Hanuman, Murugan & more that inspire courage, kindness, and peaceful sleep.',
    '🌙 Values & Bedtime Joy',
    'Browse Divine Stories →', '/divine-stories.html',
    'Jump Below', '#divine-stories',
    '[
      {"url":"images/divine_kits/Ganesha/IMG20260729084019~2.jpg","path":"","alt":"Ganesha personalised divine story book"},
      {"url":"images/divine_kits/Krishna/IMG20260729084104~2.jpg","path":"","alt":"Krishna personalised divine story book"},
      {"url":"images/divine_kits/Hanuman/IMG20260729084423~2.jpg","path":"","alt":"Hanuman personalised divine story book"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-divine","decor":["🪔","✨","🦚"],"tabLabel":"Divine Stories"}'::jsonb,
    20, true
  ),
  (
    'hero_slide_ocean', 'hero_slide',
    'Screen-Free Combos · Ages 3–12',
    'Dive Into Ocean Learning Combo Kits',
    'Laminated reusable activity books packed with tracing, mazes, puzzles & colouring — plus free stationery goodies.',
    '🎁 Freebies Included',
    'Explore Ocean Kits →', '/ocean-kits.html',
    'Jump Below', '#ocean-kits',
    '[
      {"url":"images/ocean-kits/starter-kit.jpg","path":"","alt":"Ocean Starter Learning Kit"},
      {"url":"images/ocean-kits/hero-banner.png","path":"","alt":"HoneyBee Ocean Learning Combo Kits"},
      {"url":"images/ocean-kits/genius-kit.jpg","path":"","alt":"Ocean Genius Learning Kit"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-ocean","decor":["🫧","🐚","🐠"],"tabLabel":"Ocean Kits"}'::jsonb,
    30, true
  ),
  (
    'hero_slide_gifts', 'hero_slide',
    '12 Party Packs · From ₹39 (MOQ 10)',
    'Birthday Return Gifts Kids Actually Love & Use',
    'Educational, screen-free activity & stationery gift combos with custom birthday name cards — shipped pan-India.',
    '🎉 Custom Name Card',
    'Explore Return Gifts →', '/return-gifts.html',
    'Jump Below', '#return-gifts',
    '[
      {"url":"images/hero/slide2.png","path":"","alt":"HoneyBee learning gift pack preview"},
      {"url":"images/hero/slide1.png","path":"","alt":"Kids enjoying HoneyBee Learning return gifts"},
      {"url":"images/hero/slide3.png","path":"","alt":"Colourful activity sheets inside return gift packs"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-gifts","decor":["🎈","🎁","✨"],"tabLabel":"Return Gifts"}'::jsonb,
    40, true
  ),
  (
    'promo_banner', 'promo_banner',
    NULL, '', 'Use code WELCOME10 for 10% off orders above ₹300', NULL,
    'Shop Now', '/products.html', NULL, NULL,
    '[]'::jsonb, '{}'::jsonb, 5, false
  ),
  (
    'home_section_theme_books', 'section_header',
    NULL, 'Theme Based Books', 'Paper or Reusable · Standard or Customized (Name & Photo) · Ages 2–12', NULL,
    'View All Themes →', '/products.html?category=theme_books', NULL, NULL,
    '[]'::jsonb, '{"limit":6}'::jsonb, 10, true
  ),
  (
    'home_section_divine_stories', 'section_header',
    NULL, 'Divine Stories', 'Personalised moral bedtime tales · ₹86 each', NULL,
    'View All →', '/divine-stories.html', NULL, NULL,
    '[]'::jsonb, '{"limit":4}'::jsonb, 20, true
  ),
  (
    'home_section_ocean_kits', 'section_header',
    NULL, 'Ocean Learning Kits', 'Screen-free marine activity combos · Ages 3–12', NULL,
    'Explore Kits →', '/ocean-kits.html', NULL, NULL,
    '[]'::jsonb, '{"limit":4}'::jsonb, 30, true
  ),
  (
    'home_section_return_gifts', 'section_header',
    NULL, 'Return Gifts', 'Educational birthday return gift packs · From ₹39 (MOQ 10)', NULL,
    'View All →', '/return-gifts.html', NULL, NULL,
    '[]'::jsonb, '{"limit":4}'::jsonb, 40, true
  )
ON CONFLICT (content_key) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. THEME BASED BOOKS (20 Themes)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  default_image_url, attributes
)
VALUES
  ('dino', 'theme_books', 'Dino Theme', 'Name tracing, matching letters & word search in a fun dinosaur adventure.', 'Designed in Chennai for joyful, screen-free learning with dinosaur-themed tracing, puzzles, colouring, and skill-building activities.', 299, NULL, 'Popular', '🦕', true, true, 10, 1, true, 'images/themes-ai/dino.jpg', '{"theme_name":"Dino","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Screen-free tracing, matching, puzzles & colouring","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('krishna', 'theme_books', 'Krishna Theme', 'Tracing, colouring & early math inspired by Lord Krishna and Vrindavan.', 'Value-based screen-free learning book inspired by Lord Krishna and Vrindavan adventures.', 299, NULL, 'Popular', '🪈', true, true, 20, 1, true, 'images/themes-ai/krishna.jpg', '{"theme_name":"Krishna","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Screen-free tracing, matching & colouring","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('space', 'theme_books', 'Space Theme', 'Rockets, planets & stars for curious little astronauts and explorers.', 'Cosmic screen-free activity workbook packed with rockets, planets, tracing and puzzles.', 299, NULL, 'STEM', '🚀', true, true, 30, 1, true, 'images/themes-ai/space.jpg', '{"theme_name":"Space","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","STEM space-themed tracing & puzzles","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('ocean', 'theme_books', 'Ocean Theme', 'Underwater tracing, colouring & counting with friendly sea creatures.', 'Dive into an underwater world of tracing, counting, matching and colouring activities.', 299, NULL, 'Learning', '🐳', true, true, 40, 1, true, 'images/themes-ai/ocean.jpg', '{"theme_name":"Ocean Adventure","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Ocean-themed tracing, counting & puzzles","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('unicorn', 'theme_books', 'Unicorn Magic', 'Magical rainbows, stars & castles that make early learning sparkle.', 'Sparkling unicorn-themed activity book for creative, screen-free early learning.', 299, NULL, 'Bestseller', '🦄', true, true, 50, 1, true, 'images/themes-ai/unicorn.jpg', '{"theme_name":"Unicorn","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Creative tracing, colouring & logic games","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('jungle', 'theme_books', 'Jungle Safari', 'Wild learning fun with lion, elephant, monkey & giraffe friends.', 'Jungle animal adventure filled with tracing, counting and pattern matching.', 299, NULL, 'Popular', '🦁', false, true, 60, 1, true, 'images/themes-ai/jungle.jpg', '{"theme_name":"Jungle","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('princess', 'theme_books', 'Barbie Princess', 'Crowns, castles & creative learning for confident little readers.', 'Princess-themed activity book built to encourage confident pencil grip and focus.', 299, NULL, 'Popular', '👑', false, true, 70, 1, true, 'images/themes-ai/princess.jpg', '{"theme_name":"Princess","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('butterfly', 'theme_books', 'Butterfly Garden', 'Colourful nature-inspired tracing, counting & pattern matching.', 'Nature-themed activity book bursting with butterflies, flowers and patterns.', 299, NULL, 'Learning', '🦋', false, true, 80, 1, true, 'images/themes-ai/butterfly.jpg', '{"theme_name":"Butterfly","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('murugan', 'theme_books', 'Murugan Theme', 'Value-based early learning with Vel, peacock & spiritual symbols.', 'Devotional early learning book celebrating Lord Murugan symbols and stories.', 299, NULL, 'Spiritual', '🦚', false, true, 90, 1, true, 'images/themes-ai/murugan.jpg', '{"theme_name":"Murugan","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('radha-krishna', 'theme_books', 'Little Radha Krishna', 'Devotional tracing, colouring & cultural learning activities.', 'Gentle cultural learning workbook featuring Little Radha Krishna.', 299, NULL, 'Devotional', '🦚', false, true, 100, 1, true, 'images/themes-ai/radha-krishna.jpg', '{"theme_name":"Radha Krishna","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('dora', 'theme_books', 'Dora Buji Adventure', 'Maps, paths, mazes & problem-solving puzzles for explorers.', 'Fun map mazes and explorer-themed tracing worksheets.', 299, NULL, 'Learning', '🧭', false, true, 110, 1, true, 'images/themes-ai/dora.jpg', '{"theme_name":"Dora Buji","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('christmas', 'theme_books', 'Christmas Theme', 'Festive Santa, bells & stars tracing, colouring and math book.', 'Joyful holiday-themed tracing, counting and colouring workbook.', 299, NULL, 'Festive', '🎄', false, true, 120, 1, true, 'images/themes-ai/christmas.jpg', '{"theme_name":"Christmas","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('singham', 'theme_books', 'Little Singham', 'Action-packed tracing & colouring book built for pencil control.', 'High-energy superhero tracing and early learning activities.', 299, NULL, 'New', '👮', false, true, 130, 1, true, 'images/themes-ai/singham.jpg', '{"theme_name":"Little Singham","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('thomas', 'theme_books', 'Thomas & Friends (Reusable)', 'Laminated waterproof wipe-and-learn book for 100+ practice sessions.', 'Reusable laminated wipe-and-clean train activity workbook with marker included.', 349, NULL, 'Reusable', '🚂', true, true, 140, 1, true, 'images/themes-ai/thomas.jpg', '{"theme_name":"Thomas & Friends","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses","highlights":["Laminated waterproof pages for 100+ uses","Whiteboard marker & motivational stickers included","Screen-free tracing, numbers & fine-motor practice","Age-appropriate layouts tailored to your child"]}'::jsonb),
  ('batman', 'theme_books', 'Batman (Reusable)', 'Superhero laminated wipe-and-learn workbook with marker included.', 'Reusable wipe-and-clean superhero writing practice book.', 349, NULL, 'Reusable', '🦇', false, true, 150, 1, true, 'images/themes-ai/batman.jpg', '{"theme_name":"Batman","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('cars', 'theme_books', 'Roads & Cars (Reusable)', 'Vehicle-themed waterproof wipe-clean tracing workbook.', 'Reusable vehicle tracing workbook designed for repeated practice.', 349, NULL, 'Reusable', '🚗', false, true, 160, 1, true, 'images/themes-ai/cars.jpg', '{"theme_name":"Roads & Cars","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('cocomelon', 'theme_books', 'Cocomelon (Reusable)', 'Playful laminated wipe-and-learn tracing & numbers workbook.', 'Reusable toddler-friendly tracing and numbers workbook.', 349, NULL, 'Reusable', '🍉', false, true, 170, 1, true, 'images/themes-ai/cocomelon.jpg', '{"theme_name":"Cocomelon","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('hulk', 'theme_books', 'Hulk (Reusable)', 'Strong superhero laminated wipe-and-learn writing workbook.', 'Reusable laminated superhero workbook with marker included.', 349, NULL, 'Reusable', '🦸', false, true, 180, 1, true, 'images/products/107/1.png', '{"theme_name":"Hulk","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('spiderman', 'theme_books', 'Spiderman (Reusable)', 'Web-slinging laminated wipe-and-learn tracing workbook.', 'Reusable superhero wipe-clean activity book.', 349, NULL, 'Reusable', '🕸️', false, true, 190, 1, true, 'images/products/108/1.png', '{"theme_name":"Spiderman","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('vir-robot', 'theme_books', 'Vir The Robot Boy (Reusable)', '15 laminated reusable pages for repeated marker practice.', 'Reusable laminated robot-themed workbook for repeated practice.', 449, NULL, 'Reusable', '🤖', false, true, 200, 1, true, 'images/themes-ai/vir-robot.jpg', '{"theme_name":"Vir The Robot Boy","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed default configurable age groups for each theme book
INSERT INTO public.product_age_groups (product_id, slug, label, min_age, max_age, sort_order, is_active)
SELECT p.id, ag.slug, ag.label, ag.min_age, ag.max_age, ag.sort_order, true
FROM public.products p
CROSS JOIN (VALUES
  ('2-5',  'Age 2–5',  2, 5,  10),
  ('5-8',  'Age 5–8',  5, 8,  20),
  ('8-12', 'Age 8–12', 8, 12, 30)
) AS ag(slug, label, min_age, max_age, sort_order)
WHERE p.category_slug = 'theme_books'
ON CONFLICT (product_id, slug) DO NOTHING;

-- Seed variations (Standard & Customized across each theme's age groups)
INSERT INTO public.product_variations (
  product_id, age_group_id, sku, material, edition_type, age_label, label,
  pages_info, price_inr, mrp_inr, stock_qty, low_stock_threshold,
  requires_name, requires_photo, freebies, is_active, sort_order
)
SELECT
  p.id,
  ag.id,
  upper(p.slug) || '-' || upper(replace(ag.slug, '-', '')) || '-' || CASE WHEN ed.edition_type = 'customized' THEN 'CST' ELSE 'STD' END,
  CASE WHEN coalesce(p.attributes->>'material_type', 'paper') = 'reusable' THEN 'reusable' ELSE 'paper' END,
  ed.edition_type,
  ag.label,
  ag.label || ' · ' || initcap(ed.edition_type),
  coalesce(p.attributes->>'pages_info', 'A4 · 50 Pages'),
  p.base_price
    + (CASE ag.slug WHEN '2-5' THEN 0 WHEN '5-8' THEN 50 ELSE 100 END)
    + (CASE WHEN ed.edition_type = 'customized' THEN 100 ELSE 0 END),
  p.base_price + 150
    + (CASE ag.slug WHEN '2-5' THEN 0 WHEN '5-8' THEN 50 ELSE 100 END)
    + (CASE WHEN ed.edition_type = 'customized' THEN 100 ELSE 0 END),
  15,
  5,
  (ed.edition_type = 'customized'),
  (ed.edition_type = 'customized'),
  CASE WHEN coalesce(p.attributes->>'material_type', 'paper') = 'reusable'
    THEN '["🖊️ Whiteboard Marker","🌟 Motivational Stickers"]'::jsonb
    ELSE '["✏️ Pencil","🧹 Eraser","🌟 Motivational Stickers"]'::jsonb
  END,
  true,
  ag.sort_order + (CASE WHEN ed.edition_type = 'customized' THEN 1 ELSE 0 END)
FROM public.products p
JOIN public.product_age_groups ag ON ag.product_id = p.id
CROSS JOIN (VALUES ('standard'), ('customized')) AS ed(edition_type)
WHERE p.category_slug = 'theme_books'
ON CONFLICT (sku) DO NOTHING;

-- Seed default cover image rows in product_images for Theme Based Books
INSERT INTO public.product_images (product_id, image_role, storage_bucket, storage_path, public_url, alt_text, sort_order, is_primary)
SELECT p.id, 'default', 'product-images', '', p.default_image_url, p.name, 0, true
FROM public.products p
WHERE p.category_slug = 'theme_books'
  AND p.default_image_url IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.product_images pi WHERE pi.product_id = p.id AND pi.image_role = 'default');

-- ───────────────────────────────────────────────────────────────────────────
-- 3. OCEAN LEARNING KITS (4 Starter Kits)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  default_image_url, attributes
)
VALUES
  ('kit-starter', 'ocean_kits', 'Ocean Starter Learning Kit', 'Introduce your toddler to the joy of learning with colorful ocean pages.', 'Introduce your toddler to the joy of learning! Colorful ocean pages that help explore shapes, colors, and simple activities while improving motor skills.', 500, 340, 'Great for Beginners', '🐠', true, true, 10, 1, false, 'images/ocean-kits/starter-kit.jpg', '{"age_group":"Ages 3–4 Years","worth_price":500,"skills":["Color Recognition","Observation","Fine Motor Skills","Creativity"],"freebies":["Motivational Stickers Included"]}'::jsonb),
  ('kit-skill', 'ocean_kits', 'Ocean Skill Builder Kit', 'Build confidence and early writing skills through tracing and coloring.', 'Build confidence and early writing skills through engaging tracing and coloring. Kids learn letters, shapes, and patterns in a fun ocean-themed world.', 650, 440, 'Popular', '🌊', true, true, 20, 1, false, 'images/ocean-kits/skill-builder-kit.jpg', '{"age_group":"Ages 4–5 Years","worth_price":650,"skills":["Handwriting Readiness","Creativity","Pattern Recognition","Fine Motor"],"freebies":["Free Pencil + Eraser + Crayon","Motivational Stickers"]}'::jsonb),
  ('kit-brain', 'ocean_kits', 'Ocean Brain Booster Kit', 'Writing practice, maze puzzles, and coloring to improve focus and logic.', 'A perfect blend of learning and fun! Writing practice, maze puzzles, and coloring designed to improve focus and logical thinking in growing minds.', 850, 600, 'Best Value', '🧠', true, true, 30, 1, false, 'images/ocean-kits/brain-booster-kit.jpg', '{"age_group":"Ages 5–7 Years","worth_price":850,"skills":["Logical Thinking","Problem Solving","Writing Practice","Focus"],"freebies":["Free Pencil + Eraser + Crayon","Motivational Stickers"]}'::jsonb),
  ('kit-genius', 'ocean_kits', 'Ocean Genius Puzzle Kit', 'Advanced maze puzzles, word search and crossword games for growing minds.', 'For kids who love challenges! Advanced maze puzzles, word search and crossword games that strengthen vocabulary and problem-solving skills.', 950, 650, 'Most Popular', '🚀', true, true, 40, 1, false, 'images/ocean-kits/genius-kit.jpg', '{"age_group":"Ages 8–12 Years","worth_price":950,"skills":["Vocabulary","Memory","Logical Reasoning","Puzzle Solving"],"freebies":["Free Pencil + Eraser + Crayon","Motivational Stickers"]}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed included items for Ocean Kits
INSERT INTO public.product_included_items (product_id, name, quantity, sort_order)
SELECT p.id, item.name, 1, item.sort_order
FROM public.products p
JOIN (VALUES
  ('kit-starter', 'A5 Reusable Laminated Lesson Book', 10),
  ('kit-starter', 'A4 Ocean Coloring Book', 20),
  ('kit-skill',   'A5 Reusable Laminated Lesson Book', 10),
  ('kit-skill',   'A4 Tracing Practice Book', 20),
  ('kit-skill',   'A4 Ocean Coloring Book', 30),
  ('kit-brain',   'A5 Reusable Laminated Lesson Book', 10),
  ('kit-brain',   'A4 Tracing / Writing Book', 20),
  ('kit-brain',   'A4 Maze Puzzle Book', 30),
  ('kit-brain',   'A4 Ocean Coloring Book', 40),
  ('kit-genius',  'A5 Reusable Laminated Lesson Book', 10),
  ('kit-genius',  'A4 Maze Challenge Book', 20),
  ('kit-genius',  'A4 Word Search Book', 30),
  ('kit-genius',  'A4 Crossword Puzzle Book', 40)
) AS item(slug, name, sort_order) ON item.slug = p.slug
WHERE NOT EXISTS (SELECT 1 FROM public.product_included_items pii WHERE pii.product_id = p.id);

-- ───────────────────────────────────────────────────────────────────────────
-- 4. DIVINE STORIES (13 Story Series)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  default_image_url, attributes
)
VALUES
  ('ds-001', 'divine_stories', 'Krishna & Your Child — A Story of Joy & Friendship', 'Lord Krishna plays his flute and calls your child by name on a joyful Vrindavan adventure.', 'A timeless gift celebrating the divine bond between a child and Lord Krishna — personalised with your child''s name.', 86, NULL, 'Best Seller', '🪈', true, true, 10, 1, true, 'images/divine_kits/Krishna/IMG20260729084104~2.jpg', '{"series_name":"Krishna","deity_emoji":"🪈","series_color":"#1a6b3c","learning_value":"Joy & Friendship","lesson_emoji":"🎶","age_group":"Ages 2–10"}'::jsonb),
  ('ds-002', 'divine_stories', 'Ganesha Blesses Your Child''s Every New Beginning', 'Lord Ganesha speaks your child''s name — reminding them every new beginning brings blessings.', 'A heartwarming storybook featuring Ganesha as your child''s personal guide through every first.', 86, NULL, 'Most Loved', '🐘', true, true, 20, 1, true, 'images/divine_kits/Ganesha/IMG20260729084019~2.jpg', '{"series_name":"Ganesha","deity_emoji":"🐘","series_color":"#e67e22","learning_value":"Wisdom & New Beginnings","lesson_emoji":"🌟","age_group":"Ages 2–10"}'::jsonb),
  ('ds-003', 'divine_stories', 'Hanuman Gives Your Child the Strength to Never Give Up', 'Hanuman calls your child by name — filling them with courage, determination and faith.', 'A powerful storybook following your child on a Ramayana-inspired adventure alongside Hanuman.', 86, NULL, 'Popular', '🙏', true, true, 30, 1, true, 'images/divine_kits/Hanuman/IMG20260729084423~2.jpg', '{"series_name":"Hanuman","deity_emoji":"🙏","series_color":"#c0392b","learning_value":"Courage & Devotion","lesson_emoji":"💪","age_group":"Ages 3–10"}'::jsonb),
  ('ds-004', 'divine_stories', 'Kali Maa Gives Your Child Fearless Strength', 'Maa Kali wraps your child in divine protection, teaching inner strength and fearlessness.', 'A comforting storybook teaching children about courage and the protective love of Maa Kali.', 86, NULL, 'Navratri Special', '🌺', false, true, 40, 1, true, 'images/divine_kits/Kali/IMG20260729084229~2.jpg', '{"series_name":"Kali","deity_emoji":"🌺","series_color":"#6a0dad","learning_value":"Fearlessness & Inner Power","lesson_emoji":"⚡","age_group":"Ages 3–10"}'::jsonb),
  ('ds-005', 'divine_stories', 'Saraswati Whispers Your Child''s Name & Sparks Their Genius', 'Goddess Saraswati sparks a love for learning, music and the gift of knowledge.', 'Ideal before school starts or as a Saraswathi Puja gift personalised with your child''s name.', 86, NULL, 'Saraswathi Puja Special', '🎵', false, true, 50, 1, true, 'images/divine_kits/Saraswati/IMG20260729083920~2.jpg', '{"series_name":"Saraswati","deity_emoji":"🎵","series_color":"#8e44ad","learning_value":"Wisdom & Knowledge","lesson_emoji":"📚","age_group":"Ages 3–10"}'::jsonb),
  ('ds-006', 'divine_stories', 'Siva Shows Your Child the Way of Peace', 'Lord Siva teaches mindfulness, stillness, kindness, and a calm heart.', 'A soothing bedtime story celebrating the gentle and peaceful wisdom of Lord Siva.', 86, NULL, 'New', '🕉️', false, true, 60, 1, true, 'images/divine_kits/Siva/IMG20260729084343~2.jpg', '{"series_name":"Shiva","deity_emoji":"🕉️","series_color":"#1a3a5c","learning_value":"Calm & Inner Peace","lesson_emoji":"☮️","age_group":"Ages 3–10"}'::jsonb),
  ('ds-007', 'divine_stories', 'Lakshmi Brings Your Child Abundance & Gratitude', 'Goddess Lakshmi teaches the magic of gratitude, sharing, and a giving heart.', 'A golden Diwali-inspired adventure personalised just for your child.', 86, NULL, 'Diwali Special', '🪷', false, true, 70, 1, true, 'images/divine_kits/Lakshmi/IMG20260729084314~2.jpg', '{"series_name":"Lakshmi","deity_emoji":"🪷","series_color":"#d4a017","learning_value":"Gratitude & Generosity","lesson_emoji":"✨","age_group":"Ages 2–10"}'::jsonb),
  ('ds-008', 'divine_stories', 'Murugan Guides Your Child to Victory', 'Lord Murugan takes your child on a Tamil legend adventure of determination.', 'A vibrant storybook celebrating Lord Murugan, persistence, hard work and faith.', 86, NULL, 'Tamil Nadu Favourite', '⚡', true, true, 80, 1, true, 'images/divine_kits/Murugan/IMG20260729083826~2.jpg', '{"series_name":"Murugan","deity_emoji":"⚡","series_color":"#FF9933","learning_value":"Determination & Victory","lesson_emoji":"🏆","age_group":"Ages 3–10"}'::jsonb),
  ('ds-009', 'divine_stories', 'Vishnu Protects Your Child Across Every World', 'Lord Vishnu teaches that righteousness, kindness and truth always protect us.', 'A classic Puranic tale of divine love and dharma, personalised for your child.', 86, NULL, 'New', '💫', false, true, 90, 1, true, 'images/divine_kits/Vishnu/IMG20260729084142~2.jpg', '{"series_name":"Vishnu","deity_emoji":"💫","series_color":"#1a3a7c","learning_value":"Protection & Dharma","lesson_emoji":"⭐","age_group":"Ages 3–10"}'::jsonb),
  ('ds-010', 'divine_stories', 'Karuppa''s Gentle Blessing — Stories of Fairness & Listening', 'Karuppasamy shares gentle bedtime tales teaching fairness, listening and bravery.', 'A heartwarming keepsake rooted in South Indian heritage — personalised with your child''s name.', 86, NULL, 'New', '🐎', false, true, 100, 1, true, 'images/divine_kits/Karuppa/karuppa-cover.jpg', '{"series_name":"Karuppa","deity_emoji":"🐎","series_color":"#7f1d1d","learning_value":"Fairness, Listening & Courage","lesson_emoji":"⚖️","age_group":"Ages 2–10"}'::jsonb),
  ('ds-011', 'divine_stories', 'Santa''s Gentle Blessing — Peaceful Tales of Patience & Joy', 'Santa Claus calls your child by name with cosy festive bedtime stories.', 'A joyful Christmas or anytime bedtime gift teaching patience, joy and kindness.', 86, NULL, 'New', '🎅', false, true, 110, 1, true, 'images/divine_kits/Santa/santa-cover.jpg', '{"series_name":"Santa","deity_emoji":"🎅","series_color":"#b91c1c","learning_value":"Patience, Kindness & Hope","lesson_emoji":"🎁","age_group":"Ages 2–10"}'::jsonb),
  ('ds-012', 'divine_stories', 'Allah''s Gentle Blessing — Kindness, Hope & Peaceful Sleep', 'Gentle bedtime stories inspiring kindness to neighbours, hope and gratitude.', 'A cherished Eid or everyday bedtime keepsake, personalised for your child.', 86, NULL, 'New', '🌙', false, true, 120, 1, true, 'images/divine_kits/Allah/allah-cover.jpg', '{"series_name":"Allah","deity_emoji":"🌙","series_color":"#14532d","learning_value":"Kindness, Trust & Gratitude","lesson_emoji":"🤲","age_group":"Ages 2–10"}'::jsonb),
  ('ds-013', 'divine_stories', 'Jesus Christ''s Gentle Blessing — Love, Wisdom & Peace', 'Jesus shares gentle parables nurturing wisdom, honesty, obedience and peace.', 'A comforting keepsake for birthdays, Christmas, or peaceful family bedtime reading.', 86, NULL, 'New', '✝️', false, true, 130, 1, true, 'images/divine_kits/Jesus/jesus-cover.jpg', '{"series_name":"Jesus","deity_emoji":"✝️","series_color":"#8b2635","learning_value":"Wisdom, Kindness & Obedience","lesson_emoji":"🕊️","age_group":"Ages 2–10"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. RETURN GIFTS (12 Starter Gift Packs)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  attributes
)
VALUES
  ('honeybee-mini-fun-pack', 'return_gifts', 'HoneyBee Mini Fun Pack', '3 A4 B/W personalised activity sheets + stationery & thank-you card.', 'Ready-to-gift personalised birthday return gift pack with activity sheets, pencil, eraser and custom thank-you card.', 39, NULL, 'Under ₹50', '🐝', true, true, 10, 10, true, '{"price_tier":"under50","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-colour-fun-pack', 'return_gifts', 'HoneyBee Colour Fun Pack', '3 A4 Colour personalised activity sheets + stationery & thank-you card.', 'Vibrant colour activity sheets neatly packed as a ready-to-gift birthday return gift.', 49, NULL, 'Under ₹50', '🌈', true, true, 20, 10, true, '{"price_tier":"under50","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-creative-pack', 'return_gifts', 'HoneyBee Creative Pack', '5 A4 B/W personalised activity sheets + stationery & thank-you card.', 'Creative B/W return gift pack with pencil, eraser, sharpener and thank-you card.', 59, NULL, 'Under ₹75', '🎨', true, true, 30, 10, true, '{"price_tier":"under50","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-creative-fun-pack', 'return_gifts', 'HoneyBee Creative Fun Pack', '5 A4 Colour personalised activity sheets + stationery & thank-you card.', 'Colourful creative birthday pack packed ready to hand out at the party.', 69, NULL, 'Under ₹75', '🎨', true, true, 40, 10, true, '{"price_tier":"under100","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-mini-practice-pack', 'return_gifts', 'HoneyBee Mini Practice Pack', '20-page A5 B/W activity book + crayons, stationery & thank-you card.', 'Compact practice book with 10-crayon set and stationery combo.', 79, NULL, 'Under ₹100', '✏️', false, true, 50, 10, true, '{"price_tier":"under100","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-mini-activity-pack', 'return_gifts', 'HoneyBee Mini Activity Pack', '20-page A5 Colour activity book + crayons, stationery & thank-you card.', 'Vibrant colour activity book return gift pack kids genuinely love using.', 99, NULL, 'Under ₹100', '🌈', false, true, 60, 10, true, '{"price_tier":"under100","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-little-learner-pack', 'return_gifts', 'HoneyBee Little Learner Pack', '24-page A5 B/W activity book + crayons, stationery & thank-you card.', 'Extended 24-page B/W book pack for fun post-party learning.', 99, NULL, 'Under ₹100', '✏️', false, true, 70, 10, true, '{"price_tier":"under100","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-little-learner-fun-pack', 'return_gifts', 'HoneyBee Little Learner Fun Pack', '24-page A5 Colour activity book + crayons, stationery & thank-you card.', 'Full-colour 24-page activity book gift pack with crayons and stationery.', 109, NULL, 'Under ₹120', '✏️', false, true, 80, 10, true, '{"price_tier":"under100","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-learning-gift-pack', 'return_gifts', 'HoneyBee Learning Gift Pack', '30-page B/W activity book + crayons, stationery & thank-you card.', 'Generous 30-page book pack neatly wrapped for birthdays or school events.', 125, NULL, 'Under ₹150', '🐝', false, true, 90, 10, true, '{"price_tier":"under200","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-creative-gift-pack', 'return_gifts', 'HoneyBee Creative Gift Pack', '30-page Colour activity book + crayons, stationery & thank-you card.', 'Full-colour 30-page book pack with stationery and personalised thank-you card.', 150, NULL, 'Under ₹150', '🎨', false, true, 100, 10, true, '{"price_tier":"under200","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-celebration-pack', 'return_gifts', 'HoneyBee Celebration Pack', '35-page B/W book + pencil, eraser, sharpener, scale, crayons & card.', 'Extra-special celebration gift pack including ruler/scale and crayons.', 175, NULL, 'Under ₹200', '🎁', false, true, 110, 10, true, '{"price_tier":"under200","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-premium-celebration-pack', 'return_gifts', 'HoneyBee Premium Celebration Pack', '40-page Colour book + full stationery kit, scale, crayons & thank-you card.', 'Our flagship premium birthday return gift pack with 40 full-colour pages.', 250, NULL, 'Best Value', '🌈', false, true, 120, 10, true, '{"price_tier":"premium","print_type":"Colour","is_premium":true,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Guest Name List","Custom Thank-You Card"]}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed included items for Return Gifts
INSERT INTO public.product_included_items (product_id, name, quantity, sort_order)
SELECT p.id, item.name, 1, item.sort_order
FROM public.products p
JOIN (VALUES
  ('honeybee-mini-fun-pack', '3 A4 B/W personalised activity sheets', 10),
  ('honeybee-mini-fun-pack', 'Pencil & Eraser', 20),
  ('honeybee-mini-fun-pack', 'Personalised thank-you card', 30),
  ('honeybee-colour-fun-pack', '3 A4 Colour personalised activity sheets', 10),
  ('honeybee-colour-fun-pack', 'Pencil & Eraser', 20),
  ('honeybee-colour-fun-pack', 'Personalised thank-you card', 30),
  ('honeybee-creative-pack', '5 A4 B/W personalised activity sheets', 10),
  ('honeybee-creative-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-creative-pack', 'Personalised thank-you card', 30),
  ('honeybee-creative-fun-pack', '5 A4 Colour personalised activity sheets', 10),
  ('honeybee-creative-fun-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-creative-fun-pack', 'Personalised thank-you card', 30),
  ('honeybee-mini-practice-pack', '20-page A5 B/W personalised activity book', 10),
  ('honeybee-mini-practice-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-mini-practice-pack', '10-crayon set', 30),
  ('honeybee-mini-practice-pack', 'Personalised thank-you card', 40),
  ('honeybee-mini-activity-pack', '20-page A5 Colour personalised activity book', 10),
  ('honeybee-mini-activity-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-mini-activity-pack', '10-crayon set', 30),
  ('honeybee-mini-activity-pack', 'Personalised thank-you card', 40),
  ('honeybee-little-learner-pack', '24-page A5 B/W personalised activity book', 10),
  ('honeybee-little-learner-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-little-learner-pack', '10-crayon set', 30),
  ('honeybee-little-learner-pack', 'Personalised thank-you card', 40),
  ('honeybee-little-learner-fun-pack', '24-page A5 Colour personalised activity book', 10),
  ('honeybee-little-learner-fun-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-little-learner-fun-pack', '10-crayon set', 30),
  ('honeybee-little-learner-fun-pack', 'Personalised thank-you card', 40),
  ('honeybee-learning-gift-pack', '30-page B/W personalised activity book', 10),
  ('honeybee-learning-gift-pack', 'Pencil + eraser + sharpener + crayons', 20),
  ('honeybee-learning-gift-pack', 'Personalised thank-you card', 30),
  ('honeybee-creative-gift-pack', '30-page Colour personalised activity book', 10),
  ('honeybee-creative-gift-pack', 'Pencil + eraser + sharpener + crayons', 20),
  ('honeybee-creative-gift-pack', 'Personalised thank-you card', 30),
  ('honeybee-celebration-pack', '35-page B/W personalised activity book', 10),
  ('honeybee-celebration-pack', 'Pencil + eraser + sharpener + scale + crayons', 20),
  ('honeybee-celebration-pack', 'Personalised thank-you card', 30),
  ('honeybee-premium-celebration-pack', '40-page Colour personalised activity book', 10),
  ('honeybee-premium-celebration-pack', 'Pencil + eraser + sharpener + scale + crayons', 20),
  ('honeybee-premium-celebration-pack', 'Personalised thank-you card', 30)
) AS item(slug, name, sort_order) ON item.slug = p.slug
WHERE NOT EXISTS (SELECT 1 FROM public.product_included_items pii WHERE pii.product_id = p.id);

COMMIT;
