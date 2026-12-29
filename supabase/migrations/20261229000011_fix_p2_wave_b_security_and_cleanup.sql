-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — P2 Wave B SQL Fixes: BUG-023, BUG-026, BUG-029
--
-- 1. BUG-023: is_storage_path_referenced() checks _thumb siblings AND
--    order_items.selected_image_url so active thumbnails and historical order
--    images are never falsely flagged/deleted as orphans.
-- 2. BUG-026:
--    (a) Tightens customer_reviews INSERT policy so anon callers cannot set
--        is_featured = true, moderated_by, moderated_at, or non-http(s) media_link.
--    (b) Updates public SELECT RLS on product_age_groups, product_variations,
--        product_images, and product_included_items to require p.is_archived = false.
-- 3. BUG-029:
--    (a) Drops broken orphaned RPC public.get_v2_admin_overview(INTEGER).
--    (b) Scopes customer_profiles SELECT policies TO authenticated so anon
--        queries never fail with 'permission denied for function is_hbl_admin'.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. BUG-023: Storage reference check includes _thumb siblings & order_items ──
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
  v_base_path TEXT;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_path = '' THEN
    RETURN false;
  END IF;

  -- Map foo_thumb.webp back to foo.webp so paired thumbnails stay protected
  v_base_path := regexp_replace(v_path, '_thumb(\.[^./]+)$', '\1');

  RETURN (
    EXISTS (
      SELECT 1 FROM public.products
      WHERE default_image_path IN (v_path, v_base_path)
         OR default_image_url LIKE '%' || v_path
         OR default_thumbnail_url LIKE '%' || v_path
    )
    OR EXISTS (
      SELECT 1 FROM public.product_images
      WHERE storage_bucket = coalesce(nullif(trim(p_bucket), ''), 'product-images')
        AND (storage_path IN (v_path, v_base_path) OR thumbnail_path IN (v_path, v_base_path))
    )
    OR EXISTS (SELECT 1 FROM public.product_included_items WHERE image_path IN (v_path, v_base_path))
    OR EXISTS (
      SELECT 1 FROM public.product_categories
      WHERE banner_path IN (v_path, v_base_path) OR thumbnail_path IN (v_path, v_base_path)
    )
    OR EXISTS (
      SELECT 1 FROM public.site_content
      WHERE image_path IN (v_path, v_base_path)
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(coalesce(gallery, '[]'::jsonb)) elem
          WHERE elem->>'path' IN (v_path, v_base_path) OR elem->>'thumbnail_path' IN (v_path, v_base_path)
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.order_items
      WHERE selected_image_url IS NOT NULL
        AND (selected_image_url LIKE '%' || v_path || '%' OR selected_image_url LIKE '%' || v_base_path || '%')
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_storage_path_referenced(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_storage_path_referenced(TEXT, TEXT) TO authenticated, service_role;

-- ── 2a. BUG-026: Lock moderation fields & validate media_link on public review INSERT ──
DROP POLICY IF EXISTS "Public insert pending review" ON public.customer_reviews;
DROP POLICY IF EXISTS "Anyone can submit pending reviews" ON public.customer_reviews;
CREATE POLICY "Public insert pending review"
  ON public.customer_reviews
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND coalesce(is_featured, false) = false
    AND coalesce(is_visible, true) = true
    AND moderated_by IS NULL
    AND moderated_at IS NULL
    AND (media_link IS NULL OR trim(media_link) = '' OR media_link ~* '^https?://')
  );

-- ── 2b. BUG-026: Hide archived products' child rows from public SELECT ──
DROP POLICY IF EXISTS "Public read active product_age_groups" ON public.product_age_groups;
CREATE POLICY "Public read active product_age_groups"
  ON public.product_age_groups
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_age_groups.product_id
        AND p.is_active = true
        AND p.is_archived = false
    )
  );

DROP POLICY IF EXISTS "Public read active product_variations" ON public.product_variations;
CREATE POLICY "Public read active product_variations"
  ON public.product_variations
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_variations.product_id
        AND p.is_active = true
        AND p.is_archived = false
    )
  );

DROP POLICY IF EXISTS "Public read active product_images" ON public.product_images;
CREATE POLICY "Public read active product_images"
  ON public.product_images
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_images.product_id
        AND p.is_active = true
        AND p.is_archived = false
    )
  );

DROP POLICY IF EXISTS "Public read active product_included_items" ON public.product_included_items;
CREATE POLICY "Public read active product_included_items"
  ON public.product_included_items
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_included_items.product_id
        AND p.is_active = true
        AND p.is_archived = false
    )
  );

-- ── 3a. BUG-029: Drop broken orphaned RPC get_v2_admin_overview ──
DROP FUNCTION IF EXISTS public.get_v2_admin_overview(INTEGER);

-- ── 3b. BUG-029: Scope customer_profiles SELECT policies TO authenticated ──
DROP POLICY IF EXISTS "Users read own customer profile" ON public.customer_profiles;
CREATE POLICY "Users read own customer profile"
  ON public.customer_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = auth_user_id);

DROP POLICY IF EXISTS "Admins read all customer profiles" ON public.customer_profiles;
CREATE POLICY "Admins read all customer profiles"
  ON public.customer_profiles
  FOR SELECT
  TO authenticated
  USING (public.is_hbl_admin());

COMMIT;
