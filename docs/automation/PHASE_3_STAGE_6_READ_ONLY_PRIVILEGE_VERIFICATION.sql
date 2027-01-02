-- =============================================================================
-- HoneyBee Learning Store — Phase 3 Stage 6
-- Read-Only Privilege Verification SQL (Manual Execution by Project Owner)
--
-- Target Project: ahoxenaspjpnddpnctss
-- Baseline Commit: 23f4b9416ebceed2a0a10568dc46505ff0dc945b
-- Mode: STRICTLY READ-ONLY (SELECT / WITH ... SELECT ONLY)
--       • Zero DML, zero DDL, zero GRANT/REVOKE, zero function invocations
--       • Zero customer/order/loyalty rows, zero sequence values read
--
-- Execution Instructions:
--   Run each section (S6-1 through S6-6) INDIVIDUALLY in Supabase SQL Editor.
--   Do NOT run PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- S6-1 — Default Privileges (pg_default_acl + pg_roles + pg_namespace)
--   Inspects default ACLs affecting future objects in schema `public` (and
--   global defaults where defaclnamespace = 0), including `postgres` and any
--   other role with defaults touching `public`.
--   Note: Default ACLs apply to FUTURE objects only — confirm whether they
--   match the existing 7-privilege grants observed on the 17 tables.
-- -----------------------------------------------------------------------------
SELECT
  r.rolname AS default_acl_owner_role,
  COALESCE(n.nspname, '<GLOBAL>') AS schema_name,
  CASE d.defaclobjtype
    WHEN 'r' THEN 'table'
    WHEN 'S' THEN 'sequence'
    WHEN 'f' THEN 'function'
    WHEN 'T' THEN 'type'
    WHEN 'n' THEN 'schema'
    ELSE d.defaclobjtype::text
  END AS object_type,
  CASE
    WHEN a.grantor = 0 THEN 'PUBLIC'
    ELSE COALESCE(gr.rolname, format('oid:%s', a.grantor))
  END AS grantor_role,
  CASE
    WHEN a.grantee = 0 THEN 'PUBLIC'
    ELSE COALESCE(ge.rolname, format('oid:%s', a.grantee))
  END AS grantee_role,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
JOIN pg_roles r
  ON r.oid = d.defaclrole
LEFT JOIN pg_namespace n
  ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a
LEFT JOIN pg_roles gr
  ON gr.oid = a.grantor
LEFT JOIN pg_roles ge
  ON ge.oid = a.grantee
WHERE d.defaclnamespace = 0
   OR n.nspname = 'public'
   OR r.rolname = 'postgres'
ORDER BY
  schema_name ASC,
  default_acl_owner_role ASC,
  object_type ASC,
  grantee_role ASC,
  a.privilege_type ASC;

-- -----------------------------------------------------------------------------
-- S6-2 — Catalog & Bundle Pricing Table Privileges (8 Tables)
--   Reports effective SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES,
--   and TRIGGER privileges via has_table_privilege() for anon, authenticated,
--   and service_role, plus table existence and RLS status. Metadata only.
-- -----------------------------------------------------------------------------
WITH catalog_tables(table_name) AS (
  VALUES
    ('products'),
    ('product_categories'),
    ('product_age_groups'),
    ('product_variations'),
    ('product_images'),
    ('product_included_items'),
    ('site_content'),
    ('bundle_pricing_rules')
),
roles(role_name) AS (
  VALUES ('anon'), ('authenticated'), ('service_role')
)
SELECT
  t.table_name,
  (c.oid IS NOT NULL) AS table_exists,
  COALESCE(c.relrowsecurity, false) AS rls_enabled,
  COALESCE(c.relforcerowsecurity, false) AS force_rls,
  ro.role_name,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'SELECT') ELSE NULL END AS can_select,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'INSERT') ELSE NULL END AS can_insert,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'UPDATE') ELSE NULL END AS can_update,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'DELETE') ELSE NULL END AS can_delete,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'TRUNCATE') ELSE NULL END AS can_truncate,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'REFERENCES') ELSE NULL END AS can_references,
  CASE WHEN c.oid IS NOT NULL THEN has_table_privilege(ro.role_name, c.oid, 'TRIGGER') ELSE NULL END AS can_trigger
FROM catalog_tables t
CROSS JOIN roles ro
LEFT JOIN pg_namespace n
  ON n.nspname = 'public'
LEFT JOIN pg_class c
  ON c.relnamespace = n.oid
 AND c.relname = t.table_name
 AND c.relkind IN ('r', 'p')
ORDER BY
  t.table_name ASC,
  CASE ro.role_name WHEN 'anon' THEN 1 WHEN 'authenticated' THEN 2 ELSE 3 END ASC;

