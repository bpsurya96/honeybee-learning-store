-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning Store — Modular Admin Dashboard Additive Migration
-- Migration: 20261221000003_modular_admin_schema.sql
--
-- Non-destructive additive migration:
--   1. Admin allowlist enhancements (display_name, is_active, owner helpers & RPC)
--   2. Product categories reference table + legacy_catalog_items updated_at trigger
--   3. CRM Enquiries & Follow-ups (strictly separated from confirmed orders)
--   4. Orders fulfilment/payment columns + audit RPC + indexes
--   5. Bee Points transaction order_id FK (nullable, ON DELETE SET NULL)
--   6. Customer Reviews moderation flags (is_featured, is_visible, audit)
--   7. Store Settings table (public-safe config, zero secrets)
--   8. Analytics indexes + Dashboard & Analytics RPCs
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. ADMIN ALLOWLIST ENHANCEMENTS & OWNER HELPERS
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.admin_allowlist
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_admin_allowlist_updated_at ON public.admin_allowlist;
CREATE TRIGGER trg_admin_allowlist_updated_at
  BEFORE UPDATE ON public.admin_allowlist
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Respect is_active flag on server-side admin check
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
        AND a.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_hbl_owner()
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
        AND a.role = 'owner'
        AND a.is_active = true
    );
$$;

REVOKE ALL ON FUNCTION public.is_hbl_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hbl_owner() TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins read allowlist directory" ON public.admin_allowlist;
CREATE POLICY "Admins read allowlist directory" ON public.admin_allowlist
  FOR SELECT TO authenticated
  USING (public.is_hbl_admin());

