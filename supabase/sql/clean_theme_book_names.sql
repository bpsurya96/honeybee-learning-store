-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Clean Theme Book Titles
-- Removes "(Reusable)" (and any trailing parenthetical qualifier) from
-- theme_books product names so only the clean theme name is displayed.
-- Leaves slugs, UUIDs, prices, variations, images, and order snapshots intact.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

UPDATE public.products
SET
  name = trim(regexp_replace(name, '\s*\([^)]*\)\s*$', '')),
  updated_at = now()
WHERE category_slug = 'theme_books'
  AND name ~ '\s*\([^)]*\)\s*$';

SELECT slug, name
FROM public.products
WHERE category_slug = 'theme_books'
ORDER BY sort_order, slug;

COMMIT;
