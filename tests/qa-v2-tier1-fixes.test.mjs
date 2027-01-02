import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("BUG-001: compute_bundle_discount SQL migration fixes qty > 500 overflow safely", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000001_fix_bug001_compute_bundle_discount.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.compute_bundle_discount/i);
  assert.match(sql, /SET search_path = public/i);
  assert.match(sql, /SECURITY INVOKER/i);
  assert.match(sql, /v_dp_cap CONSTANT INTEGER := 500/i);
  assert.match(sql, /ORDER BY \(combo_price \/ min_qty\) ASC, min_qty DESC/i);
  assert.doesNotMatch(sql, /v_qty INTEGER := least\(500,/i);
});

test("BUG-001: js/cart.js computeComboForGroup matches exact optimal pricing for qty > 500", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const match = cartJs.match(/function computeComboForGroup\([\s\S]*?\n  \}/);
  assert.ok(match, "computeComboForGroup should exist in js/cart.js");
  const fn = vm.runInNewContext(`(${match[0]})`);
  const stdRules = [
    { category_slug: "divine_stories", edition_type: "standard", label: "3 Books Standard Combo", min_qty: 3, combo_price: 215, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "5 Books Standard Combo", min_qty: 5, combo_price: 349, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "8 Books Standard Combo", min_qty: 8, combo_price: 549, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "10 Books Standard Combo", min_qty: 10, combo_price: 679, is_active: true },
    { category_slug: "divine_stories", edition_type: "standard", label: "13 Books Standard Combo", min_qty: 13, combo_price: 890, is_active: true },
  ];
  assert.equal(fn(stdRules, "divine_stories", "standard", 10, 750).discount, 71);
  assert.equal(fn(stdRules, "divine_stories", "standard", 500, 37500).discount, 3550);
  assert.equal(fn(stdRules, "divine_stories", "standard", 501, 37575).discount, 3550);
  assert.equal(fn(stdRules, "divine_stories", "standard", 1000, 75000).discount, 7100);
  assert.equal(fn(stdRules, "divine_stories", "standard", 2000, 150000).discount, 14200);
  assert.equal(fn(stdRules, "divine_stories", "standard", 15000, 1125000).discount, 106500);
});

