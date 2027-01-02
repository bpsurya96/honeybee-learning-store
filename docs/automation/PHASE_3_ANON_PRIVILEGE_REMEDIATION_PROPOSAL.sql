-- =============================================================================
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
-- !!  DOCUMENTATION ONLY — NOT APPROVED FOR EXECUTION                        !!
-- !!  DO NOT RUN THIS FILE AGAINST PRODUCTION (ahoxenaspjpnddpnctss)         !!
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
--
-- HoneyBee Learning Store — Phase 3 Stage 5
-- Proposed Anonymous Role Privilege Remediation (Least-Privilege Proposal)
--
-- Target Project: ahoxenaspjpnddpnctss
-- Baseline Commit: b707adf2621a3e3e73a0dbb15b6ac9961c4b1c4e
-- Status: PROPOSAL ONLY — requires explicit owner review, live pg_default_acl
--         confirmation, backup/snapshot, and separate change-window approval.
--
-- Root Cause Summary:
--   Zero migrations in `supabase/migrations/` explicitly grant INSERT, UPDATE,
--   DELETE, TRUNCATE, REFERENCES, or TRIGGER to `anon` on the 17 tables below.
--   All 14 tables returning HTTP 401 in Gate A1 explicitly ran:
--       REVOKE ALL ON public.<table> FROM PUBLIC, anon;
--   The 17 tables below omitted that statement and inherited Supabase's
--   platform-default 7-privilege grant (SELECT, INSERT, UPDATE, DELETE,
--   TRUNCATE, REFERENCES, TRIGGER) to `anon`.
--
-- Important Notes:
--   • This proposal does NOT use blanket `REVOKE ... ON ALL TABLES` statements.
--   • Table-level, schema-level, sequence-level, function-level, and default
--     privileges are treated separately.
--   • Revoking table privileges does NOT alter SECURITY DEFINER RPC EXECUTE
--     grants or sequence USAGE privileges — verify those separately.
--   • Wrap any approved future execution in an explicit transaction only after
--     testing against a disposable branch/restore copy.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- SECTION A — TABLES WITH ZERO VERIFIED DIRECT `anon` ACCESS (15 TABLES)
--   Evidence: No direct anonymous client `.from()` reads/writes exist in js/,
--   src/, or supabase/functions/. Storefront writes use SECURITY DEFINER RPCs
--   (`create_store_order`, `validate_coupon`, `record_analytics_event`,
--   `update_analytics_heartbeat`); admin UI uses `authenticated`; Edge Functions
--   use `service_role`.
-- -----------------------------------------------------------------------------

-- 1. admin_allowlist — Admin directory (authenticated admins + service_role)
REVOKE ALL ON TABLE public.admin_allowlist FROM PUBLIC, anon;

-- 2. analytics_events — Populated via SECURITY DEFINER RPCs; read by admin RPCs
REVOKE ALL ON TABLE public.analytics_events FROM PUBLIC, anon;

-- 3. analytics_sessions — Populated via SECURITY DEFINER RPCs; read by admin RPCs
REVOKE ALL ON TABLE public.analytics_sessions FROM PUBLIC, anon;

-- 4. bee_points_customers — Customer PII / loyalty balances (admin + SECURITY DEFINER)
REVOKE ALL ON TABLE public.bee_points_customers FROM PUBLIC, anon;

-- 5. bee_points_transactions — Loyalty ledger (admin + SECURITY DEFINER)
REVOKE ALL ON TABLE public.bee_points_transactions FROM PUBLIC, anon;

-- 6. coupons — Storefront uses `validate_coupon` RPC, never direct table SELECT
REVOKE ALL ON TABLE public.coupons FROM PUBLIC, anon;

-- 7. customer_profiles — Customer PII; accessed via `get_my_profile` / update RPCs
REVOKE ALL ON TABLE public.customer_profiles FROM PUBLIC, anon;

-- 8. daily_summary_runs — Service-role Edge Function & admin read only
REVOKE ALL ON TABLE public.daily_summary_runs FROM PUBLIC, anon;

-- 9. inventory_adjustments — Admin UI & SECURITY DEFINER stock RPCs only
REVOKE ALL ON TABLE public.inventory_adjustments FROM PUBLIC, anon;

-- 10. notification_logs — Service-role Edge Function outbox only
REVOKE ALL ON TABLE public.notification_logs FROM PUBLIC, anon;

-- 11. order_daily_counters — Zero policies; accessed ONLY by SECURITY DEFINER
--     `next_hb_order_number()`. Intentional default-deny table.
REVOKE ALL ON TABLE public.order_daily_counters FROM PUBLIC, anon;

-- 12. order_items — Customer read via authenticated RLS / `get_my_orders` RPC
REVOKE ALL ON TABLE public.order_items FROM PUBLIC, anon;

-- 13. order_status_history — Admin UI & service-role Edge Function only
REVOKE ALL ON TABLE public.order_status_history FROM PUBLIC, anon;

-- 14. orders — Customer read via authenticated RLS / `get_my_orders` RPC;
--     checkout uses SECURITY DEFINER `create_store_order` RPC.
REVOKE ALL ON TABLE public.orders FROM PUBLIC, anon;

