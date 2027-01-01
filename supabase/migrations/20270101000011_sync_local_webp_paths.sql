-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Sync Local WebP Image Paths in Live DB
-- Updates ONLY relative local `images/...` paths (never touches remote
-- `https://...supabase.co/storage/...` URLs or `images/logo/logo.png`).
-- Fixes Ocean Kits, Theme Books, and hero slides after Batch 10 WebP migration.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. products (default_image_url & default_thumbnail_url)
UPDATE public.products
SET
  default_image_url = CASE
    WHEN default_image_url ~ '^/?images/.+\.(png|jpe?g)$'
         AND default_image_url !~ '^/?images/logo/logo\.(png|jpe?g)$'
      THEN regexp_replace(default_image_url, '\.(png|jpe?g)$', '.webp', 'i')
    ELSE default_image_url
  END,
  default_thumbnail_url = CASE
    WHEN default_thumbnail_url ~ '^/?images/.+\.(png|jpe?g)$'
         AND default_thumbnail_url !~ '^/?images/logo/logo\.(png|jpe?g)$'
      THEN regexp_replace(default_thumbnail_url, '\.(png|jpe?g)$', '.webp', 'i')
    ELSE default_thumbnail_url
  END,
  updated_at = now()
WHERE (
  (default_image_url ~ '^/?images/.+\.(png|jpe?g)$' AND default_image_url !~ '^/?images/logo/logo\.(png|jpe?g)$')
  OR (default_thumbnail_url ~ '^/?images/.+\.(png|jpe?g)$' AND default_thumbnail_url !~ '^/?images/logo/logo\.(png|jpe?g)$')
);

-- 2. product_images (public_url & thumbnail_url)
UPDATE public.product_images
SET
  public_url = CASE
    WHEN public_url ~ '^/?images/.+\.(png|jpe?g)$'
         AND public_url !~ '^/?images/logo/logo\.(png|jpe?g)$'
      THEN regexp_replace(public_url, '\.(png|jpe?g)$', '.webp', 'i')
    ELSE public_url
  END,
  thumbnail_url = CASE
    WHEN thumbnail_url ~ '^/?images/.+\.(png|jpe?g)$'
         AND thumbnail_url !~ '^/?images/logo/logo\.(png|jpe?g)$'
      THEN regexp_replace(thumbnail_url, '\.(png|jpe?g)$', '.webp', 'i')
    ELSE thumbnail_url
  END
WHERE (
  (public_url ~ '^/?images/.+\.(png|jpe?g)$' AND public_url !~ '^/?images/logo/logo\.(png|jpe?g)$')
  OR (thumbnail_url ~ '^/?images/.+\.(png|jpe?g)$' AND thumbnail_url !~ '^/?images/logo/logo\.(png|jpe?g)$')
);

-- 3. site_content (image_url + gallery JSONB entries for local images/ only)
UPDATE public.site_content sc
SET
  image_url = CASE
    WHEN sc.image_url ~ '^/?images/.+\.(png|jpe?g)$'
         AND sc.image_url !~ '^/?images/logo/logo\.(png|jpe?g)$'
      THEN regexp_replace(sc.image_url, '\.(png|jpe?g)$', '.webp', 'i')
    ELSE sc.image_url
  END,
  gallery = COALESCE((
    SELECT jsonb_agg(
      CASE
        WHEN jsonb_typeof(elem) = 'object'
             AND (elem->>'url') ~ '^/?images/.+\.(png|jpe?g)$'
             AND (elem->>'url') !~ '^/?images/logo/logo\.(png|jpe?g)$'
          THEN jsonb_set(
            elem,
            '{url}',
            to_jsonb(regexp_replace(elem->>'url', '\.(png|jpe?g)$', '.webp', 'i'))
          )
        ELSE elem
      END
    )
    FROM jsonb_array_elements(COALESCE(sc.gallery, '[]'::jsonb)) elem
  ), sc.gallery),
  updated_at = now()
WHERE sc.content_key IN ('hero_slide_themes', 'hero_slide_ocean', 'hero_slide_gifts')
   OR (sc.image_url ~ '^/?images/.+\.(png|jpe?g)$' AND sc.image_url !~ '^/?images/logo/logo\.(png|jpe?g)$');

COMMIT;
