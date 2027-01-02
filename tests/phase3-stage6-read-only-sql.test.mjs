import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 3 Stage 6 — Static Safety Validation for Read-Only Privilege SQL
 *
 * Ensures docs/automation/PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql
 * is strictly SELECT / WITH ... SELECT metadata-only, with zero DML/DDL,
 * zero GRANT/REVOKE, zero sequence value reads, and zero function execution.
 *
 * Runs 100% offline (ZERO Supabase or network connections).
 */

const REPO_ROOT = process.cwd();
const SQL_PATH = path.join(
  REPO_ROOT,
  'docs',
  'automation',
  'PHASE_3_STAGE_6_READ_ONLY_PRIVILEGE_VERIFICATION.sql',
);

function stripCommentsAndStrings(sql) {
  const noComments = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const singleQuoteCount = (noComments.match(/'/g) || []).length;
  const noStrings = noComments.replace(/'([^']|'')*'/g, "'STR'");
  return { noComments, noStrings, singleQuoteCount };
}

test('Stage 6 SQL file exists and defines all six sections (S6-1 through S6-6)', () => {
  const raw = fs.readFileSync(SQL_PATH, 'utf8');
  for (const id of ['S6-1', 'S6-2', 'S6-3', 'S6-4', 'S6-5', 'S6-6']) {
    assert.match(raw, new RegExp(`--\\s+${id}\\b`), `Missing section header ${id}`);
  }
});

test('Stage 6 SQL contains exactly 6 statements, all strictly SELECT or WITH ... SELECT', () => {
  const raw = fs.readFileSync(SQL_PATH, 'utf8');
  const { noStrings, singleQuoteCount } = stripCommentsAndStrings(raw);

  assert.equal(singleQuoteCount % 2, 0, 'Unbalanced single quotes detected');

  let depth = 0;
  let minDepth = 0;
  for (const ch of noStrings) {
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < minDepth) minDepth = depth;
    }
  }
  assert.equal(minDepth, 0, 'Unexpected closing parenthesis');
  assert.equal(depth, 0, 'Unbalanced parentheses');

  const statements = noStrings
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  assert.equal(statements.length, 6, `Expected 6 SQL statements, found ${statements.length}`);
  for (const [idx, stmt] of statements.entries()) {
    assert.match(
      stmt,
      /^(WITH|SELECT)\b/i,
      `Statement ${idx + 1} does not start with WITH or SELECT`,
    );
  }
});

test('Stage 6 SQL contains zero DML, DDL, GRANT/REVOKE, HTTP/Edge calls, or mutating helpers', () => {
  const raw = fs.readFileSync(SQL_PATH, 'utf8');
  const { noComments, noStrings } = stripCommentsAndStrings(raw);

  const forbidden =
    /\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|MERGE|COPY|VACUUM|ANALYZE|REINDEX|CLUSTER|CALL|DO|EXECUTE|SET|RESET|LOCK|COMMENT|SECURITY|PREPARE|DEALLOCATE|INTO|NEXTVAL|SETVAL|CURRVAL|LASTVAL|PG_SLEEP|PG_TERMINATE_BACKEND|PG_CANCEL_BACKEND)\b/i;

  assert.doesNotMatch(noStrings, forbidden, 'Forbidden keyword detected outside comments/strings');
  assert.doesNotMatch(noComments, /\b(http_post|http_get|pg_net|net\.http_|functions\/v1|supabase\.co)\b/i);
  assert.doesNotMatch(noComments, /\blast_value\b/i, 'Must not read sequence last_value');
  assert.doesNotMatch(noComments, /\bget_bee_points_leaderboard\s*\(/i, 'Must not invoke get_bee_points_leaderboard()');
  assert.doesNotMatch(noComments, /\bpg_sequences\b/i, 'Avoid pg_sequences view which exposes last_value');
});

test('Stage 6 SQL covers all 8 required catalog tables and selects metadata only (no business tables in FROM)', () => {
  const raw = fs.readFileSync(SQL_PATH, 'utf8');
  const { noComments } = stripCommentsAndStrings(raw);

  const requiredCatalog = [
    'products',
    'product_categories',
    'product_age_groups',
    'product_variations',
    'product_images',
    'product_included_items',
    'site_content',
    'bundle_pricing_rules',
  ];
  for (const tbl of requiredCatalog) {
    assert.match(raw, new RegExp(`'${tbl}'`), `Missing catalog table ${tbl} in S6-2`);
  }

  // Must not select rows from any business/customer table
  assert.doesNotMatch(
    noComments,
    /\bFROM\s+public\.(orders|order_items|customer_profiles|bee_points_customers|bee_points_transactions|customer_reviews|admin_allowlist|store_settings|coupons|products|product_images|notification_logs|telegram_notifications|daily_summary_runs|api_rate_limits|order_daily_counters)\b/i,
    'Stage 6 SQL must query system catalogs only, never business/customer tables',
  );
});

test('Stage 6 SQL explicitly checks Table, Default ACL, Function, and Sequence privileges separately', () => {
  const raw = fs.readFileSync(SQL_PATH, 'utf8');
  assert.match(raw, /\bpg_default_acl\b/i);
  assert.match(raw, /\bhas_table_privilege\s*\(/i);
  assert.match(raw, /\bhas_function_privilege\s*\(/i);
  assert.match(raw, /\bhas_sequence_privilege\s*\(/i);
});
