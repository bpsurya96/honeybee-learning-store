-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 8 Procurement & Raw Materials Management
-- Migration: 20261225000012_phase8_procurement.sql
--
-- Strictly separated from finished-product inventory (products / product_variations):
--   1. public.raw_materials (paper, printing, binding, packaging, consumables)
--   2. public.raw_material_movements (immutable purchase/consumption/adjustment log)
--   3. RPC public.admin_record_material_movement(...) — transactional FOR UPDATE
--
-- Rollback instructions:
--   • DROP FUNCTION IF EXISTS public.admin_record_material_movement(UUID, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, TEXT);
--   • DROP TABLE IF EXISTS public.raw_material_movements, public.raw_materials;
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.raw_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  category TEXT NOT NULL DEFAULT 'paper' CHECK (category IN ('paper', 'printing', 'binding', 'packaging', 'consumables', 'other')),
  unit TEXT NOT NULL DEFAULT 'pcs' CHECK (char_length(trim(unit)) BETWEEN 1 AND 30),
  current_qty NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  min_stock_level NUMERIC(12,2) NOT NULL DEFAULT 10 CHECK (min_stock_level >= 0),
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  supplier_name TEXT,
  supplier_contact TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_raw_materials_cat ON public.raw_materials (category, is_active);

DROP TRIGGER IF EXISTS trg_raw_materials_updated_at ON public.raw_materials;
CREATE TRIGGER trg_raw_materials_updated_at
  BEFORE UPDATE ON public.raw_materials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.raw_materials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raw_materials FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.raw_materials TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access raw_materials" ON public.raw_materials;
CREATE POLICY "Admin full access raw_materials" ON public.raw_materials
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

CREATE TABLE IF NOT EXISTS public.raw_material_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES public.raw_materials(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'consumption', 'adjustment')),
  qty_delta NUMERIC(12,2) NOT NULL,
  previous_qty NUMERIC(12,2) NOT NULL,
  new_qty NUMERIC(12,2) NOT NULL,
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  total_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  vendor TEXT,
  reference TEXT,
  note TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rm_movements_material ON public.raw_material_movements (material_id, created_at DESC);

ALTER TABLE public.raw_material_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raw_material_movements FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.raw_material_movements TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access raw_material_movements" ON public.raw_material_movements;
CREATE POLICY "Admin full access raw_material_movements" ON public.raw_material_movements
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

CREATE OR REPLACE FUNCTION public.admin_record_material_movement(
  p_material_id UUID,
  p_movement_type TEXT,
  p_qty NUMERIC,
  p_unit_cost NUMERIC DEFAULT 0,
  p_vendor TEXT DEFAULT NULL,
  p_reference TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mat public.raw_materials%ROWTYPE;
  v_type TEXT := lower(trim(coalesce(p_movement_type, '')));
  v_qty NUMERIC(12,2) := coalesce(p_qty, 0);
  v_delta NUMERIC(12,2);
  v_new NUMERIC(12,2);
  v_uc NUMERIC(12,2) := greatest(0, coalesce(p_unit_cost, 0));
  v_total NUMERIC(12,2);
  v_email TEXT := lower(coalesce(auth.jwt()->>'email', 'admin'));
BEGIN
  IF NOT public.is_hbl_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_type NOT IN ('purchase', 'consumption', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid movement type: %', v_type;
  END IF;
  IF v_type IN ('purchase', 'consumption') AND v_qty <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than 0';
  END IF;

  SELECT * INTO v_mat FROM public.raw_materials WHERE id = p_material_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raw material not found';
  END IF;

  IF v_type = 'purchase' THEN
    v_delta := abs(v_qty);
    v_new := v_mat.current_qty + v_delta;
    v_total := round(v_delta * v_uc, 2);
  ELSIF v_type = 'consumption' THEN
    v_delta := -abs(v_qty);
    v_new := v_mat.current_qty + v_delta;
    IF v_new < 0 THEN
      RAISE EXCEPTION 'Insufficient % stock (have %, trying to consume %)', v_mat.name, v_mat.current_qty, abs(v_delta);
    END IF;
    v_total := round(abs(v_delta) * coalesce(nullif(v_uc, 0), v_mat.unit_cost), 2);
  ELSE
    v_delta := v_qty;
    v_new := greatest(0, v_mat.current_qty + v_delta);
    v_total := 0;
  END IF;

  UPDATE public.raw_materials
  SET current_qty = v_new,
      unit_cost = CASE WHEN v_type = 'purchase' AND v_uc > 0 THEN v_uc ELSE unit_cost END,
      supplier_name = CASE WHEN v_type = 'purchase' AND nullif(trim(coalesce(p_vendor, '')), '') IS NOT NULL THEN trim(p_vendor) ELSE supplier_name END,
      updated_at = now()
  WHERE id = p_material_id;

  INSERT INTO public.raw_material_movements (
    material_id, movement_type, qty_delta, previous_qty, new_qty,
    unit_cost, total_cost, vendor, reference, note, created_by
  ) VALUES (
    p_material_id, v_type, v_delta, v_mat.current_qty, v_new,
    v_uc, v_total, nullif(trim(coalesce(p_vendor, '')), ''),
    nullif(trim(coalesce(p_reference, '')), ''),
    nullif(trim(coalesce(p_note, '')), ''),
    v_email
  );

  RETURN jsonb_build_object(
    'ok', true,
    'material_id', p_material_id,
    'previous_qty', v_mat.current_qty,
    'new_qty', v_new,
    'delta', v_delta
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_material_movement(UUID, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_material_movement(UUID, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, TEXT) TO authenticated, service_role;

COMMIT;
