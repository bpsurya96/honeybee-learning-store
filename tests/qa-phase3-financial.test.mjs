import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-004 & BUG-008: admin_update_order re-debits reopened points, re-applies coupons, and syncs awarded points", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000004_fix_admin_update_order_integrity.sql"),
    "utf8"
  );
  // BUG-004: reopen re-debits redeemed Bee Points & re-applies reversed coupon usage
  assert.match(sql, /Order reopened — redeemed Bee Points re-debited/i);
  assert.match(sql, /Cannot reopen order: customer has insufficient Bee Points/i);
  assert.match(sql, /SET status = 'applied'.*WHERE order_id = p_order_id AND status = 'reversed'/is);
  assert.match(sql, /Coupon usage re-applied/i);

  // BUG-008: bee_points_awarded deltas credit/reverse bee_points_customers & ledger
  assert.match(sql, /v_award_delta := v_new_points - v_old_awarded/i);
  assert.match(sql, /Awarded via Admin Orders/i);
  assert.match(sql, /awarded Bee Points reversed/i);

  // Preserves security invariants
  assert.match(sql, /SECURITY DEFINER[\s\S]*SET search_path = public/i);
  assert.match(sql, /IF NOT public\.is_hbl_admin\(\)/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_update_order\(/i);
});

test("BUG-005: create_store_order and admin_update_order enforce/restore product-level stock_qty", () => {
  const createSql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000005_fix_create_store_order_stock_and_coupon.sql"),
    "utf8"
  );
  const updateSql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000004_fix_admin_update_order_integrity.sql"),
    "utf8"
  );

  // Checkout locks products row and decrements non-NULL stock_qty
  assert.match(createSql, /SELECT \* INTO v_prod FROM public\.products WHERE id = v_prod\.id FOR UPDATE/i);
  assert.match(createSql, /IF v_prod\.stock_qty IS NOT NULL THEN[\s\S]*UPDATE public\.products SET stock_qty = stock_qty - v_qty/i);
  assert.match(createSql, /INSERT INTO public\.inventory_adjustments \(product_id,/i);

  // Cancel/refund/reopen handles product_id items when product_variation_id IS NULL
  assert.match(updateSql, /ELSIF v_item\.product_id IS NOT NULL THEN[\s\S]*UPDATE public\.products SET stock_qty = stock_qty \+ v_item\.quantity/i);
  assert.match(updateSql, /ELSIF v_item\.product_id IS NOT NULL THEN[\s\S]*UPDATE public\.products SET stock_qty = stock_qty - v_item\.quantity/i);
});

test("BUG-006: Cart validates coupons against post-combo subtotal and create_store_order returns coupon_warning", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const createSql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000005_fix_create_store_order_stock_and_coupon.sql"),
    "utf8"
  );

  const matches = cartJs.match(/client\.rpc\('validate_coupon',\s*\{\s*p_code:[^,]+,\s*p_subtotal:\s*(?:afterCombo|scopeChk\.subtotal)\s*\}\)/g) || [];
  assert.ok(matches.length >= 2, "Both applyCoupon and revalidateCoupon must pass post-combo subtotal (afterCombo or scoped qualifying subtotal)");
  assert.match(cartJs, /if \(_coupon && _coupon\.code\) \{\s*revalidateCoupon\(true\);/);
  assert.match(createSql, /'coupon_warning',\s*v_coupon_warning/);
});

test("BUG-012: Finance P&L includes combo_discount and avoids double-counting refunded orders", () => {
  const finJs = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  assert.ok(finJs.includes("combo_discount"), "finance.js must select combo_discount");
  assert.match(finJs, /Number\(o\.combo_discount \|\| 0\)/);
  assert.match(finJs, /var nonCancelledOrders = allInRange\.filter/);
  assert.match(finJs, /var grossSales = nonCancelledOrders\.reduce/);
  assert.match(finJs, /var discounts = nonCancelledOrders\.reduce/);
  assert.ok(finJs.includes("netSales = grossSales - discounts - refunds"));
});

test("BUG-013: Orders KPIs and Dashboard/Daily Metrics RPCs support 7-stage statuses and exclude refunded", () => {
  const ordJs = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000006_fix_dashboard_metrics_statuses.sql"),
    "utf8"
  );

  assert.match(ordJs, /\['pending', 'order_received'\]/);
  assert.match(ordJs, /'production_started', 'quality_check', 'packed', 'shipped'/);
  assert.match(ordJs, /\['completed', 'delivered'\]/);
  assert.match(ordJs, /\['cancelled', 'refunded'\]\.indexOf\(o\.order_status\) === -1/);

  assert.match(sql, /order_status IN \('pending', 'order_received'\)/i);
  assert.match(sql, /order_status IN \('completed', 'delivered'\)/i);
  assert.match(sql, /order_status NOT IN \('cancelled', 'refunded'\)/i);
  assert.match(sql, /is_active = true AND is_archived = false/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_v2_dashboard_summary/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_daily_business_metrics/i);
});
