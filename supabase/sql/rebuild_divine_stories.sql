-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Controlled Divine Stories Rebuild (14 Books)
-- Generated: 2026-12-26
--
-- What this transactional script does:
--   1. Safely handles existing ds-001..ds-013 divine_stories rows:
--      • If referenced by order_items / inventory_adjustments / coupons:
--        archives row (is_archived=true, is_active=false) and renames slug to
--        'old-<slug>-archived-20261226' so historical orders remain intact.
--      • If completely unreferenced: hard-deletes old row (cascading old images).
--   2. Inserts 14 BRAND-NEW product UUIDs (ds-001..ds-014, incl. Ayyappa).
--   3. Inserts 28 variations (Standard ₹75 / Customized ₹90, photo optional,
--      stock_qty=9999 / low_stock_threshold=0 so always 'Available').
--   4. Inserts 55 product_images rows pointing to Supabase Storage WebP files
--      (shared back cover uploaded once at divine-stories/shared/back-cover.webp).
--   5. Updates site_content ('hero_slide_divine') to new Storage WebP covers.
--   6. Logs the exact old→new ID mapping & unreferenced old storage paths.
--
-- Prerequisite: Run scripts/upload-divine-stories.py first so all 88 WebP files
-- exist in the 'product-images' Supabase Storage bucket.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE TEMP TABLE _divine_rebuild_log (
  action TEXT,
  old_slug TEXT,
  old_id UUID,
  new_slug TEXT,
  new_id UUID,
  note TEXT
) ON COMMIT DROP;

-- 1. Safely archive (if referenced) or delete old divine_stories products
DO $$
DECLARE
  v_old RECORD;
  v_ref_count BIGINT;
  v_new_slug TEXT;
BEGIN
  FOR v_old IN
    SELECT p.id, p.slug, p.name
    FROM public.products p
    WHERE p.category_slug = 'divine_stories'
      AND p.is_archived = false
      AND coalesce(p.attributes->>'sub_type', '') NOT IN ('devotional_special', 'devotional_combo')
    ORDER BY p.slug
  LOOP
    SELECT (
      (SELECT count(*) FROM public.order_items WHERE product_id = v_old.id)
      + (SELECT count(*) FROM public.order_items oi JOIN public.product_variations pv ON pv.id = oi.product_variation_id WHERE pv.product_id = v_old.id)
      + (SELECT count(*) FROM public.inventory_adjustments WHERE product_id = v_old.id)
      + (SELECT count(*) FROM public.inventory_adjustments ia JOIN public.product_variations pv ON pv.id = ia.product_variation_id WHERE pv.product_id = v_old.id)
      + (SELECT count(*) FROM public.coupons WHERE product_id = v_old.id)
    ) INTO v_ref_count;

    IF v_ref_count > 0 THEN
      v_new_slug := 'old-' || v_old.slug || '-archived-20261226';
      WHILE EXISTS (SELECT 1 FROM public.products WHERE slug = v_new_slug) LOOP
        v_new_slug := v_new_slug || '-x';
      END LOOP;
      UPDATE public.products
      SET slug = v_new_slug, is_active = false, is_archived = true, archived_at = now(), updated_at = now()
      WHERE id = v_old.id;
      DELETE FROM public.product_images WHERE product_id = v_old.id;
      INSERT INTO _divine_rebuild_log VALUES ('ARCHIVED', v_old.slug, v_old.id, v_new_slug, NULL, 'Referenced by ' || v_ref_count || ' historical/linked record(s); preserved snapshot, old product_images cleared');
    ELSE
      DELETE FROM public.products WHERE id = v_old.id;
      INSERT INTO _divine_rebuild_log VALUES ('DELETED', v_old.slug, v_old.id, NULL, NULL, 'Zero historical references; hard-deleted safely');
    END IF;
  END LOOP;
END $$;

-- 2. Insert 14 brand-new Divine Stories products + 28 variations + 55 product_images

-- ── ds-001: Krishna ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-001', 'divine_stories', 'Krishna & Your Child — A Story of Joy & Friendship', 'Lord Krishna plays his flute and calls your child by name, taking them on a joyful Vrindavan adventure full of friendship, music and magic.', 'Lord Krishna smiles and says: ''[Child''s Name], come — let us play together in Vrindavan!''

