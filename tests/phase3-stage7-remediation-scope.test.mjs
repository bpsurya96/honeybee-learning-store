import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 3 Stage 7 — Offline Validation of Final Remediation Scope, Draft SQL,
 * and Rollback Plan.
 *
 * ZERO live Supabase connections, ZERO DML/DDL execution, 100% static checks.
 */

const REPO_ROOT = process.cwd();
const SCOPE_PATH = path.join(REPO_ROOT, 'docs/automation/PHASE_3_STAGE_7_FINAL_REMEDIATION_SCOPE.md');
const DRAFT_PATH = path.join(REPO_ROOT, 'docs/automation/PHASE_3_STAGE_7_REMEDIATION_SQL_DRAFT.sql');
const ROLLBACK_PATH = path.join(REPO_ROOT, 'docs/automation/PHASE_3_STAGE_7_ROLLBACK_PLAN.md');

function stripComments(sql) {
  return sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

test('Stage 7 draft SQL is clearly marked NOT APPROVED FOR EXECUTION and avoids blanket changes', () => {
  const raw = fs.readFileSync(DRAFT_PATH, 'utf8');
  const clean = stripComments(raw);

  assert.match(raw, /NOT APPROVED FOR EXECUTION/i);
  assert.doesNotMatch(clean, /ALL\s+TABLES\s+IN\s+SCHEMA/i);
  assert.doesNotMatch(clean, /ALL\s+SEQUENCES\s+IN\s+SCHEMA/i);
  assert.doesNotMatch(clean, /ALL\s+FUNCTIONS\s+IN\s+SCHEMA/i);
  assert.doesNotMatch(clean, /\b(INSERT|UPDATE|DELETE|TRUNCATE|CREATE|DROP)\s+(INTO|FROM|TABLE|FUNCTION)\b/i);
  assert.doesNotMatch(clean, /\bstorage\./i, 'Draft SQL must NOT modify storage schema');
  assert.doesNotMatch(clean, /^\s*GRANT\b/im, 'Draft SQL must not introduce active GRANT statements');
  assert.doesNotMatch(clean, /supabase\.co|functions\/v1|pg_net|http_post/i);
});

test('Stage 7 draft SQL preserves public exceptions and handles order_daily_counters cleanly', () => {
  const clean = stripComments(fs.readFileSync(DRAFT_PATH, 'utf8'));

  // store_settings keeps SELECT only
  assert.doesNotMatch(clean, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.store_settings\b/i);
  assert.match(clean, /REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE,\s*REFERENCES,\s*TRIGGER,\s*MAINTAIN\s+ON\s+TABLE\s+public\.store_settings\b/i);

  // customer_reviews keeps INSERT only
  assert.doesNotMatch(clean, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.customer_reviews\b/i);
  assert.match(clean, /REVOKE\s+SELECT,\s*UPDATE,\s*DELETE,\s*TRUNCATE,\s*REFERENCES,\s*TRIGGER,\s*MAINTAIN\s+ON\s+TABLE\s+public\.customer_reviews\b/i);

  // All 8 catalog tables keep SELECT only
  for (const tbl of [
    'products',
    'product_categories',
    'product_age_groups',
    'product_variations',
    'product_images',
    'product_included_items',
    'site_content',
    'bundle_pricing_rules',
  ]) {
    assert.doesNotMatch(clean, new RegExp(`REVOKE\\s+ALL\\s+ON\\s+TABLE\\s+public\\.${tbl}\\b`, 'i'));
    assert.match(
      clean,
      new RegExp(`REVOKE\\s+INSERT,\\s*UPDATE,\\s*DELETE,\\s*TRUNCATE,\\s*REFERENCES,\\s*TRIGGER,\\s*MAINTAIN\\s+ON\\s+TABLE\\s+public\\.${tbl}\\b`, 'i'),
    );
  }

  // order_daily_counters revokes PUBLIC, anon, authenticated (0-policy internal counter)
  assert.match(clean, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.order_daily_counters\s+FROM\s+PUBLIC,\s*anon,\s*authenticated;/i);
});

test('Stage 7 draft SQL separates existing objects, postgres defaults, supabase_admin defaults, and defers leaderboard', () => {
  const raw = fs.readFileSync(DRAFT_PATH, 'utf8');
  const clean = stripComments(raw);

  // Existing objects & future defaults handled separately
  assert.match(clean, /ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+postgres\s+IN\s+SCHEMA\s+public\s+REVOKE\s+ALL\s+ON\s+TABLES\s+FROM\s+PUBLIC,\s*anon;/i);
  assert.match(clean, /ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+postgres\s+IN\s+SCHEMA\s+public\s+REVOKE\s+ALL\s+ON\s+SEQUENCES\s+FROM\s+PUBLIC,\s*anon;/i);
  assert.match(clean, /ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+postgres\s+IN\s+SCHEMA\s+public\s+REVOKE\s+EXECUTE\s+ON\s+FUNCTIONS\s+FROM\s+PUBLIC,\s*anon;/i);

  // supabase_admin default ACLs considered separately (commented out so postgres tx won't fail)
  assert.match(raw, /FOR\s+ROLE\s+supabase_admin\s+IN\s+SCHEMA\s+public/i);
  assert.doesNotMatch(clean, /FOR\s+ROLE\s+supabase_admin/i, 'supabase_admin default ACL changes must stay separate/commented');

  // get_bee_points_leaderboard and public storefront RPCs must NOT be revoked in active statements
  assert.doesNotMatch(clean, /REVOKE\s+.*get_bee_points_leaderboard/i);
  for (const rpc of [
    'create_store_order',
    'validate_coupon',
    'submit_website_enquiry',
    'compute_bundle_discount',
    'update_analytics_heartbeat',
    'upsert_abandoned_cart',
    'get_approved_reviews',
    'get_recommended_products',
    'record_analytics_event',
  ]) {
    assert.doesNotMatch(clean, new RegExp(`REVOKE\\s+.*\\b${rpc}\\b`, 'i'), `Must not revoke ${rpc}`);
  }
});

test('Stage 7 scope report and rollback plan document required workstreams, snapshots, and deferred decisions', () => {
  const scope = fs.readFileSync(SCOPE_PATH, 'utf8');
  const rollback = fs.readFileSync(ROLLBACK_PATH, 'utf8');

  for (const term of [
    'postgres',
    'supabase_admin',
    'order_daily_counters',
    'get_bee_points_leaderboard',
    'storage',
    'MAINTAIN',
    'record_analytics_event',
    '25',
    '8 / 8',
    '24',
  ]) {
    assert.match(scope, new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), `Scope missing: ${term}`);
  }

  assert.match(rollback, /pre-change/i);
  assert.match(rollback, /0A/);
  assert.match(rollback, /0B/);
  assert.match(rollback, /reverse order/i);
  assert.match(rollback, /supabase_admin/i);
});
