-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store (v2) — Example Catalog & Legacy Reference Seed
--
-- IMPORTANT:
--   • Themes & images come directly from the real HoneyBee Learning catalogue.
--   • Standard prices and 5–8 / 8–12 prices are SAMPLE values (is_sample_price = true).
--     Update actual prices & stock counts anytime in Admin → Inventory Management.
--   • Divine Stories, Ocean Kits, and Return Gifts use their EXACT existing prices.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Seed Themes (real names & images from repository)
INSERT INTO public.themes (slug, name, short_desc, category, badge, image_url, fallback_emoji, sort_order, is_active)
VALUES
  ('dino', 'Dino Theme', 'Name tracing, matching letters & word search in a fun dinosaur adventure.', 'activity', 'Popular', 'images/products/1/6.png', '🦕', 10, true),
  ('krishna', 'Krishna Theme', 'Tracing, colouring & early math inspired by Lord Krishna and Vrindavan.', 'activity', 'Popular', 'images/products/3/1.png', '🪈', 20, true),
  ('space', 'Space Theme', 'Rockets, planets & stars for curious little astronauts and explorers.', 'activity', 'STEM', 'images/products/6/1.png', '🚀', 30, true),
  ('ocean', 'Ocean Theme', 'Underwater tracing, colouring & counting with friendly sea creatures.', 'activity', 'Learning', 'images/products/8/1.png', '🐳', 40, true),
  ('unicorn', 'Unicorn Magic', 'Magical rainbows, stars & castles that make early learning sparkle.', 'activity', 'Bestseller', 'images/products/12/1.png', '🦄', 50, true),
  ('jungle', 'Jungle Safari', 'Wild learning fun with lion, elephant, monkey & giraffe friends.', 'activity', 'Popular', 'images/products/11/1.png', '🦁', 60, true),
  ('princess', 'Barbie Princess', 'Crowns, castles & creative learning for confident little readers.', 'activity', 'Popular', 'images/products/9/1.png', '👑', 70, true),
  ('butterfly', 'Butterfly Garden', 'Colourful nature-inspired tracing, counting & pattern matching.', 'activity', 'Learning', 'images/products/10/1.png', '🦋', 80, true),
  ('murugan', 'Murugan Theme', 'Value-based early learning with Vel, peacock & spiritual symbols.', 'activity', 'Spiritual', 'images/products/7/1.png', '🦚', 90, true),
  ('radha-krishna', 'Little Radha Krishna', 'Devotional tracing, colouring & cultural learning activities.', 'activity', 'Devotional', 'images/products/5/1.png', '🦚', 100, true),
  ('dora', 'Dora Buji Adventure', 'Maps, paths, mazes & problem-solving puzzles for explorers.', 'activity', 'Learning', 'images/products/13/1.png', '🧭', 110, true),
  ('christmas', 'Christmas Theme', 'Festive Santa, bells & stars tracing, colouring and math book.', 'activity', 'Festive', 'images/products/4/1.png', '🎄', 120, true),
  ('singham', 'Little Singham', 'Action-packed tracing & colouring book built for pencil control.', 'activity', 'New', 'images/products/14/1.png', '👮', 130, true),
  ('thomas', 'Thomas & Friends (Reusable)', 'Laminated waterproof wipe-and-learn book for 100+ practice sessions.', 'reusable', 'Reusable', 'images/products/101/1.png', '🚂', 140, true),
  ('batman', 'Batman (Reusable)', 'Superhero laminated wipe-and-learn workbook with marker included.', 'reusable', 'Reusable', 'images/products/102/1.png', '🦇', 150, true),
  ('cars', 'Roads & Cars (Reusable)', 'Vehicle-themed waterproof wipe-clean tracing workbook.', 'reusable', 'Reusable', 'images/products/104/1.png', '🚗', 160, true),
  ('cocomelon', 'Cocomelon (Reusable)', 'Playful laminated wipe-and-learn tracing & numbers workbook.', 'reusable', 'Reusable', 'images/products/105/1.png', '🍉', 170, true),
  ('hulk', 'Hulk (Reusable)', 'Strong superhero laminated wipe-and-learn writing workbook.', 'reusable', 'Reusable', 'images/products/107/1.png', '🦸‍♂️', 180, true),
  ('spiderman', 'Spiderman (Reusable)', 'Web-slinging laminated wipe-and-learn tracing workbook.', 'reusable', 'Reusable', 'images/products/108/1.png', '🕸️', 190, true),
  ('vir-robot', 'Vir The Robot Boy (Reusable)', '15 laminated reusable pages for repeated marker practice.', 'reusable', 'Reusable', 'images/products/109/1.png', '🤖', 200, true)
