# HoneyBee Learning Store — Phase 3 Gate A2 Read-Only SQL Execution Checklist

> **Mode:** **STRICTLY READ-ONLY MANUAL INSPECTION (Supabase SQL Editor)**  
> **Target Project:** `ahoxenaspjpnddpnctss` · **Baseline Commit:** `b0ba7cbc64ab04a35f52ede1853f8da402ccddd8`  
> **Source SQL Files (Unmodified):**  
> - [PHASE_3_READ_ONLY_RLS_VERIFICATION.sql](./PHASE_3_READ_ONLY_RLS_VERIFICATION.sql) (`9` `SELECT` statements across Sections 1–8)  
> - [PHASE_3_PRODUCT_IMAGE_AUDIT.sql](./PHASE_3_PRODUCT_IMAGE_AUDIT.sql) (`3` `SELECT` statements across Sections 1–3)  
> **Do NOT run any `INSERT`, `UPDATE`, `DELETE`, DDL, or live Gate A2/B/C1/C2 probe during this checklist.**

---

## 1. Pre-Execution Checks (Operator)

- [ ] Confirm you are in Supabase Dashboard → Project **`ahoxenaspjpnddpnctss`** → **SQL Editor**.
- [ ] Confirm **zero PII / customer rows** will be exported (all 12 statements return schema metadata or integer counts only).
- [ ] Run each `SELECT` statement **one at a time** so result sets do not overwrite each other.
- [ ] Save/copy each result as CSV/table output with its statement ID (`RLS-1` through `RLS-8`, `IMG-1` through `IMG-3`) — do **not** paste secrets or keys.

---

## 2. Part A — RLS & Function Security Checklist (`PHASE_3_READ_ONLY_RLS_VERIFICATION.sql` — 9 Statements)

> **Important:** **Section 7 contains TWO separate `SELECT` statements** (`RLS-7a` and `RLS-7b`). Run both individually!

| ID | SQL Section | What It Verifies | Expected / Healthy Baseline | Done |
|---|---|---|---|---|
| **RLS-1** | Section 1 | Table existence, `relrowsecurity` (`rls_enabled`), `relforcerowsecurity` (`force_rls`), `pg_tables.rowsecurity`, `policy_count` across 30 private tables + `store_settings` (`31` rows) | `table_exists = true`, `rls_enabled = true`, `pg_tables_rowsecurity = true` on **all 31** tables | [ ] |
| **RLS-2** | Section 2 | Explicit grants in `information_schema.role_table_grants` for `anon`, `authenticated`, `PUBLIC` | Explains the `14` (`401`) vs `16` (`200 */0`) split from Gate A1; zero unexpected `anon` write grants | [ ] |
| **RLS-3** | Section 3 | Effective privileges via `has_table_privilege()` (`SELECT`/`INSERT`/`UPDATE`/`DELETE`) for `anon` and `authenticated` | `anon_update = false`, `anon_delete = false`; `anon_insert = false` (except intentionally public `customer_reviews` if granted) | [ ] |
| **RLS-4** | Section 4 | Complete `pg_policies` inventory (permissive mode, command, roles, `USING`, `WITH CHECK`) for all 31 targets | Private tables restricted to `is_hbl_admin()` or owner `auth.uid()`; `store_settings` public read limited to `is_public = true` | [ ] |
| **RLS-5** | Section 5 | Automated detector for `RLS_DISABLED`, `RLS_ENABLED_NO_POLICIES`, and `PERMISSIVE_TRUE_EXPRESSION` (`public`/`anon`) | Zero `RLS_DISABLED`; review any `RLS_ENABLED_NO_POLICIES` (default-deny only); zero unintended `PERMISSIVE_TRUE_EXPRESSION` | [ ] |
| **RLS-6** | Section 6 | Function security (`prosecdef`, `proconfig` / `search_path`, `anon`/`authenticated`/`service_role` `EXECUTE`, `is_hbl_admin`/`is_hbl_owner`/`auth.jwt` refs, raw `proacl`) for 9 functions | `anon_can_execute = false` on `lookup_bee_points` and all 6 `admin_*` / `record_bee_points_transaction` RPCs; `search_path` pinned (`proconfig` non-null) on all `SECURITY DEFINER` functions | [ ] |
| **RLS-7a** | Section 7 **(Stmt 1 of 2)** | `rls_enabled`, `force_rls`, and effective `anon`/`authenticated` privileges on `products`, `product_variations`, `bundle_pricing_rules` | `rls_enabled = true` on all 3; zero unexpected `anon_insert` / `anon_update` / `anon_delete` | [ ] |
| **RLS-7b** | Section 7 **(Stmt 2 of 2)** | Full `pg_policies` inventory for `products`, `product_variations`, `bundle_pricing_rules` | Public `SELECT` scoped to active/non-archived only; writes restricted to `is_hbl_admin()` | [ ] |
| **RLS-8** | Section 8 | Aggregate `count(*)` for the `16` Gate A1 `200 */0` tables + `store_settings WHERE is_public = false` (`17` rows, integer counts only) | Confirms which `200 */0` tables are **populated** behind RLS vs genuinely empty (does **not** prove isolation by itself) | [ ] |

