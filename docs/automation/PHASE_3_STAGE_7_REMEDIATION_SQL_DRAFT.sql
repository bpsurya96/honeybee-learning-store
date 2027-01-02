-- =============================================================================
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
-- !!  STAGE 7 DRAFT SQL — NOT APPROVED FOR EXECUTION                         !!
-- !!  DO NOT RUN AGAINST PRODUCTION (ahoxenaspjpnddpnctss)                   !!
-- !!  REQUIRES SEPARATE EXPLICIT OWNER APPROVAL, SNAPSHOT & CHANGE WINDOW    !!
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
--
-- HoneyBee Learning Store — Phase 3 Stage 7
-- Narrowly Scoped Public-Schema Privilege Remediation Draft (REVIEW ONLY)
--
-- Target Project: ahoxenaspjpnddpnctss
-- Baseline Commit: f45a9a1936930b1162fea2228b13fba90b623f2d
--
-- Scope Boundaries:
--   • INCLUDED: 25 existing public tables (Section 1), order_daily_counters
--     authenticated revoke (Section 2), postgres default ACLs (Section 3),
--     documented separately: supabase_admin default ACLs (Section 4).
--   • EXCLUDED (NOT TOUCHED):
--       - `storage` schema (separate Supabase-managed scope)
--       - Existing public sequences (S6-5 confirmed 0 anon-accessible sequences)
--       - All 8 verified public storefront RPCs + `record_analytics_event`
--       - `get_bee_points_leaderboard` (external consumers unknown — deferred!)
--       - Trigger functions `set_order_user_id`, `set_updated_at`
--       - All 14 already-hardened tables (returned 401 in Gate A1)
--   • NO blanket `ALL TABLES IN SCHEMA` statements anywhere in this draft.
-- =============================================================================

-- =============================================================================
-- SECTION 0 — PRE-CHANGE VERIFICATION & SNAPSHOT QUERIES (READ-ONLY)
--   Run and archive outputs BEFORE any approved execution so rollback is based
--   on verified live ACLs rather than assumptions.
-- =============================================================================

/*
-- 0A. Pre-change table ACL snapshot (all 25 target tables)
SELECT
  c.relname AS table_name,
  pg_get_userbyid(c.relowner) AS owner_role,
  c.relacl::text AS pre_change_relacl
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'admin_allowlist','analytics_events','analytics_sessions',
    'bee_points_customers','bee_points_transactions','coupons',
    'customer_profiles','customer_reviews','daily_summary_runs',
    'inventory_adjustments','notification_logs','order_daily_counters',
    'order_items','order_status_history','orders','store_settings',
    'telegram_notifications','products','product_categories',
    'product_age_groups','product_variations','product_images',
    'product_included_items','site_content','bundle_pricing_rules'
  )
ORDER BY c.relname;

-- 0B. Pre-change default ACL snapshot (public + global defaults)
SELECT
  r.rolname AS owner_role,
  COALESCE(n.nspname, '<GLOBAL>') AS schema_name,
  d.defaclobjtype,
  d.defaclacl::text AS pre_change_defaclacl
FROM pg_default_acl d
JOIN pg_roles r ON r.oid = d.defaclrole
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE d.defaclnamespace = 0 OR n.nspname = 'public'
ORDER BY owner_role, schema_name, d.defaclobjtype;

-- 0C. Identify the exact 5 live functions counted in S6-6 Metric 5
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef,
  p.proacl::text
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND has_function_privilege('anon', p.oid, 'EXECUTE')
  AND p.proname NOT IN (
    'create_store_order','validate_coupon','submit_website_enquiry',
    'compute_bundle_discount','update_analytics_heartbeat',
    'upsert_abandoned_cart','get_approved_reviews','get_recommended_products',
    'is_hbl_admin','is_hbl_owner'
  )
ORDER BY p.proname;
*/

