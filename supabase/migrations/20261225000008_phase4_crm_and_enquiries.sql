-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 4 CRM, Enquiries, Follow-Ups & Segmentation
-- Migration: 20261225000008_phase4_crm_and_enquiries.sql
--
-- Forward-only, additive, WhatsApp-free migration:
--   1. Creates public.customer_enquiries (admin-only reads; public inserts
--      strictly via validated public.submit_website_enquiry RPC).
--   2. Creates public.enquiry_followups (admin-only follow-up scheduler).
--   3. Seeds configurable crm_segmentation_rules in public.store_settings.
--
-- Rollback instructions:
--   • DROP FUNCTION IF EXISTS public.submit_website_enquiry(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB);
--   • DROP TABLE IF EXISTS public.enquiry_followups;
--   • DROP TABLE IF EXISTS public.customer_enquiries;
--   • DELETE FROM public.store_settings WHERE key = 'crm_segmentation_rules';
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Customer Enquiries Table (Zero anon SELECT — strictly admin-only reads)
CREATE TABLE IF NOT EXISTS public.customer_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  email TEXT,
  phone TEXT,
  subject TEXT,
  product_interest TEXT,
  message TEXT NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 2500),
  source TEXT NOT NULL DEFAULT 'website_form' CHECK (source IN ('website_form', 'instagram', 'referral', 'phone', 'email', 'manual', 'other')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'interested', 'follow_up', 'converted', 'lost')),
  assigned_to TEXT,
  next_followup_at TIMESTAMPTZ,
  outcome TEXT,
  notes TEXT,
  utm_source TEXT,
  utm_campaign TEXT,
  landing_page TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_enquiry_contact CHECK (nullif(trim(coalesce(email, '')), '') IS NOT NULL OR nullif(trim(coalesce(phone, '')), '') IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_customer_enquiries_status ON public.customer_enquiries (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_enquiries_followup ON public.customer_enquiries (next_followup_at) WHERE next_followup_at IS NOT NULL;

DROP TRIGGER IF EXISTS trg_customer_enquiries_updated_at ON public.customer_enquiries;
CREATE TRIGGER trg_customer_enquiries_updated_at
  BEFORE UPDATE ON public.customer_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.customer_enquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_enquiries FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_enquiries TO authenticated, service_role;

DROP POLICY IF EXISTS "Admin full access customer_enquiries" ON public.customer_enquiries;
CREATE POLICY "Admin full access customer_enquiries"
  ON public.customer_enquiries
  FOR ALL
  TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- 2. Enquiry Follow-Ups Table (Admin-only)
CREATE TABLE IF NOT EXISTS public.enquiry_followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL REFERENCES public.customer_enquiries(id) ON DELETE CASCADE,
  followup_at TIMESTAMPTZ NOT NULL,
  note TEXT NOT NULL CHECK (char_length(trim(note)) > 0),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'done', 'cancelled')),
  outcome TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enquiry_followups_enquiry ON public.enquiry_followups (enquiry_id, followup_at DESC);
CREATE INDEX IF NOT EXISTS idx_enquiry_followups_status ON public.enquiry_followups (status, followup_at);

ALTER TABLE public.enquiry_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.enquiry_followups FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.enquiry_followups TO authenticated, service_role;

DROP POLICY IF EXISTS "Admin full access enquiry_followups" ON public.enquiry_followups;
CREATE POLICY "Admin full access enquiry_followups"
  ON public.enquiry_followups
  FOR ALL
  TO authenticated
  USING (public.is_hbl_admin())
  WITH CHECK (public.is_hbl_admin());

-- 3. Public Validated Website Enquiry Submission RPC (no table SELECT exposed)
CREATE OR REPLACE FUNCTION public.submit_website_enquiry(
  p_name TEXT,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_subject TEXT DEFAULT NULL,
  p_product_interest TEXT DEFAULT NULL,
  p_message TEXT DEFAULT '',
  p_attribution JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := left(trim(coalesce(p_name, '')), 120);
  v_email TEXT := nullif(lower(left(trim(coalesce(p_email, '')), 160)), '');
  v_phone_raw TEXT := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_phone TEXT := nullif(left(v_phone_raw, 15), '');
  v_msg TEXT := left(trim(coalesce(p_message, '')), 2500);
  v_id UUID;
BEGIN
  IF v_name = '' THEN RAISE EXCEPTION 'Please enter your name.'; END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN RAISE EXCEPTION 'Please provide an email address or phone number.'; END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please enter a valid email address.'; END IF;
  IF v_msg = '' THEN RAISE EXCEPTION 'Please tell us how we can help.'; END IF;

  INSERT INTO public.customer_enquiries (
    name, email, phone, subject, product_interest, message,
    source, status, utm_source, utm_campaign, landing_page
  ) VALUES (
    v_name, v_email, v_phone,
    nullif(left(trim(coalesce(p_subject, '')), 160), ''),
    nullif(left(trim(coalesce(p_product_interest, '')), 120), ''),
    v_msg,
    'website_form', 'new',
    nullif(left(coalesce(p_attribution->>'utm_source', ''), 100), ''),
    nullif(left(coalesce(p_attribution->>'utm_campaign', ''), 120), ''),
    nullif(left(coalesce(p_attribution->>'landing_page', ''), 250), '')
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'enquiry_id', v_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_website_enquiry(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated, service_role;

-- 4. Expand store_settings category constraint & seed segmentation rules
ALTER TABLE public.store_settings
  DROP CONSTRAINT IF EXISTS store_settings_category_check;

ALTER TABLE public.store_settings
  ADD CONSTRAINT store_settings_category_check
  CHECK (category IN ('store', 'whatsapp', 'products', 'loyalty', 'analytics', 'crm', 'marketing', 'operations')) NOT VALID;

INSERT INTO public.store_settings (key, category, value_json, description, is_public)
VALUES (
  'crm_segmentation_rules',
  'crm',
  '{"high_value_min_spend": 1500, "repeat_min_orders": 2, "inactive_days": 90, "new_days": 30}'::jsonb,
  'Configurable rules for CRM customer segmentation (New, Repeat, High-Value, Potential, Inactive)',
  false
)
ON CONFLICT (key) DO NOTHING;

COMMIT;
