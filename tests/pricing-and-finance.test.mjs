import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// Load js/catalog-api.js in a minimal sandbox to test real effectivePrice & themeMinPrice
function loadCatalogApi() {
  const code = fs.readFileSync(path.join(ROOT, "js/catalog-api.js"), "utf8");
  const sandbox = { window: { HBL_BASE_PATH: "" }, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.HBLCatalog;
}

test("Catalog effectivePrice applies valid discount strictly below base", () => {
  const C = loadCatalogApi();
  assert.equal(C.effectivePrice(499, 399), 399);
  assert.equal(C.effectivePrice(499, null), 499);
  assert.equal(C.effectivePrice(499, ""), 499);
  assert.equal(C.effectivePrice(499, 599), 499); // discount above base ignored
  assert.equal(C.effectivePrice(499, 0), 0);
});

test("Catalog themeMinPrice picks lowest active variation price", () => {
  const C = loadCatalogApi();
  const min = C.themeMinPrice({
    base_price: 499,
    discount_price: null,
    product_variations: [
      { is_active: true, price_inr: 399, discount_price_inr: 349 },
      { is_active: true, price_inr: 299, discount_price_inr: null },
      { is_active: false, price_inr: 100, discount_price_inr: null },
    ],
  });
  assert.equal(min, 299);
});

test("Catalog productHref encodes slug safely", () => {
  const C = loadCatalogApi();
  assert.equal(C.productHref("unicorn-book"), "/products/detail.html?slug=unicorn-book");
  assert.equal(C.productHref("a b&c"), "/products/detail.html?slug=a%20b%26c");
});

// Pure business math mirrors SQL RPC rules so regressions fail fast
function computeCouponDiscount(coupon, subtotal) {
  if (!coupon || !coupon.is_active) return 0;
  if (subtotal < coupon.min_order_amount) return 0;
  let disc =
    coupon.discount_type === "percent"
      ? Math.round(((subtotal * coupon.discount_value) / 100) * 100) / 100
      : Math.min(subtotal, coupon.discount_value);
  if (coupon.discount_type === "percent" && coupon.max_discount != null) {
    disc = Math.min(disc, coupon.max_discount);
  }
  return Math.min(subtotal, disc);
}

function computeBeePointsCheckout(subtotal, couponDisc, balancePts, requestedPts, rate = 0.45) {
  const afterCoupon = Math.max(0, subtotal - couponDisc);
  const maxByOrder = Math.floor(afterCoupon / rate);
  const usedPts = Math.max(0, Math.min(requestedPts, balancePts, maxByOrder));
  const ptsDisc = Math.min(afterCoupon, Math.round(usedPts * rate * 100) / 100);
  const total = Math.max(0, Math.round((afterCoupon - ptsDisc) * 100) / 100);
  return { usedPts, ptsDisc, total };
}

function computeProfitability({ grossSales, discounts, refunds, orderExpenses, operatingExpenses }) {
  const netSales = grossSales - discounts - refunds;
  const orderContribution = netSales - orderExpenses;
  const operatingProfit = orderContribution - operatingExpenses;
  return { netSales, orderContribution, operatingProfit };
}

test("Coupon discount respects minimum order, percent cap, and flat ceiling", () => {
  const welcome10 = { is_active: true, discount_type: "percent", discount_value: 10, min_order_amount: 300, max_discount: 150 };
  const bee50 = { is_active: true, discount_type: "flat", discount_value: 50, min_order_amount: 499, max_discount: null };

  assert.equal(computeCouponDiscount(welcome10, 299), 0);
  assert.equal(computeCouponDiscount(welcome10, 500), 50);
  assert.equal(computeCouponDiscount(welcome10, 2500), 150);
  assert.equal(computeCouponDiscount(bee50, 498), 0);
  assert.equal(computeCouponDiscount(bee50, 499), 50);
});

test("Bee Points redemption caps at balance and order remainder", () => {
  const r1 = computeBeePointsCheckout(500, 50, 2000, 2000);
  assert.equal(r1.usedPts, 1000); // 1000 * 0.45 = 450
  assert.equal(r1.ptsDisc, 450);
  assert.equal(r1.total, 0);

  const r2 = computeBeePointsCheckout(500, 0, 100, 500);
  assert.equal(r2.usedPts, 100);
  assert.equal(r2.ptsDisc, 45);
  assert.equal(r2.total, 455);
});

test("Profitability formulas compute Net Sales, Contribution, and Operating Profit", () => {
  const pnl = computeProfitability({
    grossSales: 10000,
    discounts: 500,
    refunds: 300,
    orderExpenses: 4200,
    operatingExpenses: 1800,
  });
  assert.equal(pnl.netSales, 9200);
  assert.equal(pnl.orderContribution, 5000);
  assert.equal(pnl.operatingProfit, 3200);
});
