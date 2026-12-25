import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 7 migration creates marketing tables, consent-gated abandoned carts, and automation rules", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000011_phase7_marketing_and_abandoned_carts.sql"),
    "utf8"
  );
  for (const tbl of ["marketing_campaigns", "referral_codes", "abandoned_carts", "automation_rules", "automation_logs"]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}`, "i"));
    assert.match(sql, new RegExp(`REVOKE ALL ON public\\.${tbl} FROM PUBLIC, anon`, "i"));
  }
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.upsert_abandoned_cart/i);
  assert.match(sql, /CASE WHEN v_consent THEN/i);
  assert.match(sql, /abandoned_cart_reminder/);
  assert.match(sql, /birthday_campaign/);
});

test("Marketing admin hub is wired into AdminLayout and Astro config", () => {
  assert.ok(fs.existsSync(path.join(ROOT, "src/pages/admin/marketing.astro")));
  assert.ok(fs.existsSync(path.join(ROOT, "js/admin/marketing.js")));
  const layout = fs.readFileSync(path.join(ROOT, "src/layouts/AdminLayout.astro"), "utf8");
  const astroCfg = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8");
  assert.ok(layout.includes('href: withBase("/admin/marketing")'));
  assert.ok(astroCfg.includes('"/admin/marketing"'));
});

test("Cart abandoned-cart sync requires explicit opt-in consent and marks converted on order", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.ok(cartJs.includes("upsert_abandoned_cart"));
  assert.ok(cartJs.includes("hbcRemindConsent"));
  assert.ok(cartJs.includes("syncAbandonedCart(confirmation.order_number)"));
  assert.match(cartJs, /remindConsent:\s*false/);
});
