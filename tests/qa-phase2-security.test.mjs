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

test("BUG-009: lookup_bee_points is revoked from anon/authenticated and removed from frontend callers", () => {
  const migPath = path.join(ROOT, "supabase/migrations/20261229000003_revoke_lookup_bee_points.sql");
  assert.ok(fs.existsSync(migPath), "Missing BUG-009 migration file");
  const sql = fs.readFileSync(migPath, "utf8");
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.lookup_bee_points\(TEXT\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(sql, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.lookup_bee_points\(TEXT\)\s+TO\s+service_role/i);

  const frontendFiles = [
    ...walk(path.join(ROOT, "src"), [".astro", ".ts", ".js"]),
    ...walk(path.join(ROOT, "js"), [".js"]),
  ];
  for (const file of frontendFiles) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(
      content.includes("lookup_bee_points"),
      false,
      `Frontend file still references lookup_bee_points: ${path.relative(ROOT, file)}`
    );
  }
});

test("BUG-015: order-notifications requires idempotency_key or internal secret for fresh-order dispatch", () => {
  const fnSrc = fs.readFileSync(
    path.join(ROOT, "supabase/functions/order-notifications/index.ts"),
    "utf8"
  );
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");

  // Edge Function checks idempotency_key with constant-time compare and uniform 403
  assert.match(fnSrc, /const providedIdemKey = String\(body\.idempotency_key \?\? ""\)\.trim\(\)/);
  assert.match(fnSrc, /else if \(!isInternalCron && providedIdemKey\.length < 8\)/);
  assert.match(fnSrc, /!safeEqual\(storedKey,\s*providedIdemKey\)/);
  assert.match(fnSrc, /Order verification failed/);

  // Checkout client passes matching idempotency_key when calling Edge Function
  assert.match(cartJs, /function triggerEdgeNotifications\(orderNumber,\s*idempotencyKey\)/);
  assert.match(cartJs, /idempotency_key:\s*idempotencyKey/);
  assert.match(cartJs, /triggerEdgeNotifications\(confirmation\.order_number,\s*orderIdemKey\)/);
});

test("BUG-011: my-orders scopes query strictly to signed-in user's email even for admins", () => {
  const myOrders = fs.readFileSync(path.join(ROOT, "src/pages/my-orders.astro"), "utf8");
  assert.match(myOrders, /var myEmail = String\(user\.email \|\| ''\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(myOrders, /\.ilike\('customer_email',\s*escapedEmail\)/);
  assert.match(myOrders, /String\(o\.customer_email \|\| ''\)\.trim\(\)\.toLowerCase\(\) === myEmail/);
});
