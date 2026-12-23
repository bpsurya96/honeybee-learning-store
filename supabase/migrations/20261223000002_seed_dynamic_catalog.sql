-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Initial Dynamic Catalog Seed
-- Migration: 20261223000002_seed_dynamic_catalog.sql
--
-- Seeds starter records for all 4 categories & homepage content.
-- Initial image URLs point to existing repository assets temporarily; run
-- scripts/upload-existing-images-to-supabase.mjs to migrate every image to
-- Supabase Storage ('product-images' bucket) as optimised WebP + thumbnails.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. SITE CONTENT (Homepage Hero Carousel Slides & Section Headers)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.site_content (
  content_key, content_type, eyebrow, title, subtitle, badge_text,
  cta_label, cta_url, secondary_cta_label, secondary_cta_url,
  gallery, metadata, sort_order, is_active
)
VALUES
  (
    'hero_slide_themes', 'hero_slide',
    '20+ Themes · Ages 2–12',
    'Personalised Activity Books Made for Your Child',
    'Choose Paper or Reusable Wipe & Clean, Standard or Customized with your child''s name and photo.',
    '✨ Name + Photo Customized',
    'Explore Themes →', '/products.html?category=theme_books',
    'Jump Below', '#themes',
    '[
      {"url":"images/themes-ai/unicorn.jpg","path":"","alt":"Unicorn Magic themed activity book cover"},
      {"url":"images/themes-ai/dino.jpg","path":"","alt":"Dino Theme personalised activity book cover"},
      {"url":"images/themes-ai/thomas.jpg","path":"","alt":"Train themed reusable activity book cover"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-honey","decor":["⭐","✏️","🧩"],"tabLabel":"Themes"}'::jsonb,
    10, true
  ),
  (
    'hero_slide_divine', 'hero_slide',
    '13 Personalised Moral Tales · ₹86 Each',
    'Bedtime Stories Where Gods Speak Your Child''s Name',
    'Gentle tales of Krishna, Ganesha, Hanuman, Murugan & more that inspire courage, kindness, and peaceful sleep.',
    '🌙 Values & Bedtime Joy',
    'Browse Divine Stories →', '/divine-stories.html',
    'Jump Below', '#divine-stories',
    '[
      {"url":"images/divine_kits/Ganesha/IMG20260729084019~2.jpg","path":"","alt":"Ganesha personalised divine story book"},
      {"url":"images/divine_kits/Krishna/IMG20260729084104~2.jpg","path":"","alt":"Krishna personalised divine story book"},
      {"url":"images/divine_kits/Hanuman/IMG20260729084423~2.jpg","path":"","alt":"Hanuman personalised divine story book"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-divine","decor":["🪔","✨","🦚"],"tabLabel":"Divine Stories"}'::jsonb,
    20, true
  ),
  (
    'hero_slide_ocean', 'hero_slide',
    'Screen-Free Combos · Ages 3–12',
    'Dive Into Ocean Learning Combo Kits',
    'Laminated reusable activity books packed with tracing, mazes, puzzles & colouring — plus free stationery goodies.',
    '🎁 Freebies Included',
    'Explore Ocean Kits →', '/ocean-kits.html',
    'Jump Below', '#ocean-kits',
    '[
      {"url":"images/ocean-kits/starter-kit.jpg","path":"","alt":"Ocean Starter Learning Kit"},
      {"url":"images/ocean-kits/hero-banner.png","path":"","alt":"HoneyBee Ocean Learning Combo Kits"},
      {"url":"images/ocean-kits/genius-kit.jpg","path":"","alt":"Ocean Genius Learning Kit"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-ocean","decor":["🫧","🐚","🐠"],"tabLabel":"Ocean Kits"}'::jsonb,
    30, true
  ),
  (
    'hero_slide_gifts', 'hero_slide',
    '12 Party Packs · From ₹39 (MOQ 10)',
    'Birthday Return Gifts Kids Actually Love & Use',
    'Educational, screen-free activity & stationery gift combos with custom birthday name cards — shipped pan-India.',
    '🎉 Custom Name Card',
    'Explore Return Gifts →', '/return-gifts.html',
    'Jump Below', '#return-gifts',
    '[
      {"url":"images/hero/slide2.png","path":"","alt":"HoneyBee learning gift pack preview"},
      {"url":"images/hero/slide1.png","path":"","alt":"Kids enjoying HoneyBee Learning return gifts"},
      {"url":"images/hero/slide3.png","path":"","alt":"Colourful activity sheets inside return gift packs"}
    ]'::jsonb,
    '{"themeClass":"hc-slide-gifts","decor":["🎈","🎁","✨"],"tabLabel":"Return Gifts"}'::jsonb,
    40, true
  ),
  (
    'promo_banner', 'promo_banner',
    NULL, '', 'Use code WELCOME10 for 10% off orders above ₹300', NULL,
    'Shop Now', '/products.html', NULL, NULL,
    '[]'::jsonb, '{}'::jsonb, 5, false
  ),
  (
    'home_section_theme_books', 'section_header',
    NULL, 'Theme Based Books', 'Paper or Reusable · Standard or Customized (Name & Photo) · Ages 2–12', NULL,
    'View All Themes →', '/products.html?category=theme_books', NULL, NULL,
    '[]'::jsonb, '{"limit":6}'::jsonb, 10, true
  ),
  (
    'home_section_divine_stories', 'section_header',
    NULL, 'Divine Stories', 'Personalised moral bedtime tales · ₹86 each', NULL,
    'View All →', '/divine-stories.html', NULL, NULL,
    '[]'::jsonb, '{"limit":4}'::jsonb, 20, true
  ),
  (
    'home_section_ocean_kits', 'section_header',
    NULL, 'Ocean Learning Kits', 'Screen-free marine activity combos · Ages 3–12', NULL,
    'Explore Kits →', '/ocean-kits.html', NULL, NULL,
    '[]'::jsonb, '{"limit":4}'::jsonb, 30, true
  ),
  (
    'home_section_return_gifts', 'section_header',
    NULL, 'Return Gifts', 'Educational birthday return gift packs · From ₹39 (MOQ 10)', NULL,
    'View All →', '/return-gifts.html', NULL, NULL,
    '[]'::jsonb, '{"limit":4}'::jsonb, 40, true
  )
ON CONFLICT (content_key) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. THEME BASED BOOKS (20 Themes)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  default_image_url, attributes
)
VALUES
  ('dino', 'theme_books', 'Dino Theme', 'Name tracing, matching letters & word search in a fun dinosaur adventure.', 'Designed in Chennai for joyful, screen-free learning with dinosaur-themed tracing, puzzles, colouring, and skill-building activities.', 299, NULL, 'Popular', '🦕', true, true, 10, 1, true, 'images/themes-ai/dino.jpg', '{"theme_name":"Dino","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Screen-free tracing, matching, puzzles & colouring","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('krishna', 'theme_books', 'Krishna Theme', 'Tracing, colouring & early math inspired by Lord Krishna and Vrindavan.', 'Value-based screen-free learning book inspired by Lord Krishna and Vrindavan adventures.', 299, NULL, 'Popular', '🪈', true, true, 20, 1, true, 'images/themes-ai/krishna.jpg', '{"theme_name":"Krishna","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Screen-free tracing, matching & colouring","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('space', 'theme_books', 'Space Theme', 'Rockets, planets & stars for curious little astronauts and explorers.', 'Cosmic screen-free activity workbook packed with rockets, planets, tracing and puzzles.', 299, NULL, 'STEM', '🚀', true, true, 30, 1, true, 'images/themes-ai/space.jpg', '{"theme_name":"Space","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","STEM space-themed tracing & puzzles","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('ocean', 'theme_books', 'Ocean Theme', 'Underwater tracing, colouring & counting with friendly sea creatures.', 'Dive into an underwater world of tracing, counting, matching and colouring activities.', 299, NULL, 'Learning', '🐳', true, true, 40, 1, true, 'images/themes-ai/ocean.jpg', '{"theme_name":"Ocean Adventure","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Ocean-themed tracing, counting & puzzles","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('unicorn', 'theme_books', 'Unicorn Magic', 'Magical rainbows, stars & castles that make early learning sparkle.', 'Sparkling unicorn-themed activity book for creative, screen-free early learning.', 299, NULL, 'Bestseller', '🦄', true, true, 50, 1, true, 'images/themes-ai/unicorn.jpg', '{"theme_name":"Unicorn","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages","highlights":["A4 thick 250 GSM kid-friendly pages","Pencil, eraser & motivational stickers included","Creative tracing, colouring & logic games","Handcrafted in Chennai with pan-India delivery"]}'::jsonb),
  ('jungle', 'theme_books', 'Jungle Safari', 'Wild learning fun with lion, elephant, monkey & giraffe friends.', 'Jungle animal adventure filled with tracing, counting and pattern matching.', 299, NULL, 'Popular', '🦁', false, true, 60, 1, true, 'images/themes-ai/jungle.jpg', '{"theme_name":"Jungle","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('princess', 'theme_books', 'Barbie Princess', 'Crowns, castles & creative learning for confident little readers.', 'Princess-themed activity book built to encourage confident pencil grip and focus.', 299, NULL, 'Popular', '👑', false, true, 70, 1, true, 'images/themes-ai/princess.jpg', '{"theme_name":"Princess","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('butterfly', 'theme_books', 'Butterfly Garden', 'Colourful nature-inspired tracing, counting & pattern matching.', 'Nature-themed activity book bursting with butterflies, flowers and patterns.', 299, NULL, 'Learning', '🦋', false, true, 80, 1, true, 'images/themes-ai/butterfly.jpg', '{"theme_name":"Butterfly","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('murugan', 'theme_books', 'Murugan Theme', 'Value-based early learning with Vel, peacock & spiritual symbols.', 'Devotional early learning book celebrating Lord Murugan symbols and stories.', 299, NULL, 'Spiritual', '🦚', false, true, 90, 1, true, 'images/themes-ai/murugan.jpg', '{"theme_name":"Murugan","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('radha-krishna', 'theme_books', 'Little Radha Krishna', 'Devotional tracing, colouring & cultural learning activities.', 'Gentle cultural learning workbook featuring Little Radha Krishna.', 299, NULL, 'Devotional', '🦚', false, true, 100, 1, true, 'images/themes-ai/radha-krishna.jpg', '{"theme_name":"Radha Krishna","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('dora', 'theme_books', 'Dora Buji Adventure', 'Maps, paths, mazes & problem-solving puzzles for explorers.', 'Fun map mazes and explorer-themed tracing worksheets.', 299, NULL, 'Learning', '🧭', false, true, 110, 1, true, 'images/themes-ai/dora.jpg', '{"theme_name":"Dora Buji","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('christmas', 'theme_books', 'Christmas Theme', 'Festive Santa, bells & stars tracing, colouring and math book.', 'Joyful holiday-themed tracing, counting and colouring workbook.', 299, NULL, 'Festive', '🎄', false, true, 120, 1, true, 'images/themes-ai/christmas.jpg', '{"theme_name":"Christmas","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('singham', 'theme_books', 'Little Singham', 'Action-packed tracing & colouring book built for pencil control.', 'High-energy superhero tracing and early learning activities.', 299, NULL, 'New', '👮', false, true, 130, 1, true, 'images/themes-ai/singham.jpg', '{"theme_name":"Little Singham","material_type":"paper","format_label":"Activity Book","pages_info":"A4 · 50 Pages"}'::jsonb),
  ('thomas', 'theme_books', 'Thomas & Friends (Reusable)', 'Laminated waterproof wipe-and-learn book for 100+ practice sessions.', 'Reusable laminated wipe-and-clean train activity workbook with marker included.', 349, NULL, 'Reusable', '🚂', true, true, 140, 1, true, 'images/themes-ai/thomas.jpg', '{"theme_name":"Thomas & Friends","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses","highlights":["Laminated waterproof pages for 100+ uses","Whiteboard marker & motivational stickers included","Screen-free tracing, numbers & fine-motor practice","Age-appropriate layouts tailored to your child"]}'::jsonb),
  ('batman', 'theme_books', 'Batman (Reusable)', 'Superhero laminated wipe-and-learn workbook with marker included.', 'Reusable wipe-and-clean superhero writing practice book.', 349, NULL, 'Reusable', '🦇', false, true, 150, 1, true, 'images/themes-ai/batman.jpg', '{"theme_name":"Batman","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('cars', 'theme_books', 'Roads & Cars (Reusable)', 'Vehicle-themed waterproof wipe-clean tracing workbook.', 'Reusable vehicle tracing workbook designed for repeated practice.', 349, NULL, 'Reusable', '🚗', false, true, 160, 1, true, 'images/themes-ai/cars.jpg', '{"theme_name":"Roads & Cars","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('cocomelon', 'theme_books', 'Cocomelon (Reusable)', 'Playful laminated wipe-and-learn tracing & numbers workbook.', 'Reusable toddler-friendly tracing and numbers workbook.', 349, NULL, 'Reusable', '🍉', false, true, 170, 1, true, 'images/themes-ai/cocomelon.jpg', '{"theme_name":"Cocomelon","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('hulk', 'theme_books', 'Hulk (Reusable)', 'Strong superhero laminated wipe-and-learn writing workbook.', 'Reusable laminated superhero workbook with marker included.', 349, NULL, 'Reusable', '🦸', false, true, 180, 1, true, 'images/products/107/1.png', '{"theme_name":"Hulk","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('spiderman', 'theme_books', 'Spiderman (Reusable)', 'Web-slinging laminated wipe-and-learn tracing workbook.', 'Reusable superhero wipe-clean activity book.', 349, NULL, 'Reusable', '🕸️', false, true, 190, 1, true, 'images/products/108/1.png', '{"theme_name":"Spiderman","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb),
  ('vir-robot', 'theme_books', 'Vir The Robot Boy (Reusable)', '15 laminated reusable pages for repeated marker practice.', 'Reusable laminated robot-themed workbook for repeated practice.', 449, NULL, 'Reusable', '🤖', false, true, 200, 1, true, 'images/themes-ai/vir-robot.jpg', '{"theme_name":"Vir The Robot Boy","material_type":"reusable","format_label":"Reusable Wipe & Learn","pages_info":"A4 · Laminated · 100+ Uses"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed default configurable age groups for each theme book
INSERT INTO public.product_age_groups (product_id, slug, label, min_age, max_age, sort_order, is_active)
SELECT p.id, ag.slug, ag.label, ag.min_age, ag.max_age, ag.sort_order, true
FROM public.products p
CROSS JOIN (VALUES
  ('2-5',  'Age 2–5',  2, 5,  10),
  ('5-8',  'Age 5–8',  5, 8,  20),
  ('8-12', 'Age 8–12', 8, 12, 30)
) AS ag(slug, label, min_age, max_age, sort_order)
WHERE p.category_slug = 'theme_books'
ON CONFLICT (product_id, slug) DO NOTHING;

-- Seed variations (Standard & Customized across each theme's age groups)
INSERT INTO public.product_variations (
  product_id, age_group_id, sku, material, edition_type, age_label, label,
  pages_info, price_inr, mrp_inr, stock_qty, low_stock_threshold,
  requires_name, requires_photo, freebies, is_active, sort_order
)
SELECT
  p.id,
  ag.id,
  upper(p.slug) || '-' || upper(replace(ag.slug, '-', '')) || '-' || CASE WHEN ed.edition_type = 'customized' THEN 'CST' ELSE 'STD' END,
  CASE WHEN coalesce(p.attributes->>'material_type', 'paper') = 'reusable' THEN 'reusable' ELSE 'paper' END,
  ed.edition_type,
  ag.label,
  ag.label || ' · ' || initcap(ed.edition_type),
  coalesce(p.attributes->>'pages_info', 'A4 · 50 Pages'),
  p.base_price
    + (CASE ag.slug WHEN '2-5' THEN 0 WHEN '5-8' THEN 50 ELSE 100 END)
    + (CASE WHEN ed.edition_type = 'customized' THEN 100 ELSE 0 END),
  p.base_price + 150
    + (CASE ag.slug WHEN '2-5' THEN 0 WHEN '5-8' THEN 50 ELSE 100 END)
    + (CASE WHEN ed.edition_type = 'customized' THEN 100 ELSE 0 END),
  15,
  5,
  (ed.edition_type = 'customized'),
  (ed.edition_type = 'customized'),
  CASE WHEN coalesce(p.attributes->>'material_type', 'paper') = 'reusable'
    THEN '["🖊️ Whiteboard Marker","🌟 Motivational Stickers"]'::jsonb
    ELSE '["✏️ Pencil","🧹 Eraser","🌟 Motivational Stickers"]'::jsonb
  END,
  true,
  ag.sort_order + (CASE WHEN ed.edition_type = 'customized' THEN 1 ELSE 0 END)
FROM public.products p
JOIN public.product_age_groups ag ON ag.product_id = p.id
CROSS JOIN (VALUES ('standard'), ('customized')) AS ed(edition_type)
WHERE p.category_slug = 'theme_books'
ON CONFLICT (sku) DO NOTHING;

-- Seed default cover image rows in product_images for Theme Based Books
INSERT INTO public.product_images (product_id, image_role, storage_bucket, storage_path, public_url, alt_text, sort_order, is_primary)
SELECT p.id, 'default', 'product-images', '', p.default_image_url, p.name, 0, true
FROM public.products p
WHERE p.category_slug = 'theme_books'
  AND p.default_image_url IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.product_images pi WHERE pi.product_id = p.id AND pi.image_role = 'default');

-- ───────────────────────────────────────────────────────────────────────────
-- 3. OCEAN LEARNING KITS (4 Starter Kits)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  default_image_url, attributes
)
VALUES
  ('kit-starter', 'ocean_kits', 'Ocean Starter Learning Kit', 'Introduce your toddler to the joy of learning with colorful ocean pages.', 'Introduce your toddler to the joy of learning! Colorful ocean pages that help explore shapes, colors, and simple activities while improving motor skills.', 500, 340, 'Great for Beginners', '🐠', true, true, 10, 1, false, 'images/ocean-kits/starter-kit.jpg', '{"age_group":"Ages 3–4 Years","worth_price":500,"skills":["Color Recognition","Observation","Fine Motor Skills","Creativity"],"freebies":["Motivational Stickers Included"]}'::jsonb),
  ('kit-skill', 'ocean_kits', 'Ocean Skill Builder Kit', 'Build confidence and early writing skills through tracing and coloring.', 'Build confidence and early writing skills through engaging tracing and coloring. Kids learn letters, shapes, and patterns in a fun ocean-themed world.', 650, 440, 'Popular', '🌊', true, true, 20, 1, false, 'images/ocean-kits/skill-builder-kit.jpg', '{"age_group":"Ages 4–5 Years","worth_price":650,"skills":["Handwriting Readiness","Creativity","Pattern Recognition","Fine Motor"],"freebies":["Free Pencil + Eraser + Crayon","Motivational Stickers"]}'::jsonb),
  ('kit-brain', 'ocean_kits', 'Ocean Brain Booster Kit', 'Writing practice, maze puzzles, and coloring to improve focus and logic.', 'A perfect blend of learning and fun! Writing practice, maze puzzles, and coloring designed to improve focus and logical thinking in growing minds.', 850, 600, 'Best Value', '🧠', true, true, 30, 1, false, 'images/ocean-kits/brain-booster-kit.jpg', '{"age_group":"Ages 5–7 Years","worth_price":850,"skills":["Logical Thinking","Problem Solving","Writing Practice","Focus"],"freebies":["Free Pencil + Eraser + Crayon","Motivational Stickers"]}'::jsonb),
  ('kit-genius', 'ocean_kits', 'Ocean Genius Puzzle Kit', 'Advanced maze puzzles, word search and crossword games for growing minds.', 'For kids who love challenges! Advanced maze puzzles, word search and crossword games that strengthen vocabulary and problem-solving skills.', 950, 650, 'Most Popular', '🚀', true, true, 40, 1, false, 'images/ocean-kits/genius-kit.jpg', '{"age_group":"Ages 8–12 Years","worth_price":950,"skills":["Vocabulary","Memory","Logical Reasoning","Puzzle Solving"],"freebies":["Free Pencil + Eraser + Crayon","Motivational Stickers"]}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed included items for Ocean Kits
INSERT INTO public.product_included_items (product_id, name, quantity, sort_order)
SELECT p.id, item.name, 1, item.sort_order
FROM public.products p
JOIN (VALUES
  ('kit-starter', 'A5 Reusable Laminated Lesson Book', 10),
  ('kit-starter', 'A4 Ocean Coloring Book', 20),
  ('kit-skill',   'A5 Reusable Laminated Lesson Book', 10),
  ('kit-skill',   'A4 Tracing Practice Book', 20),
  ('kit-skill',   'A4 Ocean Coloring Book', 30),
  ('kit-brain',   'A5 Reusable Laminated Lesson Book', 10),
  ('kit-brain',   'A4 Tracing / Writing Book', 20),
  ('kit-brain',   'A4 Maze Puzzle Book', 30),
  ('kit-brain',   'A4 Ocean Coloring Book', 40),
  ('kit-genius',  'A5 Reusable Laminated Lesson Book', 10),
  ('kit-genius',  'A4 Maze Challenge Book', 20),
  ('kit-genius',  'A4 Word Search Book', 30),
  ('kit-genius',  'A4 Crossword Puzzle Book', 40)
) AS item(slug, name, sort_order) ON item.slug = p.slug
WHERE NOT EXISTS (SELECT 1 FROM public.product_included_items pii WHERE pii.product_id = p.id);

-- ───────────────────────────────────────────────────────────────────────────
-- 4. DIVINE STORIES (13 Story Series)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  default_image_url, attributes
)
VALUES
  ('ds-001', 'divine_stories', 'Krishna & Your Child — A Story of Joy & Friendship', 'Lord Krishna plays his flute and calls your child by name on a joyful Vrindavan adventure.', 'A timeless gift celebrating the divine bond between a child and Lord Krishna — personalised with your child''s name.', 86, NULL, 'Best Seller', '🪈', true, true, 10, 1, true, 'images/divine_kits/Krishna/IMG20260729084104~2.jpg', '{"series_name":"Krishna","deity_emoji":"🪈","series_color":"#1a6b3c","learning_value":"Joy & Friendship","lesson_emoji":"🎶","age_group":"Ages 2–10"}'::jsonb),
  ('ds-002', 'divine_stories', 'Ganesha Blesses Your Child''s Every New Beginning', 'Lord Ganesha speaks your child''s name — reminding them every new beginning brings blessings.', 'A heartwarming storybook featuring Ganesha as your child''s personal guide through every first.', 86, NULL, 'Most Loved', '🐘', true, true, 20, 1, true, 'images/divine_kits/Ganesha/IMG20260729084019~2.jpg', '{"series_name":"Ganesha","deity_emoji":"🐘","series_color":"#e67e22","learning_value":"Wisdom & New Beginnings","lesson_emoji":"🌟","age_group":"Ages 2–10"}'::jsonb),
  ('ds-003', 'divine_stories', 'Hanuman Gives Your Child the Strength to Never Give Up', 'Hanuman calls your child by name — filling them with courage, determination and faith.', 'A powerful storybook following your child on a Ramayana-inspired adventure alongside Hanuman.', 86, NULL, 'Popular', '🙏', true, true, 30, 1, true, 'images/divine_kits/Hanuman/IMG20260729084423~2.jpg', '{"series_name":"Hanuman","deity_emoji":"🙏","series_color":"#c0392b","learning_value":"Courage & Devotion","lesson_emoji":"💪","age_group":"Ages 3–10"}'::jsonb),
  ('ds-004', 'divine_stories', 'Kali Maa Gives Your Child Fearless Strength', 'Maa Kali wraps your child in divine protection, teaching inner strength and fearlessness.', 'A comforting storybook teaching children about courage and the protective love of Maa Kali.', 86, NULL, 'Navratri Special', '🌺', false, true, 40, 1, true, 'images/divine_kits/Kali/IMG20260729084229~2.jpg', '{"series_name":"Kali","deity_emoji":"🌺","series_color":"#6a0dad","learning_value":"Fearlessness & Inner Power","lesson_emoji":"⚡","age_group":"Ages 3–10"}'::jsonb),
  ('ds-005', 'divine_stories', 'Saraswati Whispers Your Child''s Name & Sparks Their Genius', 'Goddess Saraswati sparks a love for learning, music and the gift of knowledge.', 'Ideal before school starts or as a Saraswathi Puja gift personalised with your child''s name.', 86, NULL, 'Saraswathi Puja Special', '🎵', false, true, 50, 1, true, 'images/divine_kits/Saraswati/IMG20260729083920~2.jpg', '{"series_name":"Saraswati","deity_emoji":"🎵","series_color":"#8e44ad","learning_value":"Wisdom & Knowledge","lesson_emoji":"📚","age_group":"Ages 3–10"}'::jsonb),
  ('ds-006', 'divine_stories', 'Siva Shows Your Child the Way of Peace', 'Lord Siva teaches mindfulness, stillness, kindness, and a calm heart.', 'A soothing bedtime story celebrating the gentle and peaceful wisdom of Lord Siva.', 86, NULL, 'New', '🕉️', false, true, 60, 1, true, 'images/divine_kits/Siva/IMG20260729084343~2.jpg', '{"series_name":"Shiva","deity_emoji":"🕉️","series_color":"#1a3a5c","learning_value":"Calm & Inner Peace","lesson_emoji":"☮️","age_group":"Ages 3–10"}'::jsonb),
  ('ds-007', 'divine_stories', 'Lakshmi Brings Your Child Abundance & Gratitude', 'Goddess Lakshmi teaches the magic of gratitude, sharing, and a giving heart.', 'A golden Diwali-inspired adventure personalised just for your child.', 86, NULL, 'Diwali Special', '🪷', false, true, 70, 1, true, 'images/divine_kits/Lakshmi/IMG20260729084314~2.jpg', '{"series_name":"Lakshmi","deity_emoji":"🪷","series_color":"#d4a017","learning_value":"Gratitude & Generosity","lesson_emoji":"✨","age_group":"Ages 2–10"}'::jsonb),
  ('ds-008', 'divine_stories', 'Murugan Guides Your Child to Victory', 'Lord Murugan takes your child on a Tamil legend adventure of determination.', 'A vibrant storybook celebrating Lord Murugan, persistence, hard work and faith.', 86, NULL, 'Tamil Nadu Favourite', '⚡', true, true, 80, 1, true, 'images/divine_kits/Murugan/IMG20260729083826~2.jpg', '{"series_name":"Murugan","deity_emoji":"⚡","series_color":"#FF9933","learning_value":"Determination & Victory","lesson_emoji":"🏆","age_group":"Ages 3–10"}'::jsonb),
  ('ds-009', 'divine_stories', 'Vishnu Protects Your Child Across Every World', 'Lord Vishnu teaches that righteousness, kindness and truth always protect us.', 'A classic Puranic tale of divine love and dharma, personalised for your child.', 86, NULL, 'New', '💫', false, true, 90, 1, true, 'images/divine_kits/Vishnu/IMG20260729084142~2.jpg', '{"series_name":"Vishnu","deity_emoji":"💫","series_color":"#1a3a7c","learning_value":"Protection & Dharma","lesson_emoji":"⭐","age_group":"Ages 3–10"}'::jsonb),
  ('ds-010', 'divine_stories', 'Karuppa''s Gentle Blessing — Stories of Fairness & Listening', 'Karuppasamy shares gentle bedtime tales teaching fairness, listening and bravery.', 'A heartwarming keepsake rooted in South Indian heritage — personalised with your child''s name.', 86, NULL, 'New', '🐎', false, true, 100, 1, true, 'images/divine_kits/Karuppa/karuppa-cover.jpg', '{"series_name":"Karuppa","deity_emoji":"🐎","series_color":"#7f1d1d","learning_value":"Fairness, Listening & Courage","lesson_emoji":"⚖️","age_group":"Ages 2–10"}'::jsonb),
  ('ds-011', 'divine_stories', 'Santa''s Gentle Blessing — Peaceful Tales of Patience & Joy', 'Santa Claus calls your child by name with cosy festive bedtime stories.', 'A joyful Christmas or anytime bedtime gift teaching patience, joy and kindness.', 86, NULL, 'New', '🎅', false, true, 110, 1, true, 'images/divine_kits/Santa/santa-cover.jpg', '{"series_name":"Santa","deity_emoji":"🎅","series_color":"#b91c1c","learning_value":"Patience, Kindness & Hope","lesson_emoji":"🎁","age_group":"Ages 2–10"}'::jsonb),
  ('ds-012', 'divine_stories', 'Allah''s Gentle Blessing — Kindness, Hope & Peaceful Sleep', 'Gentle bedtime stories inspiring kindness to neighbours, hope and gratitude.', 'A cherished Eid or everyday bedtime keepsake, personalised for your child.', 86, NULL, 'New', '🌙', false, true, 120, 1, true, 'images/divine_kits/Allah/allah-cover.jpg', '{"series_name":"Allah","deity_emoji":"🌙","series_color":"#14532d","learning_value":"Kindness, Trust & Gratitude","lesson_emoji":"🤲","age_group":"Ages 2–10"}'::jsonb),
  ('ds-013', 'divine_stories', 'Jesus Christ''s Gentle Blessing — Love, Wisdom & Peace', 'Jesus shares gentle parables nurturing wisdom, honesty, obedience and peace.', 'A comforting keepsake for birthdays, Christmas, or peaceful family bedtime reading.', 86, NULL, 'New', '✝️', false, true, 130, 1, true, 'images/divine_kits/Jesus/jesus-cover.jpg', '{"series_name":"Jesus","deity_emoji":"✝️","series_color":"#8b2635","learning_value":"Wisdom, Kindness & Obedience","lesson_emoji":"🕊️","age_group":"Ages 2–10"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. RETURN GIFTS (12 Starter Gift Packs)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.products (
  slug, category_slug, name, short_description, description,
  base_price, discount_price, badge, fallback_emoji,
  is_featured, is_active, sort_order, min_order_qty, is_customizable,
  attributes
)
VALUES
  ('honeybee-mini-fun-pack', 'return_gifts', 'HoneyBee Mini Fun Pack', '3 A4 B/W personalised activity sheets + stationery & thank-you card.', 'Ready-to-gift personalised birthday return gift pack with activity sheets, pencil, eraser and custom thank-you card.', 39, NULL, 'Under ₹50', '🐝', true, true, 10, 10, true, '{"price_tier":"under50","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-colour-fun-pack', 'return_gifts', 'HoneyBee Colour Fun Pack', '3 A4 Colour personalised activity sheets + stationery & thank-you card.', 'Vibrant colour activity sheets neatly packed as a ready-to-gift birthday return gift.', 49, NULL, 'Under ₹50', '🌈', true, true, 20, 10, true, '{"price_tier":"under50","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-creative-pack', 'return_gifts', 'HoneyBee Creative Pack', '5 A4 B/W personalised activity sheets + stationery & thank-you card.', 'Creative B/W return gift pack with pencil, eraser, sharpener and thank-you card.', 59, NULL, 'Under ₹75', '🎨', true, true, 30, 10, true, '{"price_tier":"under50","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-creative-fun-pack', 'return_gifts', 'HoneyBee Creative Fun Pack', '5 A4 Colour personalised activity sheets + stationery & thank-you card.', 'Colourful creative birthday pack packed ready to hand out at the party.', 69, NULL, 'Under ₹75', '🎨', true, true, 40, 10, true, '{"price_tier":"under100","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-mini-practice-pack', 'return_gifts', 'HoneyBee Mini Practice Pack', '20-page A5 B/W activity book + crayons, stationery & thank-you card.', 'Compact practice book with 10-crayon set and stationery combo.', 79, NULL, 'Under ₹100', '✏️', false, true, 50, 10, true, '{"price_tier":"under100","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-mini-activity-pack', 'return_gifts', 'HoneyBee Mini Activity Pack', '20-page A5 Colour activity book + crayons, stationery & thank-you card.', 'Vibrant colour activity book return gift pack kids genuinely love using.', 99, NULL, 'Under ₹100', '🌈', false, true, 60, 10, true, '{"price_tier":"under100","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-little-learner-pack', 'return_gifts', 'HoneyBee Little Learner Pack', '24-page A5 B/W activity book + crayons, stationery & thank-you card.', 'Extended 24-page B/W book pack for fun post-party learning.', 99, NULL, 'Under ₹100', '✏️', false, true, 70, 10, true, '{"price_tier":"under100","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-little-learner-fun-pack', 'return_gifts', 'HoneyBee Little Learner Fun Pack', '24-page A5 Colour activity book + crayons, stationery & thank-you card.', 'Full-colour 24-page activity book gift pack with crayons and stationery.', 109, NULL, 'Under ₹120', '✏️', false, true, 80, 10, true, '{"price_tier":"under100","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-learning-gift-pack', 'return_gifts', 'HoneyBee Learning Gift Pack', '30-page B/W activity book + crayons, stationery & thank-you card.', 'Generous 30-page book pack neatly wrapped for birthdays or school events.', 125, NULL, 'Under ₹150', '🐝', false, true, 90, 10, true, '{"price_tier":"under200","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-creative-gift-pack', 'return_gifts', 'HoneyBee Creative Gift Pack', '30-page Colour activity book + crayons, stationery & thank-you card.', 'Full-colour 30-page book pack with stationery and personalised thank-you card.', 150, NULL, 'Under ₹150', '🎨', false, true, 100, 10, true, '{"price_tier":"under200","print_type":"Colour","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-celebration-pack', 'return_gifts', 'HoneyBee Celebration Pack', '35-page B/W book + pencil, eraser, sharpener, scale, crayons & card.', 'Extra-special celebration gift pack including ruler/scale and crayons.', 175, NULL, 'Under ₹200', '🎁', false, true, 110, 10, true, '{"price_tier":"under200","print_type":"B/W","is_premium":false,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Custom Thank-You Card"]}'::jsonb),
  ('honeybee-premium-celebration-pack', 'return_gifts', 'HoneyBee Premium Celebration Pack', '40-page Colour book + full stationery kit, scale, crayons & thank-you card.', 'Our flagship premium birthday return gift pack with 40 full-colour pages.', 250, NULL, 'Best Value', '🌈', false, true, 120, 10, true, '{"price_tier":"premium","print_type":"Colour","is_premium":true,"custom_tag_available":true,"custom_name_options":["Birthday Child Name","Guest Name List","Custom Thank-You Card"]}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed included items for Return Gifts
INSERT INTO public.product_included_items (product_id, name, quantity, sort_order)
SELECT p.id, item.name, 1, item.sort_order
FROM public.products p
JOIN (VALUES
  ('honeybee-mini-fun-pack', '3 A4 B/W personalised activity sheets', 10),
  ('honeybee-mini-fun-pack', 'Pencil & Eraser', 20),
  ('honeybee-mini-fun-pack', 'Personalised thank-you card', 30),
  ('honeybee-colour-fun-pack', '3 A4 Colour personalised activity sheets', 10),
  ('honeybee-colour-fun-pack', 'Pencil & Eraser', 20),
  ('honeybee-colour-fun-pack', 'Personalised thank-you card', 30),
  ('honeybee-creative-pack', '5 A4 B/W personalised activity sheets', 10),
  ('honeybee-creative-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-creative-pack', 'Personalised thank-you card', 30),
  ('honeybee-creative-fun-pack', '5 A4 Colour personalised activity sheets', 10),
  ('honeybee-creative-fun-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-creative-fun-pack', 'Personalised thank-you card', 30),
  ('honeybee-mini-practice-pack', '20-page A5 B/W personalised activity book', 10),
  ('honeybee-mini-practice-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-mini-practice-pack', '10-crayon set', 30),
  ('honeybee-mini-practice-pack', 'Personalised thank-you card', 40),
  ('honeybee-mini-activity-pack', '20-page A5 Colour personalised activity book', 10),
  ('honeybee-mini-activity-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-mini-activity-pack', '10-crayon set', 30),
  ('honeybee-mini-activity-pack', 'Personalised thank-you card', 40),
  ('honeybee-little-learner-pack', '24-page A5 B/W personalised activity book', 10),
  ('honeybee-little-learner-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-little-learner-pack', '10-crayon set', 30),
  ('honeybee-little-learner-pack', 'Personalised thank-you card', 40),
  ('honeybee-little-learner-fun-pack', '24-page A5 Colour personalised activity book', 10),
  ('honeybee-little-learner-fun-pack', 'Pencil + eraser + sharpener', 20),
  ('honeybee-little-learner-fun-pack', '10-crayon set', 30),
  ('honeybee-little-learner-fun-pack', 'Personalised thank-you card', 40),
  ('honeybee-learning-gift-pack', '30-page B/W personalised activity book', 10),
  ('honeybee-learning-gift-pack', 'Pencil + eraser + sharpener + crayons', 20),
  ('honeybee-learning-gift-pack', 'Personalised thank-you card', 30),
  ('honeybee-creative-gift-pack', '30-page Colour personalised activity book', 10),
  ('honeybee-creative-gift-pack', 'Pencil + eraser + sharpener + crayons', 20),
  ('honeybee-creative-gift-pack', 'Personalised thank-you card', 30),
  ('honeybee-celebration-pack', '35-page B/W personalised activity book', 10),
  ('honeybee-celebration-pack', 'Pencil + eraser + sharpener + scale + crayons', 20),
  ('honeybee-celebration-pack', 'Personalised thank-you card', 30),
  ('honeybee-premium-celebration-pack', '40-page Colour personalised activity book', 10),
  ('honeybee-premium-celebration-pack', 'Pencil + eraser + sharpener + scale + crayons', 20),
  ('honeybee-premium-celebration-pack', 'Personalised thank-you card', 30)
) AS item(slug, name, sort_order) ON item.slug = p.slug
WHERE NOT EXISTS (SELECT 1 FROM public.product_included_items pii WHERE pii.product_id = p.id);

COMMIT;
