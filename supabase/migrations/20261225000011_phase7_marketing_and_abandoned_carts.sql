-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Phase 7 Marketing, Coupons, Referrals, Abandoned Carts
--                     & Post-Purchase Automation
-- Migration: 20261225000011_phase7_marketing_and_abandoned_carts.sql
--
-- Forward-only, additive migration:
--   1. Extends public.coupons with optional category_slug / product_id scope.
--   2. Creates admin-only public.marketing_campaigns.
--   3. Creates admin-only public.referral_codes.
--   4. Creates admin-only public.abandoned_carts + validated public upsert RPC
--      (zero anon SELECT; stores PII strictly when communication_consent = true).
--   5. Creates admin-only public.automation_rules & public.automation_logs
--      (seeded with configurable post-purchase engagement rules).
--
-- Rollback instructions:
--   • DROP FUNCTION IF EXISTS public.upsert_abandoned_cart(TEXT, JSONB, NUMERIC, TEXT, TEXT, TEXT, BOOLEAN, TEXT);
--   • DROP TABLE IF EXISTS public.automation_logs, public.automation_rules, public.abandoned_carts, public.referral_codes, public.marketing_campaigns;
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Optional product/category restrictions on public.coupons
ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS category_slug TEXT REFERENCES public.product_categories(slug) ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id) ON DELETE SET NULL;

