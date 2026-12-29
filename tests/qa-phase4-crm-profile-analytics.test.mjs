import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-007: CRM edits contact email cleanly and admin_update_customer_profile avoids resetting unchanged mobile cooldown", () => {
  const crmJs = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000007_fix_admin_customer_profile_sync.sql"),
    "utf8"
  );

  // CRM must read #cepEmail and pass newEmail (not stale p.email)
  assert.match(crmJs, /var emailEl = document\.getElementById\('cepEmail'\)/);
  assert.match(crmJs, /p_email:\s*newEmail \|\| null/);
  assert.equal(/p_email:\s*p\.email/.test(crmJs), false, "CRM must not send stale p.email");
  assert.ok(crmJs.includes("does not change Google login email"));

  // SQL must return coalesce(cp.email, u.email) and guard mobile_updated_at with IS DISTINCT FROM
  assert.match(sql, /coalesce\(nullif\(lower\(trim\(cp\.email\)\),\s*''\),\s*u\.email::TEXT\) AS email/i);
  assert.match(sql, /WHEN EXCLUDED\.mobile IS DISTINCT FROM cp\.mobile THEN v_now/i);
  assert.match(sql, /ELSE cp\.mobile_updated_at/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_list_customer_profiles\(\) FROM PUBLIC, anon/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_update_customer_profile\(UUID, TEXT, TEXT\) FROM PUBLIC, anon/i);
});

test("BUG-010: Profile mobile save surfaces all server errors instead of faking success via localStorage", () => {
  const profile = fs.readFileSync(path.join(ROOT, "src/pages/profile.astro"), "utf8");
  const submitStart = profile.indexOf("formBox.addEventListener('submit'");
  assert.ok(submitStart !== -1, "Expected submit listener in profile.astro");
  const submitBlock = profile.slice(submitStart);
  assert.match(submitBlock, /if \(!savedViaServer\) \{[\s\S]*setMsg\(saveErrorMsg[\s\S]*return;/);
  assert.equal(submitBlock.includes("serverBacked: false"), false, "Submit handler must not fall back to localStorage-only success");
});

test("BUG-014: get_v2_bi_analytics counts product_view, filters all subqueries by p_source, and excludes cancelled/refunded from conversion_rate", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000008_fix_bi_analytics_rpc.sql"),
    "utf8"
  );

  // All 3 view filters must include 'product_view'
  const pvMatches = sql.match(/event_name IN \('product_view', 'product_details_viewed'/g) || [];
  assert.equal(pvMatches.length, 3, "Expected 'product_view' in all 3 view filters");

  // All subqueries must apply v_src filter (3 top + 3 sources CTEs + ai_sources + products_sales + products_viewed + categories + age_groups + editions + daily + devices + browsers = 15)
  const srcFilters = sql.match(/v_src IS NULL OR coalesce\(nullif\((?:o\.)?traffic_source, ''\), 'Direct'\) = v_src/g) || [];
  assert.ok(srcFilters.length >= 15, `Expected >=15 v_src filters, found ${srcFilters.length}`);

  // conversion_rate must use v_valid_orders (excludes cancelled & refunded)
  assert.match(sql, /v_valid_orders := greatest\(0, v_total_orders - v_cancelled_orders\)/i);
  assert.match(sql, /'conversion_rate', CASE WHEN v_visitors > 0 THEN round\(\(v_valid_orders::numeric \/ v_visitors\)/i);
});
