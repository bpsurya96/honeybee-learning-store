import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Admin CRM profile updates (name, contact email, mobile) sync to /profile.html and /cart.html", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261229000013_fix_profile_sync_name_email.sql"),
    "utf8"
  );
  const crm = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  const profile = fs.readFileSync(path.join(ROOT, "src/pages/profile.astro"), "utf8");

  assert.match(sql, /ADD COLUMN IF NOT EXISTS full_name TEXT/i);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.get_my_profile\(\)/i);
  assert.match(sql, /v_row\.email,[\s\S]*v_row\.full_name/i);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.admin_update_customer_profile\(UUID, TEXT, TEXT\)/i);
  assert.match(sql, /p_full_name TEXT DEFAULT NULL/i);
  assert.match(crm, /p_full_name:\s*newName \|\| null/);
  assert.match(profile, /if \(row\.full_name\)/);
  assert.match(profile, /profContactEmail/);
  assert.match(profile, /localStorage\.removeItem\(MOB_KEY\)/);
});

test("Cart locks signed-in Google email and enforces mandatory name, address, and mobile", () => {
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  assert.match(cart, /id="hbcPageEmail"[^>]*readonly aria-readonly="true"/);
  assert.match(cart, /var email = \(_bpUser && _bpUser\.email\)\s*\?\s*String\(_bpUser\.email\)\.trim\(\)/);
  assert.match(cart, /id="hbcPageAddress"[^>]*required/);
  assert.match(cart, /if \(address\.length < 10\)/);
  assert.match(cart, /Delivery Address:\\n' \+ address/);
});
