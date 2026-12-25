-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Private Admin Finance & Expenses Schema
--
-- STRICT ISOLATION:
--   • Both tables live completely separate from public.orders / customer views.
--   • RLS grants access ONLY to public.is_hbl_admin() (zero anon/customer access).
--   • Never exposed on /my-orders.html and never included in customer emails.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Per-Order Direct Costs / COGS (Private — 1 row per order)
CREATE TABLE IF NOT EXISTS public.order_expenses (
  order_id UUID PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  printing_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (printing_cost >= 0),
  binding_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (binding_cost >= 0),
  packaging_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (packaging_cost >= 0),
  shipping_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  stationery_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (stationery_cost >= 0),
  other_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  total_cost NUMERIC(12,2) GENERATED ALWAYS AS (
    printing_cost + binding_cost + packaging_cost + shipping_cost + stationery_cost + other_cost
  ) STORED,
  notes TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.order_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_expenses FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_expenses TO authenticated, service_role;

DROP POLICY IF EXISTS "Admin full access order_expenses" ON public.order_expenses;
CREATE POLICY "Admin full access order_expenses"
  ON public.order_expenses
  FOR ALL
  TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- 2. Business Operating Expenses (Paper, Ink/Toner, Lamination, Ads, Software, etc.)
CREATE TABLE IF NOT EXISTS public.operating_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date DATE NOT NULL DEFAULT current_date,
  category TEXT NOT NULL CHECK (category IN (
    'paper',
    'ink_toner',
    'lamination_rolls',
    'binding_supplies',
    'packaging_supplies',
    'stationery_stock',
    'equipment_maintenance',
    'marketing_ads',
    'software_hosting',
    'delivery_misc',
    'other'
  )),
  description TEXT NOT NULL CHECK (length(trim(description)) > 0),
  vendor TEXT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'upi' CHECK (payment_method IN ('upi', 'cash', 'card', 'bank_transfer', 'other')),
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operating_expenses_date ON public.operating_expenses (expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_operating_expenses_category ON public.operating_expenses (category);

ALTER TABLE public.operating_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operating_expenses FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.operating_expenses TO authenticated, service_role;

DROP POLICY IF EXISTS "Admin full access operating_expenses" ON public.operating_expenses;
CREATE POLICY "Admin full access operating_expenses"
  ON public.operating_expenses
  FOR ALL
  TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());
