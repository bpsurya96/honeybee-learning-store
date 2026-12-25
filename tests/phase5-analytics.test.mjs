import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 5 migration defines get_v2_bi_analytics with strict admin guard and verified AI attribution", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000009_phase5_analytics_bi.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_v2_bi_analytics/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_v2_bi_analytics.*FROM PUBLIC, anon/i);
  assert.match(sql, /Add to Cart/i);
  assert.match(sql, /Checkout Started/i);
  assert.match(sql, /ChatGPT Search/i);
  assert.match(sql, /products_sales/i);
  assert.match(sql, /age_groups/i);
  assert.match(sql, /editions/i);
  assert.match(sql, /repeat_pct/i);
  assert.match(sql, /avg_order_frequency/i);
});

test("Analytics UI exposes date presets, Product Analytics, Customer Analytics, and Traffic attribution", () => {
  const astro = fs.readFileSync(path.join(ROOT, "src/pages/admin/analytics.astro"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "js/admin/analytics.js"), "utf8");
  for (const preset of ["today", "yesterday", "last_7", "last_30", "this_month", "prev_month", "custom"]) {
    assert.ok(astro.includes(`value="${preset}"`), `Missing date preset: ${preset}`);
  }
  assert.ok(astro.includes("anViewProducts"));
  assert.ok(astro.includes("anViewCustomers"));
  assert.ok(js.includes("get_v2_bi_analytics"));
  assert.ok(js.includes("anProdSalesTable"));
  assert.ok(js.includes("anAgeEditionBody"));
});
