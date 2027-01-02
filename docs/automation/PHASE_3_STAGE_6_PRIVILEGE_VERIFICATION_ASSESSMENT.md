# HoneyBee Learning Store — Phase 3 Stage 6
# Read-Only Privilege Verification & Remediation Readiness Assessment

> **Status:** **PREPARATION COMPLETE — PENDING MANUAL OWNER SQL EXECUTION (ZERO LIVE CHECKS EXECUTED)**  
> **Repository:** `bpsurya96/honeybee-learning-store` · **Branch:** `main`  
> **Commit Inspected:** `23f4b9416ebceed2a0a10568dc46505ff0dc945b` (`main...origin/main`, clean tree prior to Stage 6 files)  
> **Target Supabase Project:** `ahoxenaspjpnddpnctss`  
> **Read-Only SQL:** [PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql](./PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql)  
> **Execution Checklist:** [PHASE_3_STAGE_6_SQL_EXECUTION_CHECKLIST.md](./PHASE_3_STAGE_6_SQL_EXECUTION_CHECKLIST.md)

---

## 1. Repository Synchronization Status

- **Branch / Remote:** `main` (`origin`: `git@github.com:bpsurya96/honeybee-learning-store.git`)
- **Pre-stage HEAD:** `23f4b9416ebceed2a0a10568dc46505ff0dc945b`
- **Remote `origin/main`:** `23f4b9416ebceed2a0a10568dc46505ff0dc945b` (`Already up to date.` via `git pull --ff-only origin main`)
- **Previous commit `23f4b94`:** Added Stage 5 proposal SQL, Stage 5 assessment report, and `tests/phase3-static-sql-security.test.mjs` (`471` insertions).

---

## 2. Authorization Boundaries

- **Authorized in Stage 6:** Local Git sync, inspection of Stage 5 deliverables & earlier Phase 3 docs, creation of strictly read-only SQL (`S6-1`–`S6-6`), static SQL safety test, execution checklist, this assessment doc, and local-only `node --test` / `npm test`.
- **NOT authorized / NOT executed:** Live Supabase SQL/REST/RPC/Edge Function/Storage calls, `GRANT`/`REVOKE`, DML/DDL, running `PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql`, Gate A2 Phase A/B, Gate B, Gate C1, Gate C2, deployment, commits, or pushes.

---

## 3. Stage 5 Findings Reviewed & Minor Inconsistencies Noted

Complete review of Stage 5 deliverables (left **unmodified**):
- [PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql](./PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql)
- [PHASE_3_STAGE_5_ANON_PRIVILEGE_REMEDIATION_ASSESSMENT.md](./PHASE_3_STAGE_5_ANON_PRIVILEGE_REMEDIATION_ASSESSMENT.md)
- [phase3-static-sql-security.test.mjs](../../tests/phase3-static-sql-security.test.mjs)

**Minor gaps / refinements carried into Stage 6:**
1. **Catalog table coverage:** Stage 5 matrix combined `products / product_variations` on one row and referenced the remaining 5 catalog tables only in prose. Stage 6 **`S6-2`** audits all **8** tables individually (`products`, `product_categories`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `bundle_pricing_rules`).
2. **Privilege-class separation:** Stage 6 explicitly separates **table grants** (`S6-2`/`S6-3`), **default ACLs** (`S6-1` — future objects only), **function `EXECUTE` grants** (`S6-4`), and **sequence grants** (`S6-5`). Schema-level grants (`USAGE`/`CREATE` on `public`) are distinct and not implied by any of the above.
3. **`get_bee_points_leaderboard()` body verified statically:** In `20261221000001_initial_v2_schema.sql:133-155,271`, this function is `SECURITY DEFINER`, sets `search_path = public`, returns top 5 `(masked_name, points, total_orders)` from `public.bee_points_customers` (no phone/email), has **no** authorization guard, and has **zero** callers in `js/`, `src/`, or `supabase/functions/`. External consumer usage remains unknown pending owner confirmation.
4. **`order_daily_counters` wording:** Stage 5 correctly notes it has `0` policies (intentional RLS default-deny), while leaving live `authenticated` grant status unconfirmed — **`S6-3`** resolves whether `authenticated` retains inherited grants.

---

## 4. The Five Outstanding Live Verification Questions

