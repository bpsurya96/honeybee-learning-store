-- =============================================================================
-- HoneyBee Learning Store — Phase 3 Stage 2
-- Read-Only Live Schema, Table Privileges, RLS Policies & Function Security Audit
--
-- Target Project: ahoxenaspjpnddpnctss
-- Scope: All 30 private tables + store_settings (public-subset table) +
--        security-relevant RPCs / auth helper functions
-- Mode: STRICTLY READ-ONLY (SELECT statements only; zero mutations, zero PII)
--
-- Instructions:
--   Run each numbered query block individually in Supabase SQL Editor
--   (or via a read-only PostgreSQL session). Do NOT modify any live object
--   while executing this audit. Save outputs without printing customer rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Table Existence, RLS Enabled, and FORCE ROW LEVEL SECURITY Status
--    Covers all 30 private tables + store_settings (31 targets total).
--    Highlights the 16 private tables that returned HTTP 200 */0 in Gate A1.
-- -----------------------------------------------------------------------------
WITH target_tables(table_name, gate_a1_status, is_private) AS (
  VALUES
    ('orders',                   '200 */0', true),
    ('order_items',              '200 */0', true),
    ('order_status_history',     '200 */0', true),
    ('order_daily_counters',     '200 */0', true),
    ('production_history',       '401',     true),
    ('inventory_adjustments',    '200 */0', true),
    ('bee_points_customers',     '200 */0', true),
    ('bee_points_transactions',  '200 */0', true),
    ('coupons',                  '200 */0', true),
    ('coupon_usages',            '401',     true),
    ('customer_profiles',        '200 */0', true),
    ('customer_enquiries',       '401',     true),
    ('enquiry_followups',        '401',     true),
    ('customer_reviews',         '200 */0', true),
    ('abandoned_carts',          '401',     true),
    ('marketing_campaigns',      '401',     true),
    ('referral_codes',           '401',     true),
    ('automation_rules',         '401',     true),
    ('automation_logs',          '401',     true),
    ('raw_materials',            '401',     true),
    ('raw_material_movements',   '401',     true),
    ('order_expenses',           '401',     true),
    ('operating_expenses',       '401',     true),
    ('analytics_sessions',       '200 */0', true),
    ('analytics_events',         '200 */0', true),
    ('notification_logs',        '200 */0', true),
    ('telegram_notifications',   '200 */0', true),
    ('daily_summary_runs',       '200 */0', true),
    ('admin_allowlist',          '200 */0', true),
    ('api_rate_limits',          '401',     true),
    ('store_settings',           '200 */0 (is_public=false)', false)
)
SELECT
  t.table_name,
  t.gate_a1_status,
  t.is_private,
  (c.oid IS NOT NULL) AS table_exists,
  COALESCE(c.relrowsecurity, false) AS rls_enabled,
  COALESCE(c.relforcerowsecurity, false) AS force_rls,
  COALESCE(pt.rowsecurity, false) AS pg_tables_rowsecurity,
  (
    SELECT count(*)
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = t.table_name
  ) AS policy_count
FROM target_tables t
LEFT JOIN pg_namespace n
  ON n.nspname = 'public'
LEFT JOIN pg_class c
  ON c.relnamespace = n.oid
 AND c.relname = t.table_name
 AND c.relkind IN ('r', 'p')
LEFT JOIN pg_tables pt
  ON pt.schemaname = 'public'
 AND pt.tablename = t.table_name
ORDER BY
  t.gate_a1_status DESC,
  t.table_name ASC;

-- -----------------------------------------------------------------------------
-- 2. Explicit Table Privileges (information_schema.role_table_grants)
--    Inspects anon and authenticated read/write privileges on all 31 targets.
-- -----------------------------------------------------------------------------
WITH target_tables(table_name) AS (
  VALUES
    ('orders'), ('order_items'), ('order_status_history'), ('order_daily_counters'),
    ('production_history'), ('inventory_adjustments'), ('bee_points_customers'),
    ('bee_points_transactions'), ('coupons'), ('coupon_usages'),
    ('customer_profiles'), ('customer_enquiries'), ('enquiry_followups'),
    ('customer_reviews'), ('abandoned_carts'), ('marketing_campaigns'),
    ('referral_codes'), ('automation_rules'), ('automation_logs'),
    ('raw_materials'), ('raw_material_movements'), ('order_expenses'),
    ('operating_expenses'), ('analytics_sessions'), ('analytics_events'),
    ('notification_logs'), ('telegram_notifications'), ('daily_summary_runs'),
    ('admin_allowlist'), ('api_rate_limits'), ('store_settings')
)
SELECT
  g.table_name,
  g.grantee,
  g.privilege_type,
  g.is_grantable
