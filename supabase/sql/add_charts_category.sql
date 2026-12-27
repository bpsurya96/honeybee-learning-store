-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Add 'charts' Category & 18 Reusable Charts
-- Generated: 2026-12-27 (Additive & idempotent — does NOT touch other categories!)
--
-- Prerequisite: Run scripts/upload-charts.py first so all 36 WebP files
-- exist in the 'product-images' Supabase Storage bucket.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Ensure 'charts' category exists
INSERT INTO public.product_categories (slug, label, kind, description, icon, sort_order, is_active)
VALUES (
  'charts',
  'Reusable Charts',
  'unified',
  'Double-sided laminated wipe-clean learning charts with 1 free whiteboard marker.',
  '📋',
  50,
  true
)
ON CONFLICT (slug) DO UPDATE SET
  label = EXCLUDED.label,
  kind = EXCLUDED.kind,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- ── chart-english-ocean-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-ocean-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-ocean-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-ocean-alphabet', 'charts', 'Ocean Alphabet Tracing Chart', 'Ocean-themed double-sided laminated A–Z & a–z tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Ocean Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Uppercase A–Z & Lowercase a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '🌊',
    true, true, false, 10,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-ocean-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-ocean-alphabet/main_thumb.webp', 'charts/chart-english-ocean-alphabet/main.webp',
    '{"subject": "English", "topic": "Uppercase A–Z & Lowercase a–z", "series_color": "#0284c7", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Uppercase A–Z & Lowercase a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-ocean-alphabet/main.webp', 'charts/chart-english-ocean-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-ocean-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-ocean-alphabet/main_thumb.webp', 'Ocean Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 956, 106348,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-english-jungle-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-jungle-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-jungle-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-jungle-alphabet', 'charts', 'Jungle Alphabet Tracing Chart', 'Jungle adventure double-sided laminated A–Z & a–z tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Jungle Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Uppercase A–Z & Lowercase a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '🌴',
    false, true, false, 20,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-jungle-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-jungle-alphabet/main_thumb.webp', 'charts/chart-english-jungle-alphabet/main.webp',
    '{"subject": "English", "topic": "Uppercase A–Z & Lowercase a–z", "series_color": "#15803d", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Uppercase A–Z & Lowercase a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-jungle-alphabet/main.webp', 'charts/chart-english-jungle-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-jungle-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-jungle-alphabet/main_thumb.webp', 'Jungle Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 936, 193490,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-english-safari-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-safari-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-safari-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-safari-alphabet', 'charts', 'Safari Animals Alphabet Tracing Chart', 'Cute safari animals double-sided laminated A–Z & a–z tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Safari Animals Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Uppercase A–Z & Lowercase a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '🦁',
    false, true, false, 30,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-safari-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-safari-alphabet/main_thumb.webp', 'charts/chart-english-safari-alphabet/main.webp',
    '{"subject": "English", "topic": "Uppercase A–Z & Lowercase a–z", "series_color": "#d97706", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Uppercase A–Z & Lowercase a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-safari-alphabet/main.webp', 'charts/chart-english-safari-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-safari-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-safari-alphabet/main_thumb.webp', 'Safari Animals Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 950, 120816,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-english-spider-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-spider-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-spider-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-spider-alphabet', 'charts', 'Spider-Hero Alphabet Tracing Chart', 'Action-packed spider-hero double-sided laminated A–Z & a–z tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Spider-Hero Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Uppercase A–Z & Lowercase a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '🕸️',
    false, true, false, 40,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-spider-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-spider-alphabet/main_thumb.webp', 'charts/chart-english-spider-alphabet/main.webp',
    '{"subject": "English", "topic": "Uppercase A–Z & Lowercase a–z", "series_color": "#dc2626", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Uppercase A–Z & Lowercase a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-spider-alphabet/main.webp', 'charts/chart-english-spider-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-spider-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-spider-alphabet/main_thumb.webp', 'Spider-Hero Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 952, 115488,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-english-cursive-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-cursive-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-cursive-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-cursive-alphabet', 'charts', 'Cursive Alphabet Tracing Chart', 'Safari animals double-sided laminated cursive uppercase & lowercase tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Cursive Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Cursive A–Z & a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '✍️',
    true, true, false, 50,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-cursive-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-cursive-alphabet/main_thumb.webp', 'charts/chart-english-cursive-alphabet/main.webp',
    '{"subject": "English", "topic": "Cursive A–Z & a–z", "series_color": "#7c3aed", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Cursive A–Z & a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-cursive-alphabet/main.webp', 'charts/chart-english-cursive-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-cursive-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-cursive-alphabet/main_thumb.webp', 'Cursive Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 964, 144760,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-english-space-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-space-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-space-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-space-alphabet', 'charts', 'Space Alphabet Tracing Chart', 'Outer space double-sided laminated A–Z & a–z tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Space Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Uppercase A–Z & Lowercase a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '🚀',
    false, true, false, 60,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-space-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-space-alphabet/main_thumb.webp', 'charts/chart-english-space-alphabet/main.webp',
    '{"subject": "English", "topic": "Uppercase A–Z & Lowercase a–z", "series_color": "#1e3a8a", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Uppercase A–Z & Lowercase a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-space-alphabet/main.webp', 'charts/chart-english-space-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-space-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-space-alphabet/main_thumb.webp', 'Space Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 924, 114358,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-english-bear-alphabet ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-english-bear-alphabet') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-english-bear-alphabet';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-english-bear-alphabet', 'charts', 'Cute Bear Alphabet Tracing Chart', 'Pastel cute bear double-sided laminated A–Z & a–z tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Cute Bear Alphabet Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated English learning chart (Uppercase A–Z & Lowercase a–z) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'English', '🧸',
    false, true, false, 70,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-bear-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-bear-alphabet/main_thumb.webp', 'charts/chart-english-bear-alphabet/main.webp',
    '{"subject": "English", "topic": "Uppercase A–Z & Lowercase a–z", "series_color": "#be185d", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["English — Uppercase A–Z & Lowercase a–z", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-english-bear-alphabet/main.webp', 'charts/chart-english-bear-alphabet/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-bear-alphabet/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-english-bear-alphabet/main_thumb.webp', 'Cute Bear Alphabet Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 950, 105228,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-math-space-numbers ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-math-space-numbers') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-math-space-numbers';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-math-space-numbers', 'charts', 'Space Numbers 1–50 Tracing Chart', 'Outer space double-sided laminated numbers 1–50 tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Space Numbers 1–50 Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Math learning chart (Numbers 1–25 & 26–50) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Math', '🚀',
    true, true, false, 80,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-space-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-space-numbers/main_thumb.webp', 'charts/chart-math-space-numbers/main.webp',
    '{"subject": "Math", "topic": "Numbers 1–25 & 26–50", "series_color": "#1e3a8a", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Math — Numbers 1–25 & 26–50", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-math-space-numbers/main.webp', 'charts/chart-math-space-numbers/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-space-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-space-numbers/main_thumb.webp', 'Space Numbers 1–50 Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 962, 124906,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-math-safari-numbers ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-math-safari-numbers') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-math-safari-numbers';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-math-safari-numbers', 'charts', 'Safari Animals Numbers 1–50 Tracing Chart', 'Cute safari animals double-sided laminated numbers 1–50 tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Safari Animals Numbers 1–50 Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Math learning chart (Numbers 1–25 & 26–50) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Math', '🦁',
    false, true, false, 90,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-safari-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-safari-numbers/main_thumb.webp', 'charts/chart-math-safari-numbers/main.webp',
    '{"subject": "Math", "topic": "Numbers 1–25 & 26–50", "series_color": "#d97706", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Math — Numbers 1–25 & 26–50", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-math-safari-numbers/main.webp', 'charts/chart-math-safari-numbers/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-safari-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-safari-numbers/main_thumb.webp', 'Safari Animals Numbers 1–50 Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 992, 132952,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-math-spider-numbers ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-math-spider-numbers') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-math-spider-numbers';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-math-spider-numbers', 'charts', 'Spider-Hero Numbers 1–50 Tracing Chart', 'Spider-hero double-sided laminated numbers 1–50 tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Spider-Hero Numbers 1–50 Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Math learning chart (Numbers 1–25 & 26–50) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Math', '🕸️',
    false, true, false, 100,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-spider-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-spider-numbers/main_thumb.webp', 'charts/chart-math-spider-numbers/main.webp',
    '{"subject": "Math", "topic": "Numbers 1–25 & 26–50", "series_color": "#dc2626", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Math — Numbers 1–25 & 26–50", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-math-spider-numbers/main.webp', 'charts/chart-math-spider-numbers/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-spider-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-spider-numbers/main_thumb.webp', 'Spider-Hero Numbers 1–50 Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 962, 146704,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-math-jungle-numbers ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-math-jungle-numbers') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-math-jungle-numbers';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-math-jungle-numbers', 'charts', 'Jungle Numbers 1–50 Tracing Chart', 'Jungle adventure double-sided laminated numbers 1–50 tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Jungle Numbers 1–50 Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Math learning chart (Numbers 1–25 & 26–50) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Math', '🌴',
    false, true, false, 110,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-jungle-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-jungle-numbers/main_thumb.webp', 'charts/chart-math-jungle-numbers/main.webp',
    '{"subject": "Math", "topic": "Numbers 1–25 & 26–50", "series_color": "#15803d", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Math — Numbers 1–25 & 26–50", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-math-jungle-numbers/main.webp', 'charts/chart-math-jungle-numbers/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-jungle-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-jungle-numbers/main_thumb.webp', 'Jungle Numbers 1–50 Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 988, 210160,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-math-divine-numbers ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-math-divine-numbers') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-math-divine-numbers';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-math-divine-numbers', 'charts', 'Krishna & Murugan Numbers 1–50 Tracing Chart', 'Little Krishna & Murugan themed double-sided laminated numbers 1–50 tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Krishna & Murugan Numbers 1–50 Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Math learning chart (Numbers 1–25 & 26–50) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Math', '🪈',
    true, true, false, 120,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-divine-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-divine-numbers/main_thumb.webp', 'charts/chart-math-divine-numbers/main.webp',
    '{"subject": "Math", "topic": "Numbers 1–25 & 26–50", "series_color": "#b45309", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Math — Numbers 1–25 & 26–50", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-math-divine-numbers/main.webp', 'charts/chart-math-divine-numbers/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-divine-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-divine-numbers/main_thumb.webp', 'Krishna & Murugan Numbers 1–50 Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 948, 126902,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-math-strawberry-numbers ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-math-strawberry-numbers') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-math-strawberry-numbers';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-math-strawberry-numbers', 'charts', 'Strawberry Hearts Numbers 1–50 Tracing Chart', 'Cute strawberry hearts double-sided laminated numbers 1–50 tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Strawberry Hearts Numbers 1–50 Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Math learning chart (Numbers 1–25 & 26–50) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Math', '🍓',
    false, true, false, 130,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-strawberry-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-strawberry-numbers/main_thumb.webp', 'charts/chart-math-strawberry-numbers/main.webp',
    '{"subject": "Math", "topic": "Numbers 1–25 & 26–50", "series_color": "#be185d", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Math — Numbers 1–25 & 26–50", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-math-strawberry-numbers/main.webp', 'charts/chart-math-strawberry-numbers/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-strawberry-numbers/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-math-strawberry-numbers/main_thumb.webp', 'Strawberry Hearts Numbers 1–50 Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 968, 114432,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-tamil-spider-letters ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-tamil-spider-letters') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-tamil-spider-letters';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-tamil-spider-letters', 'charts', 'Spider-Hero Tamil Uyir & Mei Tracing Chart', 'Spider-hero double-sided laminated Tamil Uyir, Ayudha & Mei tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Spider-Hero Tamil Uyir & Mei Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Tamil learning chart (உயிர், ஆயுதம் & மெய் எழுத்துக்கள்) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Tamil', '🕸️',
    true, true, false, 140,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-spider-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-spider-letters/main_thumb.webp', 'charts/chart-tamil-spider-letters/main.webp',
    '{"subject": "Tamil", "topic": "உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "series_color": "#dc2626", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Tamil — உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-tamil-spider-letters/main.webp', 'charts/chart-tamil-spider-letters/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-spider-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-spider-letters/main_thumb.webp', 'Spider-Hero Tamil Uyir & Mei Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 952, 150794,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-tamil-ocean-letters ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-tamil-ocean-letters') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-tamil-ocean-letters';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-tamil-ocean-letters', 'charts', 'Ocean Tamil Uyir & Mei Tracing Chart', 'Ocean-themed double-sided laminated Tamil Uyir, Ayudha & Mei tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Ocean Tamil Uyir & Mei Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Tamil learning chart (உயிர், ஆயுதம் & மெய் எழுத்துக்கள்) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Tamil', '🌊',
    false, true, false, 150,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-ocean-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-ocean-letters/main_thumb.webp', 'charts/chart-tamil-ocean-letters/main.webp',
    '{"subject": "Tamil", "topic": "உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "series_color": "#0284c7", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Tamil — உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-tamil-ocean-letters/main.webp', 'charts/chart-tamil-ocean-letters/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-ocean-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-ocean-letters/main_thumb.webp', 'Ocean Tamil Uyir & Mei Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 938, 128684,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-tamil-jungle-letters ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-tamil-jungle-letters') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-tamil-jungle-letters';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-tamil-jungle-letters', 'charts', 'Jungle Tamil Uyir & Mei Tracing Chart', 'Jungle adventure double-sided laminated Tamil Uyir, Ayudha & Mei tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Jungle Tamil Uyir & Mei Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Tamil learning chart (உயிர், ஆயுதம் & மெய் எழுத்துக்கள்) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Tamil', '🌴',
    false, true, false, 160,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-jungle-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-jungle-letters/main_thumb.webp', 'charts/chart-tamil-jungle-letters/main.webp',
    '{"subject": "Tamil", "topic": "உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "series_color": "#15803d", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Tamil — உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-tamil-jungle-letters/main.webp', 'charts/chart-tamil-jungle-letters/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-jungle-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-jungle-letters/main_thumb.webp', 'Jungle Tamil Uyir & Mei Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 970, 215042,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-tamil-divine-letters ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-tamil-divine-letters') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-tamil-divine-letters';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-tamil-divine-letters', 'charts', 'Krishna & Murugan Tamil Uyir & Mei Chart', 'Little Krishna & Murugan themed double-sided laminated Tamil Uyir, Ayudha & Mei tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Krishna & Murugan Tamil Uyir & Mei Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Tamil learning chart (உயிர், ஆயுதம் & மெய் எழுத்துக்கள்) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Tamil', '🪔',
    true, true, false, 170,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-divine-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-divine-letters/main_thumb.webp', 'charts/chart-tamil-divine-letters/main.webp',
    '{"subject": "Tamil", "topic": "உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "series_color": "#b45309", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Tamil — உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-tamil-divine-letters/main.webp', 'charts/chart-tamil-divine-letters/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-divine-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-divine-letters/main_thumb.webp', 'Krishna & Murugan Tamil Uyir & Mei Chart — double-sided laminated wipe-clean chart',
    1400, 950, 139196,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

