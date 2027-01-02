import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_AUTH_RPC_ERROR,
  MOCK_ADMIN_USER,
  MOCK_DASHBOARD_RPC_ERROR,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockDashboardSummary,
  mockEmptyDashboardSummary,
  mockInjectionDashboardSummary,
} from '../fixtures/mock-data';
import type { Page, Route } from '@playwright/test';

const AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_REF}-auth-token`;
const AUTH_BASE_GLOB = `https://${SUPABASE_HOST}/auth/v1/**`;
const IS_ADMIN_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/is_hbl_admin`;
const IS_OWNER_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/is_hbl_owner`;
const ALLOWLIST_GLOB = `https://${SUPABASE_HOST}/rest/v1/admin_allowlist*`;
const DASHBOARD_SUMMARY_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/get_v2_dashboard_summary`;

interface CapturedCall {
  method: string;
  url: string;
  body: Record<string, unknown>;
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

interface AdminMockOptions {
  isAdminHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  isOwnerResult?: boolean;
  allowlistRows?: Array<Record<string, unknown>>;
  dashboardHandler?: (route: Route, call: CapturedCall) => Promise<void>;
}

async function installAdminMocks(page: Page, opts: AdminMockOptions = {}) {
  const isAdminCalls: CapturedCall[] = [];
  const isOwnerCalls: CapturedCall[] = [];
  const allowlistCalls: CapturedCall[] = [];
  const dashboardCalls: CapturedCall[] = [];

  // Mock all /auth/v1/** calls locally so zero auth traffic reaches Supabase
  await page.route(AUTH_BASE_GLOB, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ADMIN_USER),
    });
  });

  await page.route(IS_ADMIN_URL, async (route) => {
    const call: CapturedCall = {
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    };
    isAdminCalls.push(call);
    if (opts.isAdminHandler) {
      await opts.isAdminHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(true),
    });
  });

  await page.route(IS_OWNER_URL, async (route) => {
    isOwnerCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(opts.isOwnerResult ?? true),
    });
  });

  await page.route(ALLOWLIST_GLOB, async (route) => {
    allowlistCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: {},
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(opts.allowlistRows ?? mockAdminAllowlistRows()),
    });
  });

  await page.route(DASHBOARD_SUMMARY_URL, async (route) => {
    const call: CapturedCall = {
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    };
    dashboardCalls.push(call);
    if (opts.dashboardHandler) {
      await opts.dashboardHandler(route, call);
      return;
    }
    const days = Number(call.body.p_days) || 30;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockDashboardSummary(days)),
    });
  });

  return { isAdminCalls, isOwnerCalls, allowlistCalls, dashboardCalls };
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

test.describe('T31 — Admin Executive Dashboard (Mocked)', () => {
  test('A. authorized admin dashboard renders all KPIs, sections, profile, and verified RPC contracts', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAdminMocks(page);

    await page.goto('/admin', { waitUntil: 'networkidle' });

    // Gates hidden; admin shell visible
    await expect(page.locator('#hbaApp')).toBeVisible();
    await expect(page.locator('#hbaLoginGate')).toBeHidden();
    await expect(page.locator('#hbaDeniedGate')).toBeHidden();
    await expect(page.locator('#hbaSetupGate')).toBeHidden();

    // Admin profile hydrated from admin_allowlist
    await expect(page.locator('#hbaProfileName')).toHaveText('E2E Synthetic Admin');
    await expect(page.locator('#hbaProfileRole')).toHaveText('owner');
    await expect(page.locator('#hbaProfileEmail')).toHaveText(MOCK_ADMIN_USER.email);
    await expect(page.locator('#hbaProfileAvatar')).toHaveText('E');

    // Authorization + allowlist contracts verified
    expect(mocks.isAdminCalls).toHaveLength(1);
    expect(mocks.isAdminCalls[0].method).toBe('POST');
    expect(mocks.isOwnerCalls).toHaveLength(1);
    expect(mocks.isOwnerCalls[0].method).toBe('POST');
    expect(mocks.allowlistCalls).toHaveLength(1);
    expect(mocks.allowlistCalls[0].method).toBe('GET');
    expect(mocks.allowlistCalls[0].url).toContain('select=email%2Crole%2Cdisplay_name%2Cis_active');
    expect(mocks.allowlistCalls[0].url).toContain('order=role.desc');

    // Initial boot calls get_v2_dashboard_summary twice: core.js notifications (p_days: 30) + dashboard.js (p_days: 30)
    expect(mocks.dashboardCalls).toHaveLength(2);
    expect(mocks.dashboardCalls.map((c) => c.body)).toEqual([{ p_days: 30 }, { p_days: 30 }]);

    // All 8 KPI cards render expected synthetic values
    const kpis = page.locator('#dashKpis .hba-kpi');
    await expect(kpis).toHaveCount(8);
    await expect(kpis.nth(0)).toContainText('Total Orders');
    await expect(kpis.nth(0)).toContainText('12');
    await expect(kpis.nth(0)).toContainText('30 day window');
    await expect(kpis.nth(1)).toContainText('Pending Orders');
    await expect(kpis.nth(1)).toContainText('3');
    await expect(kpis.nth(2)).toContainText('Confirmed Orders');
    await expect(kpis.nth(2)).toContainText('5');
    await expect(kpis.nth(3)).toContainText('Completed Orders');
    await expect(kpis.nth(3)).toContainText('4');
    await expect(kpis.nth(4)).toContainText('Revenue (Paid)');
    await expect(kpis.nth(4)).toContainText('₹2,500');
    await expect(kpis.nth(4)).toContainText('Pipeline: ₹3,999');
    await expect(kpis.nth(5)).toContainText('Failed Notifications');
    await expect(kpis.nth(5)).toContainText('2');
    await expect(kpis.nth(6)).toContainText('Sessions');
    await expect(kpis.nth(6)).toContainText('310');
    await expect(kpis.nth(6)).toContainText('180 unique visitors');
    await expect(kpis.nth(7)).toContainText('Form Submissions');
    await expect(kpis.nth(7)).toContainText('14');
    await expect(kpis.nth(7)).toContainText('1,250 page views');

    // Recent orders
    await expect(page.locator('#dashRecentOrders')).toContainText('E2E-ORDER-0001');
    await expect(page.locator('#dashRecentOrders')).toContainText('E2E Synthetic Customer');
    await expect(page.locator('#dashRecentOrders')).toContainText('₹1,499');
    await expect(
      page.locator('#dashRecentOrders a[href*="/admin/orders?order=E2E-ORDER-0001"]'),
    ).toBeVisible();

    // Popular themes
    await expect(page.locator('#dashPopularThemes')).toContainText('E2E Mock Learning Theme');
    await expect(page.locator('#dashPopularThemes')).toContainText('7 order(s) · 11 unit(s)');
    await expect(page.locator('#dashPopularThemes')).toContainText('₹2,800');

    // Traffic summary
    await expect(page.locator('#dashTraffic')).toContainText('Direct');
    await expect(page.locator('#dashTraffic')).toContainText('150');
    await expect(page.locator('#dashTraffic')).toContainText('Instagram');
    await expect(page.locator('#dashTraffic')).toContainText('Google Search');

    // Inventory & alerts
    await expect(page.locator('#dashInventory')).toContainText('18 / 20');
    await expect(page.locator('#dashInventory')).toContainText('96');
    await expect(page.locator('#dashInventory')).toContainText('Pending Reviews');
    await expect(page.locator('#dashInventory')).toContainText('Bee Points Customers');
    await expect(page.locator('#dashInventory')).toContainText('48');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. date-range selector supports 7/30/90/365 days and sends exact p_days without duplicate calls', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAdminMocks(page);

    await page.goto('/admin', { waitUntil: 'networkidle' });
    await expect(page.locator('#dashKpis .hba-kpi')).toHaveCount(8);

    const select = page.locator('#dashDays');
    await expect(select.locator('option')).toHaveCount(4);
    const optionValues = await select
      .locator('option')
      .evaluateAll((els) => els.map((el) => (el as HTMLOptionElement).value));
    expect(optionValues).toEqual(['7', '30', '90', '365']);

    // Clear boot calls to assert exact single call per date change
    mocks.dashboardCalls.length = 0;

    for (const days of ['7', '90', '365', '30']) {
      await select.selectOption(days);
      await expect(page.locator('#dashKpis .hba-kpi').nth(0)).toContainText(`${days} day window`);
    }

    expect(mocks.dashboardCalls.map((c) => c.body)).toEqual([
      { p_days: 7 },
      { p_days: 90 },
      { p_days: 365 },
      { p_days: 30 },
    ]);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. refresh reloads dashboard using selected p_days and notifications independently using p_days: 30', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAdminMocks(page);

    await page.goto('/admin', { waitUntil: 'networkidle' });
    await expect(page.locator('#dashKpis .hba-kpi')).toHaveCount(8);

    await page.locator('#dashDays').selectOption('7');
    await expect(page.locator('#dashKpis .hba-kpi').nth(0)).toContainText('7 day window');

    mocks.dashboardCalls.length = 0;
    await page.locator('#dashRefresh').click();

    await expect
      .poll(() => mocks.dashboardCalls.length)
      .toBe(2);

    const requestedDays = mocks.dashboardCalls.map((c) => c.body.p_days).sort((a, b) => Number(a) - Number(b));
    expect(requestedDays).toEqual([7, 30]);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. empty dashboard response renders zero KPIs and safe empty states without JS errors', async ({
    page,
    safetyGuard,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await seedSyntheticAdminSession(page);
    await installAdminMocks(page, {
      dashboardHandler: async (route, call) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockEmptyDashboardSummary(Number(call.body.p_days) || 30)),
        });
      },
    });

    await page.goto('/admin', { waitUntil: 'networkidle' });

    await expect(page.locator('#dashKpis .hba-kpi')).toHaveCount(8);
    await expect(page.locator('#dashKpis .hba-kpi').nth(0)).toContainText('0');
    await expect(page.locator('#dashKpis .hba-kpi').nth(4)).toContainText('₹0');
    await expect(page.locator('#dashKpis .hba-kpi').nth(4)).toContainText('Pipeline: ₹0');

    await expect(page.locator('#dashRecentOrders')).toContainText('No orders yet');
    await expect(page.locator('#dashPopularThemes')).toContainText('No theme orders yet');
    await expect(page.locator('#dashTraffic')).toContainText('No traffic recorded');

    await expect(page.locator('#dashInventory')).toContainText('0 / 0');
    await expect(page.locator('#dashInventory')).toContainText('Bee Points Customers');

    expect(pageErrors).toEqual([]);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. dashboard RPC failure displays error, clears KPIs, and recovers cleanly on refresh', async ({
    page,
    safetyGuard,
  }) => {
    let shouldFail = true;
    await seedSyntheticAdminSession(page);
    await installAdminMocks(page, {
      dashboardHandler: async (route, call) => {
        if (shouldFail) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify(MOCK_DASHBOARD_RPC_ERROR),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockDashboardSummary(Number(call.body.p_days) || 30)),
        });
      },
    });

    await page.goto('/admin', { waitUntil: 'networkidle' });

    await expect(page.locator('#dashError')).toBeVisible();
    await expect(page.locator('#dashError')).toContainText(
      `Could not load dashboard summary: ${MOCK_DASHBOARD_RPC_ERROR.message}`,
    );
    await expect(page.locator('#dashKpis .hba-kpi')).toHaveCount(0);
    await expect(page.locator('#dashKpis')).toBeEmpty();
    await expect(page.locator('#dashRefresh')).toBeEnabled();

    // Recover and refresh
    shouldFail = false;
    await page.locator('#dashRefresh').click();

    await expect(page.locator('#dashError')).toBeHidden();
    await expect(page.locator('#dashKpis .hba-kpi')).toHaveCount(8);
    await expect(page.locator('#dashKpis .hba-kpi').nth(0)).toContainText('12');
    await expect(page.locator('#dashRecentOrders')).toContainText('E2E-ORDER-0001');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. notification popover displays counts, links, and empty-alert state correctly', async ({
    page,
    safetyGuard,
  }) => {
    let useEmpty = false;
    await seedSyntheticAdminSession(page);
    await installAdminMocks(page, {
      dashboardHandler: async (route, call) => {
        const data = useEmpty
          ? mockEmptyDashboardSummary(Number(call.body.p_days) || 30)
          : mockDashboardSummary(Number(call.body.p_days) || 30);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(data),
        });
      },
    });

    await page.goto('/admin', { waitUntil: 'networkidle' });

    // Badge = pending_orders (3) + failed_notifications (2) + pending_reviews (4) + low (2) + oos (1) = 12
    const badge = page.locator('#hbaNotifBadge');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText('12');

    await page.locator('#hbaNotifBtn').click();
    const list = page.locator('#hbaNotifList');
    await expect(page.locator('#hbaNotifMenu')).toBeVisible();
    await expect(list.locator('a[href="/admin/orders#pending"]')).toContainText('Pending orders to review');
    await expect(list.locator('a[href="/admin/orders#pending"]')).toContainText('3');
    await expect(list.locator('a[href="/admin/settings#telegram"]')).toContainText('Failed email / Telegram notifications');
    await expect(list.locator('a[href="/admin/settings#telegram"]')).toContainText('2');
    await expect(list.locator('a[href="/admin/reviews"]')).toContainText('Reviews awaiting moderation');
    await expect(list.locator('a[href="/admin/reviews"]')).toContainText('4');
    await expect(list.locator('a[href="/admin/inventory#stock"]')).toContainText('Low / out-of-stock variants');
    await expect(list.locator('a[href="/admin/inventory#stock"]')).toContainText('3');

    // Refresh with zero pending alerts
    useEmpty = true;
    await page.locator('#dashRefresh').click();
    await expect(badge).toBeHidden();
    await page.locator('#hbaNotifBtn').click();
    await expect(list).toContainText('All caught up — no pending alerts.');
    await expect(list.locator('a')).toHaveCount(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. authorization denial (is_hbl_admin = false) shows denied gate and never fetches dashboard', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAdminMocks(page, {
      isAdminHandler: async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(false),
        });
      },
    });

    await page.goto('/admin', { waitUntil: 'networkidle' });

    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaDeniedMsg')).toContainText(MOCK_ADMIN_USER.email);
    await expect(page.locator('#hbaDeniedMsg')).toContainText('not an active admin');
    await expect(page.locator('#hbaApp')).toBeHidden();

    expect(mocks.isAdminCalls).toHaveLength(1);
    expect(mocks.isOwnerCalls).toHaveLength(0);
    expect(mocks.allowlistCalls).toHaveLength(0);
    expect(mocks.dashboardCalls).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('H. authorization verification RPC error shows denied error gate and never fetches dashboard', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAdminMocks(page, {
      isAdminHandler: async (route) => {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_ADMIN_AUTH_RPC_ERROR),
        });
      },
    });

    await page.goto('/admin', { waitUntil: 'networkidle' });

    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaDeniedMsg')).toContainText('Could not verify admin access');
    await expect(page.locator('#hbaDeniedMsg')).toContainText(MOCK_ADMIN_AUTH_RPC_ERROR.message);
    await expect(page.locator('#hbaApp')).toBeHidden();

    expect(mocks.isAdminCalls).toHaveLength(1);
    expect(mocks.isOwnerCalls).toHaveLength(0);
    expect(mocks.allowlistCalls).toHaveLength(0);
    expect(mocks.dashboardCalls).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('I. HTML-like strings in dashboard data are escaped as text and never execute scripts', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installAdminMocks(page, {
      dashboardHandler: async (route, call) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockInjectionDashboardSummary(Number(call.body.p_days) || 30)),
        });
      },
    });

    await page.goto('/admin', { waitUntil: 'networkidle' });

    await expect(page.locator('#dashRecentOrders')).toContainText('<script>window.__hblXssHit=true</script>E2E Buyer');
    await expect(page.locator('#dashRecentOrders')).toContainText('E2E-XSS"><img src=x onerror="window.__hblXssHit=true">');
    await expect(page.locator('#dashPopularThemes')).toContainText('<img src=x onerror="window.__hblXssHit=true">Mock Theme');
    await expect(page.locator('#dashTraffic')).toContainText('<b><script>window.__hblXssHit=true</script>Src</b>');

    const xssCheck = await page.evaluate(() => ({
      hit: Boolean((window as unknown as Record<string, unknown>).__hblXssHit),
      injectedNodes: document.querySelectorAll(
        '#dashRecentOrders img, #dashRecentOrders script, #dashRecentOrders svg, #dashPopularThemes img, #dashPopularThemes script, #dashTraffic script, #dashTraffic b',
      ).length,
    }));
    expect(xssCheck.hit).toBe(false);
    expect(xssCheck.injectedNodes).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