FROM target_tables t
JOIN information_schema.role_table_grants g
  ON g.table_schema = 'public'
 AND g.table_name = t.table_name
 AND g.grantee IN ('anon', 'authenticated', 'PUBLIC')
ORDER BY
  g.table_name ASC,
  g.grantee ASC,
  g.privilege_type ASC;

-- -----------------------------------------------------------------------------
-- 3. Effective Table Privileges via has_table_privilege()
--    Captures inherited PUBLIC / role-membership privileges as well as direct
--    entries. Useful to explain why the 16 Gate A1 tables returned 200 */0.
-- -----------------------------------------------------------------------------
WITH target_tables(table_name, gate_a1_status) AS (
  VALUES
    ('orders', '200 */0'), ('order_items', '200 */0'),
    ('order_status_history', '200 */0'), ('order_daily_counters', '200 */0'),
    ('production_history', '401'), ('inventory_adjustments', '200 */0'),
    ('bee_points_customers', '200 */0'), ('bee_points_transactions', '200 */0'),
    ('coupons', '200 */0'), ('coupon_usages', '401'),
    ('customer_profiles', '200 */0'), ('customer_enquiries', '401'),
    ('enquiry_followups', '401'), ('customer_reviews', '200 */0'),
    ('abandoned_carts', '401'), ('marketing_campaigns', '401'),
    ('referral_codes', '401'), ('automation_rules', '401'),
    ('automation_logs', '401'), ('raw_materials', '401'),
    ('raw_material_movements', '401'), ('order_expenses', '401'),
    ('operating_expenses', '401'), ('analytics_sessions', '200 */0'),
    ('analytics_events', '200 */0'), ('notification_logs', '200 */0'),
    ('telegram_notifications', '200 */0'), ('daily_summary_runs', '200 */0'),
    ('admin_allowlist', '200 */0'), ('api_rate_limits', '401'),
    ('store_settings', '200 */0 (is_public=false)')
)
SELECT
  t.table_name,
  t.gate_a1_status,
  has_table_privilege('anon', format('public.%I', t.table_name), 'SELECT') AS anon_select,
  has_table_privilege('anon', format('public.%I', t.table_name), 'INSERT') AS anon_insert,
  has_table_privilege('anon', format('public.%I', t.table_name), 'UPDATE') AS anon_update,
  has_table_privilege('anon', format('public.%I', t.table_name), 'DELETE') AS anon_delete,
  has_table_privilege('authenticated', format('public.%I', t.table_name), 'SELECT') AS auth_select,
  has_table_privilege('authenticated', format('public.%I', t.table_name), 'INSERT') AS auth_insert,
  has_table_privilege('authenticated', format('public.%I', t.table_name), 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', format('public.%I', t.table_name), 'DELETE') AS auth_delete
FROM target_tables t
WHERE to_regclass(format('public.%I', t.table_name)) IS NOT NULL
ORDER BY
  has_table_privilege('anon', format('public.%I', t.table_name), 'SELECT') DESC,
  t.table_name ASC;

-- -----------------------------------------------------------------------------
-- 4. Full RLS Policy Inventory (pg_policies)
--    Inspects every policy's command, roles, permissive/restrictive mode,
--    USING expression (qual), and WITH CHECK expression.
-- -----------------------------------------------------------------------------
WITH target_tables(table_name) AS (
  VALUES
    ('orders'), ('order_items'), ('order_status_history'), ('order_daily_counters'),
    ('production_history'), ('inventory_adjustments'), ('bee_points_customers'),
    ('bee_points_transactions'), ('coupons'), ('coupon_usages'),
    ('customer_profiles'), ('customer_enquiries'), ('enquiry_followups'),
    ('customer_reviews'), ('abandoned_carts'), ('marketing_campaigns'),
    ('referral_codes'), ('automation_rules'), ('automation_logs'),
    ('raw_materials'), ('raw_material_movements'), ('order_expenses'),
    ('operating_expenses'), ('analytics_sessions'), ('analytics_events'),
    ('notification_logs'), ('telegram_notifications'), ('daily_summary_runs'),
    ('admin_allowlist'), ('api_rate_limits'), ('store_settings')
)
SELECT
  p.tablename AS table_name,
  p.policyname AS policy_name,
  p.permissive,
  p.cmd AS command,
  p.roles AS applicable_roles,
  p.qual AS using_expr,
  p.with_check AS with_check_expr
FROM target_tables t
JOIN pg_policies p
  ON p.schemaname = 'public'
 AND p.tablename = t.table_name
ORDER BY
  p.tablename ASC,
  p.cmd ASC,
  p.policyname ASC;

-- -----------------------------------------------------------------------------
-- 5. High-Risk Policy & Gap Detector (Permissive / Missing Policies)
--    Flags:
--      a) Tables with RLS enabled but zero policies
--      b) Policies explicitly referencing anon/public with literal true qual/check
--      c) Tables with RLS disabled
-- -----------------------------------------------------------------------------
WITH target_tables(table_name) AS (
  VALUES
    ('orders'), ('order_items'), ('order_status_history'), ('order_daily_counters'),
    ('production_history'), ('inventory_adjustments'), ('bee_points_customers'),
    ('bee_points_transactions'), ('coupons'), ('coupon_usages'),
    ('customer_profiles'), ('customer_enquiries'), ('enquiry_followups'),
    ('customer_reviews'), ('abandoned_carts'), ('marketing_campaigns'),
    ('referral_codes'), ('automation_rules'), ('automation_logs'),
    ('raw_materials'), ('raw_material_movements'), ('order_expenses'),
    ('operating_expenses'), ('analytics_sessions'), ('analytics_events'),
    ('notification_logs'), ('telegram_notifications'), ('daily_summary_runs'),
    ('admin_allowlist'), ('api_rate_limits'), ('store_settings')
)
SELECT
  t.table_name,
  'RLS_DISABLED' AS finding_type,
  NULL::text AS detail