CREATE OR REPLACE FUNCTION public.admin_manage_allowlist(
  p_action TEXT,
  p_email TEXT,
  p_role TEXT DEFAULT 'admin',
  p_display_name TEXT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := lower(trim(coalesce(auth.jwt()->>'email', '')));
  v_target TEXT := lower(trim(coalesce(p_email, '')));
BEGIN
  IF NOT public.is_hbl_owner() THEN
    RAISE EXCEPTION 'Only store owners can manage admin accounts.';
  END IF;

  IF v_target = '' OR position('@' in v_target) = 0 THEN
    RAISE EXCEPTION 'Please provide a valid email address.';
  END IF;

  IF p_action = 'upsert' THEN
    IF p_role NOT IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Invalid role. Must be owner or admin.';
    END IF;
    IF v_target = v_caller AND (NOT coalesce(p_is_active, true) OR p_role <> 'owner') THEN
      RAISE EXCEPTION 'You cannot deactivate or downgrade your own owner account.';
    END IF;

    INSERT INTO public.admin_allowlist (email, role, display_name, is_active)
    VALUES (v_target, p_role, nullif(trim(coalesce(p_display_name, '')), ''), coalesce(p_is_active, true))
    ON CONFLICT (email) DO UPDATE SET
      role = EXCLUDED.role,
      display_name = coalesce(EXCLUDED.display_name, public.admin_allowlist.display_name),
      is_active = EXCLUDED.is_active,
      updated_at = now();

    RETURN jsonb_build_object('ok', true, 'action', 'upsert', 'email', v_target);

  ELSIF p_action = 'remove' THEN
    IF v_target = v_caller THEN
      RAISE EXCEPTION 'You cannot remove your own owner account.';
    END IF;
    DELETE FROM public.admin_allowlist WHERE lower(email) = v_target;
    RETURN jsonb_build_object('ok', true, 'action', 'remove', 'email', v_target);
  ELSE
    RAISE EXCEPTION 'Unsupported action: %', p_action;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_allowlist(TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_allowlist(TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. PRODUCT CATEGORIES LOOKUP & LEGACY CATALOG TRIGGER
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_categories (
  slug TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'builder' CHECK (kind IN ('builder', 'legacy')),
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_product_categories_updated_at ON public.product_categories;
CREATE TRIGGER trg_product_categories_updated_at
  BEFORE UPDATE ON public.product_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active product categories" ON public.product_categories;
CREATE POLICY "Public read active product categories" ON public.product_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access product categories" ON public.product_categories;
CREATE POLICY "Admin full access product categories" ON public.product_categories
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

INSERT INTO public.product_categories (slug, label, kind, description, sort_order, is_active)
VALUES
  ('activity', 'Activity Books', 'builder', 'Personalised & standard themed activity books (A4 · 50 pages).', 10, true),
  ('reusable', 'Reusable Wipe & Learn', 'builder', 'Laminated waterproof wipe-and-clean books with marker.', 20, true),
  ('learning', 'Learning Workbooks', 'builder', 'Foundation skill and concept learning workbooks.', 30, true),
  ('divine_story', 'Divine Story Books', 'legacy', 'Personalised bedtime moral storybooks (₹86 each).', 40, true),
  ('ocean_kit', 'Ocean Learning Kits', 'legacy', 'Curated ocean-themed learning combo kits.', 50, true),
  ('return_gift', 'Birthday Return Gifts', 'legacy', 'Bulk birthday return gift combos (MOQ 10 sets).', 60, true)
ON CONFLICT (slug) DO NOTHING;

DROP TRIGGER IF EXISTS trg_legacy_catalog_updated_at ON public.legacy_catalog_items;
CREATE TRIGGER trg_legacy_catalog_updated_at
  BEFORE UPDATE ON public.legacy_catalog_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ───────────────────────────────────────────────────────────────────────────
-- 3. CRM ENQUIRIES & FOLLOW-UPS (Strictly separate from confirmed orders)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crm_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_ref TEXT UNIQUE NOT NULL,
  customer_id UUID REFERENCES public.bee_points_customers(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  mobile TEXT,
  email TEXT,
  source TEXT NOT NULL DEFAULT 'whatsapp' CHECK (source IN (
    'whatsapp', 'website_form', 'instagram', 'phone', 'referral', 'other'
  )),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN (
    'new', 'contacted', 'interested', 'converted', 'lost'
  )),
  product_interest TEXT,
  theme_slug TEXT,
  age_band TEXT CHECK (age_band IS NULL OR age_band IN ('2-5', '5-8', '8-12', 'mixed')),
  book_type TEXT CHECK (book_type IS NULL OR book_type IN ('standard', 'customized', 'combo', 'return_gift')),
  quantity INTEGER CHECK (quantity IS NULL OR quantity >= 1),
  delivery_city TEXT,
  preferred_date DATE,
  follow_up_date DATE,
  assigned_to TEXT REFERENCES public.admin_allowlist(email) ON DELETE SET NULL,
  notes TEXT,
  traffic_source TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  landing_page TEXT,
  converted_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_enquiries_status_followup ON public.crm_enquiries (status, follow_up_date);
CREATE INDEX IF NOT EXISTS idx_crm_enquiries_created ON public.crm_enquiries (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_enquiries_mobile ON public.crm_enquiries (mobile);
CREATE INDEX IF NOT EXISTS idx_crm_enquiries_customer ON public.crm_enquiries (customer_id);

DROP TRIGGER IF EXISTS trg_crm_enquiries_updated_at ON public.crm_enquiries;
CREATE TRIGGER trg_crm_enquiries_updated_at
  BEFORE UPDATE ON public.crm_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.crm_enquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access crm_enquiries" ON public.crm_enquiries;
CREATE POLICY "Admin full access crm_enquiries" ON public.crm_enquiries
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.crm_enquiry_followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL REFERENCES public.crm_enquiries(id) ON DELETE CASCADE,
  followup_type TEXT NOT NULL DEFAULT 'note' CHECK (followup_type IN (
    'note', 'call', 'whatsapp', 'email', 'status_change'
  )),
  note TEXT NOT NULL CHECK (char_length(trim(note)) BETWEEN 1 AND 2000),
  next_follow_up_date DATE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_followups_enquiry ON public.crm_enquiry_followups (enquiry_id, created_at DESC);

ALTER TABLE public.crm_enquiry_followups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access crm_enquiry_followups" ON public.crm_enquiry_followups;
CREATE POLICY "Admin full access crm_enquiry_followups" ON public.crm_enquiry_followups
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- Public safe RPC for storefront enquiry forms (never grants SELECT to anon)
CREATE OR REPLACE FUNCTION public.submit_public_enquiry(
  p_name TEXT,
  p_mobile TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_source TEXT DEFAULT 'website_form',
  p_product_interest TEXT DEFAULT NULL,
  p_age_band TEXT DEFAULT NULL,
  p_quantity INTEGER DEFAULT NULL,
  p_delivery_city TEXT DEFAULT NULL,
  p_preferred_date DATE DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_attribution JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := left(trim(coalesce(p_name, '')), 120);
  v_mobile TEXT := nullif(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g'), '');
  v_email TEXT := nullif(lower(left(trim(coalesce(p_email, '')), 160)), '');
  v_source TEXT := CASE WHEN p_source IN ('whatsapp','website_form','instagram','phone','referral','other') THEN p_source ELSE 'website_form' END;
  v_age TEXT := CASE WHEN p_age_band IN ('2-5','5-8','8-12','mixed') THEN p_age_band ELSE NULL END;
  v_ref TEXT;
  v_id UUID;
BEGIN
  IF v_name = '' THEN
    RAISE EXCEPTION 'Name is required.';
  END IF;

  v_ref := 'ENQ-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYMMDD') || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));

  INSERT INTO public.crm_enquiries (
    enquiry_ref, name, mobile, email, source, status,
    product_interest, age_band, quantity, delivery_city, preferred_date, notes,
    traffic_source, utm_source, utm_medium, utm_campaign, landing_page
  ) VALUES (
    v_ref,
    v_name,
    CASE WHEN v_mobile IS NOT NULL THEN right(v_mobile, 10) ELSE NULL END,
    v_email,
    v_source,
    'new',
    nullif(left(trim(coalesce(p_product_interest, '')), 200), ''),
    v_age,
    CASE WHEN p_quantity IS NOT NULL AND p_quantity >= 1 THEN least(1000, p_quantity) ELSE NULL END,
    nullif(left(trim(coalesce(p_delivery_city, '')), 120), ''),
    p_preferred_date,
    nullif(left(trim(coalesce(p_notes, '')), 1500), ''),
    nullif(left(coalesce(p_attribution->>'traffic_source', ''), 60), ''),
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_medium', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id, 'enquiry_ref', v_ref);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_public_enquiry(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, DATE, TEXT, JSONB
) TO anon, authenticated, service_role;

-- Admin helper to link or promote an enquiry contact to bee_points_customers (dedup by mobile)
CREATE OR REPLACE FUNCTION public.admin_link_enquiry_customer(p_enquiry_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_enq public.crm_enquiries%ROWTYPE;
  v_cust_id UUID;
  v_mobile TEXT;
  v_admin TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_enq FROM public.crm_enquiries WHERE id = p_enquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enquiry not found';
  END IF;

  v_mobile := regexp_replace(coalesce(v_enq.mobile, ''), '[^0-9]', '', 'g');
  IF length(v_mobile) <> 10 THEN
    RAISE EXCEPTION 'A valid 10-digit mobile number is required to link/create a customer profile.';
  END IF;

  SELECT id INTO v_cust_id FROM public.bee_points_customers WHERE mobile = v_mobile LIMIT 1;

  IF v_cust_id IS NULL THEN
    INSERT INTO public.bee_points_customers (name, mobile, email, city, notes)
    VALUES (v_enq.name, v_mobile, v_enq.email, v_enq.delivery_city, 'Created from CRM enquiry ' || v_enq.enquiry_ref)
    RETURNING id INTO v_cust_id;
  END IF;

  UPDATE public.crm_enquiries SET customer_id = v_cust_id, updated_at = now() WHERE id = v_enq.id;

  INSERT INTO public.crm_enquiry_followups (enquiry_id, followup_type, note, created_by)
  VALUES (v_enq.id, 'note', 'Linked to customer directory profile (' || v_mobile || ').', v_admin);

  RETURN jsonb_build_object('enquiry_id', v_enq.id, 'customer_id', v_cust_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_link_enquiry_customer(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_link_enquiry_customer(UUID) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. ORDERS ENHANCEMENTS (Fulfilment, Customer FK, Payment/Details Audit RPC)
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.bee_points_customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS courier_name TEXT,
  ADD COLUMN IF NOT EXISTS tracking_number TEXT,
  ADD COLUMN IF NOT EXISTS tracking_url TEXT,
  ADD COLUMN IF NOT EXISTS fulfilled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_mobile ON public.orders (customer_mobile);
CREATE INDEX IF NOT EXISTS idx_orders_email_lower ON public.orders (lower(customer_email));
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_time ON public.order_status_history (order_id, changed_at DESC);

CREATE OR REPLACE FUNCTION public.admin_update_order_details(
  p_order_id UUID,
  p_payment_status TEXT DEFAULT NULL,
  p_courier_name TEXT DEFAULT NULL,
  p_tracking_number TEXT DEFAULT NULL,
  p_tracking_url TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_cancelled_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
  v_changes TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF p_payment_status IS NOT NULL AND p_payment_status NOT IN ('pending_manual', 'paid', 'refunded') THEN
    RAISE EXCEPTION 'Invalid payment status';
  END IF;

  IF p_payment_status IS NOT NULL AND p_payment_status IS DISTINCT FROM v_ord.payment_status THEN
    v_changes := array_append(v_changes, 'Payment: ' || v_ord.payment_status || ' → ' || p_payment_status);
  END IF;
  IF p_tracking_number IS NOT NULL AND nullif(trim(p_tracking_number), '') IS DISTINCT FROM v_ord.tracking_number THEN
    v_changes := array_append(v_changes, 'Tracking updated: ' || coalesce(nullif(trim(p_tracking_number), ''), 'cleared'));
  END IF;

  UPDATE public.orders
  SET
    payment_status = coalesce(p_payment_status, payment_status),
    courier_name = CASE WHEN p_courier_name IS NOT NULL THEN nullif(trim(p_courier_name), '') ELSE courier_name END,
    tracking_number = CASE WHEN p_tracking_number IS NOT NULL THEN nullif(trim(p_tracking_number), '') ELSE tracking_number END,
    tracking_url = CASE WHEN p_tracking_url IS NOT NULL THEN nullif(trim(p_tracking_url), '') ELSE tracking_url END,
    notes = CASE WHEN p_notes IS NOT NULL THEN nullif(trim(p_notes), '') ELSE notes END,
    cancelled_reason = CASE WHEN p_cancelled_reason IS NOT NULL THEN nullif(trim(p_cancelled_reason), '') ELSE cancelled_reason END,
    updated_at = now()
  WHERE id = p_order_id;

  IF array_length(v_changes, 1) IS NOT NULL THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
    VALUES (p_order_id, v_ord.status, v_ord.status, array_to_string(v_changes, ' · '), v_email);
  END IF;

  RETURN jsonb_build_object('order_id', p_order_id, 'ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_order_details(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order_details(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Update admin_update_order_status to stamp fulfilled_at on delivered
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

  UPDATE public.orders
  SET
    status = p_new_status,
    fulfilled_at = CASE WHEN p_new_status = 'delivered' AND fulfilled_at IS NULL THEN now() ELSE fulfilled_at END,
    updated_at = now()
  WHERE id = p_order_id;

  IF v_ord.status IS DISTINCT FROM p_new_status THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, note, changed_by)
    VALUES (p_order_id, v_ord.status, p_new_status, coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Updated from Admin'), v_email);
  END IF;

  RETURN jsonb_build_object('order_id', p_order_id, 'status', p_new_status);
END;
$$;

-- ───────────────────────────────────────────────────────────────────────────
-- 5. BEE POINTS TRANSACTIONS FK (Safe nullable FK to orders)
-- ───────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'bee_points_transactions'
      AND constraint_name = 'bee_points_transactions_order_id_fkey'
  ) THEN
    ALTER TABLE public.bee_points_transactions
      ADD CONSTRAINT bee_points_transactions_order_id_fkey
      FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- 6. CUSTOMER REVIEWS MODERATION ENHANCEMENTS
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.customer_reviews
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_visible BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS moderated_by TEXT,
  ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_customer_reviews_status_created
  ON public.customer_reviews (status, created_at DESC);

DROP FUNCTION IF EXISTS public.get_approved_reviews(INTEGER);
CREATE FUNCTION public.get_approved_reviews(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  id UUID,
  name TEXT,
  location TEXT,
  category TEXT,
  product_name TEXT,
  overall_rating NUMERIC,
  parent_quote TEXT,
  is_featured BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name, location, category, product_name, overall_rating, parent_quote, is_featured, created_at
  FROM public.customer_reviews
  WHERE status = 'approved' AND is_visible = true
  ORDER BY is_featured DESC, created_at DESC
  LIMIT least(100, greatest(1, coalesce(p_limit, 50)));
$$;

GRANT EXECUTE ON FUNCTION public.get_approved_reviews(INTEGER) TO anon, authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- 7. STORE SETTINGS (Zero secrets — public-safe business config only)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.store_settings (
  key TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('store', 'whatsapp', 'products', 'loyalty', 'analytics')),
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT,
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_store_settings_updated_at ON public.store_settings;
CREATE TRIGGER trg_store_settings_updated_at
  BEFORE UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read public store_settings" ON public.store_settings;
CREATE POLICY "Public read public store_settings" ON public.store_settings
  FOR SELECT TO anon, authenticated
  USING (is_public = true);

DROP POLICY IF EXISTS "Admin full access store_settings" ON public.store_settings;
CREATE POLICY "Admin full access store_settings" ON public.store_settings
  FOR ALL TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

INSERT INTO public.store_settings (key, category, value_json, description, is_public)
VALUES
  ('store_profile', 'store', '{"name":"HoneyBee Learning","tagline":"India''s 1st Personalised Activity Books for Kids","city":"Medavakkam, Chennai","state":"Tamil Nadu","pincode":"600100","support_email":"honeybeelearning.co@gmail.com","support_phone":"8883624873","instagram_url":"https://www.instagram.com/honeybee.learning.co","order_email_endpoint":"https://formsubmit.co/ajax/honeybeelearning.co@gmail.com"}'::jsonb, 'Public storefront profile and contact details.', true),
  ('whatsapp_config', 'whatsapp', '{"number":"918883624873","default_greeting":"Hi HoneyBee Learning, I have an enquiry!","business_hours":"Mon–Sat, 9:00 AM – 8:00 PM IST"}'::jsonb, 'WhatsApp ordering and enquiry configuration.', true),
  ('product_config', 'products', '{"min_return_gift_qty":10,"low_stock_default_threshold":5,"max_child_photo_mb":5,"allowed_age_bands":["2-5","5-8","8-12"],"require_photo_for_customized":true}'::jsonb, 'Catalog defaults and personalization rules.', false),
  ('loyalty_rules', 'loyalty', '{"points_per_100_inr":10,"expiry_enabled":false,"redemption_channel":"WhatsApp"}'::jsonb, 'Bee Points earning and redemption rules.', true),
  ('analytics_config', 'analytics', '{"ga4_measurement_id":"G-R4YMNFP0WP","meta_pixel_id":"1578885053978376","first_party_tracking_enabled":true}'::jsonb, 'Public analytics identifier display settings (no secrets).', false)
ON CONFLICT (key) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 8. ANALYTICS INDEXES & RICH ADMIN RPCS
-- ───────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_visitor ON public.analytics_sessions (visitor_id);
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_landing ON public.analytics_sessions (landing_page);
CREATE INDEX IF NOT EXISTS idx_analytics_events_session_event ON public.analytics_events (session_id, event_name);
CREATE INDEX IF NOT EXISTS idx_analytics_events_name_created ON public.analytics_events (event_name, created_at DESC);

-- Dashboard Summary RPC (/admin)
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
    'pending_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND status = 'placed'),
    'confirmed_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND status IN ('confirmed', 'in_progress', 'ready_to_ship', 'shipped', 'delivered')),
    'delivered_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND status = 'delivered'),
    'cancelled_orders', (SELECT count(*) FROM public.orders WHERE created_at >= v_since AND status = 'cancelled'),
    'revenue_inr', (SELECT coalesce(sum(total_inr), 0) FROM public.orders WHERE created_at >= v_since AND status <> 'cancelled'),
    'total_customers', (SELECT count(*) FROM public.bee_points_customers),
    'total_bee_points', (SELECT coalesce(sum(points), 0) FROM public.bee_points_customers),
    'new_enquiries', (SELECT count(*) FROM public.crm_enquiries WHERE status = 'new' AND created_at >= v_since),
    'open_enquiries', (SELECT count(*) FROM public.crm_enquiries WHERE status IN ('new', 'contacted', 'interested')),
    'followups_due', (SELECT count(*) FROM public.crm_enquiries WHERE status IN ('new', 'contacted', 'interested') AND follow_up_date IS NOT NULL AND follow_up_date <= current_date),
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
    'whatsapp_clicks', (SELECT count(*) FROM public.analytics_events WHERE created_at >= v_since AND event_name = 'whatsapp_order_clicked'),
    'recent_orders', (
      SELECT coalesce(jsonb_agg(row_to_json(o)), '[]'::jsonb)
      FROM (
        SELECT id, order_ref, customer_name, customer_mobile, status, payment_status, total_inr, traffic_source, created_at
        FROM public.orders
        ORDER BY created_at DESC
        LIMIT 6
      ) o
    ),
    'recent_enquiries', (
      SELECT coalesce(jsonb_agg(row_to_json(e)), '[]'::jsonb)
      FROM (
        SELECT id, enquiry_ref, name, mobile, source, status, product_interest, follow_up_date, created_at
        FROM public.crm_enquiries
        ORDER BY created_at DESC
        LIMIT 6
      ) e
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

-- Analytics Dashboard RPC (/admin/analytics)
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
  v_page_views BIGINT;
  v_product_views BIGINT;
  v_wa_clicks BIGINT;
  v_enquiries BIGINT;
  v_confirmed_orders BIGINT;
  v_revenue NUMERIC(12,2);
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
    count(*) FILTER (WHERE event_name = 'page_view'),
    count(*) FILTER (WHERE event_name IN ('product_details_viewed', 'theme_selected')),
    count(*) FILTER (WHERE event_name = 'whatsapp_order_clicked')
  INTO v_page_views, v_product_views, v_wa_clicks
  FROM public.analytics_events
  WHERE created_at >= v_since
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT count(*) INTO v_enquiries
  FROM public.crm_enquiries
  WHERE created_at >= v_since
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  SELECT
    count(*),
    coalesce(sum(total_inr), 0)
  INTO v_confirmed_orders, v_revenue
  FROM public.orders
  WHERE created_at >= v_since
    AND status <> 'cancelled'
    AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src);

  RETURN jsonb_build_object(
    'days', v_days,
    'source_filter', coalesce(v_src, 'all'),
    'summary', jsonb_build_object(
      'total_visitors', v_total_visitors,
      'unique_visitors', v_unique_visitors,
      'sessions', v_sessions,
      'returning_sessions', v_returning_sessions,
      'page_views', v_page_views,
      'product_views', v_product_views,
      'whatsapp_clicks', v_wa_clicks,
      'enquiries', v_enquiries,
      'confirmed_orders', v_confirmed_orders,
      'revenue_inr', v_revenue
    ),
    'funnel', jsonb_build_array(
      jsonb_build_object('stage', 'Website Visits', 'count', v_sessions),
      jsonb_build_object('stage', 'Product / Theme Views', 'count', v_product_views),
      jsonb_build_object('stage', 'WhatsApp Clicks', 'count', v_wa_clicks),
      jsonb_build_object('stage', 'Enquiries Captured', 'count', v_enquiries),
      jsonb_build_object('stage', 'Confirmed Orders', 'count', v_confirmed_orders)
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
          coalesce(nullif(product_name, ''), nullif(metadata->>'theme_id', ''), nullif(product_id, ''), 'Unknown') AS product,
          coalesce(nullif(product_category, ''), 'Catalog') AS category,
          count(*) FILTER (WHERE event_name IN ('product_details_viewed', 'theme_selected'))::int AS views,
          count(*) FILTER (WHERE event_name = 'whatsapp_order_clicked')::int AS wa_clicks
        FROM public.analytics_events
        WHERE created_at >= v_since
          AND event_name IN ('product_details_viewed', 'theme_selected', 'whatsapp_order_clicked')
          AND (v_src IS NULL OR coalesce(nullif(traffic_source, ''), 'Direct') = v_src)
        GROUP BY 1, 2
        ORDER BY (count(*) FILTER (WHERE event_name IN ('product_details_viewed', 'theme_selected')) + count(*) FILTER (WHERE event_name = 'whatsapp_order_clicked')) DESC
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
