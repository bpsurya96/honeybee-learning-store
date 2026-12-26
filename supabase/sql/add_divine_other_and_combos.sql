-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Add 2027 Murugan Devotional Specials & Combos
-- Generated: 2026-12-26 (Additive & idempotent — does NOT touch ds-001..ds-014!)
--
-- Prerequisite: Run scripts/upload-divine-other.py first so all 18 WebP files
-- exist in the 'product-images' Supabase Storage bucket.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── murugan-calendar-2027 ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'murugan-calendar-2027') THEN
    RAISE NOTICE 'Skipping existing product: %', 'murugan-calendar-2027';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'murugan-calendar-2027', 'divine_stories', 'Divine Lord Murugan 2027 Wall Calendar', '13-page full glossy devotional wall calendar featuring 2027 auspicious Murugan festival dates and a scannable ''Om Saravana Bhava'' chanting QR code.', 'Welcome peace, devotion, and daily inspiration into your home or workspace with the Divine Lord Murugan 2027 Wall Calendar by HoneyBee Learning!

Printed across 13 full-color glossy pages (Cover + January–December 2027) with sturdy 8mm white spiral ring binding for easy wall hanging. Simply scan the printed QR code with any smartphone camera to listen to soothing ''Om Saravana Bhava'' mantra chanting anytime.