FROM target_tables t
JOIN pg_namespace n ON n.nspname = 'public'
JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.table_name AND c.relkind IN ('r', 'p')
WHERE c.relrowsecurity = false

UNION ALL

SELECT
  t.table_name,
  'RLS_ENABLED_NO_POLICIES' AS finding_type,
  'Verify intentional default-deny (anon/authenticated blocked unless bypassed)' AS detail
FROM target_tables t
JOIN pg_namespace n ON n.nspname = 'public'
JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.table_name AND c.relkind IN ('r', 'p')
WHERE c.relrowsecurity = true
  AND NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = t.table_name
  )

UNION ALL

SELECT
  p.tablename AS table_name,
  'PERMISSIVE_TRUE_EXPRESSION' AS finding_type,
  format('policy=%s cmd=%s roles=%s qual=%s with_check=%s',
    p.policyname, p.cmd, array_to_string(p.roles, ','),
    COALESCE(p.qual, 'NULL'), COALESCE(p.with_check, 'NULL')) AS detail
FROM target_tables t
JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = t.table_name
WHERE p.permissive = 'PERMISSIVE'
  AND (
    lower(trim(COALESCE(p.qual, ''))) IN ('true', '(true)')
    OR lower(trim(COALESCE(p.with_check, ''))) IN ('true', '(true)')
  )
  AND (p.roles && ARRAY['public', 'anon']::name[])
ORDER BY finding_type ASC, table_name ASC;

-- -----------------------------------------------------------------------------
-- 6. Function Security Audit (SECURITY DEFINER, search_path, EXECUTE Privileges)
--    Covers auth helpers + T43 target RPCs + lookup_bee_points.
--    Also inspects presence of admin/owner guard strings in prosrc (no execution).
-- -----------------------------------------------------------------------------
WITH target_functions(fn_name) AS (
  VALUES
    ('is_hbl_admin'),
    ('is_hbl_owner'),
    ('lookup_bee_points'),
    ('admin_manage_allowlist'),
    ('admin_update_order'),
    ('admin_update_production'),
    ('admin_adjust_product_stock'),
    ('admin_record_material_movement'),
    ('record_bee_points_transaction')
)
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS signature_args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS config_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_can_execute,
  (p.prosrc ~* 'is_hbl_admin\s*\(') AS references_is_hbl_admin,
  (p.prosrc ~* 'is_hbl_owner\s*\(') AS references_is_hbl_owner,
  (p.prosrc ~* 'auth\.jwt\s*\(') AS references_auth_jwt,
  p.proacl::text AS raw_acl
