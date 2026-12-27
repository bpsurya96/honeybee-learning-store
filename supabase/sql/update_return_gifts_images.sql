-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Map & Update Return Gifts Images (12 Packs)
-- Generated: 2026-12-27 (Preserves existing UUIDs, prices, MOQs & orders!)
--
-- Prerequisite: Run scripts/upload-return-gifts.py first so all 24 WebP files
-- exist in the 'product-images' Supabase Storage bucket.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── honeybee-mini-fun-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-mini-fun-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-mini-fun-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-fun-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-fun-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-mini-fun-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-mini-fun-pack/main.webp', 'return-gifts/honeybee-mini-fun-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-fun-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-fun-pack/main_thumb.webp', 'HoneyBee Mini Fun Pack return gift pack', 1200, 1200, 85422, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-colour-fun-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-colour-fun-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-colour-fun-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-colour-fun-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-colour-fun-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-colour-fun-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-colour-fun-pack/main.webp', 'return-gifts/honeybee-colour-fun-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-colour-fun-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-colour-fun-pack/main_thumb.webp', 'HoneyBee Colour Fun Pack return gift pack', 1200, 1200, 109802, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-creative-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-creative-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-creative-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-creative-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-creative-pack/main.webp', 'return-gifts/honeybee-creative-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-pack/main_thumb.webp', 'HoneyBee Creative Pack return gift pack', 1200, 1200, 103258, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-creative-fun-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-creative-fun-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-creative-fun-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-fun-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-fun-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-creative-fun-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-creative-fun-pack/main.webp', 'return-gifts/honeybee-creative-fun-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-fun-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-fun-pack/main_thumb.webp', 'HoneyBee Creative Fun Pack return gift pack', 1200, 1200, 114780, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-mini-practice-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-mini-practice-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-mini-practice-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-practice-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-practice-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-mini-practice-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-mini-practice-pack/main.webp', 'return-gifts/honeybee-mini-practice-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-practice-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-practice-pack/main_thumb.webp', 'HoneyBee Mini Practice Pack return gift pack', 1200, 1200, 87100, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-mini-activity-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-mini-activity-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-mini-activity-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-activity-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-activity-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-mini-activity-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-mini-activity-pack/main.webp', 'return-gifts/honeybee-mini-activity-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-activity-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-mini-activity-pack/main_thumb.webp', 'HoneyBee Mini Activity Pack return gift pack', 1200, 1200, 105402, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-little-learner-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-little-learner-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-little-learner-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-little-learner-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-little-learner-pack/main.webp', 'return-gifts/honeybee-little-learner-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-pack/main_thumb.webp', 'HoneyBee Little Learner Pack return gift pack', 1200, 1200, 95230, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-little-learner-fun-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-little-learner-fun-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-little-learner-fun-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-fun-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-fun-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-little-learner-fun-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-little-learner-fun-pack/main.webp', 'return-gifts/honeybee-little-learner-fun-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-fun-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-little-learner-fun-pack/main_thumb.webp', 'HoneyBee Little Learner Fun Pack return gift pack', 1200, 1200, 116892, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-learning-gift-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-learning-gift-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-learning-gift-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-learning-gift-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-learning-gift-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-learning-gift-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-learning-gift-pack/main.webp', 'return-gifts/honeybee-learning-gift-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-learning-gift-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-learning-gift-pack/main_thumb.webp', 'HoneyBee Learning Gift Pack return gift pack', 1200, 1200, 98968, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-creative-gift-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-creative-gift-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-creative-gift-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-gift-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-gift-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-creative-gift-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-creative-gift-pack/main.webp', 'return-gifts/honeybee-creative-gift-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-gift-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-creative-gift-pack/main_thumb.webp', 'HoneyBee Creative Gift Pack return gift pack', 1200, 1200, 112296, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-celebration-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-celebration-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-celebration-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-celebration-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-celebration-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-celebration-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-celebration-pack/main.webp', 'return-gifts/honeybee-celebration-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-celebration-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-celebration-pack/main_thumb.webp', 'HoneyBee Celebration Pack return gift pack', 1200, 1200, 106766, 'image/webp', 0, true
  );
END $$;

-- ── honeybee-premium-celebration-pack ──
DO $$
DECLARE v_pid UUID;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE slug = 'honeybee-premium-celebration-pack' AND category_slug = 'return_gifts' LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE NOTICE 'Return gift not found: %', 'honeybee-premium-celebration-pack';
    RETURN;
  END IF;

  UPDATE public.products
  SET
    default_image_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-premium-celebration-pack/main.webp',
    default_thumbnail_url = 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-premium-celebration-pack/main_thumb.webp',
    default_image_path = 'return-gifts/honeybee-premium-celebration-pack/main.webp',
    updated_at = now()
  WHERE id = v_pid;

  DELETE FROM public.product_images WHERE product_id = v_pid AND image_role = 'default';

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'return-gifts/honeybee-premium-celebration-pack/main.webp', 'return-gifts/honeybee-premium-celebration-pack/main_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-premium-celebration-pack/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/return-gifts/honeybee-premium-celebration-pack/main_thumb.webp', 'HoneyBee Premium Celebration Pack return gift pack', 1200, 1200, 133260, 'image/webp', 0, true
  );
END $$;

SELECT slug, name, base_price, min_order_qty, default_image_path
FROM public.products
WHERE category_slug = 'return_gifts'
ORDER BY sort_order, slug;

COMMIT;
