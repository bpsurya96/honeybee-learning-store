import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 6 migration adds private receipt storage and salaries/rent/electricity categories", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000010_phase6_finance_receipts.sql"),
    "utf8"
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS receipt_path TEXT/i);
  assert.match(sql, /'salaries'/);
  assert.match(sql, /'rent'/);
  assert.match(sql, /'electricity'/);
  assert.match(sql, /'expense-receipts',\s*false/i);
  assert.match(sql, /public\.is_hbl_admin\(\)/);
});

test("Finance module calculates Net Sales, Order Contribution, Operating Profit, Cash Received, and Product Profit", () => {
  const astro = fs.readFileSync(path.join(ROOT, "src/pages/admin/finance.astro"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  assert.ok(astro.includes("finPaneProducts"));
  assert.ok(js.includes("netSales = grossSales - discounts - refunds"));
  assert.ok(js.includes("totalRevenue = netSales + shippingRevenue + packingRevenue"));
  assert.ok(js.includes("orderContribution = totalRevenue - cogs.total"));
  assert.ok(js.includes("operatingProfit = orderContribution - opexTotal"));
  assert.ok(js.includes("Cash Received (Paid Orders Only)"));
  assert.ok(js.includes("Plus: Shipping Revenue"));
  assert.ok(js.includes("Plus: Packing Revenue"));
  assert.ok(js.includes("createSignedUrl"));
});
