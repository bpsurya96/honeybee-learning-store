import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function computeCombo(rules, totalQty, unitPrice) {
  let rem = totalQty;
  const sorted = [...rules].sort((a, b) => b.min_qty - a.min_qty);
  let disc = 0;
  for (const r of sorted) {
    if (rem >= r.min_qty) {
      const packs = Math.floor(rem / r.min_qty);
      disc += packs * (unitPrice * r.min_qty - r.combo_price);
      rem %= r.min_qty;
    }
  }
  return Math.round(disc * 100) / 100;
}

const STD_RULES = [
  { min_qty: 3, combo_price: 215 },
  { min_qty: 5, combo_price: 349 },
  { min_qty: 8, combo_price: 549 },
  { min_qty: 10, combo_price: 679 },
  { min_qty: 13, combo_price: 890 },
];

const CUST_RULES = [
  { min_qty: 3, combo_price: 259 },
  { min_qty: 5, combo_price: 425 },
  { min_qty: 8, combo_price: 669 },
  { min_qty: 10, combo_price: 830 },
  { min_qty: 13, combo_price: 1085 },
];

test("Divine Stories Standard combo pricing matches exact combo sheet", () => {
  assert.equal(75 * 2 - computeCombo(STD_RULES, 2, 75), 150);
  assert.equal(75 * 3 - computeCombo(STD_RULES, 3, 75), 215);
  assert.equal(75 * 4 - computeCombo(STD_RULES, 4, 75), 290); // 3-pack + 1 regular
  assert.equal(75 * 5 - computeCombo(STD_RULES, 5, 75), 349);
  assert.equal(75 * 8 - computeCombo(STD_RULES, 8, 75), 549);
  assert.equal(75 * 10 - computeCombo(STD_RULES, 10, 75), 679);
  assert.equal(75 * 13 - computeCombo(STD_RULES, 13, 75), 890);
  assert.equal(75 * 14 - computeCombo(STD_RULES, 14, 75), 965); // 13-pack + 1 regular
});

test("Divine Stories Customized combo pricing matches exact combo sheet", () => {
  assert.equal(90 * 3 - computeCombo(CUST_RULES, 3, 90), 259);
  assert.equal(90 * 5 - computeCombo(CUST_RULES, 5, 90), 425);
  assert.equal(90 * 8 - computeCombo(CUST_RULES, 8, 90), 669);
  assert.equal(90 * 10 - computeCombo(CUST_RULES, 10, 90), 830);
  assert.equal(90 * 13 - computeCombo(CUST_RULES, 13, 90), 1085);
});

test("Combo pricing migration enables RLS, sets search_path, and preserves Phase 1 security", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261226000001_divine_combo_pricing_rules.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.bundle_pricing_rules/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /public\.is_hbl_admin\(\)/i);
  assert.match(sql, /SET search_path = public/i);
  assert.match(sql, /Please sign in with Google to redeem Bee Points/i);
  assert.match(sql, /coupon_usages/i);
  assert.match(sql, /is_archived = false/i);
  assert.match(sql, /devotional_special/i);
  assert.match(sql, /devotional_combo/i);
});

test("Cart, Admin Marketing, and Divine page are wired to bundle_pricing_rules", () => {
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const mktJs = fs.readFileSync(path.join(ROOT, "js/admin/marketing.js"), "utf8");
  const mktAstro = fs.readFileSync(path.join(ROOT, "src/pages/admin/marketing.astro"), "utf8");
  assert.ok(cart.includes("bundle_pricing_rules"));
  assert.ok(cart.includes("computeDivineComboDiscount"));
  assert.ok(mktJs.includes("bundle_pricing_rules"));
  assert.ok(mktAstro.includes('data-mkt-tab="combos"'));
});
