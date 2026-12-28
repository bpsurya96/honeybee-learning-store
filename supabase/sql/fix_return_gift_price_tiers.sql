-- Fix Return Gift price_tier & badge metadata in public.products
-- Run in Supabase SQL Editor (or with `supabase db execute`).
-- Safe & idempotent: only updates the 3 verified return gift rows and preserves all other attributes.

BEGIN;

-- 1. HoneyBee Creative Pack (₹59) -> price_tier: under100 (badge stays "Under ₹75")
UPDATE public.products
SET
  badge = 'Under ₹75',
  attributes = jsonb_set(COALESCE(attributes, '{}'::jsonb), '{price_tier}', '"under100"'::jsonb, true),
  updated_at = NOW()
WHERE slug = 'honeybee-creative-pack';

-- 2. HoneyBee Little Learner Fun Pack (₹109) -> price_tier: under200, badge: "Under ₹150"
UPDATE public.products
SET
  badge = 'Under ₹150',
  attributes = jsonb_set(COALESCE(attributes, '{}'::jsonb), '{price_tier}', '"under200"'::jsonb, true),
  updated_at = NOW()
WHERE slug = 'honeybee-little-learner-fun-pack';

-- 3. HoneyBee Creative Gift Pack (₹150) -> badge: "Under ₹200" (price_tier already "under200")
UPDATE public.products
SET
  badge = 'Under ₹200',
  attributes = jsonb_set(COALESCE(attributes, '{}'::jsonb), '{price_tier}', '"under200"'::jsonb, true),
  updated_at = NOW()
WHERE slug = 'honeybee-creative-gift-pack';

COMMIT;

-- Verify:
SELECT slug, base_price, badge, attributes->>'price_tier' AS price_tier
FROM public.products
WHERE slug IN (
  'honeybee-creative-pack',
  'honeybee-little-learner-fun-pack',
  'honeybee-creative-gift-pack'
)
ORDER BY base_price;