-- 15. telegram_notifications — Admin read/retry & service-role Edge Function only
REVOKE ALL ON TABLE public.telegram_notifications FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- SECTION B — INTENTIONAL PUBLIC-ACCESS EXCEPTIONS (REDUCE TO MINIMUM, 2 TABLES)
--   Do NOT remove the justified privilege; revoke only excess privileges
--   (including TRUNCATE, TRIGGER, REFERENCES, and unnecessary DML/SELECT).
-- -----------------------------------------------------------------------------

-- 16. store_settings
--   Verified anon dependency: js/product-extras.js:169 reads `loyalty_rules`.
--   RLS policy "Public read public store_settings" restricts SELECT to
--   `USING (is_public = true)`.
--   Keep: SELECT ONLY. Remove: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.store_settings FROM PUBLIC, anon;
-- Confirm SELECT remains granted to anon (already present via existing grant):
-- GRANT SELECT ON TABLE public.store_settings TO anon;

-- 17. customer_reviews
--   Verified anon dependency: src/pages/write-review.astro:633,641 submits new
--   pending reviews via direct table INSERT. Public display uses SECURITY DEFINER
--   RPC `get_approved_reviews()`, NOT direct table SELECT.
--   RLS policy "Public insert pending review" restricts INSERT to
--   `WITH CHECK (status = 'pending')`.
--   Keep: INSERT ONLY. Remove: SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER.
REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.customer_reviews FROM PUBLIC, anon;
-- Confirm INSERT remains granted to anon (already present via existing grant):
-- GRANT INSERT ON TABLE public.customer_reviews TO anon;

-- -----------------------------------------------------------------------------
-- SECTION C — INVESTIGATION_REQUIRED (DO NOT APPLY WITHOUT LIVE GRANT CHECK)
--   Not revoked in this proposal because live privilege evidence was not yet
--   supplied for these objects:
--     1. public.bundle_pricing_rules
--        - 20261226000001_divine_combo_pricing_rules.sql:63-64 granted SELECT
--          without a preceding REVOKE ALL; likely still carries excess anon
--          INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER privileges.
--        - Required anon privilege: SELECT only (js/cart.js:292,
--          js/divine-stories-dynamic.js:280).
--     2. Catalog tables (`products`, `product_categories`, `product_age_groups`,
--        `product_variations`, `product_images`, `product_included_items`,
--        `site_content`)
--        - Required anon privilege: SELECT only (dynamic storefront catalog).
--        - Verify live `has_table_privilege('anon', ...)` before removing any
--          inherited TRUNCATE/TRIGGER/REFERENCES/INSERT/UPDATE/DELETE grants.
--     3. public.order_daily_counters — `authenticated` grants
--        - Zero policies and zero direct client access; confirm live whether
--          `authenticated` privileges should also be revoked (matching
--          `api_rate_limits`).
--     4. public.get_bee_points_leaderboard()
--        - Granted EXECUTE TO anon in 20261221000001_initial_v2_schema.sql:271.
--        - Zero references found in js/, src/, or supabase/functions/.
--        - Confirm live whether still needed or safe to revoke from anon.
--     5. Schema-level & future default privileges (`pg_default_acl`)
--        - Inspect live `pg_default_acl` for role `postgres` in schema `public`.
--        - Do NOT blindly alter Supabase-managed default privileges without
--          verifying impact on future migrations/extensions. Instead, standardize
--          explicit `REVOKE ALL ON TABLE public.<t> FROM PUBLIC, anon;` in
--          every new migration creating a private table.
--     6. Sequences (`USAGE` / `SELECT` / `UPDATE`)
--        - Not audited in RLS-1..RLS-8; verify separately if any serial/identity
--          sequence is exposed to `anon` (most tables use UUID PKs).
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- SECTION D — ALREADY HARDENED (NO ACTION NEEDED — REFERENCE ONLY)
--   These 14 tables already revoked `PUBLIC, anon` in migrations and returned
--   HTTP 401 in Gate A1:
--     abandoned_carts, api_rate_limits (also revoked authenticated),
--     automation_logs, automation_rules, coupon_usages, customer_enquiries,
--     enquiry_followups, marketing_campaigns, operating_expenses,
--     order_expenses, production_history, raw_material_movements,
--     raw_materials, referral_codes.
-- -----------------------------------------------------------------------------

-- =============================================================================
-- SECTION E — ROLLBACK PROPOSAL (COMMENTS ONLY — DO NOT EXECUTE)
--   If a future approved execution unexpectedly breaks a storefront workflow,
--   restore ONLY the specific minimum privilege needed for that workflow (do
--   NOT re-grant TRUNCATE, TRIGGER, or REFERENCES):
--
--   -- Example minimal rollback for store_settings SELECT:
--   -- GRANT SELECT ON TABLE public.store_settings TO anon;
--
--   -- Example minimal rollback for customer_reviews INSERT:
--   -- GRANT INSERT ON TABLE public.customer_reviews TO anon;
--
--   -- Emergency full pre-change state note (only if captured by live snapshot
--   -- prior to execution — never grant broadly unless diagnosing an outage):
--   -- GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
--   --   ON TABLE public.<affected_table> TO anon;
-- =============================================================================
