import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 3 migration defines 7-stage workflow, production_history, and admin-only RPCs", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000007_phase3_orders_and_production.sql"),
    "utf8"
  );
  for (const st of ["order_received", "payment_confirmed", "production_started", "quality_check", "packed", "shipped", "delivered", "refunded"]) {
    assert.ok(sql.includes(`'${st}'`), `Missing status ${st}`);
  }
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.production_history/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_update_production/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_update_order_dispatch_meta/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_bulk_update_order_status/i);
  assert.match(sql, /REVOKE ALL ON public\.production_history FROM PUBLIC, anon/i);
});

test("Orders module includes bulk updates, printable invoice, packing slip, and dispatch meta", () => {
  const astro = fs.readFileSync(path.join(ROOT, "src/pages/admin/orders.astro"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  assert.ok(astro.includes("ordBulkStatus"));
  assert.ok(astro.includes("ordBulkApplyBtn"));
  assert.ok(js.includes("openPrintDoc"));
  assert.ok(js.includes("admin_bulk_update_order_status"));
  assert.ok(js.includes("admin_update_order_dispatch_meta"));
  assert.ok(js.includes("odEstDispatch"));
  assert.ok(js.includes("odCancelReason"));
});

test("Production Management page is wired into AdminLayout and Astro config", () => {
  assert.ok(fs.existsSync(path.join(ROOT, "src/pages/admin/production.astro")));
  assert.ok(fs.existsSync(path.join(ROOT, "js/admin/production.js")));
  const layout = fs.readFileSync(path.join(ROOT, "src/layouts/AdminLayout.astro"), "utf8");
  const astroCfg = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8");
  assert.ok(layout.includes('href: withBase("/admin/production")'));
  assert.ok(astroCfg.includes('"/admin/production"'));
});

test("Order notifications Edge Function maps all 7 workflow stages + refunded", () => {
  const fn = fs.readFileSync(path.join(ROOT, "supabase/functions/order-notifications/index.ts"), "utf8");
  for (const st of ["order_received", "payment_confirmed", "production_started", "quality_check", "packed", "shipped", "delivered", "refunded"]) {
    assert.ok(fn.includes(`${st}:`), `Missing STATUS_META entry for ${st}`);
  }
});
