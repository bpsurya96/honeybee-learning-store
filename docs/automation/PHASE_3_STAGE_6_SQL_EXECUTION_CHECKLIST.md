# HoneyBee Learning Store — Phase 3 Stage 6 SQL Execution Checklist

> **Mode:** **STRICTLY READ-ONLY MANUAL INSPECTION (Supabase SQL Editor)**  
> **Target Project:** `ahoxenaspjpnddpnctss` · **Baseline Commit:** `23f4b9416ebceed2a0a10568dc46505ff0dc945b`  
> **Authorized File to Run:** [PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql](./PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql) (`6` `SELECT` / `WITH ... SELECT` statements)

---

## 1. Critical Do-Not-Run Warnings

- **Execute ONLY** `docs/automation/PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql`.
- **NEVER execute** `docs/automation/PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql` (Stage 5 proposal — **not approved**).
- **NEVER execute** any Gate A2 probe or SQL mutation (`INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `ALTER`, `DROP`, `CREATE`, `GRANT`, `REVOKE`).
- **Do NOT modify** any table, policy, grant, sequence, function, or setting during this stage.

---

## 2. How to Open Supabase SQL Editor

1. Sign in to the Supabase Dashboard.
2. Select project **`ahoxenaspjpnddpnctss`** (verify the project reference in the URL / header before opening SQL Editor — never assume the active tab!).
3. Open **SQL Editor** → click **New query**.
4. Confirm you are running **one section at a time** so each result set stays intact and clearly labeled.

---

## 3. Section-by-Section Execution Checklist (`S6-1` through `S6-6`)

| Label | SQL Section | What It Returns (Compact Metadata Only) | How to Save Output | Done |
|---|---|---|---|---|
| **S6-1** | Default Privileges | `pg_default_acl` entries for `public` and global defaults (`postgres` and other roles) — owner, schema, object type, grantor, grantee, privilege, `is_grantable` | Copy/Export CSV as **`S6-1`** | [ ] |
| **S6-2** | Catalog Table Privileges (8 tables) | Effective `SELECT`/`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER` for `anon`, `authenticated`, `service_role` + RLS status (`24` rows total) | Copy/Export CSV as **`S6-2`** | [ ] |
| **S6-3** | `order_daily_counters` Check | Effective `anon` + `authenticated` privileges, RLS status, `policy_count`, and referencing `public` function metadata (`1` row) | Copy/Export CSV as **`S6-3`** | [ ] |
| **S6-4** | `get_bee_points_leaderboard()` | Existence, signature, `SECURITY DEFINER`/`INVOKER`, `search_path`, `EXECUTE` grants, raw ACL, and body metadata (`1` row — function is **NOT** called) | Copy/Export CSV as **`S6-4`** | [ ] |
| **S6-5** | Public Schema Sequences | Effective `USAGE`/`SELECT`/`UPDATE` for `anon`, `authenticated`, `service_role` + owner & ACL (no sequence values read) | Copy/Export CSV as **`S6-5`** | [ ] |
| **S6-6** | Consolidated Summary | `8`-row compact rollup of excess `anon` privileges, catalog `SELECT`, `store_settings`, `customer_reviews`, unexpected `anon` functions, sequences, `order_daily_counters` (`authenticated`), and default ACL counts | Copy/Export CSV as **`S6-6`** | [ ] |

---

## 4. Handling Catalog Permission Errors

If any query returns `ERROR: permission denied for ...`:
1. **Do NOT grant extra privileges or alter roles.**
2. Record the exact label (`S6-1`–`S6-6`) and exact error message.
3. Confirm you are executing as the default Supabase SQL Editor role (`postgres`), **not** a restricted role.
4. For **`S6-1`** (`pg_default_acl`) or **`S6-4`** (`pg_proc`), if a specific catalog column is restricted, report the exact error so we can prepare a narrower metadata-only query.

---

## 5. Safety & Output Hygiene Rules

- Every output (`S6-1` through `S6-6`) is **metadata-only** — zero customer PII, zero order rows, zero tokens, zero secrets.
- Before sharing outputs, visually verify zero API keys, cookies, or credentials appear in copied screenshots/text.
- Stop immediately after saving `S6-1`–`S6-6`. Do **not** proceed to remediation or Gate A2.