In this enchanting storybook, your child becomes Krishna''s special friend. Together they dance with peacocks, float boats on the Yamuna, and learn that true friendship means lifting each other up.

A timeless gift celebrating the divine bond between a child and Lord Krishna — personalised just for them!',
    75.00, NULL, 'Best Seller', '🪈',
    true, true, false, 10,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/cover_thumb.webp', 'divine-stories/ds-001/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Krishna", "deity_emoji": "🪈", "lesson_emoji": "🎶", "series_color": "#1a6b3c", "learning_value": "Joy & Friendship"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-001-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-001-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-001/cover.webp', 'divine-stories/ds-001/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/cover_thumb.webp', 'Krishna Divine Story Book cover', 770, 910, 77494, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-001/spread-01.webp', 'divine-stories/ds-001/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/spread-01_thumb.webp', 'Krishna Divine Story Book inside spread 1', 922, 898, 149980, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-001/spread-02.webp', 'divine-stories/ds-001/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/spread-02_thumb.webp', 'Krishna Divine Story Book inside spread 2', 946, 868, 125316, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-001', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-002: Ganesha ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-002', 'divine_stories', 'Ganesha Blesses Your Child''s Every New Beginning', 'Lord Ganesha taps your child''s shoulder and speaks their name — reminding them that every new beginning is filled with possibilities and blessings.', 'With a warm smile, Lord Ganesha says: ''[Child''s Name], I am here — let us begin this journey together!''

This heartwarming storybook features Ganesha as your child''s personal guide through every first — first day of school, first challenge, first success. Together, they learn that obstacles are just opportunities in disguise.

A perfect gift for birthdays, Ganesh Chaturthi, or any new milestone in your child''s life!',
    75.00, NULL, 'Most Loved', '🐘',
    true, true, false, 20,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/cover_thumb.webp', 'divine-stories/ds-002/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Ganesha", "deity_emoji": "🐘", "lesson_emoji": "🌟", "series_color": "#e67e22", "learning_value": "Wisdom & New Beginnings"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-002-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-002-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-002/cover.webp', 'divine-stories/ds-002/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/cover_thumb.webp', 'Ganesha Divine Story Book cover', 784, 956, 90570, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-002/spread-01.webp', 'divine-stories/ds-002/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/spread-01_thumb.webp', 'Ganesha Divine Story Book inside spread 1', 942, 950, 124590, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-002/spread-02.webp', 'divine-stories/ds-002/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/spread-02_thumb.webp', 'Ganesha Divine Story Book inside spread 2', 930, 838, 142196, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-002', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-003: Hanuman ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-003', 'divine_stories', 'Hanuman Gives Your Child the Strength to Never Give Up', 'Hanuman stretches out his mighty hand and calls your child by name — filling them with courage, determination and the belief that they can overcome anything.', 'With a thunderous roar and a gentle heart, Hanuman says: ''[Child''s Name], with devotion and courage — nothing is impossible!''

This powerful storybook follows your child on a Ramayana-inspired adventure alongside Hanuman. They discover the strength that comes from love, faith, and never giving up.

