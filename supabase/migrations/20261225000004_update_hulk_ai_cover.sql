-- Update Hulk reusable theme cover to the new AI storybook illustration
UPDATE public.products
SET
  default_image_url = 'images/themes-ai/hulk.jpg',
  default_thumbnail_url = 'images/themes-ai/hulk.jpg',
  updated_at = now()
WHERE slug = 'hulk'
  AND category_slug = 'theme_books';

UPDATE public.product_images pi
SET public_url = 'images/themes-ai/hulk.jpg'
FROM public.products p
WHERE pi.product_id = p.id
  AND p.slug = 'hulk'
  AND pi.is_primary = true
  AND coalesce(pi.storage_path, '') = '';
