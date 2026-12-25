import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 2 migration defines archive, product-level stock, duplicate, and bulk price RPCs", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000006_phase2_inventory_archive_and_stock.sql"),
    "utf8"
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS is_archived BOOLEAN/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS stock_qty INTEGER/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_adjust_product_stock/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_duplicate_product/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_bulk_update_prices/i);
  assert.match(sql, /is_active = true AND is_archived = false/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_duplicate_product.*FROM PUBLIC, anon/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_bulk_update_prices.*FROM PUBLIC, anon/i);
});

test("Inventory admin UI exposes duplicate, archive, bulk price, CSV import, and low-stock alert", () => {
  const astro = fs.readFileSync(path.join(ROOT, "src/pages/admin/inventory.astro"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "js/admin/inventory.js"), "utf8");
  assert.ok(astro.includes("invBulkPriceBtn"));
  assert.ok(astro.includes("invImportCsvBtn"));
  assert.ok(astro.includes("invSendLowStockAlertBtn"));
  assert.ok(astro.includes('value="archived"'));
  assert.ok(astro.includes("invProductStockTable"));
  assert.ok(js.includes("admin_duplicate_product"));
  assert.ok(js.includes("admin_bulk_update_prices"));
  assert.ok(js.includes("admin_adjust_product_stock"));
  assert.ok(js.includes("low_stock_alert"));
});

test("Image Library page is wired into AdminLayout and Astro dev middleware", () => {
  assert.ok(fs.existsSync(path.join(ROOT, "src/pages/admin/media.astro")));
  assert.ok(fs.existsSync(path.join(ROOT, "js/admin/media-library.js")));
  const layout = fs.readFileSync(path.join(ROOT, "src/layouts/AdminLayout.astro"), "utf8");
  const astroCfg = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8");
  assert.ok(layout.includes('href: withBase("/admin/media")'));
  assert.ok(astroCfg.includes('"/admin/media"'));
});

test("telegram-notify restricts low_stock_alert to admin-only events", () => {
  const fn = fs.readFileSync(path.join(ROOT, "supabase/functions/telegram-notify/index.ts"), "utf8");
  const shared = fs.readFileSync(path.join(ROOT, "supabase/functions/_shared/telegram.ts"), "utf8");
  assert.match(fn, /ADMIN_ONLY_EVENTS[\s\S]*low_stock_alert/);
  assert.match(shared, /low_stock_alert:\s*"orders"/);
});
