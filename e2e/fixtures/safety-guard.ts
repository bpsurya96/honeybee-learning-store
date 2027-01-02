import { test as base, expect, type Page, type Route } from '@playwright/test';

/**
 * HoneyBee Learning Store — Mandatory Phase 1 Read-Only Database Safety Guard
 *
 * Single Supabase project: ahoxenaspjpnddpnctss
 * No staging database exists. This guard MUST run before any application JS
 * executes and CANNOT be disabled by tests.
 */

export const SUPABASE_PROJECT_REF = 'ahoxenaspjpnddpnctss';
export const SUPABASE_HOST = `${SUPABASE_PROJECT_REF}.supabase.co`;
export const SUPABASE_URL = `https://${SUPABASE_HOST}`;

/** Public catalog tables explicitly approved for GET/HEAD only. */
export const ALLOWED_PUBLIC_TABLES = new Set<string>([
  'products',
  'product_categories',
  'product_age_groups',
  'product_variations',
  'product_images',
  'product_included_items',
  'site_content',
  'bundle_pricing_rules',
  'store_settings', // RLS enforces is_public = true for anon callers
]);

/**
 * Read-only RPCs explicitly reviewed against their latest SQL migrations:
 * • get_approved_reviews — 20261221000003_modular_admin_schema.sql (LANGUAGE sql STABLE, SELECT only)
 * • get_recommended_products — 20261229000014_product_recommendations_rpc.sql (LANGUAGE sql STABLE, SELECT only)
 * • is_hbl_admin — 20270101000003_fix_bug005_email_verified.sql (LANGUAGE sql STABLE, SELECT only)
 */
export const ALLOWED_READ_ONLY_RPCS = new Set<string>([
  'get_approved_reviews',
  'get_recommended_products',
  'is_hbl_admin',
]);

/** Explicitly denied write-capable RPCs (in addition to default-deny for all unknown RPCs). */
export const DENIED_WRITE_RPCS = new Set<string>([
  'create_store_order',
  'validate_coupon',
  'submit_website_enquiry',
  'submit_public_enquiry',
  'upsert_abandoned_cart',
  'record_analytics_event',
  'update_analytics_heartbeat',
  'place_order',
  'update_my_profile_mobile',
  'update_my_profile_address',
  'record_bee_points_transaction',
  'check_rate_limit',
  'cleanup_old_analytics',
  'lookup_bee_points',
]);

/** Analytics / telemetry RPCs expected to fire automatically on storefront pages. */
const EXPECTED_TELEMETRY_RPCS = new Set<string>([
  'record_analytics_event',
  'update_analytics_heartbeat',
]);

/** Public read-only Storage prefixes approved for GET/HEAD only. */
const ALLOWED_STORAGE_PREFIXES = [
  '/storage/v1/object/public/product-images/',
  '/storage/v1/render/image/public/product-images/',
];

/** Hosts allowed for GET/HEAD static assets (no external side effects). */
const ALLOWED_STATIC_HOSTS = new Set<string>([
  'localhost',
  '127.0.0.1',
  'cdn.jsdelivr.net', // @supabase/supabase-js@2
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'i.ytimg.com', // Read-only YouTube review thumbnails on /reviews.html
]);

/** Blocked third-party analytics / pixel / notification hosts. */
const BLOCKED_TRACKER_HOST_SUFFIXES = [
  'googletagmanager.com',
  'google-analytics.com',
  'analytics.google.com',
  'doubleclick.net',
  'connect.facebook.net',
  'facebook.com',
  'fbcdn.net',
  'youtube-nocookie.com', // Stubbed in Phase 1 so iframe scripts do not load google.com trackers
];

export type SafetyDecisionAction = 'allow' | 'block_telemetry' | 'block_violation';

export interface SafetyDecision {
  action: SafetyDecisionAction;
  category:
    | 'local'
    | 'static_asset'
    | 'supabase_read_table'
    | 'supabase_read_rpc'
    | 'supabase_read_storage'
    | 'supabase_auth_read'
    | 'blocked_telemetry'
    | 'blocked_write_rpc'
    | 'blocked_unknown_rpc'
    | 'blocked_supabase_write'
    | 'blocked_private_or_write_storage'
    | 'blocked_edge_function'
    | 'blocked_supabase_other'
    | 'blocked_third_party';
  reason: string;
}

export interface BlockedRequestRecord {
  timestamp: string;
  method: string;
  url: string;
  action: SafetyDecisionAction;
  category: SafetyDecision['category'];
  reason: string;
}

export interface SafetyGuardDiagnostics {
  allowedCount: number;
  allowedSupabaseReads: Array<{ method: string; url: string; category: string }>;
  blocked: BlockedRequestRecord[];
  unexpectedWrites: BlockedRequestRecord[];
  getSummary: () => string;
}

function isReadMethod(method: string): boolean {
  const m = method.toUpperCase();
  return m === 'GET' || m === 'HEAD' || m === 'OPTIONS';
}

function isTrackerHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return BLOCKED_TRACKER_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

