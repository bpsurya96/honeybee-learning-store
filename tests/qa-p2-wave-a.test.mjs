import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-016: record_bee_points_transaction treats refund & earn as positive and rejects 0 delta", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000009_fix_p2_points_coupons_combos.sql"),
    "utf8"
  );
  assert.match(sql, /IF coalesce\(p_points_delta, 0\) = 0 THEN/i);
  assert.match(sql, /IF p_tx_type IN \('redeem', 'reversal', 'expired'\) THEN[\s\S]*v_delta := -abs\(p_points_delta\)/i);
  assert.match(sql, /ELSIF p_tx_type IN \('earn', 'refund'\) THEN[\s\S]*v_delta := abs\(p_points_delta\)/i);
});

test("BUG-017: Coupon category_slug/product_id scope enforced in create_store_order and returned by validate_coupon", () => {
  const sql09 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000009_fix_p2_points_coupons_combos.sql"),
    "utf8"
  );
  const sql10 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000010_fix_coupon_scope_create_store_order.sql"),
    "utf8"
  );
  assert.match(sql09, /'category_slug',\s*v_c\.category_slug/);
  assert.match(sql09, /'product_id',\s*v_c\.product_id/);
  assert.match(sql10, /IF v_coupon_row\.category_slug IS NOT NULL THEN/);
  assert.match(sql10, /IF v_scope_ok AND v_coupon_row\.product_id IS NOT NULL THEN/);
  assert.match(sql10, /does not apply to the items in your order/);
});

test("BUG-018: DP combo optimization beats greedy at qty 15, 16, and 18 in cart.js and SQL", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000009_fix_p2_points_coupons_combos.sql"),
    "utf8"
  );
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");

  assert.match(sql, /SECURITY INVOKER/i);
  assert.match(sql, /v_dp\[v_i - v_rq \+ 1\] \+ v_rprice/i);

  // Extract computeComboForGroup from cart.js and run real DP math checks
  const fnMatch = cartJs.match(/function computeComboForGroup\([\s\S]*?\n  \}/);
  assert.ok(fnMatch, "Expected computeComboForGroup in js/cart.js");
  const computeComboForGroup = new Function("return " + fnMatch[0])();

  const stdRules = [
    { category_slug: "divine_stories", edition_type: "standard", label: "3 Books Standard Combo", min_qty: 3, combo_price: 215, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "5 Books Standard Combo", min_qty: 5, combo_price: 349, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "8 Books Standard Combo", min_qty: 8, combo_price: 549, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "10 Books Standard Combo", min_qty: 10, combo_price: 679, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "13 Books Standard Combo", min_qty: 13, combo_price: 890, is_active: true },
  ];
  const custRules = [
    { category_slug: "divine_stories", edition_type: "customized", label: "3 Books Customized Combo", min_qty: 3, combo_price: 259, is_active: true },
    { category_slug: "divine_stories", edition_type: "customized", label: "5 Books Customized Combo", min_qty: 5, combo_price: 425, is_active: true },
    { category_slug: "divine_stories", edition_type: "customized", label: "8 Books Customized Combo", min_qty: 8, combo_price: 669, is_active: true },
    { category_slug: "divine_stories", edition_type: "customized", label: "10 Books Customized Combo", min_qty: 10, combo_price: 830, is_active: true },
    { category_slug: "divine_stories", edition_type: "customized", label: "13 Books Customized Combo", min_qty: 13, combo_price: 1085, is_active: true },
  ];

  // Exact optimal totals verified vs audit: 15 Std = 1028, 16 Std = 1098, 18 Std = 1228, 15 Cust = 1255
  assert.equal(15 * 75 - computeComboForGroup(stdRules, "divine_stories", "standard", 15, 15 * 75).discount, 1028);
  assert.equal(16 * 75 - computeComboForGroup(stdRules, "divine_stories", "standard", 16, 16 * 75).discount, 1098);
  assert.equal(18 * 75 - computeComboForGroup(stdRules, "divine_stories", "standard", 18, 18 * 75).discount, 1228);
  assert.equal(15 * 90 - computeComboForGroup(custRules, "divine_stories", "customized", 15, 15 * 90).discount, 1255);
});

test("BUG-019 & BUG-020: charts wired into Admin Inventory/Media/Marketing and bulk pricing updates variations", () => {
  const invJs = fs.readFileSync(path.join(ROOT, "js/admin/inventory.js"), "utf8");
  const invAstro = fs.readFileSync(path.join(ROOT, "src/pages/admin/inventory.astro"), "utf8");
  const mlJs = fs.readFileSync(path.join(ROOT, "js/admin/media-library.js"), "utf8");
  const mlAstro = fs.readFileSync(path.join(ROOT, "src/pages/admin/media.astro"), "utf8");
  const mktJs = fs.readFileSync(path.join(ROOT, "js/admin/marketing.js"), "utf8");

  assert.ok(invJs.includes("'charts'"));
  assert.ok(invAstro.includes('data-inv-tab="charts"'));
  assert.ok(mlJs.includes("'charts'"));
  assert.ok(mlAstro.includes('value="charts"'));
  assert.ok(mktJs.includes('value="charts"'));
  assert.match(invJs, /kind:\s*'variation',\s*id:\s*v\.id/);
});

test("BUG-021: order-notifications retries email_status_update", () => {
  const fnSrc = fs.readFileSync(
    path.join(ROOT, "supabase/functions/order-notifications/index.ts"),
    "utf8"
  );
  assert.match(fnSrc, /\["email_admin",\s*"email_customer",\s*"email_status_update",\s*"telegram_orders"\]/);
  assert.match(fnSrc, /else if \(log\.notification_type === "email_status_update"\)/);
});

test("BUG-022: CRM follow-up datetime-local converts UTC ISO to local time", () => {
  const crmJs = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  assert.match(crmJs, /function toLocalDatetimeInput\(iso\)/);
  assert.match(crmJs, /value="' \+ toLocalDatetimeInput\(e\.next_followup_at\) \+ '"/);
  assert.equal(/String\(e\.next_followup_at\)\.slice\(0, 16\)/.test(crmJs), false);
});