-- =============================================================================
-- SECTION 1 — EXISTING PUBLIC TABLE GRANTS (25 TABLES)
--   NOTE: Revoking default ACLs (Section 3) does NOT change existing objects!
-- =============================================================================

-- ── 1A. Zero direct `anon` access required (14 private tables) ───────────────
-- NOT APPROVED FOR EXECUTION — Risk: Low (admin/authenticated & service_role unaffected)

-- admin_allowlist: js/admin/core.js:404, settings.js:233 (authenticated); Edge Fns (service_role)
REVOKE ALL ON TABLE public.admin_allowlist FROM PUBLIC, anon;

-- analytics_events: written via SECURITY DEFINER RPCs; read by admin RPCs
REVOKE ALL ON TABLE public.analytics_events FROM PUBLIC, anon;

-- analytics_sessions: written via SECURITY DEFINER RPCs; read by admin RPCs
REVOKE ALL ON TABLE public.analytics_sessions FROM PUBLIC, anon;

-- bee_points_customers: customer PII/loyalty; admin UI & SECURITY DEFINER RPCs
REVOKE ALL ON TABLE public.bee_points_customers FROM PUBLIC, anon;

-- bee_points_transactions: loyalty ledger; admin UI & SECURITY DEFINER RPCs
REVOKE ALL ON TABLE public.bee_points_transactions FROM PUBLIC, anon;

-- coupons: storefront uses `validate_coupon` RPC, never direct SELECT
REVOKE ALL ON TABLE public.coupons FROM PUBLIC, anon;

-- customer_profiles: customer PII; accessed via `get_my_profile` / update RPCs
REVOKE ALL ON TABLE public.customer_profiles FROM PUBLIC, anon;

-- daily_summary_runs: service_role Edge Fn & admin read only
REVOKE ALL ON TABLE public.daily_summary_runs FROM PUBLIC, anon;

-- inventory_adjustments: admin UI & SECURITY DEFINER stock RPCs
REVOKE ALL ON TABLE public.inventory_adjustments FROM PUBLIC, anon;

-- notification_logs: service_role Edge Fn outbox only
REVOKE ALL ON TABLE public.notification_logs FROM PUBLIC, anon;

-- order_items: customer reads via authenticated RLS / `get_my_orders` RPC
REVOKE ALL ON TABLE public.order_items FROM PUBLIC, anon;

-- order_status_history: admin UI & service_role Edge Fn only
REVOKE ALL ON TABLE public.order_status_history FROM PUBLIC, anon;

-- orders: customer reads via authenticated RLS / `get_my_orders`; checkout via `create_store_order` RPC
REVOKE ALL ON TABLE public.orders FROM PUBLIC, anon;

-- telegram_notifications: admin read/retry & service_role Edge Fn only
REVOKE ALL ON TABLE public.telegram_notifications FROM PUBLIC, anon;

-- ── 1B. Intentional public-access exceptions (10 tables — reduce excess only) ─
-- NOT APPROVED FOR EXECUTION — Preserves required SELECT/INSERT workflows!
-- NOTE: Includes PG17 `MAINTAIN` privilege observed in S6-1.

-- store_settings: KEEP `SELECT` ONLY (js/product-extras.js:169; RLS `is_public = true`)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.store_settings FROM PUBLIC, anon;

-- customer_reviews: KEEP `INSERT` ONLY (src/pages/write-review.astro:633,641; RLS `status = 'pending'`)
REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customer_reviews FROM PUBLIC, anon;

-- 8 catalog tables: KEEP `SELECT` ONLY (js/catalog-api.js, [slug].astro, js/cart.js:292)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.products FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.product_categories FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.product_age_groups FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.product_variations FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.product_images FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.product_included_items FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.site_content FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.bundle_pricing_rules FROM PUBLIC, anon;