-- ── chart-tamil-safari-letters ──
DO $$
DECLARE v_pid UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE slug = 'chart-tamil-safari-letters') THEN
    RAISE NOTICE 'Skipping existing product: %', 'chart-tamil-safari-letters';
    RETURN;
  END IF;

  INSERT INTO public.products (
    slug, category_slug, name, short_description, description,
    base_price, discount_price, badge, fallback_emoji,
    is_featured, is_active, is_archived, sort_order,
    min_order_qty, is_customizable,
    default_image_url, default_thumbnail_url, default_image_path, attributes
  ) VALUES (
    'chart-tamil-safari-letters', 'charts', 'Safari Animals Tamil Uyir & Mei Tracing Chart', 'Cute safari animals double-sided laminated Tamil Uyir, Ayudha & Mei tracing chart with 1 free whiteboard marker.', 'Make daily practice fun, mess-free, and eco-friendly with the Safari Animals Tamil Uyir & Mei Tracing Chart by HoneyBee Learning!

Thoughtfully designed for young learners, this double-sided laminated Tamil learning chart (உயிர், ஆயுதம் & மெய் எழுத்துக்கள்) features clear, colorful layouts and guided writing lines so kids can trace, write, wipe clean with a soft cloth or tissue, and practice endlessly without wasting paper.

• Write, Wipe & Reuse Endlessly: High-gloss wipe-clean lamination erases effortlessly with zero ghosting or stains.
• 1 Whiteboard Marker FREE: Ready to use straight out of the pack!
• Double-Sided & Durable: Heavyweight sheet with kid-safe rounded corners — ideal for wall, desk, fridge, or travel.
• Bulk Return Gift & School Orders (MOQ: 15 Charts): Mix & match across English, Math & Tamil charts, or request customised charts with your child''s name, school logo, or event branding via our Enquiry page.',
    60.00, NULL, 'Tamil', '🦁',
    false, true, false, 180,
    1, false,
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-safari-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-safari-letters/main_thumb.webp', 'charts/chart-tamil-safari-letters/main.webp',
    '{"subject": "Tamil", "topic": "உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "series_color": "#d97706", "age_group": "Ages 2–8", "material": "Double-sided glossy laminated sheet", "finish": "Wipe-clean lamination with rounded corners", "care_instructions": "Use dry-erase / whiteboard markers only; wipe clean with a dry cloth, duster, or tissue.", "bulk_moq": 15, "includes_free_marker": true, "highlights": ["Tamil — உயிர், ஆயுதம் & மெய் எழுத்துக்கள்", "Double-sided glossy wipe-clean lamination with kid-safe rounded corners", "Includes 1 FREE whiteboard marker — ready to trace & wipe right away", "Lightweight & durable — use on wall, study desk, fridge, or while travelling", "Bulk birthday return gifts & school orders available (MOQ: 15) — use our Enquiry page"]}'::jsonb
  ) RETURNING id INTO v_pid;

  INSERT INTO public.product_images (
    product_id, image_role, storage_bucket, storage_path, thumbnail_path,
    public_url, thumbnail_url, alt_text, width, height, file_size_bytes,
    mime_type, sort_order, is_primary
  ) VALUES (
    v_pid, 'default', 'product-images', 'charts/chart-tamil-safari-letters/main.webp', 'charts/chart-tamil-safari-letters/main_thumb.webp',
    'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-safari-letters/main.webp', 'https://ahoxenaspjpnddpnctss.supabase.co/storage/v1/object/public/product-images/charts/chart-tamil-safari-letters/main_thumb.webp', 'Safari Animals Tamil Uyir & Mei Tracing Chart — double-sided laminated wipe-clean chart',
    1400, 990, 147316,
    'image/webp', 0, true
  );

  INSERT INTO public.product_included_items (
    product_id, name, description, quantity, image_url, thumbnail_url, image_path, sort_order
  ) VALUES
    (v_pid, 'Reusable Double-Sided Laminated Chart', 'High-gloss wipe-clean sheet with kid-safe rounded corners', 1, NULL, NULL, NULL, 10),
    (v_pid, 'Whiteboard Marker (FREE)', 'Dry-erase marker included free — ready to use straight out of the pack', 1, NULL, NULL, NULL, 20);
END $$;

COMMIT;

-- Verification query
SELECT slug, name, base_price, is_featured, is_active, attributes->>'subject' AS subject, attributes->>'topic' AS topic
FROM public.products
WHERE category_slug = 'charts'
ORDER BY sort_order;