-- -----------------------------------------------------------------------------
-- S6-3 — order_daily_counters Authenticated & Anonymous Privilege Check
--   Inspects effective privileges, RLS status, policy count, and static
--   function references in pg_proc.prosrc (no function execution, no row data).
-- -----------------------------------------------------------------------------
WITH target AS (
  SELECT
    c.oid,
    c.relname AS table_name,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS force_rls
  FROM pg_class c
  JOIN pg_namespace n
    ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'order_daily_counters'
    AND c.relkind IN ('r', 'p')
)
SELECT
  t.table_name,
  t.rls_enabled,
  t.force_rls,
  (
    SELECT count(*)
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = 'order_daily_counters'
  ) AS policy_count,
  has_table_privilege('anon', t.oid, 'SELECT') AS anon_select,
  has_table_privilege('anon', t.oid, 'INSERT') AS anon_insert,
  has_table_privilege('anon', t.oid, 'UPDATE') AS anon_update,
  has_table_privilege('anon', t.oid, 'DELETE') AS anon_delete,
  has_table_privilege('anon', t.oid, 'TRUNCATE') AS anon_truncate,
  has_table_privilege('anon', t.oid, 'REFERENCES') AS anon_references,
  has_table_privilege('anon', t.oid, 'TRIGGER') AS anon_trigger,
  has_table_privilege('authenticated', t.oid, 'SELECT') AS auth_select,
  has_table_privilege('authenticated', t.oid, 'INSERT') AS auth_insert,
  has_table_privilege('authenticated', t.oid, 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', t.oid, 'DELETE') AS auth_delete,
  has_table_privilege('authenticated', t.oid, 'TRUNCATE') AS auth_truncate,
  has_table_privilege('authenticated', t.oid, 'REFERENCES') AS auth_references,
  has_table_privilege('authenticated', t.oid, 'TRIGGER') AS auth_trigger,
  (
    SELECT string_agg(
      format('%s(secdef=%s, anon_exec=%s, auth_exec=%s)',
        pr.proname,
        pr.prosecdef,
        has_function_privilege('anon', pr.oid, 'EXECUTE'),
        has_function_privilege('authenticated', pr.oid, 'EXECUTE')
      ),
      '; ' ORDER BY pr.proname
    )
    FROM pg_proc pr
    JOIN pg_namespace pn ON pn.oid = pr.pronamespace
    WHERE pn.nspname = 'public'
      AND pr.prosrc ~* 'order_daily_counters'
  ) AS referencing_public_functions
FROM target t;

-- -----------------------------------------------------------------------------
-- S6-4 — get_bee_points_leaderboard() Function Metadata & Privilege Audit
--   Does NOT invoke the function and does NOT read customer or loyalty rows.
--   Returns signature, SECURITY DEFINER/INVOKER status, search_path config,
--   effective EXECUTE privileges, raw ACL, and definition text for review.
-- -----------------------------------------------------------------------------
SELECT
  (p.oid IS NOT NULL) AS function_exists,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_get_function_result(p.oid) AS return_signature,
  l.lanname AS language,
  p.prosecdef AS is_security_definer,
  (NOT p.prosecdef) AS is_security_invoker,
  p.provolatile AS volatility,
  p.proconfig AS config_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_can_execute,
  (p.prosrc ~* 'is_hbl_admin\s*\(') AS references_is_hbl_admin,
  (p.prosrc ~* 'is_hbl_owner\s*\(') AS references_is_hbl_owner,
  (p.prosrc ~* 'auth\.uid\s*\(') AS references_auth_uid,
  p.proacl::text AS raw_acl,
  p.prosrc AS function_body_metadata
FROM pg_proc p
JOIN pg_namespace n
  ON n.oid = p.pronamespace
JOIN pg_language l
  ON l.oid = p.prolang
WHERE n.nspname = 'public'
  AND p.proname = 'get_bee_points_leaderboard'
ORDER BY identity_args ASC;

-- -----------------------------------------------------------------------------
-- S6-5 — Public Schema Sequence Privilege Audit
--   Reports effective USAGE, SELECT, UPDATE privileges for anon, authenticated,
--   and service_role, plus owner and raw ACL metadata.
--   NEVER reads sequence values (last_value) and NEVER advances sequences.
-- -----------------------------------------------------------------------------
SELECT
  c.relname AS sequence_name,
  pg_get_userbyid(c.relowner) AS owner_role,
  has_sequence_privilege('anon', c.oid, 'USAGE') AS anon_usage,
  has_sequence_privilege('anon', c.oid, 'SELECT') AS anon_select,
  has_sequence_privilege('anon', c.oid, 'UPDATE') AS anon_update,
  has_sequence_privilege('authenticated', c.oid, 'USAGE') AS auth_usage,
  has_sequence_privilege('authenticated', c.oid, 'SELECT') AS auth_select,
  has_sequence_privilege('authenticated', c.oid, 'UPDATE') AS auth_update,
  has_sequence_privilege('service_role', c.oid, 'USAGE') AS service_usage,
  has_sequence_privilege('service_role', c.oid, 'SELECT') AS service_select,
  has_sequence_privilege('service_role', c.oid, 'UPDATE') AS service_update,
  c.relacl::text AS raw_acl
FROM pg_class c
JOIN pg_namespace n
  ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'S'
ORDER BY c.relname ASC;

-- -----------------------------------------------------------------------------
-- S6-6 — Consolidated Privilege Summary (Compact Counts — Metadata Only)
--   Zero customer rows, zero order data, zero tokens, zero secrets.
-- -----------------------------------------------------------------------------
WITH
anon_priv_tables AS (
  SELECT
    c.relname AS table_name,
    has_table_privilege('anon', c.oid, 'SELECT') AS s,
    has_table_privilege('anon', c.oid, 'INSERT') AS i,
    has_table_privilege('anon', c.oid, 'UPDATE') AS u,
    has_table_privilege('anon', c.oid, 'DELETE') AS d,
    has_table_privilege('anon', c.oid, 'TRUNCATE') AS tr,
    has_table_privilege('anon', c.oid, 'REFERENCES') AS rf,
    has_table_privilege('anon', c.oid, 'TRIGGER') AS tg
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
),
catalog_names(table_name) AS (
  VALUES
    ('products'), ('product_categories'), ('product_age_groups'),
    ('product_variations'), ('product_images'), ('product_included_items'),
    ('site_content'), ('bundle_pricing_rules')
),
anon_exec_funcs AS (
  SELECT
    p.proname,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
),
public_seqs AS (
  SELECT
    c.relname,
    (
      has_sequence_privilege('anon', c.oid, 'USAGE')
      OR has_sequence_privilege('anon', c.oid, 'SELECT')
      OR has_sequence_privilege('anon', c.oid, 'UPDATE')
    ) AS anon_any_seq_priv
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'S'
)
SELECT
  '1_public_tables_with_excess_anon_write_or_ddl' AS metric,
  count(*)::text AS value,
  'Tables where anon holds INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER (excludes intentional customer_reviews INSERT)' AS note
FROM anon_priv_tables
WHERE (i OR u OR d OR tr OR rf OR tg)
  AND NOT (table_name = 'customer_reviews' AND i AND NOT u AND NOT d AND NOT tr AND NOT rf AND NOT tg)

UNION ALL
SELECT
  '2_catalog_tables_with_anon_select',
  format('%s / 8', count(*)),
  'Required public catalog SELECT access (products, categories, age_groups, variations, images, included_items, site_content, bundle_pricing_rules)'
FROM anon_priv_tables a
JOIN catalog_names cn ON cn.table_name = a.table_name
WHERE a.s

UNION ALL
SELECT
  '3_store_settings_anon_select_and_excess',
  format('select=%s, excess_other=%s', s, (i OR u OR d OR tr OR rf OR tg)),
  'Expected: select=true, excess_other=false (currently expecting excess_other=true prior to remediation)'
FROM anon_priv_tables
WHERE table_name = 'store_settings'

UNION ALL
SELECT
  '4_customer_reviews_anon_insert_and_excess',
  format('insert=%s, excess_other=%s', i, (s OR u OR d OR tr OR rf OR tg)),
  'Expected: insert=true, excess_other=false (currently expecting excess_other=true prior to remediation)'
FROM anon_priv_tables
WHERE table_name = 'customer_reviews'

UNION ALL
SELECT
  '5_anon_exec_unexpected_or_review_functions',
  count(*)::text,
  'public functions executable by anon excluding known storefront RPC allowlist (review manually)'
FROM anon_exec_funcs
WHERE anon_exec
  AND proname NOT IN (
    'create_store_order',
    'validate_coupon',
    'submit_website_enquiry',
    'compute_bundle_discount',
    'update_analytics_heartbeat',
    'upsert_abandoned_cart',
    'get_approved_reviews',
    'get_recommended_products',
    'is_hbl_admin',
    'is_hbl_owner'
  )

UNION ALL
SELECT
  '6_public_sequences_with_anon_priv',
  count(*)::text,
  'public sequences where anon has USAGE, SELECT, or UPDATE (0 expected if UUID PKs only)'
FROM public_seqs
WHERE anon_any_seq_priv

UNION ALL
SELECT
  '7_order_daily_counters_auth_any_priv',
  format('%s', (auth_s OR auth_i OR auth_u OR auth_d OR auth_tr OR auth_rf OR auth_tg)),
  'true indicates authenticated retains inherited privileges on 0-policy default-deny table'
FROM (
  SELECT
    has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_s,
    has_table_privilege('authenticated', c.oid, 'INSERT') AS auth_i,
    has_table_privilege('authenticated', c.oid, 'UPDATE') AS auth_u,
    has_table_privilege('authenticated', c.oid, 'DELETE') AS auth_d,
    has_table_privilege('authenticated', c.oid, 'TRUNCATE') AS auth_tr,
    has_table_privilege('authenticated', c.oid, 'REFERENCES') AS auth_rf,
    has_table_privilege('authenticated', c.oid, 'TRIGGER') AS auth_tg
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'order_daily_counters' AND c.relkind IN ('r', 'p')
) od

UNION ALL
SELECT
  '8_default_acl_rows_granting_anon_in_public',
  count(*)::text,
  'pg_default_acl entries granting privileges to anon or PUBLIC for public/global defaults'
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a
LEFT JOIN pg_roles ge ON ge.oid = a.grantee
WHERE (d.defaclnamespace = 0 OR n.nspname = 'public')
  AND (a.grantee = 0 OR ge.rolname = 'anon')

ORDER BY metric ASC;