Bulk festive, temple & event return gift orders available (MOQ: 15 calendars) with optional family/event name or branding customisation.',
    189.00, NULL, '2027 Calendar', '🗓️',
    true, true, false, 210,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover_thumb.webp', 'divine-stories/murugan-calendar-2027/cover.webp', '{"sub_type": "devotional_special", "series_name": "Murugan Devotional", "deity_emoji": "🗓️", "series_color": "#b45309", "learning_value": "13 Glossy Pages · QR Audio Chant · 2027 Dates", "lesson_emoji": "🎵", "age_group": "All Ages · Home & Pooja Room", "bulk_moq": 15, "highlights": ["13 full-color glossy finish pages (Cover + Jan–Dec 2027)", "Sturdy 8mm white spiral ring binding for wall hanging", "Built-in scannable QR code for ''Om Saravana Bhava'' chanting audio", "Important monthly Sashti, Karthigai & Murugan festival dates", "Bulk & customised festive gifting available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/murugan-calendar-2027/cover.webp', 'divine-stories/murugan-calendar-2027/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover_thumb.webp', '2027 Murugan Devotional Wall Calendar cover', 1074, 1400, 262202, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/murugan-calendar-2027/page-01.webp', 'divine-stories/murugan-calendar-2027/page-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/page-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/page-01_thumb.webp', '2027 Murugan Wall Calendar December 2027 preview', 1082, 1400, 222906, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/murugan-calendar-2027/page-02.webp', 'divine-stories/murugan-calendar-2027/page-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/page-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/page-02_thumb.webp', '2027 Murugan Wall Calendar September 2027 preview', 1072, 1400, 239298, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/murugan-calendar-2027/page-03.webp', 'divine-stories/murugan-calendar-2027/page-03_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/page-03.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/page-03_thumb.webp', '2027 Murugan Wall Calendar January 2027 preview', 1038, 1400, 225064, 'image/webp', 30, false);

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Front Cover + 12 Monthly Pages (Jan–Dec 2027)', 'High-quality glossy finish, 13 pages total', 1, NULL, NULL, NULL, 10),
    (v_pid, '8mm White Spiral Ring Binding', 'Top-edge spiral with hanging support', 1, NULL, NULL, NULL, 20),
    (v_pid, 'Scannable ''Om Saravana Bhava'' Audio QR Code', 'Scan anytime to listen & chant along', 1, NULL, NULL, NULL, 30);
END $$;

-- ── om-saravana-bhava-48-days ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'om-saravana-bhava-48-days') THEN
    RAISE NOTICE 'Skipping existing product: %', 'om-saravana-bhava-48-days';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'om-saravana-bhava-48-days', 'divine_stories', '48 Days Om Saravana Bhava Chanting & Writing Practice Book', '56-page bilingual (Tamil & English) Lord Murugan Likhita Japa mandala journal with 48-day tracker, 2027 vratam dates & 108x QR audio chant.', 'Deepen your daily devotion and focus through the sacred practice of Likhita Japa (meditative mantra writing) with the 48 Days Om Saravana Bhava Chanting & Writing Practice Book by HoneyBee Learning!

Designed in a bilingual Tamil & English format across 56 thoughtfully structured pages on 100 GSM smooth bleed-resistant paper — guiding you through a complete 48-day Mandala of writing ''Om Saravana Bhava / ஓம் சரவணபவ'' with Sankalpam pledge, syllable meanings, progress tracker, 2027 Murugan festival dates, and a scannable 108x chanting audio QR code.

Bulk temple, vratam, wedding & festive return gift orders available (MOQ: 15 books).',
    199.00, NULL, '48-Day Journal', '🪔',
    true, true, false, 220,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover_thumb.webp', 'divine-stories/om-saravana-bhava-48-days/cover.webp', '{"sub_type": "devotional_special", "series_name": "Murugan Devotional", "deity_emoji": "🪔", "series_color": "#9a3412", "learning_value": "56 Pages · Bilingual Tamil & English · 108x QR Audio", "lesson_emoji": "🕉️", "age_group": "Adults, Elders & Young Devotees", "bulk_moq": 15, "highlights": ["56 pages on 100 GSM smooth, bleed-resistant writing paper", "Bilingual Tamil & English: Sankalpam, mantra meaning & 48-day tracker", "48 daily Likhita Japa writing pages with subtle sacred Vel watermark", "2027 Lord Murugan Vratam & festival dates reference (Jan–Dec 2027)", "Built-in scannable QR code for ''Om Saravana Bhava'' 108x audio chanting", "Bulk & customised temple/event gifting (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/om-saravana-bhava-48-days/cover.webp', 'divine-stories/om-saravana-bhava-48-days/cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover_thumb.webp', '48 Days Om Saravana Bhava Practice Book cover', 726, 910, 138832, 'image/webp', 0, true),
    (v_pid, 'gallery', 'product-images', 'divine-stories/om-saravana-bhava-48-days/spread-01.webp', 'divine-stories/om-saravana-bhava-48-days/spread-01_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/spread-01.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/spread-01_thumb.webp', '48-Day Mandala Progress Tracker & daily writing page', 956, 936, 100150, 'image/webp', 10, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/om-saravana-bhava-48-days/spread-02.webp', 'divine-stories/om-saravana-bhava-48-days/spread-02_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/spread-02.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/spread-02_thumb.webp', '2027 Murugan Festivals & 108x QR chanting audio page', 960, 958, 131478, 'image/webp', 20, false),
    (v_pid, 'gallery', 'product-images', 'divine-stories/om-saravana-bhava-48-days/back-cover.webp', 'divine-stories/om-saravana-bhava-48-days/back-cover_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/back-cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/back-cover_thumb.webp', '48 Days Om Saravana Bhava back cover', 710, 932, 116002, 'image/webp', 30, false);

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Devotee Sankalpam Pledge & Mantra Meaning', 'Bilingual Tamil & English intro pages', 1, NULL, NULL, NULL, 10),
    (v_pid, '48-Day Mandala Progress Tracker & 48 Writing Pages', 'One full lined writing page per day (100 GSM)', 1, NULL, NULL, NULL, 20),
    (v_pid, '2027 Vratam Dates & 108x Audio QR Code', 'Personal prayer notes + scan-to-listen chant', 1, NULL, NULL, NULL, 30);
END $$;

-- ── murugan-combo-parents ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'murugan-combo-parents') THEN
    RAISE NOTICE 'Skipping existing product: %', 'murugan-combo-parents';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'murugan-combo-parents', 'divine_stories', '2027 Murugan Combo 1 — Parents'' Set (2-in-1)', '48 Days Om Saravana Bhava QR Writing Book + 2027 Murugan Devotional Wall Calendar. Free TN Shipping included!', 'Bring Lord Murugan''s blessings into your home with our curated Parents'' Set (2-in-1 Devotional Combo):

• For Amma: 48 Days Om Saravana Bhava Chanting & Writing Practice Book (56 pages, bilingual Tamil & English, 108x QR audio)
• For Appa: 2027 Murugan Devotional Wall Calendar (13 full-color glossy pages, spiral bound, QR chanting audio)

Special Combo Offer: ₹458 (MRP ₹565) with Free Tamil Nadu Shipping included!',
    565.00, 458.00, 'Free TN Shipping', '🎁',
    true, true, false, 310,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster_thumb.webp', 'divine-stories/murugan-combo/poster.webp', '{"sub_type": "devotional_combo", "series_name": "Murugan Combos", "deity_emoji": "🎁", "series_color": "#7c2d12", "learning_value": "2-in-1 Set · Free TN Shipping · Save ₹107 off MRP", "lesson_emoji": "🚚", "age_group": "Parents & Family", "highlights": ["Includes 48 Days Om Saravana Bhava QR Writing Book (For Amma)", "Includes 2027 Murugan Devotional Wall Calendar (For Appa)", "Special offer: ₹458 (MRP ₹565) · Free Tamil Nadu shipping included"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/murugan-combo/poster.webp', 'divine-stories/murugan-combo/poster_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster_thumb.webp', '2027 Murugan Devotional Combos poster', 1080, 1350, 216612, 'image/webp', 0, true);

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, '48 Days Om Saravana Bhava QR Writing Book', '56 pages · Bilingual Tamil & English · For Amma', 1, 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover_thumb.webp', 'divine-stories/om-saravana-bhava-48-days/cover.webp', 10),
    (v_pid, '2027 Murugan Devotional Wall Calendar', '13 glossy pages · Spiral bound · For Appa', 1, 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover_thumb.webp', 'divine-stories/murugan-calendar-2027/cover.webp', 20);
END $$;

-- ── murugan-combo-family ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'murugan-combo-family') THEN
    RAISE NOTICE 'Skipping existing product: %', 'murugan-combo-family';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'murugan-combo-family', 'divine_stories', '2027 Murugan Combo 2 — Complete Family Set (3-in-1)', 'Best Value! 48 Days Om Saravana Bhava Book + 2027 Murugan Wall Calendar + Murugan''s Gentle Blessing Bedtime Storybook. Free TN Shipping!', 'Our Best Value Complete Family Devotional Set (3-in-1) uniting Amma, Appa, and Kids:

• For Amma: 48 Days Om Saravana Bhava Chanting & Writing Practice Book
• For Appa: 2027 Murugan Devotional Wall Calendar
• For Kids: Murugan''s Gentle Blessing Bedtime Storybook (Divine Stories series)

Special Combo Offer: ₹525 (MRP ₹650) with Free Tamil Nadu Shipping included!',
    650.00, 525.00, 'Best Value · 3-in-1', '✨',
    true, true, false, 320,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster_thumb.webp', 'divine-stories/murugan-combo/poster.webp', '{"sub_type": "devotional_combo", "series_name": "Murugan Combos", "deity_emoji": "✨", "series_color": "#b45309", "learning_value": "3-in-1 Best Value · Free TN Shipping · Save ₹125 off MRP", "lesson_emoji": "🚚", "age_group": "Complete Family (Adults + Kids)", "highlights": ["Includes 48 Days Om Saravana Bhava QR Writing Book (For Amma)", "Includes 2027 Murugan Devotional Wall Calendar (For Appa)", "Includes Murugan''s Gentle Blessing Bedtime Storybook (For Kids)", "Special offer: ₹525 (MRP ₹650) · Free Tamil Nadu shipping included"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES
    (v_pid, 'default', 'product-images', 'divine-stories/murugan-combo/poster.webp', 'divine-stories/murugan-combo/poster_thumb.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-combo/poster_thumb.webp', '2027 Murugan Devotional Combos poster', 1080, 1350, 216612, 'image/webp', 0, true);

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, '48 Days Om Saravana Bhava QR Writing Book', '56 pages · Bilingual Tamil & English · For Amma', 1, 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/om-saravana-bhava-48-days/cover_thumb.webp', 'divine-stories/om-saravana-bhava-48-days/cover.webp', 10),
    (v_pid, '2027 Murugan Devotional Wall Calendar', '13 glossy pages · Spiral bound · For Appa', 1, 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/murugan-calendar-2027/cover_thumb.webp', 'divine-stories/murugan-calendar-2027/cover.webp', 20),
    (v_pid, 'Murugan''s Gentle Blessing Bedtime Storybook', 'Divine Bedtime Stories · For Kids', 1, 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/cover.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/divine-stories/ds-008/cover_thumb.webp', 'divine-stories/ds-008/cover.webp', 30);
END $$;

SELECT slug, id, name, base_price, discount_price, attributes->>'sub_type' AS sub_type
FROM public.products
WHERE category_slug = 'divine_stories'
ORDER BY sort_order, slug;

COMMIT;