ON CONFLICT (slug) DO NOTHING;

-- 2. Seed Example Variants (Theme × Age Band × Standard / Customized)
--    Activity themes (most have all 3 age bands × both types):
--      2–5: Standard ₹299 (sample) | Customized ₹399 (existing v1 price)
--      5–8: Standard ₹349 (sample) | Customized ₹449 (sample)
--      8–12: Standard ₹399 (sample) | Customized ₹499 (sample)
--    Reusable themes:
--      2–5: Standard ₹349 (sample) | Customized ₹449 (existing v1 price)
--      5–8: Standard ₹399 (sample) | Customized ₹499 (sample)
--      8–12: Standard ₹449 (sample) | Customized ₹549 (sample)
--    Intentional partial availability examples so all selector states work:
--      • christmas: 2–5 only (both Standard & Customized)
--      • singham: 2–5 & 5–8 only (both types)
--      • vir-robot: 2–5 Customized ONLY

INSERT INTO public.product_variants (
  theme_id, sku, age_band, book_type, format_label, pages_info,
  price_inr, mrp_inr, stock_qty, low_stock_threshold,
  requires_name, requires_photo, freebies, is_sample_price, is_active
)
SELECT
  t.id,
  upper(t.slug) || '-' || replace(ab.age_band, '-', '') || '-' || CASE WHEN bt.book_type = 'standard' THEN 'STD' ELSE 'CST' END,
  ab.age_band,
  bt.book_type,
  CASE WHEN t.category = 'reusable' THEN 'Reusable Wipe & Learn' ELSE 'Activity Book' END,
  CASE WHEN t.category = 'reusable' THEN 'A4 · Laminated · 100+ Uses' ELSE 'A4 · 50 Pages' END,
  -- Base pricing by category + age band + book type
  (CASE WHEN t.category = 'reusable' THEN 349 ELSE 299 END)
    + (CASE ab.age_band WHEN '2-5' THEN 0 WHEN '5-8' THEN 50 ELSE 100 END)
    + (CASE WHEN bt.book_type = 'customized' THEN 100 ELSE 0 END),
  (CASE WHEN t.category = 'reusable' THEN 499 ELSE 449 END)
    + (CASE ab.age_band WHEN '2-5' THEN 0 WHEN '5-8' THEN 50 ELSE 100 END)
    + (CASE WHEN bt.book_type = 'customized' THEN 100 ELSE 0 END),
  CASE
    WHEN t.slug = 'dino' AND ab.age_band = '8-12' AND bt.book_type = 'standard' THEN 3 -- low stock demo
    ELSE 15
  END,
  5,
  (bt.book_type = 'customized'),
  (bt.book_type = 'customized'),
  CASE
    WHEN t.category = 'reusable' THEN '["🖊️ Whiteboard Marker","🌟 Motivational Stickers"]'::jsonb
    ELSE '["✏️ Pencil","🧹 Eraser","🌟 Motivational Stickers"]'::jsonb
  END,
  NOT (ab.age_band = '2-5' AND bt.book_type = 'customized'), -- 2-5 customized uses real v1 prices
  true
FROM public.themes t
CROSS JOIN (VALUES ('2-5'), ('5-8'), ('8-12')) AS ab(age_band)
CROSS JOIN (VALUES ('standard'), ('customized')) AS bt(book_type)
WHERE
  NOT (t.slug = 'christmas' AND ab.age_band <> '2-5')
  AND NOT (t.slug = 'singham' AND ab.age_band = '8-12')
  AND NOT (t.slug = 'vir-robot' AND (ab.age_band <> '2-5' OR bt.book_type <> 'customized'))
ON CONFLICT (sku) DO NOTHING;

