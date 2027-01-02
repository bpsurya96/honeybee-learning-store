import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-001: migration relaxes order_items_item_kind_check to accept charts and dynamic category slugs", () => {
  const migPath = path.join(ROOT, "supabase/migrations/20261229000002_fix_order_items_item_kind_charts.sql");
  assert.ok(fs.existsSync(migPath), "Missing BUG-001 migration file");
  const sql = fs.readFileSync(migPath, "utf8");

  assert.match(sql, /DROP\s+CONSTRAINT\s+IF\s+EXISTS\s+order_items_item_kind_check/i);
  assert.match(sql, /ADD\s+CONSTRAINT\s+order_items_item_kind_check/i);

  const regexMatch = sql.match(/CHECK\s*\(\s*item_kind\s*~\s*'([^']+)'\s*\)/i);
  assert.ok(regexMatch, "Expected slug-format CHECK regex for order_items.item_kind");
  const itemKindRe = new RegExp(regexMatch[1]);

  // Must accept all legacy values, current category slugs including 'charts', and future slugs
  for (const valid of [
    "theme",
    "theme_books",
    "ocean_kit",
    "ocean_kits",
    "divine_story",
    "divine_stories",
    "return_gift",
    "return_gifts",
    "product",
    "charts",
    "activity-kits_2027",
  ]) {
    assert.equal(itemKindRe.test(valid), true, `Expected item_kind '${valid}' to be accepted`);
  }

  // Must reject empty, uppercase, spaces, SQL/HTML chars, and overly long strings
  for (const invalid of ["", "Charts", "charts; DROP", "bad kind", "<script>", "a".repeat(65), "-lead"]) {
    assert.equal(itemKindRe.test(invalid), false, `Expected item_kind '${invalid}' to be rejected`);
  }
});

test("BUG-002 / V2 BUG-013: Admin CRM orders query includes orders.user_id FK and surfaces errors", () => {
  const crmJs = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  const selectMatch = crmJs.match(/\.from\('orders'\)\.select\('([^']+)'\)/);
  assert.ok(selectMatch, "Expected .from('orders').select(...) query in js/admin/crm.js");

  const selectedCols = selectMatch[1];
  assert.equal(/\buser_id\b/.test(selectedCols), true, "CRM selects orders.user_id (added in 20270101000004)");
  for (const col of [
    "order_number",
    "customer_name",
    "customer_email",
    "customer_phone",
    "total_amount",
    "order_status",
    "payment_status",
    "traffic_source",
    "created_at",
    "order_items(item_kind, quantity)",
  ]) {
    assert.ok(selectedCols.includes(col), `Expected CRM orders select to include '${col}'`);
  }

  // Error from orders query must be surfaced rather than silently swallowed
  assert.match(crmJs, /if\s*\(\s*oRes\.error\s*\)/, "CRM must handle and surface oRes.error");
  assert.match(crmJs, /A\.toast\([^)]*oRes\.error/, "CRM must display an error toast when orders fail to load");
});

test("BUG-003: Cart checks FormSubmit result, preserves IndexedDB photos on failure, and warns on confirmation page", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const confirmAstro = fs.readFileSync(path.join(ROOT, "src/pages/order-confirmation.astro"), "utf8");

  // sendOrderPhotosViaEdge must inspect resp.ok and Edge JSON ok flag (migrated off FormSubmit.co in BUG-049)
  assert.match(cartJs, /if\s*\(\s*!resp\s*\|\|\s*!resp\.ok\s*\)/, "Must check Edge HTTP response status");
  assert.match(cartJs, /!parsed\s*\|\|\s*parsed\.ok\s*!==\s*true/, "Must check Edge JSON ok flag");

  // Must preserve IndexedDB photos when neither Storage upload nor FormSubmit succeeded
  assert.match(cartJs, /var photoDeliveryWarning\s*=\s*(?:!confirmation\.duplicate\s*&&\s*)?missingStorageUploads\.length > 0\s*&&\s*!formSubmitOk/);
  assert.match(cartJs, /if\s*\(\s*!photoDeliveryWarning\s*\)\s*\{\s*_pendingFiles = \{\};\s*idbClearPhotos\(\);/);
  assert.ok(cartJs.includes("confirmation.photo_delivery_status = photoDeliveryStatus"));

  // Order confirmation page must display honest photo status and recovery banner
  assert.ok(confirmAstro.includes("stored.photo_delivery_warning"));
  assert.ok(confirmAstro.includes("mailto:support@honeybeelearning.co.in"));
  assert.ok(confirmAstro.includes("Saved securely with your order"));
  assert.ok(confirmAstro.includes("Action needed — please email photo"));
});
