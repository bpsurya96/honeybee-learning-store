import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Bill of Supply invoice renders logo, Bill To/From, Packing/Shipping, Indian words, signature & disclaimer", () => {
  const js = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  assert.match(js, /BILL OF<br\/>SUPPLY/);
  assert.match(js, /images\/logo\/logo\.png/);
  assert.match(js, /8\/565A, VS nest,/);
  assert.match(js, /Founder &amp; Learning Director/);
  assert.match(js, /Goods once sold will not be taken back or exchanged/);
  assert.match(js, /function numberToIndianWords/);
  assert.match(js, /Packing/);
  assert.match(js, /Shipping/);
  assert.match(js, /Payment Method :/);
});

test("Indian number-to-words converts 4272 to Four Thousand Two Hundred and Seventy-two Rupees Only", () => {
  const js = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const start = js.indexOf("function numToWordsUnder100");
  const end = js.indexOf("function fmtInvoiceDate");
  const fn = new Function(js.slice(start, end) + "\nreturn numberToIndianWords;")();
  assert.equal(fn(4272), "Four Thousand Two Hundred and Seventy-two Rupees Only");
  assert.equal(fn(0), "Zero Rupees Only");
  assert.equal(fn(100000), "One Lakh Rupees Only");
  assert.equal(fn(1250), "One Thousand Two Hundred and Fifty Rupees Only");
});

test("Saved customer address wired across SQL, Profile, Cart, and Admin CRM", () => {
  const sql = fs.readFileSync(path.join(ROOT, "supabase/migrations/20261229000015_bill_of_supply_address_and_manual_orders.sql"), "utf8");
  const profile = fs.readFileSync(path.join(ROOT, "src/pages/profile.astro"), "utf8");
  const cart = fs.readFileSync(path.join(ROOT, "js/cart.js"), "utf8");
  const crm = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");

  assert.match(sql, /ADD COLUMN IF NOT EXISTS full_name TEXT,[\s\S]*ADD COLUMN IF NOT EXISTS address TEXT/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.update_my_profile_address/i);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.admin_update_customer_profile\(UUID, TEXT, TEXT, TEXT\)/i);
  assert.match(sql, /p_address TEXT DEFAULT NULL/i);
  assert.match(profile, /update_my_profile_address/);
  assert.match(cart, /Billing &amp; Delivery Address/);
  assert.match(cart, /if \(!_dirtyFields\.address\) _formDraft\.address = srvAddr;/);
  assert.match(cart, /renderPage\(true\);/);
  assert.match(cart, /hbl_saved_address/);
  assert.match(cart, /billing_address:\s*address/);
  assert.match(crm, /address:\s*seed\.address \|\| ''/);
  assert.match(crm, /cepAddress/);
  assert.match(crm, /p_address:\s*newAddr \|\| null/);
});

test("Admin Create Manual/WhatsApp Order RPC, UI, and customer login-to-track email wired", () => {
  const sql = fs.readFileSync(path.join(ROOT, "supabase/migrations/20261229000015_bill_of_supply_address_and_manual_orders.sql"), "utf8");
  const ordersAstro = fs.readFileSync(path.join(ROOT, "src/pages/admin/orders.astro"), "utf8");
  const ordersJs = fs.readFileSync(path.join(ROOT, "js/admin/orders.js"), "utf8");
  const fn = fs.readFileSync(path.join(ROOT, "supabase/functions/order-notifications/index.ts"), "utf8");

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_create_manual_order/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_create_manual_order\(JSONB\) FROM PUBLIC, anon/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.auth_user_exists_by_email/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.auth_user_exists_by_email\(TEXT\) TO service_role/i);
  assert.match(ordersAstro, /id="ordCreateBtn"/);
  assert.match(ordersJs, /openCreateOrderDrawer/);
  assert.match(ordersJs, /rpc\('admin_create_manual_order'/);
  assert.match(fn, /auth_user_exists_by_email/);
  assert.match(fn, /Sign In with Google to Track Order/);
  assert.match(fn, /login\.html\?next=my-orders\.html/);
});