-- 2. Marketing Campaigns (Admin-only)
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  utm_campaign TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL DEFAULT 'instagram' CHECK (channel IN ('instagram', 'google', 'email', 'referral', 'chatgpt', 'offline', 'other')),
  budget_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (budget_inr >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused', 'completed')),
  starts_at DATE,
  ends_at DATE,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_campaigns FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.marketing_campaigns TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access marketing_campaigns" ON public.marketing_campaigns;
CREATE POLICY "Admin full access marketing_campaigns" ON public.marketing_campaigns
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

-- 3. Referral Codes (Admin-only management; integrated with Bee Points)
CREATE TABLE IF NOT EXISTS public.referral_codes (
  code TEXT PRIMARY KEY,
  referrer_name TEXT NOT NULL,
  referrer_email TEXT,
  referrer_phone TEXT,
  reward_points INTEGER NOT NULL DEFAULT 50 CHECK (reward_points >= 0),
  friend_discount_inr NUMERIC(10,2) NOT NULL DEFAULT 50 CHECK (friend_discount_inr >= 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_codes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.referral_codes TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access referral_codes" ON public.referral_codes;
CREATE POLICY "Admin full access referral_codes" ON public.referral_codes
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

-- 4. Abandoned Carts (Strict privacy: zero anon SELECT; consent-gated PII)
CREATE TABLE IF NOT EXISTS public.abandoned_carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_key TEXT NOT NULL UNIQUE,
  customer_name TEXT,
  customer_email TEXT,
  customer_phone TEXT,
  communication_consent BOOLEAN NOT NULL DEFAULT false,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  cart_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cart_value >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reminded', 'recovered', 'converted', 'expired')),
  reminder_count INTEGER NOT NULL DEFAULT 0 CHECK (reminder_count >= 0),
  last_reminded_at TIMESTAMPTZ,
  converted_order_number TEXT,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abandoned_carts_status_activity
  ON public.abandoned_carts (status, last_activity_at DESC);

DROP TRIGGER IF EXISTS trg_abandoned_carts_updated_at ON public.abandoned_carts;
CREATE TRIGGER trg_abandoned_carts_updated_at
  BEFORE UPDATE ON public.abandoned_carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.abandoned_carts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.abandoned_carts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.abandoned_carts TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access abandoned_carts" ON public.abandoned_carts;
CREATE POLICY "Admin full access abandoned_carts" ON public.abandoned_carts
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

-- Safe public upsert RPC (never returns PII; clears contact fields without explicit consent)
CREATE OR REPLACE FUNCTION public.upsert_abandoned_cart(
  p_session_key TEXT,
  p_items JSONB,
  p_cart_value NUMERIC,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_email TEXT DEFAULT NULL,
  p_customer_phone TEXT DEFAULT NULL,
  p_consent BOOLEAN DEFAULT false,
  p_converted_order_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key TEXT := left(trim(coalesce(p_session_key, '')), 100);
  v_consent BOOLEAN := coalesce(p_consent, false);
  v_items JSONB := CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END;
  v_count INTEGER := coalesce(jsonb_array_length(v_items), 0);
  v_val NUMERIC(12,2) := greatest(0, coalesce(p_cart_value, 0));
  v_ord TEXT := nullif(left(trim(coalesce(p_converted_order_number, '')), 40), '');
BEGIN
  IF v_key = '' THEN
    RETURN jsonb_build_object('ok', false);
  END IF;
  IF pg_column_size(v_items) > 16384 THEN
    v_items := '[]'::jsonb;
  END IF;

  INSERT INTO public.abandoned_carts (
    session_key, customer_name, customer_email, customer_phone,
    communication_consent, items, item_count, cart_value,
    status, converted_order_number, last_activity_at
  ) VALUES (
    v_key,
    CASE WHEN v_consent THEN nullif(left(trim(coalesce(p_customer_name, '')), 120), '') ELSE NULL END,
    CASE WHEN v_consent THEN nullif(lower(left(trim(coalesce(p_customer_email, '')), 160)), '') ELSE NULL END,
    CASE WHEN v_consent THEN nullif(left(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g'), 15), '') ELSE NULL END,
    v_consent,
    v_items, v_count, v_val,
    CASE WHEN v_ord IS NOT NULL THEN 'converted' ELSE 'open' END,
    v_ord,
    now()
  )
  ON CONFLICT (session_key) DO UPDATE SET
    customer_name = CASE WHEN v_consent THEN coalesce(EXCLUDED.customer_name, abandoned_carts.customer_name) ELSE NULL END,
    customer_email = CASE WHEN v_consent THEN coalesce(EXCLUDED.customer_email, abandoned_carts.customer_email) ELSE NULL END,
    customer_phone = CASE WHEN v_consent THEN coalesce(EXCLUDED.customer_phone, abandoned_carts.customer_phone) ELSE NULL END,
    communication_consent = EXCLUDED.communication_consent,
    items = CASE WHEN v_ord IS NOT NULL THEN abandoned_carts.items ELSE EXCLUDED.items END,
    item_count = CASE WHEN v_ord IS NOT NULL THEN abandoned_carts.item_count ELSE EXCLUDED.item_count END,
    cart_value = CASE WHEN v_ord IS NOT NULL THEN abandoned_carts.cart_value ELSE EXCLUDED.cart_value END,
    status = CASE WHEN v_ord IS NOT NULL THEN 'converted' WHEN abandoned_carts.status = 'converted' THEN 'converted' ELSE abandoned_carts.status END,
    converted_order_number = coalesce(v_ord, abandoned_carts.converted_order_number),
    last_activity_at = now(),
    updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_abandoned_cart(TEXT, JSONB, NUMERIC, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO anon, authenticated, service_role;

-- 5. Post-Purchase & Retention Automation Rules + Delivery Logs (Admin-only)
CREATE TABLE IF NOT EXISTS public.automation_rules (
  rule_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT,
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'telegram')),
  delay_hours INTEGER NOT NULL DEFAULT 0 CHECK (delay_hours >= 0),
  requires_consent BOOLEAN NOT NULL DEFAULT false,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  template_subject TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.automation_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.automation_rules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_rules TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access automation_rules" ON public.automation_rules;
CREATE POLICY "Admin full access automation_rules" ON public.automation_rules
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

INSERT INTO public.automation_rules (rule_key, label, description, channel, delay_hours, requires_consent, is_enabled, template_subject)
VALUES
  ('order_confirmation', 'Order Confirmation', 'Send immediately after order placement', 'email', 0, false, true, 'Order Confirmed — HoneyBee Learning'),
  ('order_dispatch', 'Dispatch Notification', 'Send when order status moves to shipped', 'email', 0, false, true, 'Your HoneyBee Order Is On the Way!'),
  ('order_delivery', 'Delivery Notification', 'Send when order status moves to delivered', 'email', 0, false, true, 'Delivered! Enjoy Your HoneyBee Books'),
  ('review_request', 'Review Request', 'Ask parents for a review 3 days after delivery', 'email', 72, true, false, 'How did your little one enjoy HoneyBee?'),
  ('abandoned_cart_reminder', 'Abandoned Cart Reminder', 'Single reminder 24h after opt-in cart abandonment (stops on purchase)', 'email', 24, true, false, 'You left something special in your HoneyBee cart'),
  ('repeat_purchase', 'Repeat Purchase Campaign', 'Invite past buyers back 45 days after delivery', 'email', 1080, true, false, 'New themes ready for your little learner'),
  ('customer_milestone', 'Customer Milestone', 'Celebrate loyalty milestones (3rd / 5th order)', 'email', 0, true, false, 'Thank you for learning with HoneyBee!'),
  ('birthday_campaign', 'Child Birthday Campaign', 'Send birthday offer when birthdate & consent are provided', 'email', 0, true, false, 'Happy Birthday from HoneyBee Learning!')
ON CONFLICT (rule_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key TEXT NOT NULL REFERENCES public.automation_rules(rule_key) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  dedupe_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_logs_created ON public.automation_logs (created_at DESC);

ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.automation_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_logs TO authenticated, service_role;
DROP POLICY IF EXISTS "Admin full access automation_logs" ON public.automation_logs;
CREATE POLICY "Admin full access automation_logs" ON public.automation_logs
  FOR ALL TO authenticated USING (public.is_hbl_admin()) WITH CHECK (public.is_hbl_admin());

COMMIT;
