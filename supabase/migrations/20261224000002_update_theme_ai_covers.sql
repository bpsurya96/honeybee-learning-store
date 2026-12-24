-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Switch 13 Theme Books to AI Cover Thumbnails
-- Migration: 20261224000002_update_theme_ai_covers.sql
--
-- Forward-only data update: points the 13 theme_books that already have
-- generated square covers in images/themes-ai/ to their matching .jpg files.
-- Leaves 'hulk' and 'spiderman' untouched until their AI covers are added.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

UPDATE public.products AS p
SET
  default_image_url = v.img_url,
  updated_at = now()
FROM (VALUES
  ('space',         'images/themes-ai/space.jpg'),
  ('jungle',        'images/themes-ai/jungle.jpg'),
  ('princess',      'images/themes-ai/princess.jpg'),
  ('butterfly',     'images/themes-ai/butterfly.jpg'),
  ('murugan',       'images/themes-ai/murugan.jpg'),
  ('radha-krishna', 'images/themes-ai/radha-krishna.jpg'),
  ('dora',          'images/themes-ai/dora.jpg'),
  ('christmas',     'images/themes-ai/christmas.jpg'),
  ('singham',       'images/themes-ai/singham.jpg'),
  ('batman',        'images/themes-ai/batman.jpg'),
  ('cars',          'images/themes-ai/cars.jpg'),
  ('cocomelon',     'images/themes-ai/cocomelon.jpg'),
  ('vir-robot',     'images/themes-ai/vir-robot.jpg')
) AS v(slug, img_url)
WHERE p.category_slug = 'theme_books'
  AND p.slug = v.slug
  AND p.default_image_url IS DISTINCT FROM v.img_url;

-- Keep product_images default rows in sync if they exist for these themes
UPDATE public.product_images AS pi
SET
  public_url = v.img_url
FROM public.products AS p
JOIN (VALUES
  ('space',         'images/themes-ai/space.jpg'),
  ('jungle',        'images/themes-ai/jungle.jpg'),
  ('princess',      'images/themes-ai/princess.jpg'),
  ('butterfly',     'images/themes-ai/butterfly.jpg'),
  ('murugan',       'images/themes-ai/murugan.jpg'),
  ('radha-krishna', 'images/themes-ai/radha-krishna.jpg'),
  ('dora',          'images/themes-ai/dora.jpg'),
  ('christmas',     'images/themes-ai/christmas.jpg'),
  ('singham',       'images/themes-ai/singham.jpg'),
  ('batman',        'images/themes-ai/batman.jpg'),
  ('cars',          'images/themes-ai/cars.jpg'),
  ('cocomelon',     'images/themes-ai/cocomelon.jpg'),
  ('vir-robot',     'images/themes-ai/vir-robot.jpg')
) AS v(slug, img_url) ON v.slug = p.slug
WHERE pi.product_id = p.id
  AND pi.image_role = 'default'
  AND pi.is_primary = true
  AND coalesce(pi.storage_path, '') = '';

COMMIT;
