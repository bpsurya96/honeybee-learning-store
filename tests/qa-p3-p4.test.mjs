import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-030: Mobile inputs allow pasting +91 prefix before stripping", () => {
  const profile = fs.readFileSync(path.join(ROOT, "src/pages/profile.astro"), "utf8");
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(profile, /id="profMobile"[^>]*maxlength="14"/);
  assert.match(cart, /id="hbcPagePhone"[^>]*maxlength="15"/);
});

test("BUG-031: Cart syncs opted-in abandoned cart edits and preserves input focus across re-renders", () => {
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(cart, /var restoreFocus = null;/);
  assert.match(cart, /refocus\.setSelectionRange\(restoreFocus\.start, restoreFocus\.end\)/);
  assert.match(cart, /\['hbcPageName', 'hbcPagePhone', 'hbcPageEmail', 'hbcPageAddress'\]\.forEach/);
  assert.match(cart, /if \(!_formDraft\.remindConsent\) return;/);
});

test("BUG-032: Storefront removes dead #book-builder link, hardcoded ₹86 CTA, and SQL filename leak", () => {
  const login = fs.readFileSync(path.join(ROOT, "src/pages/login.astro"), "utf8");
  const divine = fs.readFileSync(path.join(ROOT, "src/pages/divine-stories.astro"), "utf8");
  const charts = fs.readFileSync(path.join(ROOT, "js/charts-dynamic.js"), "utf8");
  assert.doesNotMatch(login, /#book-builder/);
  assert.doesNotMatch(divine, /Order This Book — ₹86/);
  assert.doesNotMatch(charts, /add_charts_category\.sql/);
});

test("BUG-033: Tracker forwards current view/order events and SQL blocks anon auth/profile event spoofing", () => {
  const tracker = fs.readFileSync(path.join(ROOT, "js/tracker.js"), "utf8");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql"),
    "utf8"
  );
  assert.match(tracker, /eventName === 'product_details_viewed' \|\| eventName === 'product_view'/);
  assert.match(tracker, /eventName === 'order_form_submitted' \|\| eventName === 'order_created' \|\| eventName === 'order_placed'/);
  assert.match(sql, /v_event_name IN \('login', 'logout', 'registration', 'profile_updated'\) AND v_auth_uid IS NULL/i);
});

test("BUG-034: Production fetches oldest 500 active orders, Finance filters dates in IST, Loyalty surfaces tx errors, Procurement rejects negative/zero adjustment", () => {
  const prod = fs.readFileSync(path.join(ROOT, "js/admin/production.js"), "utf8");
  const fin = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  const loy = fs.readFileSync(path.join(ROOT, "js/admin/loyalty.js"), "utf8");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql"),
    "utf8"
  );
  assert.match(prod, /\.order\('created_at', \{ ascending: true \}\)/);
  assert.match(fin, /timeZone:\s*'Asia\/Kolkata'/);
  assert.match(loy, /if \(tRes\.error\)/);
  assert.match(loy, /<option value="refund">Refund \(\+\)<\/option>/);
  assert.match(sql, /Adjustment quantity cannot be 0/i);
  assert.match(sql, /Adjustment would result in negative stock/i);
});

test("BUG-035: Constant-time CRON_SECRET, hardened sanitizeReturnPath, w.opener=null, search_path on set_updated_at, random photo_token", () => {
  const tg = fs.readFileSync(path.join(ROOT, "supabase/functions/telegram-notify/index.ts"), "utf8");
  const auth = fs.readFileSync(path.join(ROOT, "js/auth.js"), "utf8");
  const ord = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const pd = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  const po = fs.readFileSync(path.join(ROOT, "js/product-order.js"), "utf8");
  const rg = fs.readFileSync(path.join(ROOT, "src/components/ReturnGiftCustomBuilder.astro"), "utf8");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql"),
    "utf8"
  );
  assert.match(tg, /safeEqual\(header,\s*cronSecret\)/);
  assert.match(auth, /\[a-z\]\[a-z0-9\+\.-\]\*:/i);
  assert.match(ord, /w\.opener = null;/);
  assert.match(pd, /photo_token:[\s\S]*Math\.random\(\)\.toString\(36\)/);
  assert.match(po, /photo_token:[\s\S]*Math\.random\(\)\.toString\(36\)/);
  assert.match(rg, /photo_token:[\s\S]*Math\.random\(\)\.toString\(36\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.set_updated_at\(\)[\s\S]*SET search_path = public/i);
});

test("BUG-036, BUG-037 & BUG-038: UI fixes, legacy copy/dead-code cleanup, and loyalty/category drift migration", () => {
  const pd = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  const wr = fs.readFileSync(path.join(ROOT, "src/pages/write-review.astro"), "utf8");
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const ord = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const idx = fs.readFileSync(path.join(ROOT, "src/pages/admin/index.astro"), "utf8");
  const proda = fs.readFileSync(path.join(ROOT, "src/pages/admin/production.astro"), "utf8");
  const legA = fs.readFileSync(path.join(ROOT, "src/pages/product.astro"), "utf8");
  const legJ = fs.readFileSync(path.join(ROOT, "js/product.js"), "utf8");
  const rgd = fs.readFileSync(path.join(ROOT, "js/return-gifts-dynamic.js"), "utf8");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000012_p3_p4_hardening_and_drift.sql"),
    "utf8"
  );

  assert.match(pd, /Maximum order quantity is 500\./);
  assert.match(wr, /CSS\.escape\(mapped\)/);
  assert.match(cart, /this\.onerror=null;this\.src=/);
  assert.match(cart, /inp\.value = '';/);
  assert.match(ord, /else if \(nextSt === 'refunded'/);
  assert.match(ord, /Combo Offer/);
  assert.match(idx, /withBase\("\/admin\/orders"\)/);
  assert.match(proda, /withBase\("\/admin\/orders"\)/);
  assert.doesNotMatch(legA, /Your Email number|order-btn--wa/);
  assert.doesNotMatch(legJ, /10-digit Email number/);
  assert.doesNotMatch(rgd, /function bindCalculator/);
  assert.match(sql, /'Cart Checkout'/);
});
