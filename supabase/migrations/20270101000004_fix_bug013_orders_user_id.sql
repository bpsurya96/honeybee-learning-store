-- ═══════════════════════════════════════════════════════════
-- QA-Audit V2 — BUG-013 Fix: Add orders.user_id FK + backfill
--   + BEFORE INSERT trigger so authenticated Google orders
--   unify reliably in Admin CRM even when delivery email/phone
--   differs from the signed-in account.
-- ═══════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id) WHERE user_id IS NOT NULL;

-- Backfill existing orders strictly by verified auth.users email match
UPDATE public.orders o
SET user_id = u.id
FROM auth.users u
WHERE o.user_id IS NULL
  AND u.email IS NOT NULL
  AND u.email_confirmed_at IS NOT NULL
  AND lower(o.customer_email) = lower(u.email);

CREATE OR REPLACE FUNCTION public.set_order_user_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NEW.user_id IS NULL AND auth.uid() IS NOT NULL THEN
    NEW.user_id := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_set_user_id ON public.orders;
CREATE TRIGGER trg_orders_set_user_id
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_order_user_id();

COMMIT;
