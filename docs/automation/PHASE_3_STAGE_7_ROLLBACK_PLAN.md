# HoneyBee Learning Store — Phase 3 Stage 7
# Rollback Plan for Public-Schema Privilege Remediation

> **Status:** **DOCUMENTATION ONLY — NO REMEDIATION HAS BEEN EXECUTED**  
> **Companion Draft:** [PHASE_3_STAGE_7_REMEDIATION_SQL_DRAFT.sql](./PHASE_3_STAGE_7_REMEDIATION_SQL_DRAFT.sql)  
> **Core Rule:** **NEVER invent or assume pre-change privileges.** Every rollback statement must be reconstructed strictly from the **pre-change live snapshot** captured in Draft SQL Section `0A` and `0B`.

---

## 1. Mandatory Pre-Change Snapshots (Before Any Change Window)

Execute and store read-only copies of Draft SQL **Section `0A`** (`pg_class.relacl` for all 25 tables), **Section `0B`** (`pg_default_acl.defaclacl` for `public` and global defaults), and **Section `0C`** (live `anon`-executable function list) **before** running a single `REVOKE` or `ALTER DEFAULT PRIVILEGES`.

Record:
- UTC timestamp and operator identity.
- Exact `relacl` string per table (`grantee=privs/grantor`).
- Exact `defaclacl` string per `(owner_role, schema_name, object_type)`.

---

## 2. Exact Order of Rollback Operations (Reverse Order of Application)

If a regression is detected during post-change verification, roll back in **strictly reverse order** and re-test after each minimal step — prefer restoring the **single minimum privilege** needed rather than blindly re-granting `TRUNCATE`, `REFERENCES`, `TRIGGER`, or `MAINTAIN`.

### Step 1 — Roll Back `postgres` Default ACLs (Only If Section 3 Was Applied)
*(Applies to future objects only; exact restoration must match the archived `0B` snapshot.)*

```sql
-- Restore ONLY the entries verified in pre-change snapshot 0B!
-- Example template (replace <PRIVS_FROM_0B> with exact snapshot values):
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT <PRIVS_FROM_0B_TABLES> ON TABLES TO anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT <PRIVS_FROM_0B_SEQUENCES> ON SEQUENCES TO anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon;
```

*(If `supabase_admin` default ACLs were ever altered via a separate platform ticket, revert them strictly via the same `supabase_admin` channel using snapshot `0B`.)*

### Step 2 — Roll Back `order_daily_counters` (Only If Order Numbering Fails)
*(Order numbering uses `SECURITY DEFINER` `next_hb_order_number()` and should never depend on table grants to `anon`/`authenticated`; roll back ONLY if snapshot `0A` proves unexpected direct access occurred.)*

```sql
-- Minimal emergency check first: confirm `next_hb_order_number()` owner matches table owner!
-- Restore ONLY exact entries from snapshot 0A if strictly required:
GRANT <EXACT_PRIVS_FROM_0A> ON TABLE public.order_daily_counters TO authenticated;
-- (Do NOT re-grant anon unless snapshot 0A + runtime error explicitly require it.)
```

### Step 3 — Roll Back Specific Public-Exception Tables (Targeted Only)
```sql
-- Only if storefront loyalty rules fail to load (`js/product-extras.js:169`):
GRANT SELECT ON TABLE public.store_settings TO anon;

-- Only if pending review submission fails (`src/pages/write-review.astro:633,641`):
GRANT INSERT ON TABLE public.customer_reviews TO anon;

-- Only if a specific catalog table fails anonymous read:
GRANT SELECT ON TABLE public.<catalog_table_from_error> TO anon;
```

### Step 4 — Roll Back Any Private Table (Emergency Last Resort Only)
```sql
-- Restore strictly the exact privilege listed in error + confirmed in snapshot 0A:
GRANT <MIN_NEEDED_PRIV_FROM_0A> ON TABLE public.<affected_table> TO anon;
```

> **Never** re-grant `TRUNCATE`, `TRIGGER`, `REFERENCES`, or `MAINTAIN` to `anon` during rollback unless an extraordinary diagnostic finding explicitly requires reproducing snapshot `0A` identically.

---

## 3. Post-Rollback Functional Verification

1. **Storefront catalog browsing:** `/`, `/products.html`, `/theme-books.html`, `/divine-stories.html`, `/ocean-kits.html`, `/charts.html`, `/return-gifts.html` load active products, prices, variations, images, and included items.
2. **Public settings:** `loyalty_rules` renders cleanly via `store_settings` (`is_public = true`).
3. **Combo pricing & coupon validation:** Cart calculates `bundle_pricing_rules` discounts and `validate_coupon` RPC responds normally.
4. **Review submission:** Synthetic/mocked check confirms `customer_reviews` pending `INSERT` path works (`get_approved_reviews()` returns approved reviews).
5. **Admin dashboard & workflows:** Authenticated admin can load `/admin`, `/admin/inventory`, `/admin/orders`, `/admin/crm`, `/admin/settings` without permission errors.
6. **Re-run snapshot check (`0A`/`0B`)** and log exact diff vs baseline.

---

## 4. Risks Where Prior ACL State Cannot Be Safely Assumed

- **Grantor & `WITH GRANT OPTION`:** Re-running `GRANT` manually changes the `grantor` field and may omit `is_grantable` unless copied identically from snapshot `0A`/`0B`.
- **`PUBLIC` vs `anon`:** `REVOKE ... FROM PUBLIC, anon` removes both `PUBLIC` pseudo-role and direct `anon` entries; verify in snapshot `0A` whether a privilege originally belonged to `PUBLIC` (`grantee = 0`) vs `anon`.
- **`supabase_admin` ownership:** A `postgres` session cannot revert default ACLs owned by `supabase_admin`.
- **PostgreSQL 17 `MAINTAIN`:** Older PostgreSQL client tools or scripts may omit `MAINTAIN` when reconstructing grants from memory — always rely on live `0A`/`0B` snapshots.
- **Trigger/function `EXECUTE`:** Table rollback does not alter `pg_proc.proacl`. No function `EXECUTE` statements are in Stage 7 Draft SQL Sections 1–4.