---

## 3. Part B — Product Image Audit Checklist (`PHASE_3_PRODUCT_IMAGE_AUDIT.sql` — 3 Statements)

| ID | SQL Section | What It Verifies | Expected / Healthy Baseline | Done |
|---|---|---|---|---|
| **IMG-1** | Section 1 | Mutually exclusive URL classifications (`1`–`6`) × `storage_path` populated/empty | Sum of `row_count` matches total (`115` in Gate A1); identifies the exact nature of the `20` non-matching URLs | [ ] |
| **IMG-2** | Section 2 | Single-row rollup across classifications `1`–`8` | `count_1` matches Gate A1 (`95`); `count_2`–`count_6` sum to remaining (`20`); `count_7 + count_8 = total_rows` | [ ] |
| **IMG-3** | Section 3 | Active vs archived breakdown (`is_active`, `is_archived`, `is_supabase_public_url`, `has_storage_path`) | Identifies whether non-Supabase URLs appear on active storefront products (vs inactive/archived) | [ ] |

---

## 4. Result Interpretation & Blocker Classification Guide

> **Core rule:** Never treat an empty result (`0` rows / `*/0` / `[]`) as proof that a table or policy is secure. An empty result on a populated table requires **matching `pg_policies` + `has_table_privilege` evidence** (and **Gate B / T42** for cross-customer row-level proof).

| Severity | Observed Condition | Classification & Required Action |
|---|---|---|
| **BLOCKER (P0)** | `rls_enabled = false` on **any** of the 30 private tables, `store_settings`, `products`, `product_variations`, or `bundle_pricing_rules` | **STOP Gate A2/B/C1/C2.** Do not run `INSERT` probes. Prepare owner-approved RLS remediation plan. |
| **BLOCKER (P0)** | Unexpected `anon_insert`, `anon_update`, or `anon_delete = true` paired with missing/permissive RLS policy (`USING (true)` / `WITH CHECK (true)` or absent policy check) | **STOP Gate A2 Phase B (`INSERT` probes).** Risk of anonymous write exposure. Investigate exact policy/grant mismatch immediately. |
| **BLOCKER (P0)** | Any `PERMISSIVE_TRUE_EXPRESSION` for `public`/`anon` outside intentional `customer_reviews` pending `INSERT` (and verify `customer_reviews` `SELECT` is NOT `true`!) | **STOP.** Inspect exact `qual` / `with_check` expression manually. |
| **BLOCKER (P0)** | `anon_can_execute = true` on `lookup_bee_points`, `admin_manage_allowlist`, `admin_update_order`, `admin_update_production`, `admin_adjust_product_stock`, `admin_record_material_movement`, or `record_bee_points_transaction` | **STOP Gate A2 RPC probes** — especially `admin_manage_allowlist` (`upsert` would insert a row!). Report ACL drift for remediation. |
| **BLOCKER (P1)** | Any `SECURITY DEFINER` function in **RLS-6** has `config_settings IS NULL` (missing pinned `search_path`) or lacks `is_hbl_admin()` / `is_hbl_owner()` check | **BLOCKER before Gate C1/B.** Flag for `search_path` / auth-guard hardening review. |
| **BLOCKER (P1)** | Any private table in **RLS-8** has unexpected populated count discrepant with repo expectations (or `RLS-4` shows `authenticated`-only `USING (true)` allowing any signed-in customer to read all rows) | **HOLD Gate B/C1.** Remember `RLS-5` checks `public`/`anon` literals only — manually inspect `authenticated` policies in **RLS-4** and **RLS-7b**! |
| **INVESTIGATE (P2)** | `RLS_ENABLED_NO_POLICIES` on a table | Confirm whether intentional default-deny (e.g. `api_rate_limits` service-role only) and verify `anon_*` / `auth_*` privileges are `false`. |
| **INVESTIGATE (P2)** | `IMG-1`–`IMG-3` shows `count_3_relative_png_jpg_jpeg_path`, `count_5_external_https_url`, or `count_6_null_or_empty_url` `> 0` on active products | Schedule the local browser image-health check (no DB writes) before deciding on any asset cleanup. |
| **INFO / PASS** | `count_2_relative_webp_path > 0` with `has_storage_path = false` on active products | Expected per `20270101000011_sync_local_webp_paths.sql` and `js/catalog-api.js:61`; confirm visually via local build check. |
| **INFO / PASS** | `RLS-8` returns `> 0` rows on a `200 */0` table **AND** `RLS-4` confirms strict admin/owner-only `SELECT` policies | Confirms Gate A1 `*/0` was caused by RLS filtering (not emptiness). Still requires **Gate B (T42)** for empirical cross-customer proof. |