1. **Default ACLs (`S6-1`):** What `pg_default_acl` entries exist for `postgres` (and other roles) in schema `public` / global defaults? *(Do NOT attribute the 17 tables' 7 privileges to platform defaults as a confirmed fact until `S6-1` confirms it.)*
2. **Catalog & Bundle Pricing Grants (`S6-2`):** Do the 8 catalog tables (`products`, `product_categories`, `product_age_groups`, `product_variations`, `product_images`, `product_included_items`, `site_content`, `bundle_pricing_rules`) carry excess `anon` write/DDL privileges beyond `SELECT`?
3. **`order_daily_counters` Authenticated Privileges (`S6-3`):** Does `authenticated` hold inherited privileges on `order_daily_counters` (a `0`-policy table used only by `SECURITY DEFINER` `next_hb_order_number()`)?
4. **`get_bee_points_leaderboard()` (`S6-4`):** Does this function still exist live, is `anon_can_execute = true`, and is its definition unchanged? *(External consumer uncertainty remains separate from DB metadata.)*
5. **Public Schema Sequences (`S6-5`):** Do any sequences exist in `public`, and does `anon` hold `USAGE`, `SELECT`, or `UPDATE` on any of them?

**Plus `S6-6`:** Compact 8-metric consolidated rollup (metadata counts only).

---

## 5. Verification Status — Verified vs. Inferred vs. Pending Live Confirmation

| Category | Items |
|---|---|
| **Verified (Repo + Supplied Gate A1 / Stage 5 Evidence)** | RLS enabled on audited tables; 14 tables with `REVOKE ALL` returned `401` in Gate A1; 17 tables carry all 7 `anon` privileges live; zero explicit `anon` DML/DDL table grants in migrations; `store_settings` needs `anon` `SELECT` only; `customer_reviews` needs `anon` `INSERT` only; 9 audited `SECURITY DEFINER` RPCs have `search_path=public` and `anon_can_execute=false`; `product_images` Finding A resolved (`95` Supabase URLs + `20` relative `.webp`). |
| **Inferences (NOT Yet Proven Live)** | The 17 tables inherited all 7 `anon` privileges from Supabase platform-default `pg_default_acl` entries; `bundle_pricing_rules` and catalog tables likely carry inherited excess privileges beyond `SELECT`. |
| **Pending Live Confirmation (Stage 6 `S6-1`–`S6-6`)** | Actual `pg_default_acl` rows (`S6-1`), effective privileges on the 8 catalog tables (`S6-2`), `order_daily_counters` `authenticated` grants (`S6-3`), live `get_bee_points_leaderboard()` ACL/body (`S6-4`), public sequence privileges (`S6-5`), and consolidated summary (`S6-6`). **None marked complete yet.** |

---

## 6. Expected Interpretation of Results (`S6-1`–`S6-6`)

- **`S6-1`:** Shows `anon`/`PUBLIC` entries on `object_type = 'table'` → confirms mechanism behind inherited 7-privilege grants on **future** tables. Absence of such entries would require checking alternative grant history/scripts.
- **`S6-2`:** Healthy target is `anon` `can_select = true` and all 6 other columns `false` on all 8 tables. Any `true` on `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER` expands the remediation scope cleanly to those catalog tables too.
- **`S6-3`:** Confirm `policy_count = 0` and verify whether `auth_*` columns are `true`. Do not propose revoking `authenticated` until `S6-3` confirms no `SECURITY INVOKER` function references `order_daily_counters`.
- **`S6-4`:** If `anon_can_execute = true` and owner confirms zero external consumers, flag for `REVOKE ALL ... FROM PUBLIC, anon` in a separate approved remediation stage.
- **`S6-5`:** `0` rows or zero `anon_* = true` confirms no sequence exposure. Any `anon_usage`/`anon_update = true` requires matching sequence-by-sequence review (not covered by table `REVOKE`).
- **`S6-6`:** Gives a single 8-line snapshot verifying before/after remediation impact later.

---

## 7. Static SQL Validation & Remaining Risks

- **Static test:** [phase3-stage6-read-only-sql.test.mjs](../../tests/phase3-stage6-read-only-sql.test.mjs) asserts strictly 6 `WITH`/`SELECT` statements, balanced quotes/parens, zero DML/DDL/`GRANT`/`REVOKE`/`INTO`/`NEXTVAL`/`SETVAL`/`last_value`/HTTP calls, zero business tables in `FROM`, zero invocation of `get_bee_points_leaderboard()`, and explicit separation of default/table/function/sequence privilege checks.
- **Remaining risks before remediation:** Live remediation still has not been executed; Stage 6 results do not fix the 17 tables' excess `anon` grants (`TRUNCATE` bypasses RLS). **External consumers** of `get_bee_points_leaderboard()` cannot be proven absent from SQL alone (requires owner confirmation).

---

## 8. Recommended Next Decision

1. Owner manually executes `S6-1` through `S6-6` in Supabase SQL Editor using [PHASE_3_STAGE_6_SQL_EXECUTION_CHECKLIST.md](./PHASE_3_STAGE_6_SQL_EXECUTION_CHECKLIST.md).
2. Share the 6 compact metadata-only outputs.
3. Update the Stage 5 remediation proposal **only if** `S6-1`–`S6-6` reveal additional catalog/sequence/function items requiring least-privilege cleanup — **then** decide on a controlled remediation window (disposable copy/branch first) before considering Gate A2.
