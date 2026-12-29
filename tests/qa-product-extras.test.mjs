import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Product extras wire recently viewed, sticky mobile ATC bar, and Bee Points earn hint (no reviews section)", () => {
  const js = fs.readFileSync(path.join(ROOT, "js/product-extras.js"), "utf8");
  const detail = fs.readFileSync(path.join(ROOT, "src/pages/products/detail.astro"), "utf8");
  const slug = fs.readFileSync(path.join(ROOT, "src/pages/products/[slug].astro"), "utf8");
  const pd = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");

  // Parent reviews removed from product pages
  assert.doesNotMatch(js, /get_approved_reviews|hblProductReviews/);
  // Recently viewed localStorage
  assert.match(js, /hbl_recently_viewed/);
  // Sticky mobile ATC bar synced via IntersectionObserver & MutationObserver
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /MutationObserver/);
  assert.match(js, /hbl-sticky-atc/);
  // 1-line Bee Points earn hint
  assert.match(js, /hblBpEarnHint/);
  assert.match(js, /Bee Points/);
  // Wired into both product page templates
  for (const tpl of [detail, slug]) {
    assert.doesNotMatch(tpl, /id="hblProductReviews"/);
    assert.match(tpl, /id="hblRecentlyViewed"/);
    assert.match(tpl, /product-extras\.js/);
  }
  assert.match(pd, /HBLExtras\.init/);
});
