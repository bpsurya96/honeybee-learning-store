-- ═══════════════════════════════════════════════════════════════════════════
-- HoneyBee Learning — Fix BUG-009 (SEC-01): Revoke Anonymous lookup_bee_points
--
-- Root Cause:
--   supabase/migrations/20261221000001_initial_v2_schema.sql:272 granted EXECUTE
--   on public.lookup_bee_points(TEXT) to anon, authenticated, service_role.
--   Live read-only QA probe confirmed POST /rpc/lookup_bee_points returns HTTP 200
--   to unauthenticated callers, enabling mobile-number enumeration of customer
--   name, points, total_orders, and total_spent.
--
-- Safe Fix:
--   Revoke EXECUTE from PUBLIC, anon, and authenticated so only service_role
--   can call lookup_bee_points(). Customers read their own balance strictly via
--   authenticated public.get_my_bee_points().
--
-- Does NOT drop the function or modify any customer records.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

REVOKE ALL ON FUNCTION public.lookup_bee_points(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_bee_points(TEXT) TO service_role;

COMMIT;

-- ── Rollback (NOT RECOMMENDED — restores anonymous PII oracle) ──
-- GRANT EXECUTE ON FUNCTION public.lookup_bee_points(TEXT) TO anon, authenticated, service_role;
