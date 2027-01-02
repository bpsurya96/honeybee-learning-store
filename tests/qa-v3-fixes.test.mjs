import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("QA-V3 CI Fix: tests/qa-v2-tier1-fixes.test.mjs does not depend on gitignored assets-originals/", () => {
  const testSrc = fs.readFileSync(path.join(ROOT, "tests/qa-v2-tier1-fixes.test.mjs"), "utf8");
  assert.ok(!testSrc.includes('existsSync(path.join(ROOT, "assets-originals/images"))'));
  const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
  assert.match(gitignore, /^assets-originals\/$/m);
});

test("QA-V3 S-01: upsert_abandoned_cart RPC uses PromiseLike-safe .then() instead of .catch()", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.ok(!/upsert_abandoned_cart[\s\S]{0,600}\}\)\s*\.catch\s*\(/.test(cartJs));
  assert.ok(/upsert_abandoned_cart[\s\S]{0,600}\}\)\s*\.then\s*\(/.test(cartJs));
});

test("QA-V3 BUG-035: cross-tab sign-out resets _bpCustomer instead of undeclared _bpBalance/_bpPointsLoaded", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.ok(!cartJs.includes("_bpBalance"));
  assert.ok(!cartJs.includes("_bpPointsLoaded"));
  assert.match(cartJs, /if\s*\(!_bpUser\)\s*\{\s*_bpCustomer\s*=\s*null;/);
});

test("QA-V3 S-03: html/body use overflow-x: clip so position: sticky works; rg-table sticky column is opaque", () => {
  const styleCss = fs.readFileSync(path.join(ROOT, "css/style.css"), "utf8");
  const modCss = fs.readFileSync(path.join(ROOT, "css/modern-responsive-fixes.css"), "utf8");
  assert.match(styleCss, /html\s*\{[^}]*overflow-x:\s*clip;/s);
  assert.match(styleCss, /body\s*\{[^}]*overflow-x:\s*clip;/s);
  assert.match(modCss, /html,\s*body\s*\{[^}]*overflow-x:\s*clip;/s);
  assert.match(styleCss, /\.rg-table td:first-child,\s*\.rg-table th:first-child\s*\{[^}]*background:\s*#fff;/);
});

test("QA-V3 BUG-052: products.astro .filter-hub clears fixed header (top >= 66px) & ocean-kits chips un-overlap mobile", () => {
  const productsAstro = fs.readFileSync(path.join(ROOT, "src/pages/products.astro"), "utf8");
  const oceanAstro = fs.readFileSync(path.join(ROOT, "src/pages/ocean-kits.astro"), "utf8");
  assert.match(productsAstro, /\.filter-hub\s*\{[^}]*position:\s*sticky;[^}]*top:\s*66px;/s);
  assert.match(oceanAstro, /@media\s*\(max-width:\s*580px\)[\s\S]*?\.okm-hero-chip\s*\{[^}]*position:\s*static;/);
});

test("QA-V3 BUG-018/047: dead 0-byte images/products/112/4.png reference removed from products_reusable.json", () => {
  const reusable = fs.readFileSync(path.join(ROOT, "data/products_reusable.json"), "utf8");
  assert.ok(!reusable.includes("images/products/112/4.png"));
});

test("QA-V3 BUG-015/046: settings.js guards setTelegramForm, preserves 0 threshold, and aligns redemption_channel", () => {
  const settingsJs = fs.readFileSync(path.join(ROOT, "js/admin/settings.js"), "utf8");
  assert.match(settingsJs, /setTelegramForm[\s\S]{0,160}if\s*\(!state\.settingsLoaded\)/);
  assert.ok(settingsJs.includes("low_stock_default_threshold != null"));
  assert.ok(!settingsJs.includes("'Order Form Notes'"));
  assert.ok(settingsJs.includes("'Cart Checkout'"));
});

test("QA-V3 BUG-054: SiteHeader mobile drawer traps Tab focus and restores trigger focus on close", () => {
  const hdr = fs.readFileSync(path.join(ROOT, "src/components/SiteHeader.astro"), "utf8");
  assert.ok(hdr.includes("e.key === 'Tab'"));
  assert.ok(hdr.includes("closeBtn.focus()"));
  assert.ok(hdr.includes("btn.focus()"));
});

test("QA-V3 BUG-022 & BUG-V3-006: rate limiting migrations & Edge guards are wired", () => {
  const mig1 = fs.readFileSync(path.join(ROOT, "supabase/migrations/20270102000001_rate_limiting_and_data_cleanup.sql"), "utf8");
  const mig2 = fs.readFileSync(path.join(ROOT, "supabase/migrations/20270102000002_rate_limit_create_store_order.sql"), "utf8");
  assert.ok(mig1.includes("CREATE TABLE IF NOT EXISTS public.api_rate_limits"));
  assert.ok(mig1.includes("ENABLE ROW LEVEL SECURITY"));
  assert.ok(mig1.includes("REVOKE ALL ON FUNCTION public.check_rate_limit"));
  assert.ok(mig1.includes("validate_coupon"));
  assert.ok(mig1.includes("submit_website_enquiry"));
  assert.ok(mig2.includes("check_rate_limit('create_order_ip'"));

  const revFn = fs.readFileSync(path.join(ROOT, "supabase/functions/review-notify/index.ts"), "utf8");
  assert.ok(revFn.includes("check_rate_limit"));
  assert.ok(revFn.includes("Retry-After"));
  assert.ok(revFn.includes("body.website"));
  assert.ok(revFn.includes("customer_reviews"));

  const tgFn = fs.readFileSync(path.join(ROOT, "supabase/functions/telegram-notify/index.ts"), "utf8");
  assert.ok(tgFn.includes("telegram_event_ip"));
});

test("QA-V3 BUG-012: products/[slug].astro queries unified products tables instead of dropped legacy tables", () => {
  const slugAstro = fs.readFileSync(path.join(ROOT, "src/pages/products/[slug].astro"), "utf8");
  assert.ok(!slugAstro.includes("/rest/v1/product_variants"));
  assert.ok(!slugAstro.includes("/rest/v1/legacy_catalog_items"));
  assert.ok(!slugAstro.includes("/rest/v1/themes?"));
  assert.ok(slugAstro.includes("/rest/v1/products?is_active=eq.true"));
  assert.ok(slugAstro.includes("/rest/v1/product_variations?is_active=eq.true"));
});

test("QA-V3 BUG-049: zero active formsubmit.co fetch calls remain across storefront JS/Astro", () => {
  for (const rel of ["js/cart.js", "js/product.js", "src/pages/order-confirmation.astro", "src/pages/write-review.astro"]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!/https:\/\/formsubmit\.co/i.test(src), `${rel} still contains formsubmit.co URL`);
  }
  const onFn = fs.readFileSync(path.join(ROOT, "supabase/functions/order-notifications/index.ts"), "utf8");
  assert.ok(onFn.includes("send_order_photos"));
  assert.ok(onFn.includes("attachments"));
});
