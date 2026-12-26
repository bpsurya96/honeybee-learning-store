import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Mobile touch-target rule excludes hero carousel tabs and divine story dots", () => {
  const css = fs.readFileSync(path.join(ROOT, "css/modern-responsive-fixes.css"), "utf8");
  assert.match(css, /button:not\(\.gallery-dot\):not\(\.gallery-nav\):not\(\.hc-tab\):not\(\.sp-dot\)/);

  const hero = fs.readFileSync(path.join(ROOT, "src/components/HeroCarousel.astro"), "utf8");
  assert.match(hero, /\.hc-tab\s*\{\s*min-height:\s*0;/);
  assert.match(hero, /\.hc-tab-bar\s*\{[^}]*height:\s*5px;/);

  const divine = fs.readFileSync(path.join(ROOT, "src/pages/divine-stories.astro"), "utf8");
  assert.match(divine, /\.sp-dot\s*\{[^}]*height:\s*9px;\s*min-height:\s*0;/);
});

test("Return Gifts 3D box scopes hover rules to hover-capable devices so taps toggle closed on mobile", () => {
  const rg = fs.readFileSync(path.join(ROOT, "src/pages/return-gifts.astro"), "utf8");
  assert.match(rg, /touch-action:\s*manipulation;/);
  const hoverMatches = rg.match(/\.rg-box-scene:hover/g) || [];
  assert.ok(hoverMatches.length > 0, "Expected hover rules for desktop pointers");
  const blocks = rg.split("@media (hover: hover) and (pointer: fine)");
  assert.ok(blocks.length >= 3, "Expected hover rules grouped inside @media (hover: hover) and (pointer: fine)");
  assert.doesNotMatch(blocks[0], /\.rg-box-scene:hover/, "No unscoped .rg-box-scene:hover rules before hover media query");
});

test("Standalone /bee-points page is removed and Bee Points savings live on /profile", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "src/pages/bee-points.astro")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "js/bee-points.js")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "css/bee-points.css")), false);

  for (const rel of [
    "src/components/SiteHeader.astro",
    "src/components/SiteFooter.astro",
    "src/pages/my-orders.astro",
    "sitemap.xml",
    "llms.txt",
    "README.md",
  ]) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.doesNotMatch(content, /\/bee-points(\.html)?\b/, `${rel} should not link to /bee-points`);
  }

  const profile = fs.readFileSync(path.join(ROOT, "src/pages/profile.astro"), "utf8");
  assert.ok(profile.includes("get_my_bee_points"));
  assert.ok(profile.includes("profSavingsBadge"));
  assert.ok(profile.includes("PT_VALUE_INR = 0.45"));
});
