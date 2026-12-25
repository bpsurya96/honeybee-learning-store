import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Phase 4 migration creates RLS-protected enquiries, follow-ups, and segmentation rules", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261225000008_phase4_crm_and_enquiries.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customer_enquiries/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.enquiry_followups/i);
  assert.match(sql, /REVOKE ALL ON public\.customer_enquiries FROM PUBLIC, anon/i);
  assert.match(sql, /REVOKE ALL ON public\.enquiry_followups FROM PUBLIC, anon/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.submit_website_enquiry/i);
  assert.match(sql, /crm_segmentation_rules/i);
  for (const st of ["new", "contacted", "interested", "follow_up", "converted", "lost"]) {
    assert.ok(sql.includes(`'${st}'`), `Missing enquiry status: ${st}`);
  }
});

test("Public enquiry page submits via RPC and contains no WhatsApp flow", () => {
  const page = fs.readFileSync(path.join(ROOT, "src/pages/enquiry.astro"), "utf8");
  const footer = fs.readFileSync(path.join(ROOT, "src/components/SiteFooter.astro"), "utf8");
  assert.ok(page.includes("submit_website_enquiry"));
  assert.equal(/whatsapp|wa\.me/i.test(page), false);
  assert.ok(footer.includes("/enquiry.html"));
});

test("CRM admin computes CLV without cancelled/refunded orders and supports all 5 segments", () => {
  const crmJs = fs.readFileSync(path.join(ROOT, "js/admin/crm.js"), "utf8");
  assert.match(crmJs, /\['cancelled', 'refunded'\]\.indexOf/);
  for (const seg of ["New", "Repeat", "High-Value", "Potential", "Inactive"]) {
    assert.ok(crmJs.includes(`'${seg}'`), `Missing segment: ${seg}`);
  }
  assert.ok(crmJs.includes("crm_segmentation_rules"));
  assert.ok(crmJs.includes("enquiry_followups"));
});
