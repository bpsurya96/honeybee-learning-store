import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", ".astro", "public"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

test("Frontend code contains zero server secrets or service_role keys", () => {
  const files = [
    ...walk(path.join(ROOT, "src"), [".astro", ".ts", ".js"]),
    ...walk(path.join(ROOT, "js"), [".js"]),
  ];
  const secretPatterns = [
    /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, // JWT-like tokens
    /re_[A-Za-z0-9]{20,}/, // Resend live key shape
    /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"][^'"]+['"]/,
    /\b\d{8,11}:AA[A-Za-z0-9_-]{25,}\b/, // Telegram bot token shape
  ];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const pat of secretPatterns) {
      assert.equal(pat.test(text), false, `Potential secret matched ${pat} in ${path.relative(ROOT, file)}`);
    }
  }
});

test("Active codebase contains zero WhatsApp enquiry flows", () => {
  const files = [
    ...walk(path.join(ROOT, "src"), [".astro", ".ts", ".js"]),
    ...walk(path.join(ROOT, "js"), [".js"]),
    ...walk(path.join(ROOT, "supabase/functions"), [".ts"]),
  ];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(/wa\.me\/|api\.whatsapp\.com/i.test(text), false, `WhatsApp URL found in ${path.relative(ROOT, file)}`);
  }
});

test("All SECURITY DEFINER functions in migrations set search_path", () => {
  const migs = walk(path.join(ROOT, "supabase/migrations"), [".sql"]).sort();
  assert.ok(migs.length > 0, "Expected at least one migration file");
  const missing = [];
  for (const m of migs) {
    const txt = fs.readFileSync(m, "utf8");
    const re = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(public\.\w+)\s*\([^)]*\)[\s\S]*?AS\s+\$\$/gi;
    let match;
    while ((match = re.exec(txt))) {
      if (/SECURITY\s+DEFINER/i.test(match[0]) && !/search_path/i.test(match[0])) {
        missing.push(`${path.basename(m)}: ${match[1]}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("Phase 1 migration enforces verified Bee Points redemption, coupon locking, and cancel refund", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000005_phase1_security_and_integrity.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.coupon_usages/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /Please sign in with Google to redeem Bee Points/i);
  assert.match(sql, /auth_user_id = v_auth_uid/i);
  assert.match(sql, /SELECT \* INTO v_coupon_row FROM public\.coupons .* FOR UPDATE/i);
  assert.match(sql, /used_count = used_count \+ 1/i);
  assert.match(sql, /Order cancelled — redeemed Bee Points restored/i);
  assert.match(sql, /support@honeybeelearning\.co\.in/i);
  assert.equal(/honeybeelearning\.co@gmail\.com/i.test(sql), false);
});

test("Admin modules avoid broken A.user reference and dead #variants link", () => {
  const financeJs = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  const ordersJs = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const coreJs = fs.readFileSync(path.join(ROOT, "js/admin/core.js"), "utf8");

  assert.equal(/\bA\.user\b/.test(financeJs), false, "finance.js should use A.getState().user");
  assert.equal(/\bA\.user\b/.test(ordersJs), false, "orders.js should use A.getState().user");
  assert.equal(coreJs.includes("#variants"), false, "core.js should link to #stock, not #variants");
  assert.ok(coreJs.includes("/admin/inventory#stock"));
});

test("AdminLayout excludes public tracking and defines all 7 navigation groups", () => {
  const layout = fs.readFileSync(path.join(ROOT, "src/layouts/AdminLayout.astro"), "utf8");
  assert.equal(layout.includes("tracker.js"), false);
  assert.equal(layout.includes("googletagmanager.com"), false);
  assert.equal(layout.includes("connect.facebook.net"), false);
  assert.ok(layout.includes('noindex, nofollow'));

  for (const section of [
    "Business Overview",
    "Store Management",
    "Operations",
    "Customer Management",
    "Marketing",
    "Finance",
    "Configuration",
  ]) {
    assert.ok(layout.includes(`title: "${section}"`), `Missing sidebar group: ${section}`);
  }
});

test("Cart Bee Points UI requires Google sign-in and avoids unauthenticated mobile lookup", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.equal(cartJs.includes("lookup_bee_points"), false);
  assert.ok(cartJs.includes("get_my_bee_points"));
  assert.ok(cartJs.includes("Sign in with Google to Redeem"));
});