test("BUG-002: Admin confirm modal renders above drawer and Escape closes modal first", () => {
  const css = fs.readFileSync(path.join(ROOT, "css/admin-portal.css"), "utf8");
  const drawerMatch = css.match(/^\.hba-drawer\s*\{[^}]*z-index:\s*(\d+)/m);
  const modalMatch = css.match(/^\.hba-modal-backdrop\s*\{[^}]*z-index:\s*(\d+)/m);
  assert.ok(drawerMatch && modalMatch, "Both drawer and modal z-index must be declared");
  assert.ok(Number(modalMatch[1]) > Number(drawerMatch[1]), `Expected modal z-index (${modalMatch[1]}) > drawer z-index (${drawerMatch[1]})`);

  const core = fs.readFileSync(path.join(ROOT, "js/admin/core.js"), "utf8");
  assert.match(core, /if \(modal && modal\.style\.display !== 'none'\)\s*\{\s*resolveConfirm\(false\);\s*return;/);
});

test("BUG-007: js/cart.js cleanMobile normalizes 10/11/12/14-digit Indian numbers", () => {
  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const m = cartJs.match(/function cleanMobile\([\s\S]*?\n  \}/);
  assert.ok(m, "cleanMobile should exist in js/cart.js");
  const fn = vm.runInNewContext(`(${m[0]})`);
  assert.equal(fn("9876543210"), "9876543210");
  assert.equal(fn("+91 98765 43210"), "9876543210");
  assert.equal(fn("09876543210"), "9876543210");
  assert.equal(fn("00919876543210"), "9876543210");
});

test("BUG-003/004/019/022/030/031: create_store_order & cart.js integrity invariants", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000002_fix_create_store_order_tier1.sql"),
    "utf8"
  );
  assert.match(sql, /v_has_active_vars/);
  assert.match(sql, /v_qualifying_sub/);
  assert.match(sql, /v_pts_text !~ '\^\[0-9\]\+\$'/);
  assert.match(sql, /v_idem_owner_ok/);
  assert.match(sql, /v_prod\.discount_price < v_prod\.base_price/);
  assert.match(sql, /v_var\.discount_price_inr < v_var\.price_inr/);
  assert.match(sql, /left\(v_phone_raw, 4\) = '0091'/);
  assert.match(sql, /left\(v_phone_raw, 1\) = '0'/);

  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(cartJs, /function normalizeItemKind\(/);
  assert.match(cartJs, /function couponScopeSubtotal\(/);
  assert.match(cartJs, /var _couponReqSeq = 0;/);
});

test("BUG-005/006/008/009/010/018: Batch 3 security, checkout, catalog & asset invariants", () => {
  const mig5 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000003_fix_bug005_email_verified.sql"),
    "utf8"
  );
  assert.match(mig5, /FUNCTION public\.is_auth_email_verified/i);
  assert.match(mig5, /u\.email_confirmed_at IS NOT NULL/i);
  assert.match(mig5, /"Customer reads own orders"/);

  const tgFn = fs.readFileSync(path.join(ROOT, "supabase/functions/telegram-notify/index.ts"), "utf8");
  assert.match(tgFn, /AUTH_REQUIRED_EVENTS/);
  assert.match(tgFn, /!auth\.user\.email_confirmed_at/);

  const onFn = fs.readFileSync(path.join(ROOT, "supabase/functions/order-notifications/index.ts"), "utf8");
  assert.match(onFn, /!userData\.user\.email_confirmed_at/);

  const dsFn = fs.readFileSync(path.join(ROOT, "supabase/functions/daily-summary/index.ts"), "utf8");
  assert.match(dsFn, /!data\.user\.email_confirmed_at/);

  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.ok(cartJs.includes("sendOrderPhotosViaEdge"));
  assert.ok(!cartJs.includes("formsubmit.co"));
  assert.ok(onFn.includes("ordRow.billing_address"));
  assert.match(cartJs, /it\.customization_details/);

  const pdJs = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  assert.match(pdJs, /var maxAllowed = isCust \? 30 : 50;/);
  assert.match(pdJs, /Online checkout supports up to 30 customized books/);

  const catJs = fs.readFileSync(path.join(ROOT, "js/products-catalog-dynamic.js"), "utf8");
  assert.match(catJs, /function parseFallbackFromDom\(/);

  const otherJson = fs.readFileSync(path.join(ROOT, "data/products_other.json"), "utf8");
  assert.ok(otherJson.includes("images/products/205/6.webp"));
  assert.ok(!otherJson.includes("images/products/205/6.png"));
});

test("BUG-011..017: Batch 4 legacy PDP, CRM user_id, Finance P&L, Settings, Inventory & mobile search", () => {
  const prodAstro = fs.readFileSync(path.join(ROOT, "src/pages/product.astro"), "utf8");
  assert.ok(!prodAstro.includes("Send Submit Order"));
  const prodJs = fs.readFileSync(path.join(ROOT, "js/product.js"), "utf8");
  assert.ok(!prodJs.includes("window.open(`/#themes`"));
  assert.ok(!prodJs.includes("/products/detail.html?slug="));

  const poJs = fs.readFileSync(path.join(ROOT, "js/product-order.js"), "utf8");
  const coJs = fs.readFileSync(path.join(ROOT, "js/collection-order.js"), "utf8");
  assert.ok(!poJs.includes(".from('product_variants')"));
  assert.ok(!coJs.includes(".from('legacy_catalog_items')"));

  const mig13 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000004_fix_bug013_orders_user_id.sql"),
    "utf8"
  );
  assert.match(mig13, /ADD COLUMN IF NOT EXISTS user_id UUID/i);
  assert.match(mig13, /trg_orders_set_user_id/i);
  const crmJs = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  assert.match(crmJs, /select\('order_number,\s*user_id,/);

  const finJs = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  assert.match(finJs, /var totalRevenue = netSales \+ shippingRevenue \+ packingRevenue;/);
  assert.match(finJs, /var orderContribution = totalRevenue - cogs\.total;/);

  const setJs = fs.readFileSync(path.join(ROOT, "js/admin/settings.js"), "utf8");
  assert.match(setJs, /state\.settingsLoaded = !sRes\.error/);
  assert.match(setJs, /btn\.disabled = !state\.settingsLoaded;/);

  const invJs = fs.readFileSync(path.join(ROOT, "js/admin/inventory.js"), "utf8");
  assert.match(invJs, /d\.isNew = false;\s*d\.id = prodId;/);
  assert.match(invJs, /delDivVar\.error/);
  assert.match(invJs, /delVar\.error/);
  assert.match(invJs, /delImg\.error/);
  assert.match(invJs, /delIt\.error/);

  const css = fs.readFileSync(path.join(ROOT, "css/admin-portal.css"), "utf8");
  const mobileBlock = css.slice(css.indexOf("@media (max-width: 860px)"));
  assert.ok(!mobileBlock.includes(".hba-global-search { display: none; }"));
  assert.match(mobileBlock, /\.hba-global-search\s*\{[^}]*width:\s*100%/);
});

test("BUG-020/023/025/028/029/036/037: Batch 5 privacy, notifications, cart keys & tracker invariants", () => {
  const mig20 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000005_fix_bug020_orders_column_rpc.sql"),
    "utf8"
  );
  assert.match(mig20, /FUNCTION public\.get_my_orders\(\)/i);
  assert.match(mig20, /DROP POLICY IF EXISTS "Customer reads own orders"/i);
  assert.ok(!mig20.includes("'admin_notes'"));
  assert.ok(!mig20.includes("'idempotency_key'"));
  const myOrders = fs.readFileSync(path.join(ROOT, "src/pages/my-orders.astro"), "utf8");
  assert.match(myOrders, /client\.rpc\('get_my_orders'\)/);

  const tgShared = fs.readFileSync(path.join(ROOT, "supabase/functions/_shared/telegram.ts"), "utf8");
  assert.match(tgShared, /maskPhone\(order\.customer_phone/);

  const onFn = fs.readFileSync(path.join(ROOT, "supabase/functions/order-notifications/index.ts"), "utf8");
  assert.match(onFn, /new AbortController\(\)/);
  assert.match(onFn, /Telegram order_created routing disabled/);
  assert.match(onFn, /Status email is already being sent/);

  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(cartJs, /Tag: ' \+ esc\(it\.customization_details\.tag_option\)/);
  assert.match(cartJs, /var parsedMin = parseInt\(item\.min_qty, 10\);/);
  assert.match(cartJs, /it\.item_kind === 'return_gift' \|\| it\.item_kind === 'return_gifts'/);

  const authJs = fs.readFileSync(path.join(ROOT, "js/auth.js"), "utf8");
  assert.match(authJs, /removeItem\('hbl_saved_mobile'\)/);
  assert.match(authJs, /removeItem\('hbl_saved_address'\)/);
  assert.match(authJs, /removeItem\('hbl_last_order'\)/);

  const trkJs = fs.readFileSync(path.join(ROOT, "js/tracker.js"), "utf8");
  assert.match(trkJs, /cfg && cfg\.GA4_MEASUREMENT_ID/);
  assert.match(trkJs, /\/\\\/products\(\\\.html\|\\\/\)\?\$\/i\.test\(path\)/);
  assert.match(trkJs, /parsed\.expires_at/);
});

test("BUG-033/034/035/039/041/042/044: Batch 6 storefront, SEO, 404 & admin validation invariants", () => {
  const pdJs = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  assert.ok(!pdJs.includes("(stdPrice + 15)"));
  assert.match(pdJs, /existingCount === qty && !state\._forceRebuildChildren/);

  const htJs = fs.readFileSync(path.join(ROOT, "js/home-themes.js"), "utf8");
  assert.match(htJs, /sub_type:\s*attrs\.sub_type/);
  assert.match(htJs, /this\.onerror=null;/);

  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(cartJs, /global\.HBLAuth\.onAuthChange/);

  const slugAstro = fs.readFileSync(path.join(ROOT, "src/pages/products/[slug].astro"), "utf8");
  assert.match(slugAstro, /hulk:\s*"images\/themes-ai\/hulk\.webp"/);
  assert.match(slugAstro, /\/\^https\?:\\\/\\\//);

  const prodsAstro = fs.readFileSync(path.join(ROOT, "src/pages/products.astro"), "utf8");
  assert.ok(!prodsAstro.includes(":global(.filter-chip-remove:hover)"));
  assert.ok(!prodsAstro.includes("4.9/5 Rating"));

  const divRedir = fs.readFileSync(path.join(ROOT, "public/divine_stories.html"), "utf8");
  assert.ok(divRedir.includes("https://honeybeelearning.co.in/divine-stories.html"));
  assert.ok(fs.existsSync(path.join(ROOT, "src/pages/404.astro")));

  const finJs = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  assert.match(finJs, /allowedMimes\[file\.type\]/);

  const ordJs = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  assert.match(ordJs, /Tracking link must start with https:\/\/ or http:\/\//);
  assert.match(ordJs, /sess && sess\.access_token/);

  const cntJs = fs.readFileSync(path.join(ROOT, "js/admin/content.js"), "utf8");
  assert.match(cntJs, /CTA URL must start with https:\/\//);
});

test("BUG-021/024/032/038/046/048/049: Batch 7 order ledger, analytics hardening, XSS & admin invariants", () => {
  const mig021 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000006_fix_bug021_admin_update_order.sql"),
    "utf8"
  );
  assert.match(mig021, /v_was_cancel_like/);
  assert.match(mig021, /v_unrecredited/);
  assert.match(mig021, /v_new_points := 0;/);
  assert.match(mig021, /per_customer_limit/);
  assert.match(mig021, /has expired/);

  const mig024 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000007_fix_bug024_analytics_cart_hardening.sql"),
    "utf8"
  );
  assert.match(mig024, /can only be recorded server-side/);
  assert.match(mig024, /Session ownership mismatch/);
  assert.match(mig024, /ended_at IS NULL/);
  assert.match(mig024, /v_order_valid/);
  assert.match(mig024, /trg_orders_emit_analytics/);

  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(cartJs, /!confirmation\.duplicate && missingStorageUploads\.length > 0 && !formSubmitOk/);
  assert.ok(!cartJs.includes("global.HBLTracker.track('order_placed'"));

  const ocAstro = fs.readFileSync(path.join(ROOT, "src/pages/order-confirmation.astro"), "utf8");
  assert.match(ocAstro, /No Recent Order Found/);
  assert.match(ocAstro, /ocRetryPhotosBtn/);
  assert.match(ocAstro, /hbl_cart_photos_v1/);

  const prodJs = fs.readFileSync(path.join(ROOT, "js/product.js"), "utf8");
  assert.match(prodJs, /escHtml\(f\)/);
  assert.match(prodJs, /escHtml\(t\)/);
  assert.match(prodJs, /escHtmlD\(prod\.lesson\)/);
  assert.match(prodJs, /escC\(matchedData\.focus\)/);

  const ordJs = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  assert.match(ordJs, /_deepLinkHandled/);
  assert.match(ordJs, /toIstDateKey\(o\.created_at\)/);

  const coreJs = fs.readFileSync(path.join(ROOT, "js/admin/core.js"), "utf8");
  assert.match(coreJs, /network or server error/);
  assert.match(coreJs, /HBLAuth\.onAuthChange/);

  const finJs = fs.readFileSync(path.join(ROOT, "js/admin/finance.js"), "utf8");
  assert.match(finJs, /o\.payment_status !== 'refunded'/);

  const mktJs = fs.readFileSync(path.join(ROOT, "js/admin/marketing.js"), "utf8");
  assert.match(mktJs, /document\.getElementById\('hbaTopSearch'\)/);
  assert.match(mktJs, /function matchesSearch\(/);

  const loyJs = fs.readFileSync(path.join(ROOT, "js/admin/loyalty.js"), "utf8");
  assert.match(loyJs, /opening points failed:/);
  assert.match(loyJs, /hashchange.*setTabFromHash/);

  const prodAdminJs = fs.readFileSync(path.join(ROOT, "js/admin/production.js"), "utf8");
  assert.match(prodAdminJs, /\.order\('created_at', \{ ascending: true \}\)/);

  const anJs = fs.readFileSync(path.join(ROOT, "js/admin/analytics.js"), "utf8");
  assert.match(anJs, /T23:59:59\.999\+05:30/);

  const enqAstro = fs.readFileSync(path.join(ROOT, "src/pages/enquiry.astro"), "utf8");
  assert.match(enqAstro, /valid email address/);
  assert.match(enqAstro, /valid 10-digit phone number/);

  const pdJs = fs.readFileSync(path.join(ROOT, "js/product-dynamic.js"), "utf8");
  assert.match(pdJs, /Could not load product details/);
});

test("BUG-026/040/045/046/048/049: Batch 8 manual order stock, withBase, truncation banners & resilience invariants", () => {
  const mig026 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000008_fix_bug026_manual_order_stock.sql"),
    "utf8"
  );
  assert.match(mig026, /v_deduct_stock/);
  assert.match(mig026, /product_variation_id/);
  assert.match(mig026, /v_should_rededuct/);

  const coreJs = fs.readFileSync(path.join(ROOT, "js/admin/core.js"), "utf8");
  assert.match(coreJs, /function warnIfTruncated\(/);

  const ordJs = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  assert.match(ordJs, /coDeductStock/);
  assert.match(ordJs, /warnIfTruncated\('ordTable'/);

  const invJs = fs.readFileSync(path.join(ROOT, "js/admin/inventory.js"), "utf8");
  assert.match(invJs, /low_stock_threshold != null \? Number\(p\.low_stock_threshold\) : 5/);
  assert.match(invJs, /Stock must be a whole number >= 0/);

  const mlJs = fs.readFileSync(path.join(ROOT, "js/admin/media-library.js"), "utf8");
  assert.match(mlJs, /fetchAllRows = async function/);

  const baseLayout = fs.readFileSync(path.join(ROOT, "src/layouts/BaseLayout.astro"), "utf8");
  assert.match(baseLayout, /withBase\(sheet\.startsWith\("\/"\) \? sheet : "\/" \+ sheet\)/);

  const prodJs = fs.readFileSync(path.join(ROOT, "js/product.js"), "utf8");
  assert.match(prodJs, /fetch\(bp \+ '\/data\/products_activity\.json'\)/);

  const dsPlayer = fs.readFileSync(path.join(ROOT, "js/divine-stories-player.js"), "utf8");
  assert.match(dsPlayer, /HBL_BASE_PATH/);

  const chartsAstro = fs.readFileSync(path.join(ROOT, "src/pages/charts.astro"), "utf8");
  assert.match(chartsAstro, /onerror="this\.onerror=null;this\.src='\/images\/logo\/logo\.png';"/);

  const chartsJs = fs.readFileSync(path.join(ROOT, "js/charts-dynamic.js"), "utf8");
  assert.match(chartsJs, /if \(!grid\.querySelector\('\.ch-card'\)\)/);

  const tbJs = fs.readFileSync(path.join(ROOT, "js/theme-books-dynamic.js"), "utf8");
  assert.match(tbJs, /if \(!state\.themes\.length\) return;/);

  const rgAstro = fs.readFileSync(path.join(ROOT, "src/pages/return-gifts.astro"), "utf8");
  assert.match(rgAstro, /Order \(MOQ 10\)/);

  const rgvAstro = fs.readFileSync(path.join(ROOT, "src/components/ReturnGiftVideoReviews.astro"), "utf8");
  assert.match(rgvAstro, /data-uncounted-short="true"/);

  const revAstro = fs.readFileSync(path.join(ROOT, "src/pages/reviews.astro"), "utf8");
  assert.match(revAstro, /visibleCountEl\.textContent = String\(visRated\)/);
});

test("BUG-050..060: Batch 9 mobile polish, dead CSS removal, SEO, DB hygiene & dev middleware invariants", () => {
  const hdr = fs.readFileSync(path.join(ROOT, "src/components/SiteHeader.astro"), "utf8");
  assert.match(hdr, /@media \(max-width: 360px\)/);

  const finAstro = fs.readFileSync(path.join(ROOT, "src/pages/admin/finance.astro"), "utf8");
  assert.match(finAstro, /minmax\(240px,1fr\)/);

  const adminCss = fs.readFileSync(path.join(ROOT, "css/admin-portal.css"), "utf8");
  assert.match(adminCss, /min\(300px, calc\(100vw - 24px\)\)/);

  assert.ok(!fs.existsSync(path.join(ROOT, "css/divine-stories.css")));
  assert.ok(!fs.existsSync(path.join(ROOT, "css/ocean-kits.css")));
  assert.ok(!fs.existsSync(path.join(ROOT, "css/pages.css")));

  const baseLayout = fs.readFileSync(path.join(ROOT, "src/layouts/BaseLayout.astro"), "utf8");
  assert.match(baseLayout, /property="og:site_name"/);
  assert.match(baseLayout, /property="og:title"/);

  const loginAstro = fs.readFileSync(path.join(ROOT, "src/pages/login.astro"), "utf8");
  assert.match(loginAstro, /<h2 class="hb-auth-title" id="authUserName">/);

  const robots = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  assert.match(robots, /Disallow: \/cart/);

  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  assert.match(sitemap, /\/theme-books</);
  assert.match(sitemap, /\/charts</);
  assert.match(sitemap, /\/products\/dino</);

  const astroCfg = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8");
  assert.match(astroCfg, /storefrontCleanRoutes/);
  assert.match(astroCfg, /"\/divine-stories"/);

  const mig058 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000009_fix_bug058_db_hygiene.sql"),
    "utf8"
  );
  assert.match(mig058, /idx_order_items_product_id/);
  assert.match(mig058, /ESCAPE '\\'/);
  assert.match(mig058, /last active store owner/);
});

test("BUG-027/043/047/049/055/059: Batch 10 seed migration, copy alignment, WebP, Resend review-notify, CORS & cron invariants", () => {
  const mig027 = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20270101000010_catalog_seed_baseline.sql"),
    "utf8"
  );
  assert.match(mig027, /ON CONFLICT \(slug\) DO NOTHING/);
  const rebuildSql = fs.readFileSync(path.join(ROOT, "supabase/sql/rebuild_divine_stories.sql"), "utf8");
  assert.match(rebuildSql, /NOT IN \('devotional_special', 'devotional_combo'\)/);

  const faq = fs.readFileSync(path.join(ROOT, "src/pages/faq.astro"), "utf8");
  assert.match(faq, /50% advance payment/);
  assert.match(faq, /remaining balance \(full payment\) before delivery/);

  const llms = fs.readFileSync(path.join(ROOT, "llms.txt"), "utf8");
  assert.ok(llms.includes("support@honeybeelearning.co.in"));
  assert.ok(!llms.includes("honeybeelearning.co@gmail.com"));
  assert.ok(!llms.includes("wa.me/"));

  const about = fs.readFileSync(path.join(ROOT, "src/pages/about.astro"), "utf8");
  assert.match(about, /Five Collections/);

  const enquiry = fs.readFileSync(path.join(ROOT, "src/pages/enquiry.astro"), "utf8");
  assert.ok(enquiry.includes('value="Reusable Charts"'));

  const otherJson = JSON.parse(fs.readFileSync(path.join(ROOT, "data/products_other.json"), "utf8"));
  assert.ok(!otherJson.some((x) => x.id === 208));
  assert.equal(otherJson.find((x) => x.id === 201)?.price, 60);

  const cartJs = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.ok(!cartJs.includes("Try <code>WELCOME10</code>"));
  assert.match(cartJs, /Separate · varies by location/);

  const wr = fs.readFileSync(path.join(ROOT, "src/pages/write-review.astro"), "utf8");
  assert.ok(wr.includes("/functions/v1/review-notify"));
  assert.ok(!wr.includes("formsubmit.co"));

  assert.ok(fs.existsSync(path.join(ROOT, "supabase/functions/review-notify/index.ts")));
  const sharedTg = fs.readFileSync(path.join(ROOT, "supabase/functions/_shared/telegram.ts"), "utf8");
  assert.ok(!sharedTg.includes('"Access-Control-Allow-Origin": "*"'));
  assert.ok(sharedTg.includes("https://honeybee-learning-store-git-main-bpsurya96.vercel.app"));
  assert.ok(sharedTg.includes("http://localhost:4321"));

  const cronSql = fs.readFileSync(path.join(ROOT, "supabase/sql/telegram_cron_setup.sql"), "utf8");
  assert.ok(!cronSql.includes("'*/15 * * * *'"));
  assert.ok(cronSql.includes("'30 15 * * *'"));

  const rgJs = fs.readFileSync(path.join(ROOT, "js/return-gifts-dynamic.js"), "utf8");
  assert.ok(!rgJs.includes("function updateCalculator()"));
  assert.ok(rgJs.includes("__hblReturnGiftsPromise"));

  assert.ok(fs.existsSync(path.join(ROOT, "favicon.ico")));
  // QA_Audit_V3 CI fix: assets-originals/ is a local-only gitignored backup (not required by app/CI).
  // Verify the committed BUG-047 deliverable directly: WebP assets exist and zero non-ASCII filenames remain.
  const imgFiles = [];
  const walkImgs = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      assert.ok(/^[\x00-\x7F]*$/.test(ent.name), `Non-ASCII filename found: ${ent.name}`);
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkImgs(full);
      else imgFiles.push(full);
    }
  };
  walkImgs(path.join(ROOT, "images"));
  assert.ok(imgFiles.some((f) => f.endsWith(".webp")), "Expected committed WebP assets under images/");
  assert.ok(!imgFiles.some((f) => f.includes("assets-originals")));
});
