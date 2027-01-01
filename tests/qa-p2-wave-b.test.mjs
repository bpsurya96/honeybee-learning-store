import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-023: is_storage_path_referenced and media-library protect _thumb siblings & order_items", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000011_fix_p2_wave_b_security_and_cleanup.sql"),
    "utf8"
  );
  const mlJs = fs.readFileSync(path.join(ROOT, "js/admin/media-library.js"), "utf8");
  assert.match(sql, /_thumb\(\\\.\[\^\.\/\]\+\)\$/i);
  assert.match(sql, /FROM public\.order_items[\s\S]*selected_image_url/i);
  assert.match(mlJs, /default_thumbnail_url/);
  assert.match(mlJs, /_thumb\$1/);
});

test("BUG-024: Settings Telegram save merges into existing telegram_event_routing", () => {
  const js = fs.readFileSync(path.join(ROOT, "js/admin/settings.js"), "utf8");
  assert.match(js, /var routing = Object\.assign\(\{\},\s*existing\.telegram_event_routing \|\| \{\}\);/);
});

test("BUG-025: Divine qty clear preserves child inputs and Cart warns on failed idbPutPhoto", () => {
  const pd = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(pd, /function syncDivineControls\(truncateChildren\)/);
  assert.match(pd, /addEventListener\('input',\s*function\s*\(\)\s*\{[\s\S]{0,120}syncDivineControls\(false\);/);
  assert.match(pd, /addEventListener\('change',\s*function\s*\(\)\s*\{\s*syncDivineControls\(true\);/);
  assert.match(cart, /_photoDbPromise = null; resolve\(null\);/);
  assert.match(cart, /idbPutPhoto\(item\.cart_key,\s*photoFile\)\.then/);
  assert.match(cart, /idbPutPhoto\(reKey,\s*file\)\.then/);
});

test("BUG-026 & BUG-029: Review insert locks moderation cols, archived child RLS enforced, orphaned RPC dropped, customer_profiles TO authenticated", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000011_fix_p2_wave_b_security_and_cleanup.sql"),
    "utf8"
  );
  assert.match(sql, /DROP POLICY IF EXISTS "Public insert pending review" ON public\.customer_reviews;/i);
  assert.match(sql, /coalesce\(is_featured,\s*false\) = false/i);
  assert.match(sql, /moderated_by IS NULL/i);
  for (const pol of [
    "Public read active product_age_groups",
    "Public read active product_variations",
    "Public read active product_images",
    "Public read active product_included_items",
  ]) {
    assert.match(sql, new RegExp(`DROP POLICY IF EXISTS "${pol}"`, "i"));
  }
  const archivedChecks = sql.match(/AND p\.is_archived = false/g) || [];
  assert.equal(archivedChecks.length, 4, "Expected p.is_archived = false on all 4 child table policies");
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.get_v2_admin_overview\(INTEGER\)/i);
  assert.match(sql, /CREATE POLICY "Admins read all customer profiles"[\s\S]*TO authenticated/i);
  assert.match(sql, /CREATE POLICY "Users read own customer profile"[\s\S]*TO authenticated/i);
});

test("BUG-027: telegram-notify escapes row.label, dedupes profile_updated, and _shared/telegram uses atomic claim + stale recovery", () => {
  const fn = fs.readFileSync(path.join(ROOT, "supabase/functions/telegram-notify/index.ts"), "utf8");
  const sh = fs.readFileSync(path.join(ROOT, "supabase/functions/_shared/telegram.ts"), "utf8");
  assert.match(fn, /escHtml\(sanitizeText\(row\.label/);
  assert.match(fn, /eventType === "profile_updated"/);
  assert.match(sh, /ignoreDuplicates:\s*true/);
  assert.match(sh, /isStaleSending/);
  assert.match(sh, /\.eq\("updated_at",\s*existingRow\.updated_at\)/);
});

test("BUG-028: URL scheme validation, gallery escaping, and CSV formula injection guard", () => {
  const rev = fs.readFileSync(path.join(ROOT, "js/admin/reviews.js"), "utf8");
  const ht = fs.readFileSync(path.join(ROOT, "js/home-themes.js"), "utf8");
  const po = fs.readFileSync(path.join(ROOT, "js/product-order.js"), "utf8");
  const core = fs.readFileSync(path.join(ROOT, "js/admin/core.js"), "utf8");

  assert.match(rev, /\^https\?:\\\/\\\//);
  assert.match(ht, /var safeCtaUrl =/);
  assert.match(po, /var escAttr = function/);
  assert.match(po, /alt="' \+ escAttr\(g\.alt \|\| themeName\)/);
  assert.match(core, /if \(\/\^\[=\+\\-@\\t\\r\]\/\.test\(s\)\) s = "'" \+ s;/);
});
