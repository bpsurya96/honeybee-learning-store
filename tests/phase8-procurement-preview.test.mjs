import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 8 migration creates strictly admin-only raw materials & movements with transactional RPC", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000012_phase8_procurement.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.raw_materials/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.raw_material_movements/i);
  assert.match(sql, /REVOKE ALL ON public\.raw_materials FROM PUBLIC, anon/i);
  assert.match(sql, /REVOKE ALL ON public\.raw_material_movements FROM PUBLIC, anon/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_record_material_movement/i);
  assert.match(sql, /Insufficient % stock/i);
});

test("Procurement admin module is wired into AdminLayout and Astro config", () => {
  assert.ok(fs.existsSync(path.join(ROOT, "src/pages/admin/procurement.astro")));
  assert.ok(fs.existsSync(path.join(ROOT, "js/admin/procurement.js")));
  const layout = fs.readFileSync(path.join(ROOT, "src/layouts/AdminLayout.astro"), "utf8");
  const astroCfg = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8");
  assert.ok(layout.includes('href: withBase("/admin/procurement")'));
  assert.ok(astroCfg.includes('"/admin/procurement"'));
});

test("Personalized cover preview uses real product image with transparent disclaimer", () => {
  const pd = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  assert.ok(pd.includes("pdLiveCoverPreview"));
  assert.ok(pd.includes("pdLiveCoverName"));
  assert.ok(pd.includes("pdLiveCoverImg"));
  assert.ok(pd.includes("Preview using actual book image"));
});
