import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_PROD_IDS,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockEmptyDashboardSummary,
  mockProductionHistory,
  mockProductionOrders,
} from '../fixtures/mock-data';
import type { Page, Route } from '@playwright/test';

const AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_REF}-auth-token`;
const BASE = `https://${SUPABASE_HOST}`;

interface CapturedCall {
  method: string;
  url: string;
  body: unknown;
}

function parseBody(route: Route): unknown {
  const raw = route.request().postData();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function seedSyntheticAdminSession(page: Page): Promise<void> {
  const session = mockAdminSession();
  await page.addInitScript(
    ({ key, sess }) => {
      window.localStorage.setItem(key, JSON.stringify(sess));
    },
    { key: AUTH_STORAGE_KEY, sess: session },
  );
}

interface ProdMockOptions {
  isAdmin?: boolean;
  orders?: Array<Record<string, unknown>>;
  ordersGetHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  historyHandler?: (orderId: string, route: Route) => Promise<void>;
  rpcHandler?: (name: string, route: Route, call: CapturedCall) => Promise<boolean>;
}

async function installProductionMocks(page: Page, opts: ProdMockOptions = {}) {
  const calls = {
    isAdmin: 0,
    ordersGet: [] as CapturedCall[],
    historyGet: [] as string[],
    rpcs: [] as Array<CapturedCall & { name: string }>,
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_ADMIN_USER) });
  });

  await page.route(`${BASE}/functions/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  await page.route(`${BASE}/rest/v1/rpc/*`, async (route) => {
    const url = route.request().url();
    const name = new URL(url).pathname.replace('/rest/v1/rpc/', '').split('/')[0];
    const call = { name, method: route.request().method(), url, body: parseBody(route) };
    calls.rpcs.push(call);

    if (name === 'is_hbl_admin') {
      calls.isAdmin += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.isAdmin ?? true) });
      return;
    }
    if (name === 'is_hbl_owner') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(true) });
      return;
    }
    if (name === 'get_v2_dashboard_summary') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockEmptyDashboardSummary(30)) });
      return;
    }
    if (opts.rpcHandler && (await opts.rpcHandler(name, route, call))) return;
    if (name === 'admin_update_production') {
      const b = (call.body || {}) as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          order_id: b.p_order_id,
          production_stage: b.p_stage,
          production_started_at: '2027-01-02T09:00:00.000Z',
          production_completed_at: b.p_stage === 'completed' ? '2027-01-02T10:00:00.000Z' : null,
        }),
      });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  await page.route(`${BASE}/rest/v1/orders*`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: parseBody(route) };
    calls.ordersGet.push(call);
    if (opts.ordersGetHandler) {
      await opts.ordersGetHandler(route, call);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.orders ?? mockProductionOrders()) });
  });

  await page.route(`${BASE}/rest/v1/production_history*`, async (route) => {
    const match = route.request().url().match(/order_id=eq\.([^&]+)/);
    const oid = match ? decodeURIComponent(match[1]) : '';
    calls.historyGet.push(oid);
    if (opts.historyHandler) {
      await opts.historyHandler(oid, route);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockProductionHistory(oid, `Audit note for ${oid.slice(-4)}`)),
    });
  });

  return calls;
}

function assertZeroEscapedTraffic(safetyGuard: {
  blocked: Array<{ category: string }>;
  unexpectedWrites: Array<unknown>;
  allowedSupabaseReads: Array<{ url: string }>;
}) {
  expect(safetyGuard.blocked.filter((b) => b.category === 'blocked_edge_function')).toEqual([]);
  expect(safetyGuard.unexpectedWrites).toEqual([]);
  expect(safetyGuard.allowedSupabaseReads).toEqual([]);
}

test.describe('T36 — Admin Production Management (Mocked)', () => {
  test('A. unauthorized admin is denied and makes zero production queue reads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installProductionMocks(page, { isAdmin: false });

    await page.goto('/admin/production', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaApp')).toBeHidden();
    expect(calls.isAdmin).toBe(1);
    expect(calls.ordersGet).toHaveLength(0);
    expect(calls.historyGet).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. queue loads exact SELECT contract, 6 stage KPIs, tabs, hash sync, staff filter, search, and refresh', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installProductionMocks(page);

    await page.goto('/admin/production', { waitUntil: 'networkidle' });
    expect(calls.ordersGet).toHaveLength(1);
    const url = decodeURIComponent(calls.ordersGet[0].url);
    expect(url).toContain('production_stage');
    expect(url).toContain('production_assigned_to');
    expect(url).toContain('order_items(');
    expect(url).toContain('(cancelled,refunded)');
    expect(url).toContain('limit=500');

    // 6 stage KPIs, 1 order in each stage
    const kpis = page.locator('#prodStats .hba-kpi');
    await expect(kpis).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      await expect(kpis.nth(i)).toContainText('1');
    }

    // Default tab is awaiting
    await expect(page.locator('#prodTable')).toContainText('HB-20270102-PR01');
    await expect(page.locator('#prodTable')).toContainText('Aarav');
    await expect(page.locator('#prodTable')).not.toContainText('HB-20270102-PR02');

    // Switch to all tab and verify hash sync
    await page.locator('[data-prod-tab="all"]').click();
    await expect(page).toHaveURL(/#all$/);
    await expect(page.locator('#prodTable tbody tr')).toHaveCount(6);

    // Filter by assigned staff
    await page.locator('#prodStaffFilter').selectOption('E2E Staff Alpha');
    await expect(page.locator('#prodTable tbody tr')).toHaveCount(2);
    await expect(page.locator('#prodTable')).toContainText('HB-20270102-PR02');
    await expect(page.locator('#prodTable')).toContainText('HB-20270102-PR04');

    // Search by child name
    await page.locator('#prodStaffFilter').selectOption('all');
    await page.locator('#hbaTopSearch').fill('Kabir');
    await expect(page.locator('#prodTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#prodTable')).toContainText('HB-20270102-PR06');

    // Clear search and test Refresh button
    await page.locator('#hbaTopSearch').fill('');
    await page.locator('#prodRefreshBtn').click();
    await expect.poll(() => calls.ordersGet.length).toBe(2);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. empty queue state and orders GET 500 error with working Retry recovery', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failFirst = true;
    const calls = await installProductionMocks(page, {
      ordersGetHandler: async (route) => {
        if (failFirst) {
          failFirst = false;
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Simulated production DB outage' }),
          });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
      },
    });

    await page.goto('/admin/production', { waitUntil: 'networkidle' });
    await expect(page.locator('#prodTable')).toContainText('Simulated production DB outage');
    await expect(page.locator('#prodStats .hba-kpi')).toHaveCount(0);
    await expect(page.locator('#prodRetryBtn')).toBeVisible();

    // Switching tabs must not erase the error state
    await page.locator('[data-prod-tab="in_production"]').click();
    await expect(page.locator('#prodTable')).toContainText('Simulated production DB outage');

    // Retry recovers to explicit empty state
    await page.locator('#prodRetryBtn').click();
    await expect.poll(() => calls.ordersGet.length).toBe(2);
    await expect(page.locator('#prodTable')).toContainText('No orders in this stage');
    await expect(page.locator('#prodStats .hba-kpi')).toHaveCount(6);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. update production drawer sends exact 6-arg RPC, keeps payment_status separate, preserves form on error, and guards double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failNext = true;
    let releaseSecond!: () => void;
    const secondStarted = new Promise<void>((res) => {
      releaseSecond = res;
    });
    let resolveRpc!: () => void;
    const calls = await installProductionMocks(page, {
      rpcHandler: async (name, route, call) => {
        if (name !== 'admin_update_production') return false;
        if (failNext) {
          failNext = false;
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Production stage update failed' }),
          });
          return true;
        }
        releaseSecond();
        await new Promise<void>((r) => {
          resolveRpc = r;
        });
        const b = (call.body || {}) as Record<string, unknown>;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            order_id: b.p_order_id,
            production_stage: b.p_stage,
            production_started_at: '2027-01-02T09:00:00.000Z',
            production_completed_at: null,
          }),
        });
        return true;
      },
    });

    await page.goto('/admin/production', { waitUntil: 'networkidle' });
    await page.locator(`[data-prod-open="${MOCK_PROD_IDS.awaiting1}"]`).click();

    await expect(page.locator('#prodForm')).toBeVisible();
    await expect(page.locator('#prodHist')).toContainText('Audit note for 2101');
    await expect(page.locator('#hbaDrawer')).toContainText('Payment status: paid');

    await page.locator('#pfStage').selectOption('in_production');
    await page.locator('#pfStaff').fill('  E2E Staff Gamma  ');
    await page.locator('#pfEst').fill('2027-01-09');
    await page.locator('#pfNotes').fill('  Print glossy cover  ');
    await page.locator('#pfHistNote').fill('  Started batch #9  ');

    // First submit fails — drawer stays open and form values remain intact
    const submitBtn = page.locator('#prodForm button[type="submit"]');
    await submitBtn.click();
    await expect(page.locator('#hbaToast')).toContainText('Production stage update failed');
    await expect(page.locator('#prodForm')).toBeVisible();
    await expect(page.locator('#pfStage')).toHaveValue('in_production');
    await expect(page.locator('#pfStaff')).toHaveValue('  E2E Staff Gamma  ');
    await expect(page.locator('#pfNotes')).toHaveValue('  Print glossy cover  ');
    await expect(submitBtn).toBeEnabled();

    // Second submit with rapid double-click — only one RPC dispatched
    await submitBtn.click();
    await secondStarted;
    await expect(submitBtn).toBeDisabled();
    await page.locator('#prodForm').dispatchEvent('submit');
    resolveRpc();

    await expect(page.locator('#hbaToast')).toContainText('Production stage updated!');
    const prodRpcs = calls.rpcs.filter((r) => r.name === 'admin_update_production');
    expect(prodRpcs).toHaveLength(2);
    expect(prodRpcs[1].method).toBe('POST');
    expect(prodRpcs[1].body).toEqual({
      p_order_id: MOCK_PROD_IDS.awaiting1,
      p_stage: 'in_production',
      p_assigned_to: 'E2E Staff Gamma',
      p_estimated_completion_date: '2027-01-09',
      p_notes: 'Print glossy cover',
      p_history_note: 'Started batch #9',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. stale production_history race protection and visible history error with Retry', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let releaseFirstHistory!: () => void;
    const firstHistoryGate = new Promise<void>((r) => {
      releaseFirstHistory = r;
    });
    let failSecondHistory = true;

    const calls = await installProductionMocks(page, {
      historyHandler: async (oid, route) => {
        if (oid === MOCK_PROD_IDS.awaiting1) {
          await firstHistoryGate;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(mockProductionHistory(oid, 'STALE_HISTORY_2101')),
          });
          return;
        }
        if (oid === MOCK_PROD_IDS.inProd1 && failSecondHistory) {
          failSecondHistory = false;
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'History fetch boom' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockProductionHistory(oid, 'FRESH_HISTORY_2102')),
        });
      },
    });

    await page.goto('/admin/production#all', { waitUntil: 'networkidle' });
    // Open order 1 (history stays pending)
    await page.locator(`[data-prod-open="${MOCK_PROD_IDS.awaiting1}"]`).click();
    // Switch quickly to order 2 before order 1 history resolves
    await page.evaluate((id) => {
      const btn = document.querySelector(`[data-prod-open="${id}"]`) as HTMLButtonElement | null;
      btn?.click();
    }, MOCK_PROD_IDS.inProd1);

    await expect(page.locator('#prodHist')).toContainText('History fetch boom');
    await expect(page.locator('#prodHist')).not.toContainText('No production history yet.');

    // Release stale history for order 1 — must NOT overwrite order 2 drawer
    releaseFirstHistory();
    await page.waitForTimeout(150);
    await expect(page.locator('#prodHist')).toContainText('History fetch boom');
    await expect(page.locator('#prodHist')).not.toContainText('STALE_HISTORY_2101');

    // Retry loads order 2 history cleanly
    await page.locator('#prodHistRetryBtn').click();
    await expect(page.locator('#prodHist')).toContainText('FRESH_HISTORY_2102');
    expect(calls.historyGet.filter((id) => id === MOCK_PROD_IDS.inProd1)).toHaveLength(2);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. escapes HTML/script injection in customer, item, staff, notes, and audit history', async ({
    page,
    safetyGuard,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, boolean>).__hblXssHit = false;
    });
    await seedSyntheticAdminSession(page);
    const xss = '<img src="x" onerror="window.__hblXssHit=true"><script>window.__hblXssHit=true</script>';
    const orders = [
      {
        ...mockProductionOrders()[0],
        customer_name: xss,
        production_assigned_to: xss,
        production_notes: xss,
        order_items: [
          {
            product_name_snapshot: xss,
            product_type: 'customized',
            age_band: '2-3',
            child_name: xss,
            quantity: 1,
          },
        ],
      },
    ];
    await installProductionMocks(page, {
      orders,
      historyHandler: async (oid, route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'ph-xss',
              order_id: oid,
              old_stage: 'awaiting',
              new_stage: 'in_production',
              assigned_to: xss,
              note: xss,
              changed_by: xss,
              changed_at: '2027-01-02T08:15:00.000Z',
            },
          ]),
        });
      },
    });

    await page.goto('/admin/production', { waitUntil: 'networkidle' });
    await page.locator(`[data-prod-open="${MOCK_PROD_IDS.awaiting1}"]`).click();
    await expect(page.locator('#prodHist')).toContainText('<img');

    const hit = await page.evaluate(() => (window as unknown as Record<string, boolean>).__hblXssHit);
    expect(hit).toBe(false);
    await expect(page.locator('#prodTable img, #hbaDrawer img')).toHaveCount(0);
    await expect(page.locator('#prodTable script, #hbaDrawer script')).toHaveCount(0);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