-- 3. Seed Unchanged Categories (EXACT real prices from existing JSON / pages)
INSERT INTO public.legacy_catalog_items (id, item_kind, title, price_inr, image_url, is_active)
VALUES
  -- Divine Stories (13 books — ₹86 each)
  ('ds-001', 'divine_story', 'Krishna & Your Child — A Story of Joy & Friendship', 86, 'images/divine_kits/Krishna/IMG20260729084104~2.jpg', true),
  ('ds-002', 'divine_story', 'Ganesha Blesses Your Child''s Every New Beginning', 86, 'images/divine_kits/Ganesha/IMG20260729084019~2.jpg', true),
  ('ds-003', 'divine_story', 'Hanuman Gives Your Child the Strength to Never Give Up', 86, 'images/divine_kits/Hanuman/IMG20260729084423~2.jpg', true),
  ('ds-004', 'divine_story', 'Kali Maa Gives Your Child Fearless Strength', 86, 'images/divine_kits/Kali/IMG20260729084229~2.jpg', true),
  ('ds-005', 'divine_story', 'Saraswati Whispers Your Child''s Name & Sparks Their Genius', 86, 'images/divine_kits/Saraswati/IMG20260729083920~2.jpg', true),
  ('ds-006', 'divine_story', 'Siva Shows Your Child the Way of Peace', 86, 'images/divine_kits/Siva/IMG20260729084343~2.jpg', true),
  ('ds-007', 'divine_story', 'Lakshmi Brings Your Child Abundance & Gratitude', 86, 'images/divine_kits/Lakshmi/IMG20260729084314~2.jpg', true),
  ('ds-008', 'divine_story', 'Murugan Guides Your Child to Victory', 86, 'images/divine_kits/Murugan/IMG20260729083826~2.jpg', true),
  ('ds-009', 'divine_story', 'Vishnu Protects Your Child Across Every World', 86, 'images/divine_kits/Vishnu/IMG20260729084142~2.jpg', true),
  ('ds-010', 'divine_story', 'Karuppa''s Gentle Blessing — Stories of Fairness & Listening', 86, 'images/divine_kits/Karuppa/karuppa-cover.jpg', true),
  ('ds-011', 'divine_story', 'Santa''s Gentle Blessing — Peaceful Tales of Patience & Joy', 86, 'images/divine_kits/Santa/santa-cover.jpg', true),
  ('ds-012', 'divine_story', 'Allah''s Gentle Blessing — Kindness, Hope & Peaceful Sleep', 86, 'images/divine_kits/Allah/allah-cover.jpg', true),
  ('ds-013', 'divine_story', 'Jesus Christ''s Gentle Blessing — Love, Wisdom & Peace', 86, 'images/divine_kits/Jesus/jesus-cover.jpg', true),

  -- Ocean Learning Kits (4 kits)
  ('kit-starter', 'ocean_kit', 'Ocean Starter Learning Kit', 340, 'images/ocean-kits/starter-kit.jpg', true),
  ('kit-skill', 'ocean_kit', 'Ocean Skill Builder Kit', 440, 'images/ocean-kits/skill-builder-kit.jpg', true),
  ('kit-brain', 'ocean_kit', 'Ocean Brain Booster Kit', 600, 'images/ocean-kits/brain-booster-kit.jpg', true),
  ('kit-genius', 'ocean_kit', 'Ocean Genius Puzzle Kit', 650, 'images/ocean-kits/genius-kit.jpg', true),

  -- Return Gifts (12 packs)
  ('honeybee-mini-fun-pack', 'return_gift', 'HoneyBee Mini Fun Pack', 39, NULL, true),
  ('honeybee-colour-fun-pack', 'return_gift', 'HoneyBee Colour Fun Pack', 49, NULL, true),
  ('honeybee-creative-pack', 'return_gift', 'HoneyBee Creative Pack', 59, NULL, true),
  ('honeybee-creative-fun-pack', 'return_gift', 'HoneyBee Creative Fun Pack', 69, NULL, true),
  ('honeybee-mini-practice-pack', 'return_gift', 'HoneyBee Mini Practice Pack', 79, NULL, true),
  ('honeybee-mini-activity-pack', 'return_gift', 'HoneyBee Mini Activity Pack', 99, NULL, true),
  ('honeybee-little-learner-pack', 'return_gift', 'HoneyBee Little Learner Pack', 99, NULL, true),
  ('honeybee-little-learner-fun-pack', 'return_gift', 'HoneyBee Little Learner Fun Pack', 109, NULL, true),
  ('honeybee-learning-gift-pack', 'return_gift', 'HoneyBee Learning Gift Pack', 125, NULL, true),
  ('honeybee-creative-gift-pack', 'return_gift', 'HoneyBee Creative Gift Pack', 150, NULL, true),
  ('honeybee-celebration-pack', 'return_gift', 'HoneyBee Celebration Pack', 175, NULL, true),
  ('honeybee-premium-celebration-pack', 'return_gift', 'HoneyBee Premium Celebration Pack', 250, NULL, true)
ON CONFLICT (id) DO NOTHING;
