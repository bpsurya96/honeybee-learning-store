import {
  safetySelfTest,
  expect,
  evaluateSafetyDecision,
  SUPABASE_URL,
} from '../fixtures/safety-guard';

/**
 * Step 4 — Mandatory Self-Validation of the Database Safety Guard.
 * Proves every allow/block rule both at the decision-engine level AND
 * inside a real browser before any other E2E suite runs.
 */
safetySelfTest.describe('Safety Guard Self-Validation', () => {
  safetySelfTest('permits public catalog GET, public product-image GET, and SQL-reviewed read-only RPCs', () => {
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/products?select=*&limit=1`, 'GET'),
    ).toMatchObject({ action: 'allow', category: 'supabase_read_table' });

    expect(
      evaluateSafetyDecision(
        `${SUPABASE_URL}/storage/v1/object/public/product-images/sample.webp`,
        'GET',
      ),
    ).toMatchObject({ action: 'allow', category: 'supabase_read_storage' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/get_approved_reviews`, 'POST'),
    ).toMatchObject({ action: 'allow', category: 'supabase_read_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/get_recommended_products`, 'POST'),
    ).toMatchObject({ action: 'allow', category: 'supabase_read_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/is_hbl_admin`, 'POST'),
    ).toMatchObject({ action: 'allow', category: 'supabase_read_rpc' });
  });

  safetySelfTest('blocks write RPCs, unknown RPCs, table mutations, Storage writes, Edge Functions, and trackers', () => {
    // Write-capable RPCs
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/create_store_order`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_write_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/validate_coupon`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_write_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/submit_website_enquiry`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_write_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/upsert_abandoned_cart`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_write_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/admin_update_order`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_write_rpc' });

    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/admin_adjust_product_stock`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_write_rpc' });

    // Unknown RPC default-deny
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/some_future_unknown_rpc`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_unknown_rpc' });

    // Table writes & private table reads
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/products`, 'POST'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_supabase_write' });
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/orders?id=eq.123`, 'PATCH'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_supabase_write' });
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/customer_reviews?id=eq.123`, 'DELETE'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_supabase_write' });
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/orders?select=*`, 'GET'),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_supabase_other' });

    // Storage uploads / deletes / private buckets
    expect(
      evaluateSafetyDecision(
        `${SUPABASE_URL}/storage/v1/object/product-images/test.webp`,
        'POST',
      ),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_private_or_write_storage' });
    expect(
      evaluateSafetyDecision(
        `${SUPABASE_URL}/storage/v1/object/product-images/test.webp`,
        'DELETE',
      ),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_private_or_write_storage' });
    expect(
      evaluateSafetyDecision(
        `${SUPABASE_URL}/storage/v1/object/child-photos/abc/photo.jpg`,
        'GET',
      ),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_private_or_write_storage' });
    expect(
      evaluateSafetyDecision(
        `${SUPABASE_URL}/storage/v1/object/expense-receipts/r1.pdf`,
        'GET',
      ),
    ).toMatchObject({ action: 'block_violation', category: 'blocked_private_or_write_storage' });

    // Edge Functions
    for (const fn of ['order-notifications', 'telegram-notify', 'daily-summary', 'review-notify']) {
      expect(
        evaluateSafetyDecision(`${SUPABASE_URL}/functions/v1/${fn}`, 'POST'),
      ).toMatchObject({ action: 'block_violation', category: 'blocked_edge_function' });
    }

    // Analytics / Pixels
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/record_analytics_event`, 'POST'),
    ).toMatchObject({ action: 'block_telemetry', category: 'blocked_telemetry' });
    expect(
      evaluateSafetyDecision(`${SUPABASE_URL}/rest/v1/rpc/update_analytics_heartbeat`, 'POST'),
    ).toMatchObject({ action: 'block_telemetry', category: 'blocked_telemetry' });
    expect(
      evaluateSafetyDecision('https://www.googletagmanager.com/gtag/js?id=G-R4YMNFP0WP', 'GET'),
    ).toMatchObject({ action: 'block_telemetry', category: 'blocked_telemetry' });
    expect(
      evaluateSafetyDecision('https://connect.facebook.net/en_US/fbevents.js', 'GET'),
    ).toMatchObject({ action: 'block_telemetry', category: 'blocked_telemetry' });
  });

  safetySelfTest('enforces hbl_tracking_optout and blocks live browser fetches before leaving Chromium', async ({
    page,
    safetyGuard,
  }) => {
    await page.goto('/about.html');

    const optOut = await page.evaluate(() => window.localStorage.getItem('hbl_tracking_optout'));
    expect(optOut).toBe('1');

    // Fire synthetic forbidden requests inside browser context; all must be aborted client-side.
    const results = await page.evaluate(async (baseUrl) => {
      const checks = [
        { name: 'create_store_order', url: `${baseUrl}/rest/v1/rpc/create_store_order`, method: 'POST' },
        { name: 'validate_coupon', url: `${baseUrl}/rest/v1/rpc/validate_coupon`, method: 'POST' },
        { name: 'admin_update_order', url: `${baseUrl}/rest/v1/rpc/admin_update_order`, method: 'POST' },
        { name: 'storage_upload', url: `${baseUrl}/storage/v1/object/product-images/e2e.webp`, method: 'POST' },
        { name: 'storage_delete', url: `${baseUrl}/storage/v1/object/product-images/e2e.webp`, method: 'DELETE' },
        { name: 'edge_fn', url: `${baseUrl}/functions/v1/order-notifications`, method: 'POST' },
        { name: 'ga4', url: 'https://www.googletagmanager.com/gtag/js?id=G-R4YMNFP0WP', method: 'GET' },
        { name: 'meta_pixel', url: 'https://connect.facebook.net/en_US/fbevents.js', method: 'GET' },
      ];
      const out: Array<{ name: string; blocked: boolean }> = [];
      for (const c of checks) {
        try {
          await fetch(c.url, { method: c.method });
          out.push({ name: c.name, blocked: false });
        } catch {
          out.push({ name: c.name, blocked: true });
        }
      }
      return out;
    }, SUPABASE_URL);

    for (const r of results) {
      expect(r.blocked, `Expected browser fetch to be blocked: ${r.name}`).toBe(true);
    }

    // Also verify a live public catalog GET is permitted through the guard.
    const getStatus = await page.evaluate(async (baseUrl) => {
      const key = (window as unknown as { HBL_CONFIG?: { SUPABASE_ANON_KEY?: string } }).HBL_CONFIG?.SUPABASE_ANON_KEY || '';
      const res = await fetch(`${baseUrl}/rest/v1/product_categories?select=slug&limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      return res.status;
    }, SUPABASE_URL);
    expect(getStatus).toBe(200);

    expect(safetyGuard.unexpectedWrites.map((w) => w.category)).toEqual(
      expect.arrayContaining([
        'blocked_write_rpc',
        'blocked_private_or_write_storage',
        'blocked_edge_function',
      ]),
    );
  });
});
