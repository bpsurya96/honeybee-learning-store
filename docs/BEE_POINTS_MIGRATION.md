# Bee Points Migration Guide (v1 → v2 Supabase)

This guide copies **only** your existing **Bee Points** customer balances and transaction history from the old HoneyBee Learning Supabase project (`hoxeqhzremcmgwcdatdf`) into your new v2 Supabase project — without touching or deleting anything in the old database.

## 1. Setup your NEW Supabase project

1. Create a new project in Supabase Dashboard.
2. Open **SQL Editor** and run in order:
   - `supabase/migrations/20261221000001_initial_v2_schema.sql`
   - `supabase/migrations/20261221000002_seed_catalog.sql`
3. Enable **Google OAuth**:
   - **Authentication → Providers → Google → Enable**
   - Paste your Google Cloud OAuth Client ID & Secret.
   - Add your site URL & redirect URLs (e.g., `http://localhost:4321/login.html`, `https://your-new-domain/login.html`).
4. Verify Storage bucket **`child-photos`** exists and is marked **Private** (never public).
5. Copy your new **Project URL** and **anon public key** into `js/supabase-config.js` (never use `service_role` in client code!).

## 2. Export Bee Points from OLD Supabase (Read-Only)

In the **OLD** project's SQL Editor (read-only `SELECT` — zero changes to old DB):

### Export customers
```sql
SELECT id, name, mobile, points, total_orders, total_spent, notes, created_at, updated_at
FROM public.bee_points_customers
ORDER BY created_at ASC;
```
Click **Download CSV** → save as `bee_points_customers.csv`.

### Export transactions
```sql
SELECT id, customer_id, tx_type, points_delta, order_amount, order_ref, product_category, traffic_source, notes, created_at
FROM public.bee_points_transactions
ORDER BY created_at ASC;
```
Click **Download CSV** → save as `bee_points_transactions.csv`.

## 3. Import into NEW Supabase

1. Open **Table Editor → `bee_points_customers` → Insert → Import data from CSV** → upload `bee_points_customers.csv`.
2. Next, open **Table Editor → `bee_points_transactions` → Insert → Import data from CSV** → upload `bee_points_transactions.csv`.

*(Import `bee_points_customers` first because `bee_points_transactions.customer_id` references it.)*

## 4. Verify Counts & Totals

Run this read-only check on **both** the old and new projects — the numbers should match identically:

```sql
SELECT
  count(*) AS customers,
  coalesce(sum(points), 0) AS total_points,
  coalesce(sum(total_orders), 0) AS total_orders,
  coalesce(sum(total_spent), 0) AS total_spent
FROM public.bee_points_customers;

SELECT count(*) AS transactions
FROM public.bee_points_transactions;
```