---

## 5. Known Cross-Document Discrepancies (Recorded — Existing Files Unmodified)

1. **Matrix staleness ([PHASE_3_TEST_ISOLATION_MATRIX.md](./PHASE_3_TEST_ISOLATION_MATRIX.md)):** Banner line 4 still reads `"NO tests in this matrix have been executed"` and Gate A1 rows read `"Yes (with explicit approval)"`, whereas Gate A1 metadata/T41/T44 are complete in [PHASE_3_GATE_A1_EXECUTION_REPORT.md](./PHASE_3_GATE_A1_EXECUTION_REPORT.md).
2. **`T40 Part 1` partial scope:** Matrix lists local browser DOM parity + `product_age_groups` + `product_included_items`; Gate A1 executed REST & Storage metadata checks only (correctly marked deferred in the Gate A1 report).
3. **`admin_manage_allowlist` probe action:** Matrix `T43` does not pin `p_action`; [PHASE_3_GATE_A2_OPERATION_RISK_REVIEW.md](./PHASE_3_GATE_A2_OPERATION_RISK_REVIEW.md) correctly flags that `'upsert'` would insert if owner auth drifted and recommends `'remove'`.
4. **`Prefer` header on `PATCH`/`DELETE`:** Matrix `T43` mentions `Prefer: return=minimal`; Risk Review recommends `Prefer: count=exact,return=minimal` to verify `0` affected rows via `Content-Range` without returning row bodies.
5. **Query 5 (`RLS-5`) scope boundary:** Automated `PERMISSIVE_TRUE_EXPRESSION` check filters `roles && ARRAY['public', 'anon']` only and covers the 31 tables in Sections 1–5 (not `authenticated`-only policies or `products`/`product_variations`/`bundle_pricing_rules`, which must be reviewed manually in **RLS-4** and **RLS-7b**).
6. **Minor comment/alias nits in [PHASE_3_PRODUCT_IMAGE_AUDIT.sql](./PHASE_3_PRODUCT_IMAGE_AUDIT.sql):** Section 1 comment says `category_count` while column alias is `row_count`; Section 2 alias `count_5_external_https_url` matches `^https?://` (both HTTP and HTTPS). Zero functional impact.
7. **Commit reference progression:** Gate A1 report records `ca538df` (the commit reviewed when Gate A1 ran); `0bb8079` committed the Gate A1 execution report; Stage 2 baseline commit `b0ba7cb` added the Stage 2 SQL and risk review files; `33ba712` added this Gate A2 SQL execution checklist; current latest commit is `30a34a4`.
