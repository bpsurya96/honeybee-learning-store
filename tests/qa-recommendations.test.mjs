import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Recommendations RPC ranks by 90-day orders, views, same category, and featured without exposing PII", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000014_product_recommendations_rpc.sql"),
    "utf8"
  );
  assert.match(sql, /SECURITY DEFINER[\s\S]*SET search_path = public/i);
  assert.match(sql, /o\.order_status NOT IN \('cancelled', 'refunded'\)/i);
  assert.match(sql, /ae\.event_name IN \('product_view', 'theme_view', 'product_details_viewed'\)/i);
  assert.match(sql, /p\.is_active = true[\s\S]*p\.is_archived = false/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.get_recommended_products\(TEXT, TEXT, INTEGER\) TO anon, authenticated/i);
  assert.doesNotMatch(sql, /customer_email|customer_phone|order_number/i);
});

test("Both dynamic and static product pages wire HBLRecommendations with graceful fallback", () => {
  const recJs = fs.readFileSync(path.join(ROOT, "js/product-recommendations.js"), "utf8");
  const detail = fs.readFileSync(path.join(ROOT, "src/pages/products/detail.astro"), "utf8");
  const slug = fs.readFileSync(path.join(ROOT, "src/pages/products/[slug].astro"), "utf8");
  const pd = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");

  assert.match(recJs, /rpc\('get_recommended_products'/);
  assert.match(recJs, /C\.fetchProducts/);
  assert.match(recJs, /this\.onerror=null/);
  assert.match(detail, /id="hblRecommendations"/);
  assert.match(detail, /product-recommendations\.js/);
  assert.match(slug, /id="hblRecommendations"/);
  assert.match(slug, /data-rec-auto="true"/);
  assert.match(slug, /product-recommendations\.js/);
  assert.match(pd, /HBLRecommendations\.render/);
});
