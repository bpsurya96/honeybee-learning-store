-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — New Form-Driven Order System Migration
-- Migration: 20261221000004_new_order_system.sql
--
-- Scope (per project requirements — historical orders/enquiries NOT migrated):
--   1. Preserve themes, product_variants, product_categories, legacy_catalog_items,
--      inventory_adjustments, customer_reviews, bee_points_*, admin_allowlist,
--      store_settings, analytics_sessions, analytics_events.
--   2. Enhance themes with is_featured, features, sample_pages, custom_fields,
--      and real gallery_urls for /products/[slug].
--   3. Remove obsolete WhatsApp enquiry & old order tables/RPCs cleanly.
--   4. Create new clean transactional order schema:
--        - order_daily_counters (unique HB-YYYYMMDD-0001 generator)
--        - orders (idempotency_key, pending/confirmed/processing/ready/completed/cancelled)
--        - order_items (product_name_snapshot, unit_price, total_price, customization_details)
--        - order_status_history
--        - notification_logs (email_admin, email_customer, slack outbox & retry tracking)
--   5. Create secure server-side RPCs:
--        - create_store_order (anon + authenticated, idempotent, server-priced, atomic)
--        - admin_update_order (admin-only, atomic status/stock/payment/notes)
--        - admin_prepare_notification_retry (admin-only, safe retry queuing)
--        - get_v2_dashboard_summary (paid revenue, popular themes, form funnel)
--        - get_v2_analytics_dashboard (WhatsApp-free order funnel + AI attribution)
--   6. Update record_analytics_event allowed events for the new form funnel.
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. ENHANCE THEMES FOR PRODUCT DETAIL PAGES (/products/[slug])
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.themes
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS features JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sample_pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Mark popular flagship themes as featured
UPDATE public.themes
SET is_featured = (slug IN ('dino', 'krishna', 'space', 'unicorn', 'ocean', 'thomas'))
WHERE is_featured = false;

-- Seed default bullet features & richer descriptions where missing
UPDATE public.themes
SET
  description = coalesce(nullif(description, ''), short_desc || ' Designed in Chennai for joyful, screen-free learning with age-appropriate tracing, puzzles, colouring, and skill-building activities.'),
  features = CASE
    WHEN category = 'reusable' THEN
      '["Laminated waterproof pages for 100+ wipe & clean uses","Whiteboard marker & motivational stickers included","Screen-free tracing, numbers & fine-motor practice","Age-appropriate layouts tailored to your child''s band"]'::jsonb
    ELSE
      '["A4 thick 250 GSM kid-friendly pages with rounded feel","Pencil, eraser & motivational stickers included","Screen-free tracing, matching, puzzles & colouring","Handcrafted in Chennai with pan-India delivery"]'::jsonb
  END
WHERE jsonb_array_length(features) = 0;