A wonderful gift for children who need a boost of confidence and courage!',
    75.00, NULL, 'Popular', '🙏',
    true, true, false, 30,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/cover_thumb.webp', 'divine-stories/ds-003/cover.webp', '{"age_group": "Ages 3–10", "series_name": "Hanuman", "deity_emoji": "🙏", "lesson_emoji": "💪", "series_color": "#c0392b", "learning_value": "Courage & Devotion"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-003-STD', 'standard', 'standard',   'Ages 3–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-003-CST', 'standard', 'customized', 'Ages 3–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-003/cover.webp', 'divine-stories/ds-003/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/cover_thumb.webp', 'Hanuman Divine Story Book cover', 812, 950, 84494, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-003/spread-01.webp', 'divine-stories/ds-003/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/spread-01_thumb.webp', 'Hanuman Divine Story Book inside spread 1', 938, 904, 133462, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-003/spread-02.webp', 'divine-stories/ds-003/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/spread-02_thumb.webp', 'Hanuman Divine Story Book inside spread 2', 908, 792, 102974, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-003', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-004: Kali ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-004', 'divine_stories', 'Kali Maa Gives Your Child Fearless Strength', 'Maa Kali reaches out to your child by name, wrapping them in her divine protection and teaching them that inner strength and fearlessness conquer all fears.', 'Maa Kali says with fierce love: ''[Child''s Name], you are never alone — my strength is yours!''

A powerful and comforting storybook that teaches children about fearlessness and the protective love of Maa Kali. Through a Navratri-inspired adventure, your child learns that courage and inner strength live in every heart.

A beautiful Navratri or Dussehra gift for children!',
    75.00, NULL, 'Navratri Special', '🌺',
    false, true, false, 40,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/cover_thumb.webp', 'divine-stories/ds-004/cover.webp', '{"age_group": "Ages 3–10", "series_name": "Kali", "deity_emoji": "🌺", "lesson_emoji": "⚡", "series_color": "#6a0dad", "learning_value": "Fearlessness & Inner Power"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-004-STD', 'standard', 'standard',   'Ages 3–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-004-CST', 'standard', 'customized', 'Ages 3–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-004/cover.webp', 'divine-stories/ds-004/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/cover_thumb.webp', 'Kali Maa Divine Story Book cover', 746, 930, 92340, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-004/spread-01.webp', 'divine-stories/ds-004/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/spread-01_thumb.webp', 'Kali Maa Divine Story Book inside spread 1', 970, 882, 120872, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-004/spread-02.webp', 'divine-stories/ds-004/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-004/spread-02_thumb.webp', 'Kali Maa Divine Story Book inside spread 2', 962, 872, 117898, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-004', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-005: Saraswati ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-005', 'divine_stories', 'Saraswati Whispers Your Child''s Name & Sparks Their Genius', 'Goddess Saraswati sits beside your child and whispers their name, sparking a love for learning, music and the gift of knowledge.', 'Goddess Saraswati smiles and says: ''Dear [Child''s Name], you have the greatest gift — a curious mind!''

This beautiful storybook brings Saraswati Devi to life as your child''s favourite teacher. Together they explore the wonders of music, art, and the joy of learning new things every day.

Ideal before school starts or as a Saraswathi Puja gift!',
    75.00, NULL, 'Saraswathi Puja Special', '🎵',
    false, true, false, 50,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/cover_thumb.webp', 'divine-stories/ds-005/cover.webp', '{"age_group": "Ages 3–10", "series_name": "Saraswati", "deity_emoji": "🎵", "lesson_emoji": "📚", "series_color": "#8e44ad", "learning_value": "Wisdom & Knowledge"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-005-STD', 'standard', 'standard',   'Ages 3–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-005-CST', 'standard', 'customized', 'Ages 3–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-005/cover.webp', 'divine-stories/ds-005/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/cover_thumb.webp', 'Saraswati Divine Story Book cover', 766, 938, 88062, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-005/spread-01.webp', 'divine-stories/ds-005/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/spread-01_thumb.webp', 'Saraswati Divine Story Book inside spread 1', 944, 898, 108066, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-005/spread-02.webp', 'divine-stories/ds-005/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-005/spread-02_thumb.webp', 'Saraswati Divine Story Book inside spread 2', 938, 754, 87156, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-005', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-006: Shiva ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-006', 'divine_stories', 'Siva Shows Your Child the Way of Peace', 'Lord Siva opens his eyes and calls your child''s name, teaching them that true peace and power come from stillness, kindness, and a calm heart.', 'From the peaks of Kailash, Lord Siva opens his eyes and says: ''[Child''s Name], come — I have a story of stars and stillness for you…''

This magical storybook brings the gentle and powerful side of Siva to your child — teaching mindfulness, inner calm, and how to be kind even when things are hard.

A unique, soothing bedtime story that children and parents will both love.',
    75.00, NULL, 'Newly Launched', '🕉️',
    false, true, false, 60,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/cover_thumb.webp', 'divine-stories/ds-006/cover.webp', '{"age_group": "Ages 3–10", "series_name": "Shiva", "deity_emoji": "🕉️", "lesson_emoji": "☮️", "series_color": "#1a3a5c", "learning_value": "Calm & Inner Peace"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-006-STD', 'standard', 'standard',   'Ages 3–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-006-CST', 'standard', 'customized', 'Ages 3–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-006/cover.webp', 'divine-stories/ds-006/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/cover_thumb.webp', 'Siva / Shivan Divine Story Book cover', 744, 944, 92492, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-006/spread-01.webp', 'divine-stories/ds-006/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/spread-01_thumb.webp', 'Siva / Shivan Divine Story Book inside spread 1', 912, 756, 106298, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-006/spread-02.webp', 'divine-stories/ds-006/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-006/spread-02_thumb.webp', 'Siva / Shivan Divine Story Book inside spread 2', 926, 732, 90170, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-006', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-007: Lakshmi ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-007', 'divine_stories', 'Lakshmi Brings Your Child Abundance & Gratitude', 'Goddess Lakshmi steps off her lotus and sprinkles golden blessings, teaching your child the magic of gratitude, sharing, and a giving heart.', 'Goddess Lakshmi smiles and says: ''Dear [Child''s Name], the greatest wealth is a grateful heart!''

This golden storybook weaves Lakshmi Devi''s blessings into a Diwali-inspired adventure. Your child learns why sharing is the biggest treasure of all — and how a thankful heart attracts all good things.

A perfect Diwali gift and a treasure every child will return to again and again!',
    75.00, NULL, 'Diwali Special', '🪷',
    false, true, false, 70,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/cover_thumb.webp', 'divine-stories/ds-007/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Lakshmi", "deity_emoji": "🪷", "lesson_emoji": "✨", "series_color": "#d4a017", "learning_value": "Gratitude & Generosity"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-007-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-007-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-007/cover.webp', 'divine-stories/ds-007/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/cover_thumb.webp', 'Lakshmi Divine Story Book cover', 804, 948, 92912, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-007/spread-01.webp', 'divine-stories/ds-007/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/spread-01_thumb.webp', 'Lakshmi Divine Story Book inside spread 1', 962, 882, 119894, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-007/spread-02.webp', 'divine-stories/ds-007/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-007/spread-02_thumb.webp', 'Lakshmi Divine Story Book inside spread 2', 968, 852, 114094, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-007', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-008: Murugan ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-008', 'divine_stories', 'Murugan Guides Your Child to Victory', 'Lord Murugan rides his peacock and calls your child''s name, taking them on a Tamil legend adventure filled with determination and the sweetness of victory.', 'With his vel raised, Lord Murugan says: ''[Child''s Name], you were born to win!''

This vibrant storybook celebrates Murugan — the eternal young God of Tamil Nadu. Your child joins him on an adventure where they learn that persistence, hard work and faith always lead to victory.

A wonderful gift for families in Tamil Nadu — especially around Karthigai Deepam and Thai Pongal!',
    75.00, NULL, 'Tamil Nadu Favourite', '⚡',
    true, true, false, 80,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/cover_thumb.webp', 'divine-stories/ds-008/cover.webp', '{"age_group": "Ages 3–10", "series_name": "Murugan", "deity_emoji": "⚡", "lesson_emoji": "🏆", "series_color": "#FF9933", "learning_value": "Determination & Victory"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-008-STD', 'standard', 'standard',   'Ages 3–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-008-CST', 'standard', 'customized', 'Ages 3–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-008/cover.webp', 'divine-stories/ds-008/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/cover_thumb.webp', 'Murugan Divine Story Book cover', 858, 968, 89316, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-008/spread-01.webp', 'divine-stories/ds-008/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/spread-01_thumb.webp', 'Murugan Divine Story Book inside spread 1', 950, 892, 105060, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-008/spread-02.webp', 'divine-stories/ds-008/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/spread-02_thumb.webp', 'Murugan Divine Story Book inside spread 2', 974, 840, 98668, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-008', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-009: Vishnu ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-009', 'divine_stories', 'Vishnu Protects Your Child Across Every World', 'Lord Vishnu descends from Vaikuntha and calls your child''s name — teaching them that righteousness, kindness and truth always protect those with a good heart.', 'Lord Vishnu smiles from his lotus throne and says: ''[Child''s Name], dharma is your greatest shield!''

Set in the cosmic world of the Puranas, this storybook brings Vishnu — the preserver of the universe — as your child''s personal protector. They learn about doing what is right, being kind to all, and how truth always triumphs.

A classic tale of divine love and protection, personalised just for your child.',
    75.00, NULL, 'Newly Launched', '💫',
    false, true, false, 90,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/cover_thumb.webp', 'divine-stories/ds-009/cover.webp', '{"age_group": "Ages 3–10", "series_name": "Vishnu", "deity_emoji": "💫", "lesson_emoji": "⭐", "series_color": "#1a3a7c", "learning_value": "Protection & Dharma"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-009-STD', 'standard', 'standard',   'Ages 3–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-009-CST', 'standard', 'customized', 'Ages 3–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-009/cover.webp', 'divine-stories/ds-009/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/cover_thumb.webp', 'Vishnu Divine Story Book cover', 808, 908, 83420, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-009/spread-01.webp', 'divine-stories/ds-009/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/spread-01_thumb.webp', 'Vishnu Divine Story Book inside spread 1', 952, 898, 110546, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-009/spread-02.webp', 'divine-stories/ds-009/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-009/spread-02_thumb.webp', 'Vishnu Divine Story Book inside spread 2', 928, 824, 109764, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-009', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-010: Karuppa ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-010', 'divine_stories', 'Karuppa''s Gentle Blessing — Stories of Fairness & Listening', 'Karuppasamy gently shares his name-woven bedtime tales with your child — teaching fairness, caring listening and brave hearts.', 'Karuppasamy smiles and says: ''[Child''s Name], always stand for what is right, listen with a caring heart, and walk safely with bravery!''

From the chimes of his golden anklet teaching fairness and sharing, to the golden earring reminding children to listen patiently before helping others, this soothing Divine Bedtime Stories book ends with a comforting blessing and Karuppasamy mantra before sleep.

A heartwarming keepsake rooted in South Indian heritage — personalised with your child''s name!',
    75.00, NULL, 'Newly Launched', '🐎',
    false, true, false, 100,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/cover_thumb.webp', 'divine-stories/ds-010/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Karuppa", "deity_emoji": "🐎", "lesson_emoji": "⚖️", "series_color": "#7f1d1d", "learning_value": "Fairness, Listening & Courage"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-010-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-010-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-010/cover.webp', 'divine-stories/ds-010/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/cover_thumb.webp', 'Karuppa Divine Story Book cover', 782, 922, 90128, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-010/spread-01.webp', 'divine-stories/ds-010/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/spread-01_thumb.webp', 'Karuppa Divine Story Book inside spread 1', 968, 906, 104964, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-010/spread-02.webp', 'divine-stories/ds-010/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-010/spread-02_thumb.webp', 'Karuppa Divine Story Book inside spread 2', 952, 840, 112410, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-010', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-011: Santa ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-011', 'divine_stories', 'Santa''s Gentle Blessing — Peaceful Tales of Patience & Joy', 'Santa Claus calls your child by name with cosy festive bedtime stories — teaching patience, joy, courage and kindness all year round.', 'Santa laughs warmly and says: ''[Child''s Name], these little lessons can make every day brighter — not only Christmas!''

Through charming bedtime stories like ''The Velvet Toy Sack'', where even an eager little toy puppy learns to wait patiently for its turn, this Divine Bedtime Stories book nurtures patience, joyful sharing, and a peaceful blessing from Numbers 6:24–26 before sweet dreams.

A joyful Christmas or anytime bedtime gift — personalised just for your child!',
    75.00, NULL, 'Newly Launched', '🎅',
    false, true, false, 110,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/cover_thumb.webp', 'divine-stories/ds-011/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Santa", "deity_emoji": "🎅", "lesson_emoji": "🎁", "series_color": "#b91c1c", "learning_value": "Patience, Kindness & Hope"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-011-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-011-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-011/cover.webp', 'divine-stories/ds-011/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/cover_thumb.webp', 'Santa Divine Story Book cover', 776, 920, 61616, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-011/spread-01.webp', 'divine-stories/ds-011/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/spread-01_thumb.webp', 'Santa Divine Story Book inside spread 1', 978, 866, 96990, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-011/spread-02.webp', 'divine-stories/ds-011/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-011/spread-02_thumb.webp', 'Santa Divine Story Book inside spread 2', 984, 784, 91766, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-011', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-012: Allah ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-012', 'divine_stories', 'Allah''s Gentle Blessing — Kindness, Hope & Peaceful Sleep', 'Gentle bedtime stories woven with your child''s name — inspiring kindness to neighbours, hopefulness, gratitude and trust in Allah.', 'Warm, comforting bedtime tales whisper a gentle reminder to [Child''s Name]: ''Do your best, stay hopeful, help those around you, and trust Allah.''

Through sweet illustrated stories like ''The Helping Hand'' — teaching everyday kindness — and reminders to stay positive and grateful, each book closes with a peaceful bedtime dua (Alhamdulillah) and Qur''an 13:28 (''Indeed, in the remembrance of Allah do hearts find rest'').

A cherished Eid or everyday bedtime keepsake, personalised for your child!',
    75.00, NULL, 'Newly Launched', '🌙',
    false, true, false, 120,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/cover_thumb.webp', 'divine-stories/ds-012/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Allah", "deity_emoji": "🌙", "lesson_emoji": "🤲", "series_color": "#14532d", "learning_value": "Kindness, Trust & Gratitude"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-012-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-012-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-012/cover.webp', 'divine-stories/ds-012/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/cover_thumb.webp', 'Allah Divine Story Book cover', 1268, 1400, 126258, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-012/spread-01.webp', 'divine-stories/ds-012/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/spread-01_thumb.webp', 'Allah Divine Story Book inside spread 1', 1400, 928, 108208, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-012/spread-02.webp', 'divine-stories/ds-012/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/spread-02_thumb.webp', 'Allah Divine Story Book inside spread 2', 1400, 1012, 103342, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-012/spread-03.webp', 'divine-stories/ds-012/spread-03_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/spread-03.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-012/spread-03_thumb.webp', 'Allah Divine Story Book inside spread 3', 1400, 948, 154646, 'image/webp', 30, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-012', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-013: Jesus ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-013', 'divine_stories', 'Jesus Christ''s Gentle Blessing — Love, Wisdom & Peace', 'Jesus smiles and shares gentle parables with your child by name — nurturing wisdom, honesty, obedience and peaceful sleep.', 'Jesus smiles gently and says: ''[Child''s Name], you can give all your worries to God before you sleep and wake up ready for a beautiful new day.''

Inspired by beloved parables such as ''The Wise House Builders'', this soothing Divine Bedtime Stories book teaches listening, strong choices, truthfulness, and love for others — closing with uplifting Bible verses from John 13:34, Colossians 3:20 and Proverbs 12:22.

A comforting keepsake for birthdays, Christmas, or peaceful family bedtime reading!',
    75.00, NULL, 'Newly Launched', '✝️',
    false, true, false, 130,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/cover_thumb.webp', 'divine-stories/ds-013/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Jesus", "deity_emoji": "✝️", "lesson_emoji": "🕊️", "series_color": "#8b2635", "learning_value": "Wisdom, Kindness & Obedience"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-013-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-013-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-013/cover.webp', 'divine-stories/ds-013/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/cover_thumb.webp', 'Jesus Christ Divine Story Book cover', 746, 876, 53320, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-013/spread-01.webp', 'divine-stories/ds-013/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/spread-01_thumb.webp', 'Jesus Christ Divine Story Book inside spread 1', 956, 828, 112434, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-013/spread-02.webp', 'divine-stories/ds-013/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-013/spread-02_thumb.webp', 'Jesus Christ Divine Story Book inside spread 2', 932, 778, 103948, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/shared/back-cover.webp', 'divine-stories/shared/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/shared/back-cover_thumb.webp', 'HoneyBee Learning Divine Bedtime Stories back cover', 708, 900, 110296, 'image/webp', 40, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-013', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- ── ds-014: Ayyappa ──
DO $$
DECLARE
  v_pid UUID;
BEGIN
  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'ds-014', 'divine_stories', 'Ayyappa''s Gentle Blessing — Peaceful Tales for Sweet Dreams', 'Lord Ayyappa guides your child with peaceful bedtime stories like ''The Ghee Coconut'' — inspiring purity, honesty, small brave steps and inner goodness.', 'With a gentle smile beside his friendly tiger, Lord Ayyappa reminds your child to keep a pure, honest and caring heart.

Through soothing illustrated bedtime tales such as ''The Ghee Coconut'' — teaching inner goodness — and climbing one step at a time with courage, this Divine Bedtime Stories book nurtures patience, kindness, and calm sleep.

Available in Standard (₹75) and Customized (₹90, with your child''s name and optional photo) editions!',
    75.00, NULL, 'New Release', '🪔',
    true, true, false, 140,
    1, true,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/cover_thumb.webp', 'divine-stories/ds-014/cover.webp', '{"age_group": "Ages 2–10", "series_name": "Ayyappa", "deity_emoji": "🪔", "lesson_emoji": "✨", "series_color": "#b45309", "learning_value": "Purity, Courage & Inner Goodness"}'::jsonb
  )
  RETURNING id INTO v_pid;

  INSERT INTO public.product_variations (
    product_id, age_group_id, sku, material, edition_type, age_label, label,
    price_inr, discount_price_inr, mrp_inr, stock_qty, low_stock_threshold,
    requires_name, requires_photo, is_active, sort_order
  ) VALUES
    (v_pid, NULL, 'DS-014-STD', 'standard', 'standard',   'Ages 2–10', 'Standard Edition',   75.00, NULL, 90.00, 9999, 0, false, false, true, 10),
    (v_pid, NULL, 'DS-014-CST', 'standard', 'customized', 'Ages 2–10', 'Customized Edition', 90.00, NULL, 90.00, 9999, 0, true,  false, true, 20);

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/ds-014/cover.webp', 'divine-stories/ds-014/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/cover_thumb.webp', 'Ayyappa Divine Story Book cover', 776, 932, 79520, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-014/spread-01.webp', 'divine-stories/ds-014/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/spread-01_thumb.webp', 'Ayyappa Divine Story Book inside spread 1', 948, 816, 100794, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/ds-014/spread-02.webp', 'divine-stories/ds-014/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-014/spread-02_thumb.webp', 'Ayyappa Divine Story Book inside spread 2', 952, 796, 98802, 'image/webp', 20, false);

  INSERT INTO _divine_rebuild_log VALUES ('CREATED', NULL, NULL, 'ds-014', v_pid, 'Standard ₹75 / Customized ₹90 (photo optional)');
END $$;

-- 3. Update homepage hero slide for Divine Stories
UPDATE public.site_content
SET
  eyebrow = '14 Personalised Moral Tales · From ₹75',
  subtitle = 'Gentle tales of Krishna, Ganesha, Hanuman, Murugan, Ayyappa & more — Standard ₹75 or Customized ₹90.',
  gallery = '[{"alt": "Ganesha personalised divine story book", "url": "https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/cover.webp", "thumbnail_url": "https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-002/cover_thumb.webp", "path": "divine-stories/ds-002/cover.webp"}, {"alt": "Krishna personalised divine story book", "url": "https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/cover.webp", "thumbnail_url": "https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-001/cover_thumb.webp", "path": "divine-stories/ds-001/cover.webp"}, {"alt": "Hanuman personalised divine story book", "url": "https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/cover.webp", "thumbnail_url": "https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-003/cover_thumb.webp", "path": "divine-stories/ds-003/cover.webp"}]'::jsonb,
  updated_at = now()
WHERE content_key = 'hero_slide_divine';

-- 4. Report actions taken (inspect output in Supabase SQL Editor)
SELECT * FROM _divine_rebuild_log ORDER BY action, coalesce(new_slug, old_slug);

-- 5. Check whether any old ds-001 storage objects are still referenced in order_items
SELECT unnest(ARRAY[
  'divine-stories/ds-001/my3wqt81-p913ay.webp',
  'divine-stories/ds-001/my2uq30t-r1iwgw.webp',
  'divine-stories/ds-001/my2uq16f-ee0wrb.webp',
  'divine-stories/ds-001/my2uq7k7-ii6kaa.webp'
]) AS old_storage_path,
EXISTS (SELECT 1 FROM public.order_items WHERE selected_image_url ILIKE '%my3wqt81%' OR selected_image_url ILIKE '%my2uq%') AS any_order_references;

COMMIT;