/**
 * Pure, deterministic safety decision engine.
 * Exported so safety-guard self-tests can assert every rule directly.
 */
export function evaluateSafetyDecision(rawUrl: string, rawMethod: string): SafetyDecision {
  const method = (rawMethod || 'GET').toUpperCase();

  // Inline data/blob URLs stay inside the browser.
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('about:')) {
    return { action: 'allow', category: 'local', reason: 'In-memory browser URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      action: 'block_violation',
      category: 'blocked_third_party',
      reason: `Unparseable URL blocked: ${rawUrl}`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // 1. Local preview server
  if (host === 'localhost' || host === '127.0.0.1') {
    return { action: 'allow', category: 'local', reason: 'Local preview server' };
  }

  // 2. Known third-party analytics / pixels
  if (isTrackerHost(host)) {
    return {
      action: 'block_telemetry',
      category: 'blocked_telemetry',
      reason: `Blocked external tracker/pixel host: ${host}`,
    };
  }

  // 3. Supabase project traffic (strict allowlist + default deny)
  if (host === SUPABASE_HOST || host.endsWith('.supabase.co')) {
    if (host !== SUPABASE_HOST) {
      return {
        action: 'block_violation',
        category: 'blocked_supabase_other',
        reason: `Unexpected Supabase host blocked: ${host}`,
      };
    }

    // 3a. Edge Functions — always blocked in Phase 1
    if (pathname.startsWith('/functions/v1/')) {
      const fnName = pathname.replace('/functions/v1/', '').split('/')[0];
      return {
        action: 'block_violation',
        category: 'blocked_edge_function',
        reason: `Edge Function blocked: ${fnName || pathname}`,
      };
    }

    // 3b. RPC endpoints (Supabase RPCs commonly use POST even when read-only)
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const rpcName = pathname.replace('/rest/v1/rpc/', '').split('/')[0].toLowerCase();

      if (EXPECTED_TELEMETRY_RPCS.has(rpcName)) {
        return {
          action: 'block_telemetry',
          category: 'blocked_telemetry',
          reason: `Blocked analytics RPC write: ${rpcName}`,
        };
      }

      if (rpcName.startsWith('admin_') || DENIED_WRITE_RPCS.has(rpcName)) {
        return {
          action: 'block_violation',
          category: 'blocked_write_rpc',
          reason: `Blocked write-capable RPC: ${rpcName}`,
        };
      }

      if (ALLOWED_READ_ONLY_RPCS.has(rpcName) && (method === 'POST' || isReadMethod(method))) {
        return {
          action: 'allow',
          category: 'supabase_read_rpc',
          reason: `Allowlisted SQL-reviewed read-only RPC: ${rpcName}`,
        };
      }

      return {
        action: 'block_violation',
        category: 'blocked_unknown_rpc',
        reason: `Blocked unreviewed/unknown RPC: ${rpcName} (${method})`,
      };
    }

    // 3c. PostgREST table endpoints
    if (pathname.startsWith('/rest/v1/')) {
      const table = pathname.replace('/rest/v1/', '').split('/')[0].toLowerCase();
      if (!isReadMethod(method)) {
        return {
          action: 'block_violation',
          category: 'blocked_supabase_write',
          reason: `Blocked Supabase ${method} mutation on table: ${table}`,
        };
      }
      if (ALLOWED_PUBLIC_TABLES.has(table)) {
        return {
          action: 'allow',
          category: 'supabase_read_table',
          reason: `Allowlisted public catalog GET on ${table}`,
        };
      }
      return {
        action: 'block_violation',
        category: 'blocked_supabase_other',
        reason: `Blocked GET to non-allowlisted Supabase table: ${table}`,
      };
    }

    // 3d. Storage endpoints
    if (pathname.startsWith('/storage/v1/')) {
      const isPublicProductImage = ALLOWED_STORAGE_PREFIXES.some((prefix) =>
        pathname.startsWith(prefix),
      );
      if (isReadMethod(method) && isPublicProductImage) {
        return {
          action: 'allow',
          category: 'supabase_read_storage',
          reason: 'Allowlisted public product-images GET',
        };
      }
      return {
        action: 'block_violation',
        category: 'blocked_private_or_write_storage',
        reason: `Blocked Storage ${method} request: ${pathname}`,
      };
    }

    // 3e. Auth endpoints — block all mutations in Phase 1 (no login/signup/reset)
    if (pathname.startsWith('/auth/v1/')) {
      if (isReadMethod(method) && pathname === '/auth/v1/user') {
        return {
          action: 'allow',
          category: 'supabase_auth_read',
          reason: 'Read-only auth user check',
        };
      }
      return {
        action: 'block_violation',
        category: 'blocked_supabase_write',
        reason: `Blocked Supabase Auth ${method} request: ${pathname}`,
      };
    }

    return {
      action: 'block_violation',
      category: 'blocked_supabase_other',
      reason: `Blocked unexpected Supabase endpoint: ${method} ${pathname}`,
    };
  }

  // 4. Approved static CDNs (GET/HEAD only)
  if (ALLOWED_STATIC_HOSTS.has(host) && isReadMethod(method)) {
    return { action: 'allow', category: 'static_asset', reason: `Allowed static asset host: ${host}` };
  }

  // 5. Default deny for any unexpected external request
  return {
    action: 'block_violation',
    category: 'blocked_third_party',
    reason: `Blocked unexpected external ${method} request to ${host}${pathname}`,
  };
}

