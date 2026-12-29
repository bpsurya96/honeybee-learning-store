-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Fix BUG-001: Allow 'charts' & Dynamic Categories in order_items
--
-- Root Cause:
--   supabase/migrations/20261223000001_dynamic_catalog_and_storage.sql:488-489
--   defined order_items_item_kind_check with a fixed list that omitted 'charts'.
--   supabase/sql/add_charts_category.sql added 18 active 'charts' products.
--   create_store_order inserts v_prod.category_slug directly into order_items.item_kind,
--   causing checkout to fail with a CHECK constraint violation for every chart.
--
-- Safe Fix:
--   Replace the closed IN (...) list with a strict slug-format CHECK that accepts
--   all legacy singular aliases, all current plural category slugs (including 'charts'),
--   and any future dynamic product_categories.slug without breaking historical rows.
--
-- Does NOT modify products, orders, prices, RLS policies, or existing data.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_item_kind_check;

ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_item_kind_check
  CHECK (item_kind ~ '^[a-z0-9][a-z0-9_-]{0,63}$');

COMMENT ON CONSTRAINT order_items_item_kind_check ON public.order_items IS
  'Accepts legacy item_kind aliases and any valid product_categories slug (including charts).';

COMMIT;

-- ── Rollback (manual reference only; do NOT run if 'charts' orders exist) ──
-- ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_item_kind_check;
-- ALTER TABLE public.order_items ADD CONSTRAINT order_items_item_kind_check
--   CHECK (item_kind IN ('theme', 'theme_books', 'ocean_kit', 'ocean_kits', 'divine_story', 'divine_stories', 'return_gift', 'return_gifts', 'product'));