-- =============================================================================
-- SECTION 2 — order_daily_counters (STRICTLY INTERNAL / DEFAULT-DENY)
--   NOT APPROVED FOR EXECUTION
--   Evidence: S6-3 confirmed 0 policies, RLS enabled, accessed solely by
--   SECURITY DEFINER `next_hb_order_number()` (called only by SECURITY DEFINER
--   `create_store_order` and `admin_create_manual_order`). Order numbering is
--   unaffected because callers run under function-owner privileges.
-- =============================================================================
REVOKE ALL ON TABLE public.order_daily_counters FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- SECTION 3 — FUTURE-OBJECT DEFAULT PRIVILEGES: ROLE `postgres` (public ONLY)
--   NOT APPROVED FOR EXECUTION — Affects FUTURE objects created by `postgres`!
--   Does NOT modify existing tables/sequences/functions.
--   Trade-off / Dependency Risk: Future migrations adding public catalog tables
--   or public RPCs MUST include explicit `GRANT SELECT` / `GRANT EXECUTE`!
-- =============================================================================
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;

-- =============================================================================
-- SECTION 4 — FUTURE-OBJECT DEFAULT PRIVILEGES: ROLE `supabase_admin` (SEPARATE)
--   NOT APPROVED FOR EXECUTION — COMMENTED OUT ON PURPOSE!
--   Why separate: Standard SQL Editor role (`postgres`) usually lacks permission
--   to alter `supabase_admin` default ACLs. Do NOT mix into a `postgres`
--   transaction — address separately via Supabase platform/support if needed,
--   and continue placing explicit `REVOKE ALL` in every new migration.
-- =============================================================================
/*
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
--   REVOKE ALL ON TABLES FROM PUBLIC, anon;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
--   REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
--   REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;
*/

-- =============================================================================
-- SECTION 5 — FUNCTION `EXECUTE` & SEQUENCE PRIVILEGES (EXPLICITLY DEFERRED)
--   • Existing sequences: 0 anon-accessible sequences (S6-5). No change needed.
--   • Preserved public RPCs (keep anon EXECUTE):
--       create_store_order, validate_coupon, submit_website_enquiry,
--       compute_bundle_discount, update_analytics_heartbeat,
--       upsert_abandoned_cart, get_approved_reviews, get_recommended_products,
--       record_analytics_event.
--   • Deferred / NOT modified here (external consumers unknown or trigger):
--       get_bee_points_leaderboard (awaiting owner confirmation),
--       set_order_user_id, set_updated_at, and unidentified 5th live function.
--   • `storage` schema: OUT OF SCOPE. Zero Storage statements in this draft.
-- =============================================================================

-- =============================================================================
-- SECTION 6 — POST-CHANGE VERIFICATION QUERIES (READ-ONLY — DOCUMENTATION ONLY)
--   Run after any approved change window to confirm exact least-privilege state
--   and confirm storefront/admin/order workflows remain intact.
-- =============================================================================
/*
-- 6A. Expect 0 rows: no public table outside customer_reviews has excess anon write/DDL
SELECT c.relname AS table_name
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  AND (
    has_table_privilege('anon', c.oid, 'UPDATE')
    OR has_table_privilege('anon', c.oid, 'DELETE')
    OR has_table_privilege('anon', c.oid, 'TRUNCATE')
    OR has_table_privilege('anon', c.oid, 'REFERENCES')
    OR has_table_privilege('anon', c.oid, 'TRIGGER')
    OR has_table_privilege('anon', c.oid, 'MAINTAIN')
    OR (has_table_privilege('anon', c.oid, 'INSERT') AND c.relname <> 'customer_reviews')
  );

-- 6B. Expect all 8 catalog tables + store_settings = true; customer_reviews INSERT = true
SELECT
  c.relname,
  has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
  has_table_privilege('anon', c.oid, 'INSERT') AS anon_insert
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'products','product_categories','product_age_groups','product_variations',
    'product_images','product_included_items','site_content',
    'bundle_pricing_rules','store_settings','customer_reviews',
    'order_daily_counters'
  )
ORDER BY c.relname;
*/
