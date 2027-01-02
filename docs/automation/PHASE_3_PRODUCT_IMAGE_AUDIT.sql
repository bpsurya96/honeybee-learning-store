-- =============================================================================
-- HoneyBee Learning Store — Phase 3 Stage 2
-- Read-Only Product Images URL & Storage Path Aggregate Audit (Finding A)
--
-- Target Project: ahoxenaspjpnddpnctss
-- Scope: public.product_images (115 rows observed in Gate A1)
-- Mode: STRICTLY READ-ONLY — returns integer counts ONLY (no URLs, no paths,
--       no product names, no customer data, no full database rows)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Mutually Exclusive URL Classification Counts Across All product_images Rows
--    (Sum of category_count should equal total rows in public.product_images.)
-- -----------------------------------------------------------------------------
WITH classified AS (
  SELECT
    CASE
      WHEN public_url IS NULL OR btrim(public_url) = '' THEN
        '6_null_or_empty_url'
      WHEN public_url LIKE 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/%' THEN
        '1_supabase_public_storage_url'
      WHEN public_url ~* '^/?images/.+\.webp([?#].*)?$' THEN
        '2_relative_webp_path'
      WHEN public_url ~* '^/?images/.+\.(png|jpe?g)([?#].*)?$' THEN
        '3_relative_png_jpg_jpeg_path'
      WHEN public_url !~* '^https?://' THEN
        '4_other_relative_path'
      ELSE
        '5_external_https_or_http_url'
    END AS url_classification,
    (storage_path IS NOT NULL AND btrim(storage_path) <> '') AS has_storage_path
  FROM public.product_images
)
SELECT
  url_classification,
  count(*) AS row_count,
  count(*) FILTER (WHERE has_storage_path) AS with_storage_path,
  count(*) FILTER (WHERE NOT has_storage_path) AS without_storage_path
FROM classified
GROUP BY url_classification
ORDER BY url_classification ASC;

-- -----------------------------------------------------------------------------
-- 2. Summary Totals (Single-Row Rollup Matching Requested Classifications 1–8)
-- -----------------------------------------------------------------------------
SELECT
  count(*) AS total_rows,
  count(*) FILTER (
    WHERE public_url LIKE 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/%'
  ) AS count_1_supabase_public_storage_url,
  count(*) FILTER (
    WHERE public_url ~* '^/?images/.+\.webp([?#].*)?$'
  ) AS count_2_relative_webp_path,
  count(*) FILTER (
    WHERE public_url ~* '^/?images/.+\.(png|jpe?g)([?#].*)?$'
  ) AS count_3_relative_png_jpg_jpeg_path,
  count(*) FILTER (
    WHERE public_url IS NOT NULL
      AND btrim(public_url) <> ''
      AND public_url !~* '^https?://'
      AND public_url !~* '^/?images/.+\.(webp|png|jpe?g)([?#].*)?$'
  ) AS count_4_other_relative_path,
  count(*) FILTER (
    WHERE public_url ~* '^https?://'
      AND public_url NOT LIKE 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/%'
  ) AS count_5_external_https_url,
  count(*) FILTER (
    WHERE public_url IS NULL OR btrim(public_url) = ''
  ) AS count_6_null_or_empty_url,
  count(*) FILTER (
    WHERE storage_path IS NOT NULL AND btrim(storage_path) <> ''
  ) AS count_7_with_populated_storage_path,
  count(*) FILTER (
    WHERE storage_path IS NULL OR btrim(storage_path) = ''
  ) AS count_8_without_populated_storage_path
FROM public.product_images;

-- -----------------------------------------------------------------------------
-- 3. Optional Active-Product Breakdown (Aggregate Counts Only)
--    Distinguishes whether non-Supabase URLs belong to active storefront items.
-- -----------------------------------------------------------------------------
SELECT
  COALESCE(p.is_active, false) AS product_is_active,
  COALESCE(p.is_archived, false) AS product_is_archived,
  (pi.public_url LIKE 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/%') AS is_supabase_public_url,
  (pi.storage_path IS NOT NULL AND btrim(pi.storage_path) <> '') AS has_storage_path,
  count(*) AS row_count
FROM public.product_images pi
LEFT JOIN public.products p
  ON p.id = pi.product_id
GROUP BY 1, 2, 3, 4
ORDER BY 1 DESC, 2 ASC, 3 DESC, 4 DESC;