/**
 * Installs the immutable safety guard on a Playwright Page BEFORE navigation.
 * Cannot be disabled; every blocked request is recorded in diagnostics.
 */
export async function installSafetyGuard(page: Page): Promise<SafetyGuardDiagnostics> {
  const allowedSupabaseReads: SafetyGuardDiagnostics['allowedSupabaseReads'] = [];
  const blocked: BlockedRequestRecord[] = [];
  const unexpectedWrites: BlockedRequestRecord[] = [];
  let allowedCount = 0;

  // Defense-in-depth: opt out of first-party tracking before app scripts run.
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('hbl_tracking_optout', '1');
    } catch {
      // Ignore storage restrictions on about:blank
    }
  });

  await page.route('**/*', async (route: Route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method().toUpperCase();
    const decision = evaluateSafetyDecision(url, method);

    if (decision.action === 'allow') {
      allowedCount += 1;
      if (
        decision.category === 'supabase_read_table' ||
        decision.category === 'supabase_read_rpc' ||
        decision.category === 'supabase_read_storage'
      ) {
        allowedSupabaseReads.push({ method, url, category: decision.category });
      }
      await route.continue();
      return;
    }

    const record: BlockedRequestRecord = {
      timestamp: new Date().toISOString(),
      method,
      url,
      action: decision.action,
      category: decision.category,
      reason: decision.reason,
    };
    blocked.push(record);

    if (decision.action === 'block_telemetry') {
      // Fulfill telemetry RPCs/embed iframes cleanly so page UX isn't polluted by abort errors,
      // while still recording every blocked attempt in diagnostics.
      if (url.includes('/rest/v1/rpc/')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, blocked_by_safety_guard: true }),
        });
      } else if (url.includes('youtube-nocookie.com/embed/')) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><title>YouTube Embed Stub (Safety Guard)</title><body style="margin:0;font-family:sans-serif;display:grid;place-items:center;height:100vh;color:#666">Video embed stubbed in Phase 1</body>',
        });
      } else {
        await route.abort('blockedbyclient');
      }
      return;
    }

    unexpectedWrites.push(record);
    await route.abort('blockedbyclient');
  });

  return {
    get allowedCount() {
      return allowedCount;
    },
    allowedSupabaseReads,
    blocked,
    unexpectedWrites,
    getSummary() {
      return [
        `allowed=${allowedCount}`,
        `supabase_reads=${allowedSupabaseReads.length}`,
        `blocked_telemetry=${blocked.filter((b) => b.action === 'block_telemetry').length}`,
        `unexpected_writes=${unexpectedWrites.length}`,
      ].join(' | ');
    },
  };
}

/**
 * Playwright fixture that automatically installs the safety guard BEFORE every
 * test and fails the test immediately if any unexpected write/mutation was attempted.
 *
 * Tests cannot disable this guard. Self-validation tests that intentionally
 * trigger blocked requests should import `safetySelfTest` instead (still guarded —
 * blocked requests are still aborted and NEVER reach Supabase).
 */
export const test = base.extend<{ safetyGuard: SafetyGuardDiagnostics }>({
  safetyGuard: [
    async ({ page }, use, testInfo) => {
      const guard = await installSafetyGuard(page);
      await use(guard);

      await testInfo.attach('safety-guard-summary', {
        body: JSON.stringify(
          {
            summary: guard.getSummary(),
            blockedCount: guard.blocked.length,
            unexpectedWriteCount: guard.unexpectedWrites.length,
            blockedSample: guard.blocked.slice(0, 25),
            unexpectedWrites: guard.unexpectedWrites,
          },
          null,
          2,
        ),
        contentType: 'application/json',
      });

      if (guard.unexpectedWrites.length > 0) {
        const detail = guard.unexpectedWrites
          .map((w) => `  • [${w.category}] ${w.method} ${w.url} (${w.reason})`)
          .join('\n');
        throw new Error(
          `SAFETY GUARD VIOLATION — ${guard.unexpectedWrites.length} disallowed request(s) blocked:\n${detail}`,
        );
      }
    },
    { auto: true },
  ],
});

/**
 * Special fixture solely for safety-guard self-tests where blocked requests are
 * intentionally fired and asserted to be aborted (still NEVER reaches Supabase).
 */
export const safetySelfTest = base.extend<{ safetyGuard: SafetyGuardDiagnostics }>({
  safetyGuard: [
    async ({ page }, use) => {
      const guard = await installSafetyGuard(page);
      await use(guard);
    },
    { auto: true },
  ],
});

export { expect };
