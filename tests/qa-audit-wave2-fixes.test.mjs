import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("20261229000016 fixes P0 coupon schema regression, child_age clamp, path guard, auth_email & CRM clear", () => {
  const sql = fs.readFileSync(path.join(ROOT, "supabase/migrations/20261229000016_fix_create_store_order_coupons_and_crm_clear.sql"), "utf8");
  assert.doesNotMatch(sql, /v_coupon_row\.id/);
  assert.doesNotMatch(sql, /cu\.coupon_id/);
  assert.doesNotMatch(sql, /order_number,\s*customer_email/);
  assert.match(sql, /INSERT INTO public\.coupon_usages \(coupon_code, order_id, customer_email, customer_phone, discount_amount, status\)/);
  assert.match(sql, /AND status = 'applied'/);
  assert.match(sql, /ON CONFLICT \(coupon_code, order_id\) DO NOTHING/);
  assert.match(sql, /least\(18, greatest\(1,/);
  assert.match(sql, /position\('\.\.' in v_photo_path\) > 0/);
  assert.match(sql, /u\.email::TEXT AS auth_email/);
  assert.match(sql, /CASE WHEN p_address IS NOT NULL THEN v_addr ELSE cp\.address END/);
});

test("my-orders.astro supports 7-stage & manual statuses, billing_address, and full discount breakdown", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/pages/my-orders.astro"), "utf8");
  assert.match(src, /order_received/);
  assert.match(src, /production_started/);
  assert.match(src, /delivered/);
  assert.match(src, /refunded/);
  assert.match(src, /o\.billing_address/);
  assert.match(src, /o\.manual_discount/);
  assert.match(src, /o\.packing_amount/);
  assert.match(src, /o\.shipping_amount/);
});

test("Cart enforces scoped coupon check, avoids duplicate address in notes, guards duplicate photo retry, and confirmation shows warnings", () => {
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const oc = fs.readFileSync(path.join(ROOT, "src/pages/order-confirmation.astro"), "utf8");
  assert.match(cart, /function couponMatchesCart\(/);
  assert.match(cart, /var notes = extraNotes;/);
  assert.match(cart, /var photoDeliveryWarning = !confirmation\.duplicate && missingStorageUploads\.length > 0 && !formSubmitOk;/);
  assert.match(oc, /stored\.coupon_warning/);
  assert.match(oc, /stored\.billing_address/);
});

test("Admin CRM keeps authEmail matching, hides address editor for guests, and allows clearing fields", () => {
  const crm = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  assert.match(crm, /authEmail:\s*ap\.auth_email/);
  assert.match(crm, /p\.authEmail && p\.authEmail\.toLowerCase\(\) === oEm/);
  assert.match(crm, /p\.authUserId \? '<div class="hba-field hba-form-full"><label>Billing \/ Delivery Address<\/label>/);
  assert.match(crm, /p_address:\s*newAddr\b/);
  assert.doesNotMatch(crm, /p_address:\s*newAddr \|\| null/);
});

test("Admin Finance includes manual_discount & packing_amount and avoids refunded double-counting", () => {
  const fin = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  assert.match(fin, /manual_discount,\s*points_discount,\s*packing_amount,\s*shipping_amount/);
  assert.match(fin, /Number\(o\.manual_discount \|\| 0\)/);
  assert.match(fin, /var orders = nonCancelledOrders\.filter/);
  assert.match(fin, /Number\(o\.packing_amount \|\| 0\)/);
});

test("Admin Orders removes duplicate listener, checks Edge Fn & dispatch-meta errors, shows billing_address", () => {
  const ord = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const matches = ord.match(/addEventListener\('click',\s*openCreateOrderDrawer\)/g) || [];
  assert.equal(matches.length, 1);
  assert.match(ord, /if \(!fnRes\.ok\)/);
  assert.match(ord, /if \(metaRes\.error\)/);
  assert.match(ord, /o\.billing_address/);
});

test("Profile mobile save preserves address, [slug].astro uses legacyItem.id & plural category, login uses root paths, write-review validates URL", () => {
  const prof = fs.readFileSync(path.join(ROOT, "src/pages/profile.astro"), "utf8");
  const slug = fs.readFileSync(path.join(ROOT, "src/pages/products/[slug].astro"), "utf8");
  const login = fs.readFileSync(path.join(ROOT, "src/pages/login.astro"), "utf8");
  const wr = fs.readFileSync(path.join(ROOT, "src/pages/write-review.astro"), "utf8");
  const ds = fs.readFileSync(path.join(ROOT, "supabase/functions/daily-summary/index.ts"), "utf8");
  const prods = fs.readFileSync(path.join(ROOT, "src/pages/products.astro"), "utf8");
  assert.match(prof, /address:\s*_profileState\.address \|\| ''/);
  assert.match(slug, /legacyItem\?\.id \|\| ""/);
  assert.match(slug, /divine_story:\s*"divine_stories"/);
  assert.match(login, /src=\{withBase\("\/images\/logo\/logo\.png"\)\}|src="\/images\/logo\/logo\.png"/);
  assert.match(login, /href=\{withBase\("\/products\.html"\)\}|href="\/products\.html"/);
  assert.match(wr, /\^https\?:\\\/\\\/\\S\+\$/);
  assert.match(ds, /safeEqual\(secret,\s*provided\)/);
  assert.match(prods, /p\.link\.startsWith\("\/"\)/);
});
