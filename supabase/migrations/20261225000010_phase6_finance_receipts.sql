-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 6 Finance Categories & Private Receipt Storage
-- Migration: 20261225000010_phase6_finance_receipts.sql
--
-- Forward-only, additive, admin-only migration:
--   1. Adds receipt_path & receipt_name columns to public.operating_expenses.
--   2. Expands operating_expenses.category CHECK constraint to include
--      salaries, rent, electricity (while preserving all existing categories).
--   3. Ensures private Supabase Storage bucket 'expense-receipts' exists
--      with strictly admin-only RLS policies (never public).
--
-- Rollback instructions:
--   • Optional: drop storage policies for 'expense-receipts'.
--   • Columns receipt_path / receipt_name are nullable and safe to retain.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.operating_expenses
  ADD COLUMN IF NOT EXISTS receipt_path TEXT,
  ADD COLUMN IF NOT EXISTS receipt_name TEXT;

ALTER TABLE public.operating_expenses
  DROP CONSTRAINT IF EXISTS operating_expenses_category_check;

ALTER TABLE public.operating_expenses
  ADD CONSTRAINT operating_expenses_category_check
  CHECK (category IN (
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
    'salaries',
    'rent',
    'electricity',
    'other'
  ));

-- Private bucket for expense receipts (admin-only signed URLs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'expense-receipts',
  'expense-receipts',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Admin read expense receipts" ON storage.objects;
CREATE POLICY "Admin read expense receipts" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'expense-receipts' AND public.is_hbl_admin());

DROP POLICY IF EXISTS "Admin upload expense receipts" ON storage.objects;
CREATE POLICY "Admin upload expense receipts" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'expense-receipts' AND public.is_hbl_admin());

DROP POLICY IF EXISTS "Admin delete expense receipts" ON storage.objects;
CREATE POLICY "Admin delete expense receipts" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'expense-receipts' AND public.is_hbl_admin());

COMMIT;
