import { test, expect, SUPABASE_URL } from '../fixtures/safety-guard';

const ADMIN_ROUTES = [
  '/admin',
  '/admin/analytics',
  '/admin/inventory',
  '/admin/media',
  '/admin/orders',
  '/admin/production',
  '/admin/procurement',
  '/admin/crm',
  '/admin/marketing',
  '/admin/loyalty',
  '/admin/reviews',
  '/admin/finance',
  '/admin/content',
  '/admin/settings',
];

const PRIVATE_TABLES = [
  'orders',
  'order_items',
  'order_status_history',
  'customer_profiles',
  'customer_enquiries',
  'enquiry_followups',
  'bee_points_customers',
  'bee_points_transactions',
  'operating_expenses',
  'order_expenses',
  'raw_materials',
  'raw_material_movements',
  'admin_allowlist',
  'telegram_notifications',
  'abandoned_carts',
  'coupons',
  'coupon_usages',
  'analytics_events',
  'analytics_sessions',
  'api_rate_limits',
];

test.describe('Security & Unauthorized Access Boundaries (Read-Only)', () => {
  test('all 14 admin routes block unauthenticated visitors with login gate', async ({ page }) => {
    for (const route of ADMIN_ROUTES) {
      await page.goto(route, { waitUntil: 'networkidle' });
      await expect(page.locator('#hbaLoginGate'), `Expected login gate on ${route}`).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('#hbaApp'), `Admin app must remain hidden on ${route}`).toBeHidden();
    }
  });

  test('login return-path sanitizer rejects external URLs and javascript: schemes', async ({
    page,
  }) => {
    await page.goto('/login.html?next=https://evil.example/phish', { waitUntil: 'networkidle' });
    await expect(page.locator('#googleSignInBtn')).toBeVisible();

    const sanitized = await page.evaluate(() => {
      // Inspect actual HBLAuth return-path behavior via sessionStorage simulation
      const cases = [
        'https://evil.example/phish',
        '//evil.example/phish',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        '/\\evil.example',
        'cart.html',
      ];
      return cases.map((raw) => {
        window.sessionStorage.setItem('hbl_v2_auth_return', raw);
        const result = (
          window as unknown as { HBLAuth: { consumeReturnPath: () => string } }
        ).HBLAuth.consumeReturnPath();
        return { raw, result };
      });
    });

    expect(sanitized.find((c) => c.raw === 'https://evil.example/phish')?.result).toBe('index.html');
    expect(sanitized.find((c) => c.raw === '//evil.example/phish')?.result).toBe('index.html');
    expect(sanitized.find((c) => c.raw === 'javascript:alert(1)')?.result).toBe('index.html');
    expect(sanitized.find((c) => c.raw === 'data:text/html,<script>alert(1)</script>')?.result).toBe(
      'index.html',
    );
    expect(sanitized.find((c) => c.raw === '/\\evil.example')?.result).toBe('index.html');
    expect(sanitized.find((c) => c.raw === 'cart.html')?.result).toBe('cart.html');
  });

  test('is_hbl_admin denies unauthenticated anon caller (revoked 401/403 or false)', async ({
    page,
  }) => {
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    const result = await page.evaluate(async (baseUrl) => {
      const key =
        (window as unknown as { HBL_CONFIG?: { SUPABASE_ANON_KEY?: string } }).HBL_CONFIG
          ?.SUPABASE_ANON_KEY || '';
      const res = await fetch(`${baseUrl}/rest/v1/rpc/is_hbl_admin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
        body: '{}',
      });
      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      return { status: res.status, data };
    }, SUPABASE_URL);

    // 20270101000003_fix_bug005_email_verified.sql explicitly revokes EXECUTE from anon (401/403)
    if (result.status === 200) {
      expect(result.data).toBe(false);
    } else {
      expect([401, 403]).toContain(result.status);
    }
  });

  test('anon cannot SELECT customer PII / private tables or private Storage objects (Node read-only check)', async ({
    page,
  }) => {
    // Obtain public publishable key from browser config (never service-role key)
    await page.goto('/about.html', { waitUntil: 'networkidle' });
    const anonKey = await page.evaluate(
      () =>
        (window as unknown as { HBL_CONFIG?: { SUPABASE_ANON_KEY?: string } }).HBL_CONFIG
          ?.SUPABASE_ANON_KEY || '',
    );
    expect(anonKey).toBeTruthy();

    const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
    const leaks: string[] = [];

    // Pure GET checks only — zero writes
    for (const table of PRIVATE_TABLES) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&limit=1`, { headers });
      if (res.status === 200) {
        const rows = (await res.json()) as unknown[];
        if (Array.isArray(rows) && rows.length > 0) {
          leaks.push(`${table}: returned ${rows.length} row(s) to anon`);
        }
      }
    }
    expect(leaks, 'CRITICAL RLS LEAK — anon received rows from private table(s)').toEqual([]);

    // Private Storage buckets must reject anon GET
    for (const bucket of ['child-photos', 'expense-receipts']) {
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/${bucket}/nonexistent.jpg`, {
        headers,
      });
      expect(
        res.status,
        `Private bucket ${bucket} should reject anon access`,
      ).toBeGreaterThanOrEqual(400);
    }

    // Revoked legacy RPC lookup_bee_points must reject anon (read-only check)
    const bpRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/lookup_bee_points`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_mobile: '9000000000' }),
    });
    expect(
      bpRes.status,
      'lookup_bee_points must be revoked from anon callers',
    ).toBeGreaterThanOrEqual(400);
  });

  test('edge functions reject unauthenticated callers without sending notifications', async () => {
    // Only hit read/auth-guarded status paths — never trigger real emails or Telegram sends.
    const dsRes = await fetch(`${SUPABASE_URL}/functions/v1/daily-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ check_schedule: true }),
    });
    expect([401, 403]).toContain(dsRes.status);

    const tgRes = await fetch(`${SUPABASE_URL}/functions/v1/telegram-notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status' }),
    });
    expect([401, 403]).toContain(tgRes.status);
  });
});