FROM target_functions tf
JOIN pg_namespace n ON n.nspname = 'public'
JOIN pg_proc p ON p.pronamespace = n.oid AND p.proname = tf.fn_name
ORDER BY p.proname ASC, signature_args ASC;

-- -----------------------------------------------------------------------------
-- 7. Gate A2 Write-Target Catalog Check (Additional Tables Not in 31 Above)
--    Ensures products, product_variations, and bundle_pricing_rules are also
--    verified for RLS, privileges, and policies prior to any Gate A2 probes.
-- -----------------------------------------------------------------------------
WITH a2_extra(table_name) AS (
  VALUES ('products'), ('product_variations'), ('bundle_pricing_rules')
)
SELECT
  e.table_name,
  COALESCE(c.relrowsecurity, false) AS rls_enabled,
  COALESCE(c.relforcerowsecurity, false) AS force_rls,
  has_table_privilege('anon', format('public.%I', e.table_name), 'SELECT') AS anon_select,
  has_table_privilege('anon', format('public.%I', e.table_name), 'INSERT') AS anon_insert,
  has_table_privilege('anon', format('public.%I', e.table_name), 'UPDATE') AS anon_update,
  has_table_privilege('anon', format('public.%I', e.table_name), 'DELETE') AS anon_delete,
  has_table_privilege('authenticated', format('public.%I', e.table_name), 'INSERT') AS auth_insert,
  has_table_privilege('authenticated', format('public.%I', e.table_name), 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', format('public.%I', e.table_name), 'DELETE') AS auth_delete
FROM a2_extra e
JOIN pg_namespace n ON n.nspname = 'public'
JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = e.table_name AND c.relkind IN ('r', 'p')
ORDER BY e.table_name ASC;

SELECT
  p.tablename AS table_name,
  p.policyname AS policy_name,
  p.permissive,
  p.cmd AS command,
  p.roles AS applicable_roles,
  p.qual AS using_expr,
  p.with_check AS with_check_expr
FROM pg_policies p
WHERE p.schemaname = 'public'
  AND p.tablename IN ('products', 'product_variations', 'bundle_pricing_rules')
ORDER BY p.tablename ASC, p.cmd ASC, p.policyname ASC;

-- -----------------------------------------------------------------------------
-- 8. Row-Count Sanity Check for Gate A1 "200 */0" Tables (Aggregate Counts Only)
--    Confirms whether any 200 */0 table is genuinely empty vs populated behind
--    RLS. Returns ONLY integer counts — zero business data, zero PII.
-- -----------------------------------------------------------------------------
SELECT 'orders'                  AS table_name, count(*) AS total_rows FROM public.orders
UNION ALL SELECT 'order_items',              count(*) FROM public.order_items
UNION ALL SELECT 'order_status_history',     count(*) FROM public.order_status_history
UNION ALL SELECT 'order_daily_counters',     count(*) FROM public.order_daily_counters
UNION ALL SELECT 'inventory_adjustments',    count(*) FROM public.inventory_adjustments
UNION ALL SELECT 'bee_points_customers',     count(*) FROM public.bee_points_customers
UNION ALL SELECT 'bee_points_transactions',  count(*) FROM public.bee_points_transactions
UNION ALL SELECT 'coupons',                  count(*) FROM public.coupons
UNION ALL SELECT 'customer_profiles',        count(*) FROM public.customer_profiles
UNION ALL SELECT 'customer_reviews',         count(*) FROM public.customer_reviews
UNION ALL SELECT 'analytics_sessions',       count(*) FROM public.analytics_sessions
UNION ALL SELECT 'analytics_events',         count(*) FROM public.analytics_events
UNION ALL SELECT 'notification_logs',        count(*) FROM public.notification_logs
UNION ALL SELECT 'telegram_notifications',   count(*) FROM public.telegram_notifications
UNION ALL SELECT 'daily_summary_runs',       count(*) FROM public.daily_summary_runs
UNION ALL SELECT 'admin_allowlist',          count(*) FROM public.admin_allowlist
UNION ALL SELECT 'store_settings (private)', count(*) FROM public.store_settings WHERE is_public = false
ORDER BY table_name ASC;