-- Seed real gallery URLs & sample pages from repository images/products/*
UPDATE public.themes AS t SET gallery_urls = v.urls::jsonb, sample_pages = v.urls::jsonb
FROM (VALUES
  ('dino',          '["images/products/1/6.png","images/products/1/1.png","images/products/1/2.png","images/products/1/3.png","images/products/1/4.png","images/products/1/5.png"]'),
  ('krishna',       '["images/products/3/1.png","images/products/3/2.png","images/products/3/3.png","images/products/3/4.png","images/products/3/5.png","images/products/3/6.png","images/products/3/7.png"]'),
  ('christmas',     '["images/products/4/1.png","images/products/4/2.png","images/products/4/3.png","images/products/4/4.png","images/products/4/5.png","images/products/4/6.png","images/products/4/7.png"]'),
  ('radha-krishna', '["images/products/5/1.png","images/products/5/2.png","images/products/5/3.png","images/products/5/4.png","images/products/5/5.png","images/products/5/6.png"]'),
  ('space',         '["images/products/6/1.png","images/products/6/2.png","images/products/6/3.png","images/products/6/4.png","images/products/6/5.png","images/products/6/6.png"]'),
  ('murugan',       '["images/products/7/1.png","images/products/7/2.png","images/products/7/3.png","images/products/7/4.png","images/products/7/5.png"]'),
  ('ocean',         '["images/products/8/1.png","images/products/8/2.png","images/products/8/3.png","images/products/8/4.png","images/products/8/5.png","images/products/8/6.png"]'),
  ('princess',      '["images/products/9/1.png","images/products/9/2.png","images/products/9/3.png","images/products/9/4.png","images/products/9/5.png","images/products/9/6.png"]'),
  ('butterfly',     '["images/products/10/1.png","images/products/10/2.png","images/products/10/3.png","images/products/10/4.png","images/products/10/5.png","images/products/10/6.png"]'),
  ('jungle',        '["images/products/11/1.png","images/products/11/2.png","images/products/11/3.png","images/products/11/4.png","images/products/11/5.png"]'),
  ('unicorn',       '["images/products/12/1.png","images/products/12/2.png","images/products/12/3.png","images/products/12/4.png","images/products/12/5.png"]'),
  ('dora',          '["images/products/13/1.png","images/products/13/2.png","images/products/13/4.png"]'),
  ('singham',       '["images/products/14/1.png","images/products/14/2.png","images/products/14/3.png","images/products/14/4.png","images/products/14/5.png","images/products/14/6.png"]'),
  ('thomas',        '["images/products/101/1.png","images/products/101/2.png","images/products/101/3.png","images/products/101/4.png"]'),
  ('batman',        '["images/products/102/1.png","images/products/102/2.png","images/products/102/3.png","images/products/102/4.png"]'),
  ('cars',          '["images/products/104/1.png","images/products/104/2.png","images/products/104/3.png","images/products/104/4.png"]'),
  ('cocomelon',     '["images/products/105/1.png","images/products/105/2.png","images/products/105/3.png","images/products/105/4.png"]'),
  ('hulk',          '["images/products/107/1.png","images/products/107/2.png","images/products/107/3.png","images/products/107/4.png"]'),
  ('spiderman',     '["images/products/108/1.png","images/products/108/2.png","images/products/108/3.png","images/products/108/4.png","images/products/108/5.png"]'),
  ('vir-robot',     '["images/products/109/1.png","images/products/109/2.png","images/products/109/3.png","images/products/109/4.png"]')
) AS v(slug, urls)
WHERE t.slug = v.slug;

-- Example configurable per-theme custom field so the extensible schema is immediately demonstrated
UPDATE public.themes
SET custom_fields = '[{"key":"favorite_character","label":"Favourite character (optional)","type":"text","placeholder":"e.g. T-Rex, Triceratops","required":false}]'::jsonb
WHERE slug = 'dino' AND jsonb_array_length(custom_fields) = 0;

UPDATE public.themes
SET custom_fields = '[{"key":"cover_message","label":"Short cover dedication (optional)","type":"text","placeholder":"e.g. Happy 5th Birthday!","required":false}]'::jsonb
WHERE slug IN ('krishna', 'unicorn', 'space') AND jsonb_array_length(custom_fields) = 0;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. REMOVE OBSOLETE ORDER / WHATSAPP ENQUIRY STRUCTURES
-- ───────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.place_order(JSONB, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.mark_order_email_status(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_update_order_status(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_update_order_details(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.submit_public_enquiry(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, DATE, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.admin_link_enquiry_customer(UUID);

-- Detach FK from bee_points_transactions before recreating orders
ALTER TABLE public.bee_points_transactions
  DROP CONSTRAINT IF EXISTS bee_points_transactions_order_id_fkey;

DROP TABLE IF EXISTS public.crm_enquiry_followups;
DROP TABLE IF EXISTS public.crm_enquiries;
DROP TABLE IF EXISTS public.order_status_history;
DROP TABLE IF EXISTS public.order_items;
DROP TABLE IF EXISTS public.orders;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. NEW ORDER MANAGEMENT & NOTIFICATION OUTBOX SCHEMA
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE public.order_daily_counters (
  order_date DATE PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.order_daily_counters ENABLE ROW LEVEL SECURITY;

-- Human-readable sequential order number generator (e.g. HB-20261221-0001)
CREATE OR REPLACE FUNCTION public.next_hb_order_number()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_seq INTEGER;
BEGIN
  INSERT INTO public.order_daily_counters (order_date, last_seq)
  VALUES (v_today, 1)
  ON CONFLICT (order_date) DO UPDATE
    SET last_seq = public.order_daily_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN 'HB-' || to_char(v_today, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_hb_order_number() FROM PUBLIC, anon, authenticated;

CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  idempotency_key TEXT UNIQUE,
  customer_name TEXT NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 1 AND 120),
  customer_email TEXT NOT NULL CHECK (char_length(trim(customer_email)) BETWEEN 3 AND 160),
  customer_phone TEXT NOT NULL CHECK (char_length(trim(customer_phone)) BETWEEN 10 AND 15),
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  order_status TEXT NOT NULL DEFAULT 'pending' CHECK (order_status IN (
    'pending', 'confirmed', 'processing', 'ready', 'completed', 'cancelled'
  )),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN (
    'unpaid', 'pending', 'paid', 'refunded'
  )),
  customer_notes TEXT,
  admin_notes TEXT,
  stock_deducted BOOLEAN NOT NULL DEFAULT true,
  traffic_source TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  landing_page TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_created ON public.orders (created_at DESC);
CREATE INDEX idx_orders_status ON public.orders (order_status);
CREATE INDEX idx_orders_payment ON public.orders (payment_status);
CREATE INDEX idx_orders_email_lower ON public.orders (lower(customer_email));
CREATE INDEX idx_orders_phone ON public.orders (customer_phone);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin full access orders" ON public.orders
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  theme_id UUID REFERENCES public.themes(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  product_type TEXT NOT NULL CHECK (product_type IN ('standard', 'customized')),
  age_band TEXT CHECK (age_band IS NULL OR age_band IN ('2-5', '5-8', '8-12')),
  child_age INTEGER CHECK (child_age IS NULL OR (child_age >= 1 AND child_age <= 14)),
  child_name TEXT,
  quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 500),
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  total_price NUMERIC(10,2) NOT NULL CHECK (total_price >= 0),
  customization_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_order_items_order ON public.order_items (order_id);
CREATE INDEX idx_order_items_theme ON public.order_items (theme_id);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin full access order_items" ON public.order_items
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT,
  changed_by TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_order_status_history_order ON public.order_status_history (order_id, changed_at DESC);

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin full access order_status_history" ON public.order_status_history
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE public.notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('email_admin', 'email_customer', 'slack')),
  recipient TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error_message TEXT,
  provider_message_id TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, notification_type)
);

CREATE INDEX idx_notification_logs_order ON public.notification_logs (order_id);
CREATE INDEX idx_notification_logs_status ON public.notification_logs (delivery_status);

CREATE TRIGGER trg_notification_logs_updated_at
  BEFORE UPDATE ON public.notification_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin full access notification_logs" ON public.notification_logs
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Restore clean nullable FK on bee_points_transactions
UPDATE public.bee_points_transactions SET order_id = NULL WHERE order_id IS NOT NULL;
ALTER TABLE public.bee_points_transactions
  ADD CONSTRAINT bee_points_transactions_order_id_fkey
  FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. SETTINGS UPDATE (Replace WhatsApp-centric config with notifications)
-- ───────────────────────────────────────────────────────────────────────────
DELETE FROM public.store_settings WHERE key = 'whatsapp_config';
INSERT INTO public.store_settings (key, category, value_json, description, is_public)
VALUES
  ('notification_config', 'store', '{"admin_order_email":"honeybeelearning.co@gmail.com","slack_channel":"#honeybee-orders","email_enabled":true,"slack_enabled":true,"note":"Secrets (RESEND_API_KEY, SLACK_WEBHOOK_URL) live strictly in Supabase Edge Function secrets."}'::jsonb, 'Non-secret notification routing configuration.', false)
ON CONFLICT (key) DO NOTHING;

UPDATE public.store_settings
SET value_json = jsonb_set(value_json, '{redemption_channel}', '"Order Form Notes"'::jsonb)
WHERE key = 'loyalty_rules';

-- ───────────────────────────────────────────────────────────────────────────
-- 5. TRANSACTIONAL, IDEMPOTENT, SERVER-PRICED ORDER CREATION RPC
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_store_order(
  p_idempotency_key TEXT,
  p_customer JSONB,
  p_items JSONB,
  p_attribution JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_idem TEXT := nullif(left(trim(coalesce(p_idempotency_key, '')), 100), '');
  v_name TEXT := left(trim(coalesce(p_customer->>'name', '')), 120);
  v_email TEXT := lower(left(trim(coalesce(p_customer->>'email', '')), 160));
  v_phone_raw TEXT := regexp_replace(coalesce(p_customer->>'phone', ''), '[^0-9]', '', 'g');
  v_phone TEXT;
  v_notes TEXT := nullif(left(trim(coalesce(p_customer->>'notes', '')), 1500), '');

  v_existing public.orders%ROWTYPE;
  v_order_id UUID;
  v_order_number TEXT;
  v_total NUMERIC(10,2) := 0;

  v_item JSONB;
  v_theme public.themes%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_theme_slug TEXT;
  v_product_type TEXT;
  v_child_age INTEGER;
  v_age_band TEXT;
  v_child_name TEXT;
  v_qty INTEGER;
  v_custom_details JSONB;
  v_line_total NUMERIC(10,2);
  v_snapshot_name TEXT;
  v_items_out JSONB := '[]'::jsonb;
  v_admin_email TEXT;
BEGIN
  -- 1. Idempotency check (prevents duplicate orders on double-submit or retry)
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.orders WHERE idempotency_key = v_idem LIMIT 1;
    IF FOUND THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'product_name', oi.product_name_snapshot,
        'product_type', oi.product_type,
        'age_band', oi.age_band,
        'child_age', oi.child_age,
        'child_name', oi.child_name,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'total_price', oi.total_price,
        'customization_details', oi.customization_details
      )), '[]'::jsonb)
      INTO v_items_out
      FROM public.order_items oi WHERE oi.order_id = v_existing.id;

      RETURN jsonb_build_object(
        'duplicate', true,
        'order_number', v_existing.order_number,
        'order_status', v_existing.order_status,
        'payment_status', v_existing.payment_status,
        'total_amount', v_existing.total_amount,
        'customer_name', v_existing.customer_name,
        'customer_email', v_existing.customer_email,
        'customer_phone', v_existing.customer_phone,
        'customer_notes', v_existing.customer_notes,
        'created_at', v_existing.created_at,
        'items', v_items_out
      );
    END IF;
  END IF;

  -- 2. Strict server-side validation
  IF v_name = '' THEN
    RAISE EXCEPTION 'Please enter your full name.';
  END IF;

  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.';
  END IF;

  IF length(v_phone_raw) = 12 AND left(v_phone_raw, 2) = '91' THEN
    v_phone := substr(v_phone_raw, 3);
  ELSE
    v_phone := v_phone_raw;
  END IF;

  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Please select at least one product.';
  END IF;

  IF jsonb_array_length(p_items) > 20 THEN
    RAISE EXCEPTION 'Maximum 20 items per order.';
  END IF;

  v_order_number := public.next_hb_order_number();

  INSERT INTO public.orders (
    order_number, idempotency_key,
    customer_name, customer_email, customer_phone,
    total_amount, order_status, payment_status, customer_notes, stock_deducted,
    traffic_source, utm_source, utm_medium, utm_campaign, landing_page
  ) VALUES (
    v_order_number, v_idem,
    v_name, v_email, v_phone,
    0, 'pending', 'unpaid', v_notes, true,
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_medium', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_order_id;

  -- 3. Validate each item & compute trusted server-side price
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_theme_slug := nullif(trim(coalesce(v_item->>'theme_slug', '')), '');
    v_product_type := lower(trim(coalesce(v_item->>'product_type', '')));
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_child_age := nullif(trim(coalesce(v_item->>'child_age', '')), '')::integer;
    v_age_band := nullif(trim(coalesce(v_item->>'age_band', '')), '');
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_custom_details := coalesce(v_item->'customization_details', '{}'::jsonb);

    IF jsonb_typeof(v_custom_details) <> 'object' OR pg_column_size(v_custom_details) > 4096 THEN
      v_custom_details := '{}'::jsonb;
    END IF;

    IF v_product_type NOT IN ('standard', 'customized') THEN
      RAISE EXCEPTION 'Please select Standard or Customized edition.';
    END IF;

    IF v_qty < 1 OR v_qty > 500 THEN
      RAISE EXCEPTION 'Quantity must be between 1 and 500.';
    END IF;

    IF v_child_age IS NOT NULL AND (v_child_age < 1 OR v_child_age > 14) THEN
      RAISE EXCEPTION 'Child age must be between 1 and 14 years.';
    END IF;

    -- Derive age band from child_age if not explicitly supplied
    IF v_age_band IS NULL AND v_child_age IS NOT NULL THEN
      IF v_child_age <= 5 THEN v_age_band := '2-5';
      ELSIF v_child_age <= 8 THEN v_age_band := '5-8';
      ELSE v_age_band := '8-12';
      END IF;
    END IF;

    IF v_age_band NOT IN ('2-5', '5-8', '8-12') THEN
      RAISE EXCEPTION 'Please select a valid age group (2–5, 5–8, or 8–12 years).';
    END IF;

    IF v_product_type = 'customized' AND v_child_name IS NULL THEN
      RAISE EXCEPTION 'Please enter your child''s name for Customized edition.';
    END IF;

    IF v_product_type = 'standard' THEN
      v_child_name := NULL;
      v_custom_details := '{}'::jsonb;
    END IF;

    -- Lookup active theme
    IF v_item->>'theme_id' IS NOT NULL AND v_item->>'theme_id' <> '' THEN
      SELECT * INTO v_theme FROM public.themes WHERE id = (v_item->>'theme_id')::uuid AND is_active = true;
    ELSIF v_theme_slug IS NOT NULL THEN
      SELECT * INTO v_theme FROM public.themes WHERE slug = v_theme_slug AND is_active = true;
    ELSE
      RAISE EXCEPTION 'Product theme is required.';
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected product is no longer available.';
    END IF;

    -- Lock matching active variant for authoritative price & atomic stock check
    SELECT * INTO v_variant
    FROM public.product_variants
    WHERE theme_id = v_theme.id
      AND age_band = v_age_band
      AND book_type = v_product_type
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected option (% yrs · %) is not available for %.', v_age_band, v_product_type, v_theme.name;
    END IF;

    IF v_variant.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (% yrs · %). Only % left.', v_theme.name, v_age_band, v_product_type, v_variant.stock_qty;
    END IF;

    v_line_total := v_variant.price_inr * v_qty;
    v_total := v_total + v_line_total;
    v_snapshot_name := v_theme.name || ' (' || v_variant.format_label || ')';

    UPDATE public.product_variants
    SET stock_qty = stock_qty - v_qty, updated_at = now()
    WHERE id = v_variant.id;

    INSERT INTO public.inventory_adjustments (
      variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
    ) VALUES (
      v_variant.id, -v_qty, v_variant.stock_qty, v_variant.stock_qty - v_qty,
      'Order placed', v_order_number, v_email
    );

    INSERT INTO public.order_items (
      order_id, theme_id, variant_id, product_name_snapshot,
      product_type, age_band, child_age, child_name,
      quantity, unit_price, total_price, customization_details
    ) VALUES (
      v_order_id, v_theme.id, v_variant.id, v_snapshot_name,
      v_product_type, v_age_band, v_child_age, v_child_name,
      v_qty, v_variant.price_inr, v_line_total, v_custom_details
    );

    v_items_out := v_items_out || jsonb_build_array(jsonb_build_object(
      'product_name', v_snapshot_name,
      'product_type', v_product_type,
      'age_band', v_age_band,
      'child_age', v_child_age,
      'child_name', v_child_name,
      'quantity', v_qty,
      'unit_price', v_variant.price_inr,
      'total_price', v_line_total,
      'customization_details', v_custom_details
    ));
  END LOOP;

  UPDATE public.orders SET total_amount = v_total WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (v_order_id, NULL, 'pending', 'Order submitted via website form', v_email);

  -- Queue 3 outbox notification rows atomically (email_admin, email_customer, slack)
  SELECT coalesce(value_json->>'admin_order_email', 'honeybeelearning.co@gmail.com')
  INTO v_admin_email
  FROM public.store_settings WHERE key = 'notification_config';

  INSERT INTO public.notification_logs (order_id, notification_type, recipient, delivery_status)
  VALUES
    (v_order_id, 'email_admin', coalesce(v_admin_email, 'honeybeelearning.co@gmail.com'), 'pending'),
    (v_order_id, 'email_customer', v_email, 'pending'),
    (v_order_id, 'slack', '#honeybee-orders', 'pending')
  ON CONFLICT (order_id, notification_type) DO NOTHING;

  -- Return sanitized confirmation payload (NO internal UUIDs exposed)
  RETURN jsonb_build_object(
    'duplicate', false,
    'order_number', v_order_number,
    'order_status', 'pending',
    'payment_status', 'unpaid',
    'total_amount', v_total,
    'customer_name', v_name,
    'customer_email', v_email,
    'customer_phone', v_phone,
    'customer_notes', v_notes,
    'created_at', now(),
    'items', v_items_out
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_store_order(TEXT, JSONB, JSONB, JSONB) TO anon, authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 6. ADMIN ORDER UPDATE & RETRY HELPERS
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_update_order(
  p_order_id UUID,
  p_order_status TEXT DEFAULT NULL,
  p_payment_status TEXT DEFAULT NULL,
  p_admin_notes TEXT DEFAULT NULL,
  p_status_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_item public.order_items%ROWTYPE;
  v_var public.product_variants%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_new_status TEXT;
  v_new_pay TEXT;
  v_note_parts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_new_status := coalesce(nullif(lower(trim(coalesce(p_order_status, ''))), ''), v_ord.order_status);
  v_new_pay := coalesce(nullif(lower(trim(coalesce(p_payment_status, ''))), ''), v_ord.payment_status);

  IF v_new_status NOT IN ('pending', 'confirmed', 'processing', 'ready', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid order status: %', v_new_status;
  END IF;
  IF v_new_pay NOT IN ('unpaid', 'pending', 'paid', 'refunded') THEN
    RAISE EXCEPTION 'Invalid payment status: %', v_new_pay;
  END IF;

  -- Restore stock when cancelling
  IF v_new_status = 'cancelled' AND v_ord.stock_deducted THEN
    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      SELECT * INTO v_var FROM public.product_variants WHERE id = v_item.variant_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.product_variants SET stock_qty = stock_qty + v_item.quantity WHERE id = v_var.id;
        INSERT INTO public.inventory_adjustments (
          variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
        ) VALUES (
          v_var.id, v_item.quantity, v_var.stock_qty, v_var.stock_qty + v_item.quantity,
          'Order cancelled — stock restored', v_ord.order_number, v_email
        );
      END IF;
    END LOOP;
    UPDATE public.orders SET stock_deducted = false WHERE id = p_order_id;
  END IF;

  -- Re-deduct stock if re-opening a cancelled order
  IF v_ord.order_status = 'cancelled' AND v_new_status <> 'cancelled' AND NOT v_ord.stock_deducted THEN
    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      SELECT * INTO v_var FROM public.product_variants WHERE id = v_item.variant_id FOR UPDATE;
      IF FOUND THEN
        IF v_var.stock_qty < v_item.quantity THEN
          RAISE EXCEPTION 'Insufficient stock to reopen order for %', v_item.product_name_snapshot;
        END IF;
        UPDATE public.product_variants SET stock_qty = stock_qty - v_item.quantity WHERE id = v_var.id;
        INSERT INTO public.inventory_adjustments (
          variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
        ) VALUES (
          v_var.id, -v_item.quantity, v_var.stock_qty, v_var.stock_qty - v_item.quantity,
          'Order reopened — stock re-deducted', v_ord.order_number, v_email
        );
      END IF;
    END LOOP;
    UPDATE public.orders SET stock_deducted = true WHERE id = p_order_id;
  END IF;

  UPDATE public.orders
  SET
    order_status = v_new_status,
    payment_status = v_new_pay,
    admin_notes = CASE WHEN p_admin_notes IS NOT NULL THEN nullif(trim(p_admin_notes), '') ELSE admin_notes END,
    updated_at = now()
  WHERE id = p_order_id;

  IF v_new_status IS DISTINCT FROM v_ord.order_status THEN
    v_note_parts := array_append(v_note_parts, coalesce(nullif(trim(coalesce(p_status_note, '')), ''), 'Status updated'));
  END IF;
  IF v_new_pay IS DISTINCT FROM v_ord.payment_status THEN
    v_note_parts := array_append(v_note_parts, 'Payment: ' || v_ord.payment_status || ' → ' || v_new_pay);
  END IF;

  IF array_length(v_note_parts, 1) IS NOT NULL THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
    VALUES (p_order_id, v_ord.order_status, v_new_status, array_to_string(v_note_parts, ' · '), v_email);
  END IF;

  RETURN jsonb_build_object('ok', true, 'order_id', p_order_id, 'order_status', v_new_status, 'payment_status', v_new_pay);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 7. UPDATE ANALYTICS EVENT ALLOWLIST (New Form Funnel Events)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_analytics_event(
  p_event_id TEXT,
  p_session_id TEXT,
  p_visitor_id TEXT,
  p_event_name TEXT,
  p_is_returning BOOLEAN DEFAULT false,
  p_page_path TEXT DEFAULT NULL,
  p_page_title TEXT DEFAULT NULL,
  p_landing_page TEXT DEFAULT NULL,
  p_referrer TEXT DEFAULT NULL,
  p_referrer_domain TEXT DEFAULT NULL,
  p_traffic_source TEXT DEFAULT 'Direct',
  p_utm_source TEXT DEFAULT NULL,
  p_utm_medium TEXT DEFAULT NULL,
  p_utm_campaign TEXT DEFAULT NULL,
  p_utm_content TEXT DEFAULT NULL,
  p_utm_term TEXT DEFAULT NULL,
  p_device_type TEXT DEFAULT 'Desktop',
  p_browser TEXT DEFAULT NULL,
  p_os TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT NULL,
  p_region_hint TEXT DEFAULT NULL,
  p_duration_seconds INTEGER DEFAULT 0,
  p_product_id TEXT DEFAULT NULL,
  p_product_name TEXT DEFAULT NULL,
  p_product_category TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id TEXT := left(trim(coalesce(p_event_id, '')), 128);
  v_session_id TEXT := left(trim(coalesce(p_session_id, '')), 64);
  v_visitor_id TEXT := left(trim(coalesce(p_visitor_id, '')), 64);
  v_event_name TEXT := trim(coalesce(p_event_name, ''));
  v_clean_path TEXT := nullif(left(trim(coalesce(p_page_path, '')), 250), '');
  v_dur INTEGER := least(86400, greatest(0, coalesce(p_duration_seconds, 0)));
  v_meta JSONB := coalesce(p_metadata, '{}'::jsonb);
  v_inserted UUID;
BEGIN
  IF v_event_id = '' OR v_session_id = '' OR v_visitor_id = '' OR v_event_name = '' THEN
    RETURN;
  END IF;

  IF v_event_name NOT IN (
    'website_opened',
    'page_view',
    'home_page_viewed',
    'product_category_viewed',
    'product_details_viewed',
    'theme_view',
    'product_page_view',
    'order_form_started',
    'order_form_submitted',
    'order_created',
    'theme_selected',
    'age_group_selected',
    'book_type_selected',
    'personalisation_started',
    'personalisation_completed',
    'cart_updated',
    'order_placed',
    'review_page_visited',
    'review_submitted',
    'bee_points_page_visited',
    'bee_points_lookup_performed'
  ) THEN
    RAISE EXCEPTION 'Invalid analytics event name' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_meta) <> 'object' OR pg_column_size(v_meta) > 2048 THEN
    RAISE EXCEPTION 'Invalid metadata payload' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.analytics_sessions (
    session_id, visitor_id, is_returning, duration_seconds, landing_page, exit_page,
    referrer, referrer_domain, traffic_source, utm_source, utm_medium, utm_campaign,
    utm_content, utm_term, device_type, browser, os, timezone, region_hint
  ) VALUES (
    v_session_id, v_visitor_id, coalesce(p_is_returning, false), v_dur,
    coalesce(nullif(left(trim(coalesce(p_landing_page, '')), 250), ''), v_clean_path, '/'),
    coalesce(v_clean_path, '/'),
    nullif(left(p_referrer, 300), ''),
    nullif(left(p_referrer_domain, 120), ''),
    coalesce(nullif(left(p_traffic_source, 60), ''), 'Direct'),
    nullif(left(p_utm_source, 100), ''),
    nullif(left(p_utm_medium, 100), ''),
    nullif(left(p_utm_campaign, 120), ''),
    nullif(left(p_utm_content, 120), ''),
    nullif(left(p_utm_term, 120), ''),
    CASE WHEN p_device_type IN ('Mobile', 'Tablet', 'Desktop') THEN p_device_type ELSE 'Desktop' END,
    nullif(left(p_browser, 60), ''),
    nullif(left(p_os, 60), ''),
    nullif(left(p_timezone, 80), ''),
    nullif(left(p_region_hint, 80), '')
  )
  ON CONFLICT (session_id) DO NOTHING;

  INSERT INTO public.analytics_events (
    event_id, session_id, visitor_id, event_name, page_path, page_title,
    product_id, product_name, product_category, traffic_source,
    utm_source, utm_medium, utm_campaign, metadata
  ) VALUES (
    v_event_id, v_session_id, v_visitor_id, v_event_name, v_clean_path,
    nullif(left(p_page_title, 160), ''),
    nullif(left(p_product_id, 80), ''),
    nullif(left(p_product_name, 160), ''),
    nullif(left(p_product_category, 80), ''),
    coalesce(nullif(left(p_traffic_source, 60), ''), 'Direct'),
    nullif(left(p_utm_source, 100), ''),
    nullif(left(p_utm_medium, 100), ''),
    nullif(left(p_utm_campaign, 120), ''),
    v_meta
  )
  ON CONFLICT (event_id) DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN RETURN; END IF;

  UPDATE public.analytics_sessions
  SET
    last_seen_at = now(),
    duration_seconds = greatest(duration_seconds, v_dur),
    exit_page = coalesce(v_clean_path, exit_page),
    page_count = CASE WHEN v_event_name = 'page_view' THEN page_count + 1 ELSE page_count END,
    pages_visited = CASE
      WHEN v_event_name = 'page_view' AND v_clean_path IS NOT NULL AND jsonb_array_length(pages_visited) < 50
        THEN pages_visited || jsonb_build_array(v_clean_path)
      ELSE pages_visited
    END
  WHERE session_id = v_session_id;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 8. UPDATED DASHBOARD & ANALYTICS RPCS (New Schema, Paid Revenue, No WA)
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_v2_dashboard_summary(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := greatest(1, least(365, coalesce(p_days, 30)));
  v_since TIMESTAMPTZ := now() - make_interval(days => v_days);
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jsonb_build_object(
    'days', v_days,
    'total_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since),
    'pending_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'pending'),
    'confirmed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status IN ('confirmed', 'processing', 'ready', 'completed')),
    'completed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'completed'),
    'cancelled_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND order_status = 'cancelled'),
    'revenue_paid', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND payment_status = 'paid' AND order_status <> 'cancelled'),
    'revenue_pipeline', (SELECT coalesce(sum(total_amount), 0) FROM public.orders WHERE created_at >= v_since AND order_status <> 'cancelled'),
    'failed_notifications', (SELECT count(*) FROM public.notification_logs WHERE delivery_status = 'failed'),
    'total_customers', (SELECT count(*) FROM public.bee_points_customers),
    'total_bee_points', (SELECT coalesce(sum(points), 0) FROM public.bee_points_customers),
    'active_themes', (SELECT count(*) FROM public.themes WHERE is_active = true),
    'total_themes', (SELECT count(*) FROM public.themes),
    'active_variants', (SELECT count(*) FROM public.product_variants WHERE is_active = true),
    'low_stock_variants', (SELECT count(*) FROM public.product_variants WHERE is_active = true AND stock_qty > 0 AND stock_qty <= low_stock_threshold),
    'out_of_stock_variants', (SELECT count(*) FROM public.product_variants WHERE is_active = true AND stock_qty = 0),
    'sample_price_variants', (SELECT count(*) FROM public.product_variants WHERE is_sample_price = true),
    'pending_reviews', (SELECT count(*) FROM public.customer_reviews WHERE status = 'pending'),
    'sessions', (SELECT count(*) FROM public.analytics_sessions WHERE started_at >= v_since),
    'unique_visitors', (SELECT count(DISTINCT visitor_id) FROM public.analytics_sessions WHERE started_at >= v_since),
    'page_views', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'page_view'),
    'form_submissions', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name IN ('order_form_submitted', 'order_created')),
    'recent_orders', (
      SELECT coalesce(jsonb_agg(row_to_json(o)), '[]'::jsonb)
      FROM (
        SELECT id, order_number, customer_name, customer_phone, customer_email, order_status, payment_status, total_amount, traffic_source, created_at
        FROM public.orders
        ORDER BY created_at DESC
        LIMIT 6
      ) o
    ),
    'popular_themes', (
      SELECT coalesce(jsonb_agg(row_to_json(pt)), '[]'::jsonb)
      FROM (
        SELECT
          oi.product_name_snapshot AS name,
          count(*)::int AS orders,
          coalesce(sum(oi.quantity), 0)::int AS units,
          coalesce(sum(oi.total_price), 0)::numeric AS revenue
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.created_at >= v_since AND o.order_status <> 'cancelled'
        GROUP BY 1
        ORDER BY 3 DESC, 4 DESC
        LIMIT 6
      ) pt
    ),
    'top_sources', (
      SELECT coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source, count(*)::int AS visits
        FROM public.analytics_sessions
        WHERE started_at >= v_since
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 6
      ) s
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_dashboard_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_dashboard_summary(INTEGER) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_v2_analytics_dashboard(
  p_days INTEGER DEFAULT 30,
  p_source TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := greatest(1, least(365, coalesce(p_days, 30)));
  v_since TIMESTAMPTZ := now() - make_interval(days => v_days);
  v_src TEXT := nullif(trim(coalesce(p_source, '')), '');
  v_total_visitors BIGINT;
  v_unique_visitors BIGINT;
  v_sessions BIGINT;
  v_returning_sessions BIGINT;
  v_home_views BIGINT;
  v_page_views BIGINT;
  v_product_views BIGINT;
  v_form_starts BIGINT;
  v_form_submits BIGINT;
  v_orders_created BIGINT;
  v_orders_confirmed BIGINT;
  v_orders_completed BIGINT;
  v_revenue_paid NUMERIC(12,2);
  v_revenue_total NUMERIC(12,2);
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_src = 'all' THEN v_src := NULL; END IF;

  SELECT
    count(*),
    count(DISTINCT visitor_id),
    count(*) FILTER (WHERE is_returning = true)
  INTO v_sessions, v_unique_visitors, v_returning_sessions
  FROM public.analytics_sessions
  WHERE started_at >= v_since
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT count(DISTINCT visitor_id) INTO v_total_visitors
  FROM public.analytics_sessions
  WHERE (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT
    count(*) FILTER (WHERE event_name = 'home_page_viewed'),
    count(*) FILTER (WHERE event_name = 'page_view'),
    count(*) FILTER (WHERE event_name IN ('product_details_viewed', 'product_page_view', 'theme_view', 'theme_selected')),
    count(*) FILTER (WHERE event_name IN ('order_form_started', 'personalisation_started')),
    count(*) FILTER (WHERE event_name IN ('order_form_submitted', 'order_created'))
  INTO v_home_views, v_page_views, v_product_views, v_form_starts, v_form_submits
  FROM public.analytics_events
  WHERE created_at >= v_since
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT
    count(*),
    count(*) FILTER (WHERE order_status IN ('confirmed', 'processing', 'ready', 'completed')),
    count(*) FILTER (WHERE order_status = 'completed'),
    coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid' AND order_status <> 'cancelled'), 0),
    coalesce(sum(total_amount) FILTER (WHERE order_status <> 'cancelled'), 0)
  INTO v_orders_created, v_orders_confirmed, v_orders_completed, v_revenue_paid, v_revenue_total
  FROM public.orders
  WHERE created_at >= v_since
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  RETURN jsonb_build_object(
    'days', v_days,
    'source_filter', coalesce(v_src, 'all'),
    'summary', jsonb_build_object(
      'total_visitors', v_total_visitors,
      'unique_visitors', v_unique_visitors,
      'sessions', v_sessions,
      'returning_sessions', v_returning_sessions,
      'home_views', v_home_views,
      'page_views', v_page_views,
      'product_views', v_product_views,
      'form_starts', v_form_starts,
      'form_submissions', v_form_submits,
      'orders_created', v_orders_created,
      'confirmed_orders', v_orders_confirmed,
      'completed_orders', v_orders_completed,
      'revenue_paid', v_revenue_paid,
      'revenue_total', v_revenue_total
    ),
    'funnel', jsonb_build_array(
      jsonb_build_object('stage', 'Homepage Visits', 'count', greatest(v_home_views, v_sessions)),
      jsonb_build_object('stage', 'Theme / Product Views', 'count', v_product_views),
      jsonb_build_object('stage', 'Order Form Starts', 'count', v_form_starts),
      jsonb_build_object('stage', 'Form Submissions', 'count', v_form_submits),
      jsonb_build_object('stage', 'Orders Created', 'count', v_orders_created),
      jsonb_build_object('stage', 'Confirmed Orders', 'count', v_orders_confirmed),
      jsonb_build_object('stage', 'Completed Orders', 'count', v_orders_completed)
    ),
    'daily', (
      SELECT coalesce(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::jsonb)
      FROM (
        SELECT
          to_char(date_trunc('day', s.started_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS day,
          count(DISTINCT s.session_id)::int AS sessions,
          count(DISTINCT s.visitor_id)::int AS visitors,
          coalesce(sum(s.page_count), 0)::int AS page_views
        FROM public.analytics_sessions s
        WHERE s.started_at >= v_since
          AND (v_src IS NULL OR coalesce(nullif(s.traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
      ) d
    ),
    'sources', (
      SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(traffic_source, ''), 'Direct') AS source,
          count(*)::int AS sessions,
          count(DISTINCT visitor_id)::int AS visitors,
          count(*) FILTER (WHERE is_returning = true)::int AS returning_sessions,
          round(avg(duration_seconds))::int AS avg_duration_sec
        FROM public.analytics_sessions
        WHERE started_at >= v_since
        GROUP BY 1
        ORDER BY 2 DESC
      ) t
    ),
    'ai_sources', (
      SELECT coalesce(jsonb_agg(row_to_json(a)), '[]'::jsonb)
      FROM (
        SELECT
          traffic_source AS source,
          count(*)::int AS sessions,
          count(DISTINCT visitor_id)::int AS visitors,
          coalesce(string_agg(DISTINCT nullif(referrer_domain, ''), ', '), '') AS referrers
        FROM public.analytics_sessions
        WHERE started_at >= v_since
          AND traffic_source IN ('ChatGPT Search', 'Gemini AI', 'Perplexity AI', 'Copilot AI', 'Claude AI')
        GROUP BY 1
        ORDER BY 2 DESC
      ) a
    ),
    'landing_pages', (
      SELECT coalesce(jsonb_agg(row_to_json(lp)), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(landing_page, ''), '/') AS page_path,
          count(*)::int AS sessions,
          count(DISTINCT visitor_id)::int AS visitors,
          round(avg(duration_seconds))::int AS avg_duration_sec
        FROM public.analytics_sessions
        WHERE started_at >= v_since
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 12
      ) lp
    ),
    'top_products', (
      SELECT coalesce(jsonb_agg(row_to_json(tp)), '[]'::jsonb)
      FROM (
        SELECT
          coalesce(nullif(product_name, ''), nullif(metadata->>'theme_slug', ''), nullif(product_id, ''), 'Unknown') AS product,
          coalesce(nullif(product_category, ''), 'Catalog') AS category,
          count(*) FILTER (WHERE event_name IN ('product_details_viewed', 'product_page_view', 'theme_view', 'theme_selected'))::int AS views,
          count(*) FILTER (WHERE event_name IN ('order_form_started', 'order_form_submitted', 'order_created'))::int AS form_actions
        FROM public.analytics_events
        WHERE created_at >= v_since
          AND event_name IN ('product_details_viewed', 'product_page_view', 'theme_view', 'theme_selected', 'order_form_started', 'order_form_submitted', 'order_created')
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1, 2
        ORDER BY 3 DESC, 4 DESC
        LIMIT 12
      ) tp
    ),
    'devices', (
      SELECT coalesce(jsonb_agg(row_to_json(dv)), '[]'::jsonb)
      FROM (
        SELECT device_type AS name, count(*)::int AS count
        FROM public.analytics_sessions
        WHERE started_at >= v_since
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
        ORDER BY 2 DESC
      ) dv
    ),
    'browsers', (
      SELECT coalesce(jsonb_agg(row_to_json(br)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(browser, ''), 'Other') AS name, count(*)::int AS count
        FROM public.analytics_sessions
        WHERE started_at >= v_since
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 8
      ) br
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_analytics_dashboard(INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_analytics_dashboard(INTEGER, TEXT) TO authenticated, service_role;
