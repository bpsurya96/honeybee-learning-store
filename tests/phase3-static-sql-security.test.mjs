import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 3 Stage 5 — Strictly Local Static SQL Security Verification
 *
 * Inspects repository SQL migrations and the Stage 5 remediation proposal
 * completely offline (ZERO Supabase or network connections).
 */

const REPO_ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const PROPOSAL_PATH = path.join(
  REPO_ROOT,
  'docs',
  'automation',
  'PHASE_3_ANON_PRIVILEGE_REMEDIATION_PROPOSAL.sql',
);

function stripComments(sql) {
  return sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

function readAllMigrations() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  return files.map((file) => ({
    file,
    raw: fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'),
    clean: stripComments(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')),
  }));
}

test('migrations contain zero explicit DML/DDL table GRANTs to anon or PUBLIC', () => {
  const migrations = readAllMigrations();
  const violations = [];
  const rx = /\bGRANT\s+([^;]+?)\s+ON\s+(?:TABLE\s+)?public\.([a-z0-9_]+)\s+TO\s+([^;]+);/gi;

  for (const m of migrations) {
    let match;
    while ((match = rx.exec(m.clean)) !== null) {
      const privs = match[1].toUpperCase();
      const table = match[2].toLowerCase();
      const grantees = match[3].toLowerCase();
      if (/\b(anon|public)\b/.test(grantees)) {
        const hasWriteOrDdl = /\b(ALL|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER)\b/.test(privs);
        if (hasWriteOrDdl) {
          violations.push(`${m.file}: ${table} -> ${privs} TO ${grantees}`);
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('migrations contain no ALTER DEFAULT PRIVILEGES statements (explains inherited platform defaults)', () => {
  const migrations = readAllMigrations();
  const matches = migrations.filter((m) => /\bALTER\s+DEFAULT\s+PRIVILEGES\b/i.test(m.clean));
  assert.deepEqual(matches.map((m) => m.file), []);
});

test('intentional public access policies remain represented in migrations', () => {
  const combined = readAllMigrations().map((m) => m.clean).join('\n');
  assert.match(combined, /CREATE\s+POLICY\s+"Public read public store_settings"/i);
  assert.match(combined, /CREATE\s+POLICY\s+"Public insert pending review"/i);
  assert.match(combined, /CREATE\s+POLICY\s+"Public read active products"/i);
  assert.match(combined, /CREATE\s+POLICY\s+"Public read active bundle_pricing_rules"/i);
});

test('latest definitions of critical admin RPCs keep SECURITY DEFINER, pinned search_path, and admin/owner guard', () => {
  const latestFiles = [
    { fn: 'admin_manage_allowlist', file: '20270101000009_fix_bug058_db_hygiene.sql', guard: /is_hbl_owner\s*\(/i },
    { fn: 'admin_update_order', file: '20270101000008_fix_bug026_manual_order_stock.sql', guard: /is_hbl_admin\s*\(/i },
    { fn: 'admin_update_production', file: '20261225000007_phase3_orders_and_production.sql', guard: /is_hbl_admin\s*\(/i },
    { fn: 'admin_adjust_product_stock', file: '20261225000006_phase2_inventory_archive_and_stock.sql', guard: /is_hbl_admin\s*\(/i },
    { fn: 'admin_record_material_movement', file: '20261229000012_p3_p4_hardening_and_drift.sql', guard: /is_hbl_admin\s*\(/i },
    { fn: 'record_bee_points_transaction', file: '20261229000009_fix_p2_points_coupons_combos.sql', guard: /is_hbl_admin\s*\(/i },
  ];

  for (const spec of latestFiles) {
    const content = stripComments(fs.readFileSync(path.join(MIGRATIONS_DIR, spec.file), 'utf8'));
    assert.match(content, new RegExp(`FUNCTION\\s+public\\.${spec.fn}\\s*\\(`, 'i'), spec.fn);
    assert.match(content, /SECURITY\s+DEFINER/i, `${spec.fn} missing SECURITY DEFINER`);
    assert.match(content, /SET\s+search_path\s+(?:=|TO)\s+'?public'?/i, `${spec.fn} missing pinned search_path`);
    assert.match(content, spec.guard, `${spec.fn} missing authorization guard`);
  }
});

test('no admin_* RPC grants EXECUTE to anon and lookup_bee_points stays revoked in final migration order', () => {
  const migrations = readAllMigrations();
  const adminViolations = [];
  let lookupBeePointsGrantedToAnon = false;
  const grantRx = /\bGRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.([a-z0-9_]+)\s*\([^)]*\)\s+TO\s+([^;]+);/gi;
  const revokeRx = /\bREVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.lookup_bee_points\s*\([^)]*\)\s+FROM\s+([^;]+);/gi;

  for (const m of migrations) {
    let match;
    while ((match = grantRx.exec(m.clean)) !== null) {
      const fn = match[1].toLowerCase();
      const grantees = match[2].toLowerCase();
      if (fn.startsWith('admin_') && /\b(anon|public)\b/.test(grantees)) {
        adminViolations.push(`${m.file}: ${fn} TO ${grantees}`);
      }
      if (fn === 'lookup_bee_points' && /\b(anon|public)\b/.test(grantees)) {
        lookupBeePointsGrantedToAnon = true;
      }
    }
    while ((match = revokeRx.exec(m.clean)) !== null) {
      const fromRoles = match[1].toLowerCase();
      if (/\banon\b/.test(fromRoles) && /\bpublic\b/.test(fromRoles)) {
        lookupBeePointsGrantedToAnon = false;
      }
    }
  }
  assert.deepEqual(adminViolations, []);
  assert.equal(
    lookupBeePointsGrantedToAnon,
    false,
    'lookup_bee_points must remain revoked from PUBLIC and anon after all migrations',
  );
});

test('remediation proposal preserves public exceptions, avoids blanket statements, and includes rollback comments', () => {
  const raw = fs.readFileSync(PROPOSAL_PATH, 'utf8');
  const clean = stripComments(raw);

  assert.match(raw, /NOT APPROVED FOR EXECUTION/i);
  assert.match(raw, /ROLLBACK PROPOSAL/i);
  assert.match(raw, /INVESTIGATION_REQUIRED/i);

  // Must not contain blanket ALL TABLES IN SCHEMA revocations/grants
  assert.doesNotMatch(clean, /ALL\s+TABLES\s+IN\s+SCHEMA/i);

  // Must preserve required anon SELECT on store_settings and anon INSERT on customer_reviews
  assert.doesNotMatch(clean, /REVOKE\s+ALL\s+ON\s+(?:TABLE\s+)?public\.store_settings\b/i);
  assert.match(clean, /REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE,\s*REFERENCES,\s*TRIGGER\s+ON\s+TABLE\s+public\.store_settings\b/i);
  assert.doesNotMatch(clean, /REVOKE\s+ALL\s+ON\s+(?:TABLE\s+)?public\.customer_reviews\b/i);
  assert.match(clean, /REVOKE\s+SELECT,\s*UPDATE,\s*DELETE,\s*TRUNCATE,\s*REFERENCES,\s*TRIGGER\s+ON\s+TABLE\s+public\.customer_reviews\b/i);

  // Must not introduce new active GRANT statements
  assert.doesNotMatch(clean, /^\s*GRANT\b/im);
});

test(
  'live pg_default_acl, bundle_pricing_rules, catalog table grants, and sequence privileges check',
  { skip: 'Requires separate owner authorization for live read-only Supabase SQL Editor inspection' },
  () => {},
);
