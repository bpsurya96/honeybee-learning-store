-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store (v2) — Fresh Supabase Database Schema
-- Run in your NEW Supabase project → SQL Editor (never on the legacy v1 DB).
--
-- Includes:
--   1. Admin allowlist & Google OAuth helper (is_hbl_admin)
--   2. Bee Points (schema-compatible with v1 for easy CSV carryover)
--   3. Catalog & Inventory Management (themes, product_variants, adjustments)
--   4. Unchanged legacy catalog reference (Divine Stories, Ocean Kits, Return Gifts)
--   5. Private Storage bucket for children's photos (never public)
--   6. Cart/Orders (no online payment, server-side pricing, atomic stock)
--   7. Privacy-safe Analytics (UTMs, AI referrals, new selection funnel events)
--   8. Customer Reviews with moderation
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. ADMIN ALLOWLIST & AUTH HELPER (Google OAuth authenticated emails)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_allowlist (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('owner', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.admin_allowlist (email, role)
VALUES
  ('bpsurya96@gmail.com', 'owner'),
  ('honeybeelearning@gmail.com', 'admin'),
  ('natcha@honeybeelearning.co', 'admin')
ON CONFLICT (email) DO NOTHING;

ALTER TABLE public.admin_allowlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read own allowlist row" ON public.admin_allowlist;
CREATE POLICY "Admin read own allowlist row" ON public.admin_allowlist
  FOR SELECT TO authenticated
  USING (lower(email) = lower(coalesce(auth.jwt()->>'email', '')));

CREATE OR REPLACE FUNCTION public.is_hbl_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.role() = 'authenticated'
    AND EXISTS (
      SELECT 1
      FROM public.admin_allowlist a
      WHERE lower(a.email) = lower(coalesce(auth.jwt()->>'email', ''))
    );
$$;

REVOKE ALL ON FUNCTION public.is_hbl_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hbl_admin() TO authenticated, service_role;

-- Helper for updated_at triggers
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. BEE POINTS (carryover-compatible with v1 database)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.bee_points_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  mobile TEXT UNIQUE NOT NULL,
  email TEXT,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  total_orders INTEGER NOT NULL DEFAULT 0 CHECK (total_orders >= 0),
  total_spent NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  delivery_address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_customers_email ON public.bee_points_customers (lower(email));
CREATE INDEX IF NOT EXISTS idx_bp_customers_auth_uid ON public.bee_points_customers (auth_user_id);

DROP TRIGGER IF EXISTS trg_bp_customers_updated_at ON public.bee_points_customers;
CREATE TRIGGER trg_bp_customers_updated_at
  BEFORE UPDATE ON public.bee_points_customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.bee_points_customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access bee_points_customers" ON public.bee_points_customers;
CREATE POLICY "Admin full access bee_points_customers" ON public.bee_points_customers
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.bee_points_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.bee_points_customers(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('earn', 'redeem', 'adjust', 'refund', 'reversal', 'expired')),
  points_delta INTEGER NOT NULL,
  order_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  order_ref TEXT,
  order_id UUID,
  product_category TEXT,
  traffic_source TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_tx_customer ON public.bee_points_transactions (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bp_tx_order_ref ON public.bee_points_transactions (order_ref);

ALTER TABLE public.bee_points_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access bp_transactions" ON public.bee_points_transactions;
CREATE POLICY "Admin full access bp_transactions" ON public.bee_points_transactions
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Public masked leaderboard (no phone numbers or emails exposed)
CREATE OR REPLACE FUNCTION public.get_bee_points_leaderboard()
RETURNS TABLE (
  masked_name TEXT,
  points INTEGER,
  total_orders INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN position(' ' in trim(name)) > 0 THEN
        split_part(trim(name), ' ', 1) || ' ' || left(split_part(trim(name), ' ', 2), 1) || '.'
      ELSE trim(name)
    END AS masked_name,
    points,
    total_orders
  FROM public.bee_points_customers
  ORDER BY points DESC
  LIMIT 5;
$$;

-- Public mobile lookup (exact 10 digits)
CREATE OR REPLACE FUNCTION public.lookup_bee_points(p_mobile TEXT)
RETURNS TABLE (
  name TEXT,
  points INTEGER,
  total_orders INTEGER,
  total_spent NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT name, points, total_orders, total_spent
  FROM public.bee_points_customers
  WHERE mobile = regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g')
    AND length(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g')) = 10
  LIMIT 1;
$$;

-- Authenticated customer self-lookup by Google account
CREATE OR REPLACE FUNCTION public.get_my_bee_points()
RETURNS TABLE (
  name TEXT,
  mobile TEXT,
  points INTEGER,
  total_orders INTEGER,
  total_spent NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.name, c.mobile, c.points, c.total_orders, c.total_spent
  FROM public.bee_points_customers c
  WHERE auth.role() = 'authenticated'
    AND (
      c.auth_user_id = auth.uid()
      OR (
        c.email IS NOT NULL
        AND lower(c.email) = lower(coalesce(auth.jwt()->>'email', ''))
      )
    )
  ORDER BY c.updated_at DESC
  LIMIT 1;
$$;

-- Admin atomic Bee Points transaction RPC
CREATE OR REPLACE FUNCTION public.record_bee_points_transaction(
  p_customer_id UUID,
  p_tx_type TEXT,
  p_points_delta INTEGER,
  p_order_amount NUMERIC DEFAULT 0,
  p_order_ref TEXT DEFAULT NULL,
  p_product_category TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust public.bee_points_customers%ROWTYPE;
  v_delta INTEGER;
  v_new_points INTEGER;
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_tx_type NOT IN ('earn', 'redeem', 'adjust', 'refund', 'reversal', 'expired') THEN
    RAISE EXCEPTION 'Invalid transaction type';
  END IF;

  SELECT * INTO v_cust
  FROM public.bee_points_customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF p_tx_type IN ('redeem', 'refund', 'reversal', 'expired') THEN
    v_delta := -abs(coalesce(p_points_delta, 0));
  ELSE
    v_delta := coalesce(p_points_delta, 0);
  END IF;

  IF v_cust.points + v_delta < 0 THEN
    RAISE EXCEPTION 'Insufficient Bee Points balance';
  END IF;

  v_new_points := greatest(0, v_cust.points + v_delta);

  UPDATE public.bee_points_customers
  SET points = v_new_points, updated_at = now()
  WHERE id = v_cust.id;

  INSERT INTO public.bee_points_transactions (
    customer_id, tx_type, points_delta, order_amount, order_ref, product_category, notes
  ) VALUES (
    v_cust.id, p_tx_type, v_delta, greatest(0, coalesce(p_order_amount, 0)),
    nullif(trim(coalesce(p_order_ref, '')), ''),
    nullif(trim(coalesce(p_product_category, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  );

  RETURN jsonb_build_object('customer_id', v_cust.id, 'new_points', v_new_points, 'delta', v_delta);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_bee_points_leaderboard() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lookup_bee_points(TEXT) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_bee_points() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_bee_points() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_bee_points_transaction(UUID, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_bee_points_transaction(UUID, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. CATALOG & INVENTORY MANAGEMENT (Theme → Age Band → Standard / Customized)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.themes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short_desc TEXT,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'activity' CHECK (category IN ('activity', 'reusable', 'learning')),
  badge TEXT,
  image_url TEXT NOT NULL,
  gallery_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  fallback_emoji TEXT DEFAULT '📚',
  sort_order INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_themes_updated_at ON public.themes;
CREATE TRIGGER trg_themes_updated_at
  BEFORE UPDATE ON public.themes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.themes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active themes" ON public.themes;
CREATE POLICY "Public read active themes" ON public.themes
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access themes" ON public.themes;
CREATE POLICY "Admin full access themes" ON public.themes
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  theme_id UUID NOT NULL REFERENCES public.themes(id) ON DELETE CASCADE,
  legacy_product_id TEXT,
  sku TEXT UNIQUE NOT NULL,
  age_band TEXT NOT NULL CHECK (age_band IN ('2-5', '5-8', '8-12')),
  book_type TEXT NOT NULL CHECK (book_type IN ('standard', 'customized')),
  format_label TEXT NOT NULL DEFAULT 'Activity Book',
  pages_info TEXT DEFAULT 'A4 · 50 pages',
  price_inr NUMERIC(10,2) NOT NULL CHECK (price_inr > 0),
  mrp_inr NUMERIC(10,2) CHECK (mrp_inr IS NULL OR mrp_inr >= price_inr),
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  requires_name BOOLEAN NOT NULL DEFAULT false,
  requires_photo BOOLEAN NOT NULL DEFAULT false,
  freebies JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_sample_price BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (theme_id, age_band, book_type),
  CONSTRAINT chk_personalization_matches_type CHECK (
    (book_type = 'customized' AND requires_name = true AND requires_photo = true)
    OR (book_type = 'standard' AND requires_name = false AND requires_photo = false)
  )
);

CREATE INDEX IF NOT EXISTS idx_variants_theme ON public.product_variants (theme_id);
CREATE INDEX IF NOT EXISTS idx_variants_active ON public.product_variants (is_active, age_band, book_type);

DROP TRIGGER IF EXISTS trg_variants_updated_at ON public.product_variants;
CREATE TRIGGER trg_variants_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active variants" ON public.product_variants;
CREATE POLICY "Public read active variants" ON public.product_variants
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access variants" ON public.product_variants;
CREATE POLICY "Admin full access variants" ON public.product_variants
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Unchanged categories authoritative price reference (Divine Stories, Ocean Kits, Return Gifts)
CREATE TABLE IF NOT EXISTS public.legacy_catalog_items (
  id TEXT PRIMARY KEY,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('divine_story', 'ocean_kit', 'return_gift')),
  title TEXT NOT NULL,
  price_inr NUMERIC(10,2) NOT NULL CHECK (price_inr > 0),
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  stock_qty INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.legacy_catalog_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read legacy catalog" ON public.legacy_catalog_items;
CREATE POLICY "Public read legacy catalog" ON public.legacy_catalog_items
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access legacy catalog" ON public.legacy_catalog_items;
CREATE POLICY "Admin full access legacy catalog" ON public.legacy_catalog_items
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Inventory audit log (tracks every manual adjustment, order deduction & cancellation restore)
CREATE TABLE IF NOT EXISTS public.inventory_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  previous_qty INTEGER NOT NULL,
  new_qty INTEGER NOT NULL,
  reason TEXT NOT NULL,
  order_ref TEXT,
  changed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_adj_variant ON public.inventory_adjustments (variant_id, created_at DESC);

ALTER TABLE public.inventory_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read/write inventory_adjustments" ON public.inventory_adjustments;
CREATE POLICY "Admin read/write inventory_adjustments" ON public.inventory_adjustments
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Admin atomic stock adjustment RPC
CREATE OR REPLACE FUNCTION public.admin_adjust_stock(
  p_variant_id UUID,
  p_new_qty INTEGER,
  p_reason TEXT DEFAULT 'Manual inventory update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_var public.product_variants%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_new_qty < 0 THEN
    RAISE EXCEPTION 'Stock quantity cannot be negative';
  END IF;

  SELECT * INTO v_var FROM public.product_variants WHERE id = p_variant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found';
  END IF;

  UPDATE public.product_variants
  SET stock_qty = p_new_qty, updated_at = now()
  WHERE id = p_variant_id;

  INSERT INTO public.inventory_adjustments (
    variant_id, delta, previous_qty, new_qty, reason, changed_by
  ) VALUES (
    p_variant_id, p_new_qty - v_var.stock_qty, v_var.stock_qty, p_new_qty,
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Manual inventory update'),
    v_email
  );

  RETURN jsonb_build_object(
    'variant_id', p_variant_id,
    'previous_qty', v_var.stock_qty,
    'new_qty', p_new_qty,
    'delta', p_new_qty - v_var.stock_qty
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_stock(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_stock(UUID, INTEGER, TEXT) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. PRIVATE CHILD PHOTO STORAGE (Never Public!)
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'child-photos',
  'child-photos',
  false,
  5242880, -- 5 MB max
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- Upload only into authenticated user's own folder: <auth.uid()>/<filename>
DROP POLICY IF EXISTS "Child photo owner upload" ON storage.objects;
CREATE POLICY "Child photo owner upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'child-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Read allowed ONLY for the uploading user OR an allowlisted admin (via signed URL)
DROP POLICY IF EXISTS "Child photo owner or admin read" ON storage.objects;
CREATE POLICY "Child photo owner or admin read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'child-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_hbl_admin()
    )
  );

-- Delete allowed for owner or admin
DROP POLICY IF EXISTS "Child photo owner or admin delete" ON storage.objects;
CREATE POLICY "Child photo owner or admin delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'child-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_hbl_admin()
    )
  );

-- ───────────────────────────────────────────────────────────────────────────
-- 5. ORDERS (Google Login Required, No Payment, Server-Side Pricing & Stock)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_ref TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  customer_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_mobile TEXT NOT NULL,
  delivery_address TEXT,
  delivery_city TEXT,
  delivery_state TEXT,
  delivery_pincode TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'placed' CHECK (status IN (
    'placed', 'confirmed', 'in_progress', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'
  )),
  payment_status TEXT NOT NULL DEFAULT 'pending_manual' CHECK (payment_status IN (
    'pending_manual', 'paid', 'refunded'
  )),
  subtotal_inr NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (subtotal_inr >= 0),
  total_inr NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (total_inr >= 0),
  traffic_source TEXT,
  utm_campaign TEXT,
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  email_notified_at TIMESTAMPTZ,
  stock_deducted BOOLEAN NOT NULL DEFAULT true,
  points_earned INTEGER NOT NULL DEFAULT 0 CHECK (points_earned >= 0),
  points_credited BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON public.orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON public.orders (created_at DESC);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customer read own orders" ON public.orders;
CREATE POLICY "Customer read own orders" ON public.orders
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_hbl_admin());

DROP POLICY IF EXISTS "Admin full access orders" ON public.orders;
CREATE POLICY "Admin full access orders" ON public.orders
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('book_variant', 'divine_story', 'ocean_kit', 'return_gift')),
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  legacy_item_id TEXT REFERENCES public.legacy_catalog_items(id) ON DELETE SET NULL,
  theme_slug TEXT,
  title TEXT NOT NULL,
  age_band TEXT CHECK (age_band IS NULL OR age_band IN ('2-5', '5-8', '8-12')),
  book_type TEXT CHECK (book_type IS NULL OR book_type IN ('standard', 'customized')),
  quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 500),
  unit_price_inr NUMERIC(10,2) NOT NULL CHECK (unit_price_inr >= 0),
  line_total_inr NUMERIC(10,2) NOT NULL CHECK (line_total_inr >= 0),
  child_name TEXT,
  child_photo_path TEXT, -- Private storage path only (<uid>/<file>), NEVER a public URL
  personalization_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items (order_id);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customer read own order items" ON public.order_items;
CREATE POLICY "Customer read own order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND (o.user_id = auth.uid() OR public.is_hbl_admin())
    )
  );

DROP POLICY IF EXISTS "Admin full access order_items" ON public.order_items;
CREATE POLICY "Admin full access order_items" ON public.order_items
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT,
  changed_by TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access order_status_history" ON public.order_status_history;
CREATE POLICY "Admin full access order_status_history" ON public.order_status_history
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

DROP POLICY IF EXISTS "Customer read own status history" ON public.order_status_history;
CREATE POLICY "Customer read own status history" ON public.order_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );

-- Authoritative server-side order placement RPC (no payment, atomic stock)
CREATE OR REPLACE FUNCTION public.place_order(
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
  v_uid UUID := auth.uid();
  v_email TEXT := lower(trim(coalesce(auth.jwt()->>'email', '')));
  v_name TEXT := trim(coalesce(p_customer->>'name', ''));
  v_mobile TEXT := regexp_replace(coalesce(p_customer->>'mobile', ''), '[^0-9]', '', 'g');
  v_address TEXT := nullif(trim(coalesce(p_customer->>'address', '')), '');
  v_city TEXT := nullif(trim(coalesce(p_customer->>'city', '')), '');
  v_state TEXT := nullif(trim(coalesce(p_customer->>'state', '')), '');
  v_pincode TEXT := nullif(trim(coalesce(p_customer->>'pincode', '')), '');
  v_notes TEXT := nullif(trim(coalesce(p_customer->>'notes', '')), '');

  v_order_id UUID;
  v_order_ref TEXT;
  v_subtotal NUMERIC(10,2) := 0;
  v_item JSONB;
  v_kind TEXT;
  v_qty INTEGER;
  v_variant public.product_variants%ROWTYPE;
  v_theme public.themes%ROWTYPE;
  v_legacy public.legacy_catalog_items%ROWTYPE;
  v_child_name TEXT;
  v_photo_path TEXT;
  v_line_total NUMERIC(10,2);
  v_items_summary JSONB := '[]'::jsonb;
BEGIN
  IF auth.role() <> 'authenticated' OR v_uid IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'Please sign in with Google to place an order.';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Customer name is required.';
  END IF;

  IF length(v_mobile) <> 10 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit WhatsApp/mobile number.';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty.';
  END IF;

  IF jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'Maximum 30 line items per order.';
  END IF;

  v_order_ref := 'HBL2-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYMMDD') || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));

  INSERT INTO public.orders (
    order_ref, user_id, customer_email, customer_name, customer_mobile,
    delivery_address, delivery_city, delivery_state, delivery_pincode, notes,
    status, payment_status, subtotal_inr, total_inr,
    traffic_source, utm_campaign, email_status, stock_deducted
  )
  VALUES (
    v_order_ref, v_uid, v_email, v_name, v_mobile,
    v_address, v_city, v_state, v_pincode, v_notes,
    'placed', 'pending_manual', 0, 0,
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    'pending', true
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_kind := coalesce(v_item->>'item_kind', 'book_variant');
    v_qty := greatest(1, least(500, coalesce((v_item->>'quantity')::integer, 1)));
    v_child_name := nullif(left(trim(coalesce(v_item->>'child_name', '')), 60), '');
    v_photo_path := nullif(trim(coalesce(v_item->>'child_photo_path', '')), '');

    IF v_kind = 'book_variant' THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = (v_item->>'variant_id')::uuid
      FOR UPDATE;

      IF NOT FOUND OR NOT v_variant.is_active THEN
        RAISE EXCEPTION 'Selected book variant is no longer available.';
      END IF;

      SELECT * INTO v_theme FROM public.themes WHERE id = v_variant.theme_id;
      IF NOT FOUND OR NOT v_theme.is_active THEN
        RAISE EXCEPTION 'Selected theme is no longer available.';
      END IF;

      IF v_variant.stock_qty < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for % (% yrs, %). Only % left.',
          v_theme.name, v_variant.age_band, v_variant.book_type, v_variant.stock_qty;
      END IF;

      IF v_variant.book_type = 'customized' THEN
        IF v_child_name IS NULL THEN
          RAISE EXCEPTION 'Child name is required for customized book: %', v_theme.name;
        END IF;
        IF v_photo_path IS NULL OR split_part(v_photo_path, '/', 1) <> v_uid::text THEN
          RAISE EXCEPTION 'Valid private child photo upload is required for customized book: %', v_theme.name;
        END IF;
      ELSE
        v_child_name := NULL;
        v_photo_path := NULL;
      END IF;

      v_line_total := v_variant.price_inr * v_qty;
      v_subtotal := v_subtotal + v_line_total;

      UPDATE public.product_variants
      SET stock_qty = stock_qty - v_qty, updated_at = now()
      WHERE id = v_variant.id;

      INSERT INTO public.inventory_adjustments (
        variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
      ) VALUES (
        v_variant.id, -v_qty, v_variant.stock_qty, v_variant.stock_qty - v_qty,
        'Order placed', v_order_ref, v_email
      );

      INSERT INTO public.order_items (
        order_id, item_kind, variant_id, theme_slug, title, age_band, book_type,
        quantity, unit_price_inr, line_total_inr, child_name, child_photo_path, personalization_notes
      ) VALUES (
        v_order_id, 'book_variant', v_variant.id, v_theme.slug,
        v_theme.name || ' (' || v_variant.format_label || ')',
        v_variant.age_band, v_variant.book_type,
        v_qty, v_variant.price_inr, v_line_total,
        v_child_name, v_photo_path,
        nullif(left(trim(coalesce(v_item->>'personalization_notes', '')), 400), '')
      );

      v_items_summary := v_items_summary || jsonb_build_array(jsonb_build_object(
        'title', v_theme.name || ' (' || v_variant.age_band || ' yrs · ' || v_variant.book_type || ')',
        'quantity', v_qty,
        'unit_price_inr', v_variant.price_inr,
        'line_total_inr', v_line_total,
        'requires_photo', (v_variant.book_type = 'customized'),
        'has_photo', (v_photo_path IS NOT NULL)
      ));

    ELSIF v_kind IN ('divine_story', 'ocean_kit', 'return_gift') THEN
      SELECT * INTO v_legacy
      FROM public.legacy_catalog_items
      WHERE id = v_item->>'legacy_item_id' AND item_kind = v_kind;

      IF NOT FOUND OR NOT v_legacy.is_active THEN
        RAISE EXCEPTION 'Product is no longer available.';
      END IF;

      IF v_kind = 'return_gift' AND v_qty < 10 THEN
        RAISE EXCEPTION 'Return gift packs require a minimum quantity of 10 sets.';
      END IF;

      v_line_total := v_legacy.price_inr * v_qty;
      v_subtotal := v_subtotal + v_line_total;

      INSERT INTO public.order_items (
        order_id, item_kind, legacy_item_id, title, quantity,
        unit_price_inr, line_total_inr, child_name, personalization_notes
      ) VALUES (
        v_order_id, v_kind, v_legacy.id, v_legacy.title, v_qty,
        v_legacy.price_inr, v_line_total, v_child_name,
        nullif(left(trim(coalesce(v_item->>'personalization_notes', '')), 400), '')
      );

      v_items_summary := v_items_summary || jsonb_build_array(jsonb_build_object(
        'title', v_legacy.title,
        'quantity', v_qty,
        'unit_price_inr', v_legacy.price_inr,
        'line_total_inr', v_line_total,
        'requires_photo', false,
        'has_photo', false
      ));
    ELSE
      RAISE EXCEPTION 'Unsupported item kind: %', v_kind;
    END IF;
  END LOOP;

  UPDATE public.orders
  SET subtotal_inr = v_subtotal, total_inr = v_subtotal
  WHERE id = v_order_id;

  INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
  VALUES (v_order_id, NULL, 'placed', 'Order placed on storefront (pending email & confirmation)', v_email);

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_ref', v_order_ref,
    'total_inr', v_subtotal,
    'customer_email', v_email,
    'items', v_items_summary
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_order(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_order(JSONB, JSONB, JSONB) TO authenticated, service_role;

-- Update email notification status after FormSubmit AJAX call
CREATE OR REPLACE FUNCTION public.mark_order_email_status(
  p_order_id UUID,
  p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_status NOT IN ('sent', 'failed') THEN
    RAISE EXCEPTION 'Invalid email status';
  END IF;

  UPDATE public.orders
  SET
    email_status = p_status,
    email_notified_at = CASE WHEN p_status = 'sent' THEN now() ELSE email_notified_at END
  WHERE id = p_order_id
    AND (user_id = auth.uid() OR public.is_hbl_admin());
END;
$$;

REVOKE ALL ON FUNCTION public.mark_order_email_status(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_order_email_status(UUID, TEXT) TO authenticated, service_role;

-- Admin order status change RPC with automatic stock restore on cancellation
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_order_id UUID,
  p_new_status TEXT,
  p_note TEXT DEFAULT NULL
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
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_new_status NOT IN ('placed', 'confirmed', 'in_progress', 'ready_to_ship', 'shipped', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid order status';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  -- Restore stock when cancelling a stock-deducted order
  IF p_new_status = 'cancelled' AND v_ord.stock_deducted THEN
    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      SELECT * INTO v_var FROM public.product_variants WHERE id = v_item.variant_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.product_variants SET stock_qty = stock_qty + v_item.quantity WHERE id = v_var.id;
        INSERT INTO public.inventory_adjustments (
          variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
        ) VALUES (
          v_var.id, v_item.quantity, v_var.stock_qty, v_var.stock_qty + v_item.quantity,
          'Order cancelled — stock restored', v_ord.order_ref, v_email
        );
      END IF;
    END LOOP;
    UPDATE public.orders SET stock_deducted = false WHERE id = p_order_id;
  END IF;

  -- Re-deduct stock if admin re-opens a cancelled order
  IF v_ord.status = 'cancelled' AND p_new_status <> 'cancelled' AND NOT v_ord.stock_deducted THEN
    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = p_order_id AND variant_id IS NOT NULL
    LOOP
      SELECT * INTO v_var FROM public.product_variants WHERE id = v_item.variant_id FOR UPDATE;
      IF FOUND THEN
        IF v_var.stock_qty < v_item.quantity THEN
          RAISE EXCEPTION 'Insufficient stock to reopen order for %', v_item.title;
        END IF;
        UPDATE public.product_variants SET stock_qty = stock_qty - v_item.quantity WHERE id = v_var.id;
        INSERT INTO public.inventory_adjustments (
          variant_id, delta, previous_qty, new_qty, reason, order_ref, changed_by
        ) VALUES (
          v_var.id, -v_item.quantity, v_var.stock_qty, v_var.stock_qty - v_item.quantity,
          'Order reopened — stock re-deducted', v_ord.order_ref, v_email
        );
      END IF;
    END LOOP;
    UPDATE public.orders SET stock_deducted = true WHERE id = p_order_id;
  END IF;

  UPDATE public.orders SET status = p_new_status, updated_at = now() WHERE id = p_order_id;

  IF v_ord.status IS DISTINCT FROM p_new_status THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
    VALUES (p_order_id, v_ord.status, p_new_status, coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Updated from Admin'), v_email);
  END IF;

  RETURN jsonb_build_object('order_id', p_order_id, 'status', p_new_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_order_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(UUID, TEXT, TEXT) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 6. ANALYTICS (Preserves v1 tracking + adds v2 selection funnel events)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_sessions (
  session_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  is_returning BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  landing_page TEXT,
  exit_page TEXT,
  pages_visited JSONB NOT NULL DEFAULT '[]'::jsonb,
  page_count INTEGER NOT NULL DEFAULT 0,
  referrer TEXT,
  referrer_domain TEXT,
  traffic_source TEXT NOT NULL DEFAULT 'Direct',
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  device_type TEXT NOT NULL DEFAULT 'Desktop',
  browser TEXT,
  os TEXT,
  timezone TEXT,
  region_hint TEXT
);

CREATE INDEX IF NOT EXISTS idx_analytics_sessions_started ON public.analytics_sessions (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_source ON public.analytics_sessions (traffic_source);

ALTER TABLE public.analytics_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read analytics_sessions" ON public.analytics_sessions;
CREATE POLICY "Admin read analytics_sessions" ON public.analytics_sessions
  FOR SELECT TO authenticated
  USING (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT UNIQUE NOT NULL,
  session_id TEXT NOT NULL REFERENCES public.analytics_sessions(session_id) ON DELETE CASCADE,
  visitor_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  page_path TEXT,
  page_title TEXT,
  product_id TEXT,
  product_name TEXT,
  product_category TEXT,
  traffic_source TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON public.analytics_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_name ON public.analytics_events (event_name);

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read analytics_events" ON public.analytics_events;
CREATE POLICY "Admin read analytics_events" ON public.analytics_events
  FOR SELECT TO authenticated
  USING (public.is_hbl_admin());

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
    'theme_selected',
    'age_group_selected',
    'book_type_selected',
    'personalisation_started',
    'personalisation_completed',
    'cart_updated',
    'order_placed',
    'whatsapp_order_clicked',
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

CREATE OR REPLACE FUNCTION public.update_analytics_heartbeat(
  p_session_id TEXT,
  p_exit_page TEXT DEFAULT NULL,
  p_duration_seconds INTEGER DEFAULT 0
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.analytics_sessions
  SET
    last_seen_at = now(),
    exit_page = coalesce(nullif(left(trim(coalesce(p_exit_page, '')), 250), ''), exit_page),
    duration_seconds = greatest(duration_seconds, least(86400, greatest(0, coalesce(p_duration_seconds, 0))))
  WHERE session_id = left(trim(coalesce(p_session_id, '')), 64);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_analytics_event(
  TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER,
  TEXT, TEXT, TEXT, JSONB
) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_analytics_heartbeat(TEXT, TEXT, INTEGER) TO anon, authenticated, service_role;

-- Admin Overview KPI RPC
CREATE OR REPLACE FUNCTION public.get_v2_admin_overview(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since TIMESTAMPTZ := now() - make_interval(days => greatest(1, least(365, coalesce(p_days, 30))));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jsonb_build_object(
    'sessions', (SELECT count(*) FROM public.analytics_sessions WHERE started_at >= v_since),
    'unique_visitors', (SELECT count(DISTINCT visitor_id) FROM public.analytics_sessions WHERE started_at >= v_since),
    'theme_selected', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'theme_selected'),
    'age_group_selected', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'age_group_selected'),
    'book_type_selected', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'book_type_selected'),
    'whatsapp_clicks', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'whatsapp_order_clicked'),
    'orders_placed', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND status <> 'cancelled'),
    'orders_revenue', (SELECT coalesce(sum(total_inr), 0) FROM public.orders WHERE created_at >= v_since AND status <> 'cancelled'),
    'low_stock_variants', (SELECT count(*) FROM public.product_variants WHERE is_active = true AND stock_qty <= low_stock_threshold),
    'total_bee_points', (SELECT coalesce(sum(points), 0) FROM public.bee_points_customers),
    'bee_points_customers', (SELECT count(*) FROM public.bee_points_customers),
    'sources', (
      SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
      FROM (
        SELECT coalesce(nullif(traffic_source, ''), 'Direct') AS source, count(*) AS visits
        FROM public.analytics_sessions WHERE started_at >= v_since
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10
      ) t
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_v2_admin_overview(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_v2_admin_overview(INTEGER) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 7. CUSTOMER REVIEWS (with moderation)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  location TEXT NOT NULL CHECK (char_length(trim(location)) BETWEEN 1 AND 120),
  phone TEXT,
  child_info TEXT,
  category TEXT NOT NULL,
  product_id TEXT,
  product_name TEXT,
  overall_rating NUMERIC(3,2) NOT NULL DEFAULT 5 CHECK (overall_rating >= 1 AND overall_rating <= 5),
  ratings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  choices_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  open_feedback TEXT,
  parent_quote TEXT NOT NULL CHECK (char_length(trim(parent_quote)) BETWEEN 1 AND 2500),
  media_link TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.customer_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public insert pending review" ON public.customer_reviews;
CREATE POLICY "Public insert pending review" ON public.customer_reviews
  FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending');

DROP POLICY IF EXISTS "Admin full access customer_reviews" ON public.customer_reviews;
CREATE POLICY "Admin full access customer_reviews" ON public.customer_reviews
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE OR REPLACE FUNCTION public.get_approved_reviews(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  id UUID,
  name TEXT,
  location TEXT,
  category TEXT,
  product_name TEXT,
  overall_rating NUMERIC,
  parent_quote TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name, location, category, product_name, overall_rating, parent_quote, created_at
  FROM public.customer_reviews
  WHERE status = 'approved'
  ORDER BY created_at DESC
  LIMIT least(100, greatest(1, coalesce(p_limit, 50)));
$$;

GRANT EXECUTE ON FUNCTION public.get_approved_reviews(INTEGER) TO anon, authenticated, service_role;
