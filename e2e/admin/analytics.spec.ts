import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_ANALYTICS_RPC_ERROR,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockBiAnalyticsResponse,
  mockCsvSafetyBiAnalyticsResponse,
  mockEmptyBiAnalyticsResponse,
  mockEmptyDashboardSummary,
  mockIncompleteBiAnalyticsResponse,
  mockInjectionBiAnalyticsResponse,
} from '../fixtures/mock-data';
import type { Page, Route } from '@playwright/test';
import fs from 'node:fs/promises';

const AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_REF}-auth-token`;
const AUTH_BASE_GLOB = `https://${SUPABASE_HOST}/auth/v1/**`;
const IS_ADMIN_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/is_hbl_admin`;
const IS_OWNER_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/is_hbl_owner`;
const ALLOWLIST_GLOB = `https://${SUPABASE_HOST}/rest/v1/admin_allowlist*`;
const DASHBOARD_SUMMARY_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/get_v2_dashboard_summary`;
const BI_ANALYTICS_URL = `https://${SUPABASE_HOST}/rest/v1/rpc/get_v2_bi_analytics`;

const ALL_SOURCE_OPTIONS: Array<{ value: string; expectedParam: string | null }> = [
  { value: 'all', expectedParam: null },
  { value: 'Direct', expectedParam: 'Direct' },
  { value: 'Google Search', expectedParam: 'Google Search' },
  { value: 'Google Ads', expectedParam: 'Google Ads' },
  { value: 'Instagram', expectedParam: 'Instagram' },
  { value: 'Facebook', expectedParam: 'Facebook' },
  { value: 'Social Media', expectedParam: 'Social Media' },
  { value: 'Referral', expectedParam: 'Referral' },
  { value: 'ChatGPT Search', expectedParam: 'ChatGPT Search' },
  { value: 'Gemini AI', expectedParam: 'Gemini AI' },
  { value: 'Perplexity AI', expectedParam: 'Perplexity AI' },
  { value: 'Copilot AI', expectedParam: 'Copilot AI' },
  { value: 'Claude AI', expectedParam: 'Claude AI' },
];

interface CapturedCall {
  method: string;
  url: string;
  body: Record<string, unknown>;
}

function formatIstIsoDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** Computes expected preset range matching js/admin/analytics.js applyPreset(). */
function expectedPresetRange(preset: string): { from: string; to: string } {
  const now = new Date();
  let from = new Date(now);
  let to = new Date(now);
  if (preset === 'yesterday') {
    from.setDate(now.getDate() - 1);
    to.setDate(now.getDate() - 1);
  } else if (preset === 'last_7') {
    from.setDate(now.getDate() - 6);
  } else if (preset === 'last_30') {
    from.setDate(now.getDate() - 29);
  } else if (preset === 'this_month') {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
    to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  } else if (preset === 'prev_month') {
    from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    to = new Date(now.getFullYear(), now.getMonth(), 0);
  }
  return { from: formatIstIsoDate(from), to: formatIstIsoDate(to) };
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

async function installAnalyticsMocks(
  page: Page,
  analyticsHandler?: (route: Route, call: CapturedCall) => Promise<void>,
) {
  const isAdminCalls: CapturedCall[] = [];
  const isOwnerCalls: CapturedCall[] = [];
  const allowlistCalls: CapturedCall[] = [];
  const notifDashboardCalls: CapturedCall[] = [];
  const analyticsCalls: CapturedCall[] = [];

  await page.route(AUTH_BASE_GLOB, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ADMIN_USER),
    });
  });

  await page.route(IS_ADMIN_URL, async (route) => {
    isAdminCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    });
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
      body: JSON.stringify(true),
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
      body: JSON.stringify(mockAdminAllowlistRows()),
    });
  });

  // core.js loads header notifications via get_v2_dashboard_summary({ p_days: 30 })
  await page.route(DASHBOARD_SUMMARY_URL, async (route) => {
    notifDashboardCalls.push({
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockEmptyDashboardSummary(30)),
    });
  });

  await page.route(BI_ANALYTICS_URL, async (route) => {
    const call: CapturedCall = {
      method: route.request().method(),
      url: route.request().url(),
      body: (route.request().postDataJSON() || {}) as Record<string, unknown>,
    };
    analyticsCalls.push(call);
    if (analyticsHandler) {
      await analyticsHandler(route, call);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockBiAnalyticsResponse()),
    });
  });

  return { isAdminCalls, isOwnerCalls, allowlistCalls, notifDashboardCalls, analyticsCalls };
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

test.describe('T32 — Admin Analytics & BI (Mocked)', () => {
  test('A. authorized admin analytics page loads with exact RPC contract and all 6 KPI cards', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAnalyticsMocks(page);

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });

    await expect(page.locator('#hbaApp')).toBeVisible();
    await expect(page.locator('#anViewOverview')).toBeVisible();
    await expect(page.locator('#anPreset')).toHaveValue('last_30');

    expect(mocks.isAdminCalls).toHaveLength(1);
    expect(mocks.isOwnerCalls).toHaveLength(1);
    expect(mocks.allowlistCalls).toHaveLength(1);
    expect(mocks.notifDashboardCalls).toHaveLength(1);
    expect(mocks.notifDashboardCalls[0].body).toEqual({ p_days: 30 });

    const expected = expectedPresetRange('last_30');
    expect(mocks.analyticsCalls).toHaveLength(1);
    expect(mocks.analyticsCalls[0].method).toBe('POST');
    expect(mocks.analyticsCalls[0].body).toEqual({
      p_from: `${expected.from}T00:00:00.000+05:30`,
      p_to: `${expected.to}T23:59:59.999+05:30`,
      p_source: null,
    });

    const kpis = page.locator('#anKpis .hba-kpi');
    await expect(kpis).toHaveCount(6);
    await expect(kpis.nth(0)).toContainText('Total Revenue');
    await expect(kpis.nth(0)).toContainText('₹14,500');
    await expect(kpis.nth(0)).toContainText('Paid: ₹11,200');
    await expect(kpis.nth(1)).toContainText('Total Orders');
    await expect(kpis.nth(1)).toContainText('15');
    await expect(kpis.nth(1)).toContainText('9 completed · 4 pending');
    await expect(kpis.nth(2)).toContainText('Average Order Value');
    await expect(kpis.nth(2)).toContainText('₹1,115');
    await expect(kpis.nth(3)).toContainText('Cancelled / Refunded');
    await expect(kpis.nth(3)).toContainText('2');
    await expect(kpis.nth(4)).toContainText('Repeat Customer %');
    await expect(kpis.nth(4)).toContainText('30%');
    await expect(kpis.nth(4)).toContainText('3 / 10 buyers');
    await expect(kpis.nth(5)).toContainText('Conversion Rate');
    await expect(kpis.nth(5)).toContainText('5.42%');
    await expect(kpis.nth(5)).toContainText('240 visitors');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. every date preset updates #anFrom/#anTo and sends exact IST RPC timestamps (1 call each)', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAnalyticsMocks(page);

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });
    await expect(page.locator('#anKpis .hba-kpi')).toHaveCount(6);

    const presets = ['today', 'yesterday', 'last_7', 'this_month', 'prev_month', 'last_30'];
    mocks.analyticsCalls.length = 0;

    for (let i = 0; i < presets.length; i += 1) {
      const preset = presets[i];
      await page.locator('#anPreset').selectOption(preset);
      await expect.poll(() => mocks.analyticsCalls.length).toBe(i + 1);

      const expected = expectedPresetRange(preset);
      await expect(page.locator('#anFrom')).toHaveValue(expected.from);
      await expect(page.locator('#anTo')).toHaveValue(expected.to);
      expect(mocks.analyticsCalls[i].body).toEqual({
        p_from: `${expected.from}T00:00:00.000+05:30`,
        p_to: `${expected.to}T23:59:59.999+05:30`,
        p_source: null,
      });
    }

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. custom date selection switches preset to custom and sends exact IST boundaries', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAnalyticsMocks(page);

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });
    await expect(page.locator('#anKpis .hba-kpi')).toHaveCount(6);

    mocks.analyticsCalls.length = 0;

    await page.locator('#anFrom').fill('2026-12-01');
    await expect(page.locator('#anPreset')).toHaveValue('custom');
    await expect.poll(() => mocks.analyticsCalls.length).toBe(1);
    expect(mocks.analyticsCalls[0].body.p_from).toBe('2026-12-01T00:00:00.000+05:30');

    await page.locator('#anTo').fill('2026-12-15');
    await expect(page.locator('#anPreset')).toHaveValue('custom');
    await expect.poll(() => mocks.analyticsCalls.length).toBe(2);
    expect(mocks.analyticsCalls[1].body).toEqual({
      p_from: '2026-12-01T00:00:00.000+05:30',
      p_to: '2026-12-15T23:59:59.999+05:30',
      p_source: null,
    });

    // Re-selecting 'custom' in the dropdown does NOT trigger an extra RPC call
    await page.locator('#anPreset').selectOption('custom');
    await page.waitForTimeout(100);
    expect(mocks.analyticsCalls).toHaveLength(2);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. traffic source filter tests all 13 options and maps "all" to null', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const mocks = await installAnalyticsMocks(page);

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });
    await expect(page.locator('#anKpis .hba-kpi')).toHaveCount(6);

    const select = page.locator('#anSource');
    const optionValues = await select
      .locator('option')
      .evaluateAll((els) => els.map((el) => (el as HTMLOptionElement).value));
    expect(optionValues).toEqual(ALL_SOURCE_OPTIONS.map((o) => o.value));

    mocks.analyticsCalls.length = 0;

    // Select non-'all' options first, then 'all' last so every change fires a DOM 'change' event
    const sequence = [...ALL_SOURCE_OPTIONS.slice(1), ALL_SOURCE_OPTIONS[0]];
    for (let i = 0; i < sequence.length; i += 1) {
      const opt = sequence[i];
      await select.selectOption(opt.value);
      await expect.poll(() => mocks.analyticsCalls.length).toBe(i + 1);
      expect(mocks.analyticsCalls[i].body.p_source).toBe(opt.expectedParam);
    }

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. tab navigation syncs URL hash, supports browser history, direct hash load, and invalid hash fallback', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page);

    const sections: Array<{ tab: string; id: string }> = [
      { tab: 'overview', id: '#anViewOverview' },
      { tab: 'acquisition', id: '#anViewAcquisition' },
      { tab: 'products', id: '#anViewProducts' },
      { tab: 'customers', id: '#anViewCustomers' },
      { tab: 'audience', id: '#anViewAudience' },
    ];

    // Direct load with valid hash
    await page.goto('/admin/analytics#products', { waitUntil: 'networkidle' });
    await expect(page.locator('#anViewProducts')).toBeVisible();
    await expect(page.locator('[data-an-tab="products"]')).toHaveClass(/active/);
    await expect(page.locator('#anViewOverview')).toBeHidden();

    // Click through tabs and confirm exclusivity + hash sync
    for (const s of sections) {
      if (s.tab === 'products') continue;
      await page.locator(`[data-an-tab="${s.tab}"]`).click();
      await expect(page).toHaveURL(new RegExp(`#${s.tab}$`));
      await expect(page.locator(`[data-an-tab="${s.tab}"]`)).toHaveClass(/active/);
      for (const other of sections) {
        if (other.tab === s.tab) await expect(page.locator(other.id)).toBeVisible();
        else await expect(page.locator(other.id)).toBeHidden();
      }
    }

    // Browser back/forward navigation
    await page.goBack();
    await expect(page).toHaveURL(/#customers$/);
    await expect(page.locator('#anViewCustomers')).toBeVisible();
    await expect(page.locator('#anViewAudience')).toBeHidden();

    await page.goForward();
    await expect(page).toHaveURL(/#audience$/);
    await expect(page.locator('#anViewAudience')).toBeVisible();

    // Invalid hash falls back to Overview
    await page.goto('/admin/analytics#nonexistent-tab', { waitUntil: 'networkidle' });
    await expect(page.locator('#anViewOverview')).toBeVisible();
    await expect(page.locator('[data-an-tab="overview"]')).toHaveClass(/active/);
    await expect(page.locator('#anViewAudience')).toBeHidden();

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. renders complete synthetic analytics across all 5 tabs', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page);

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });

    // Overview: Funnel & Daily SVG Chart
    const funnelSteps = page.locator('#anFunnel .hba-funnel-step');
    await expect(funnelSteps).toHaveCount(5);
    await expect(funnelSteps.nth(0)).toContainText('Website Visitors');
    await expect(funnelSteps.nth(0)).toContainText('240');
    await expect(funnelSteps.nth(4)).toContainText('Orders Completed');
    await expect(funnelSteps.nth(4)).toContainText('9');
    await expect(page.locator('#anChart svg rect')).toHaveCount(3);
    await expect(page.locator('#anChart svg')).toContainText('01-02');

    // Traffic & AI
    await page.locator('[data-an-tab="acquisition"]').click();
    await expect(page.locator('#anSourcesTable')).toContainText('Direct');
    await expect(page.locator('#anSourcesTable')).toContainText('₹6,800');
    await expect(page.locator('#anSourcesTable')).toContainText('6.25%');
    await expect(page.locator('#anAiTable')).toContainText('ChatGPT Search');
    await expect(page.locator('#anAiTable')).toContainText('chatgpt.com');
    await expect(page.locator('#anAiTable')).toContainText('Perplexity AI');

    // Product Analytics
    await page.locator('[data-an-tab="products"]').click();
    await expect(page.locator('#anProdSalesTable')).toContainText('E2E Analytics Activity Pack');
    await expect(page.locator('#anProdSalesTable')).toContainText('₹9,600');
    await expect(page.locator('#anProdViewedTable')).toContainText('E2E Analytics Chart Set');
    await expect(page.locator('#anProdViewedTable')).toContainText('140');
    await expect(page.locator('#anCategoriesBody')).toContainText('theme books');
    await expect(page.locator('#anCategoriesBody')).toContainText('₹9,600');
    await expect(page.locator('#anAgeBars')).toContainText('3-5');
    await expect(page.locator('#anAgeBars')).toContainText('10');
    await expect(page.locator('#anEdBars')).toContainText('customized');
    await expect(page.locator('#anEdBars')).toContainText('₹10,200');

    // Customer Analytics
    await page.locator('[data-an-tab="customers"]').click();
    const custKpis = page.locator('#anCustKpis .hba-kpi');
    await expect(custKpis).toHaveCount(6);
    await expect(custKpis.nth(0)).toContainText('10');
    await expect(custKpis.nth(1)).toContainText('7');
    await expect(custKpis.nth(2)).toContainText('3');
    await expect(custKpis.nth(3)).toContainText('30%');
    await expect(custKpis.nth(4)).toContainText('1.3×');
    await expect(custKpis.nth(5)).toContainText('₹1,115');

    // Devices & Browsers
    await page.locator('[data-an-tab="audience"]').click();
    await expect(page.locator('#anDevices')).toContainText('mobile');
    await expect(page.locator('#anDevices')).toContainText('255');
    await expect(page.locator('#anBrowsers')).toContainText('Chrome');
    await expect(page.locator('#anBrowsers')).toContainText('240');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. empty analytics response shows zero KPIs and empty states without JS errors', async ({
    page,
    safetyGuard,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockEmptyBiAnalyticsResponse()),
      });
    });

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });

    await expect(page.locator('#anKpis .hba-kpi').nth(0)).toContainText('₹0');
    await expect(page.locator('#anKpis .hba-kpi').nth(5)).toContainText('0%');
    await expect(page.locator('#anChart')).toContainText('No session data in this date range');

    await page.locator('[data-an-tab="acquisition"]').click();
    await expect(page.locator('#anSourcesTable')).toContainText('No traffic sources in this range');
    await expect(page.locator('#anAiTable')).toContainText('No verified AI referral visits yet');

    await page.locator('[data-an-tab="products"]').click();
    await expect(page.locator('#anProdSalesTable')).toContainText('No product sales in this range');
    await expect(page.locator('#anProdViewedTable')).toContainText('No product views recorded yet');
    await expect(page.locator('#anCategoriesBody')).toContainText('No data in this period.');
    await expect(page.locator('#anAgeBars')).toContainText('No data in this period.');
    await expect(page.locator('#anEdBars')).toContainText('No data in this period.');

    await page.locator('[data-an-tab="audience"]').click();
    await expect(page.locator('#anDevices')).toContainText('No data in this period.');
    await expect(page.locator('#anBrowsers')).toContainText('No data in this period.');

    expect(pageErrors).toEqual([]);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('H. RPC HTTP 500 displays error banner, retains prior stale data, and recovers on next request', async ({
    page,
    safetyGuard,
  }) => {
    let fail = false;
    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page, async (route) => {
      if (fail) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_ANALYTICS_RPC_ERROR),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockBiAnalyticsResponse()),
      });
    });

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });
    await expect(page.locator('#anKpis .hba-kpi').nth(0)).toContainText('₹14,500');

    // Trigger HTTP 500 on filter change
    fail = true;
    await page.locator('#anSource').selectOption('Instagram');
    await expect(page.locator('#anError')).toBeVisible();
    await expect(page.locator('#anError')).toContainText(MOCK_ANALYTICS_RPC_ERROR.message);
    // Documented current app behavior: previous KPI data remains rendered on error
    await expect(page.locator('#anKpis .hba-kpi').nth(0)).toContainText('₹14,500');

    // Recover
    fail = false;
    await page.locator('#anSource').selectOption('Direct');
    await expect(page.locator('#anError')).toBeHidden();
    await expect(page.locator('#anKpis .hba-kpi').nth(0)).toContainText('₹14,500');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('I. network failure shows error banner and recovers cleanly when backend returns', async ({
    page,
    safetyGuard,
  }) => {
    let abortNext = true;
    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page, async (route) => {
      if (abortNext) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockBiAnalyticsResponse()),
      });
    });

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });
    await expect(page.locator('#anError')).toBeVisible();
    await expect(page.locator('#anError')).toContainText(/failed to fetch|network|error/i);

    abortNext = false;
    await page.locator('#anSource').selectOption('Google Search');
    await expect(page.locator('#anError')).toBeHidden();
    await expect(page.locator('#anKpis .hba-kpi').nth(0)).toContainText('₹14,500');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('J. malformed/incomplete response does not crash and documents undefined rendering gaps', async ({
    page,
    safetyGuard,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockIncompleteBiAnalyticsResponse()),
      });
    });

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });

    // No uncaught JS exception despite null summary & missing optional arrays
    await expect(page.locator('#anKpis .hba-kpi')).toHaveCount(6);
    await expect(page.locator('#anKpis .hba-kpi').nth(1)).toContainText('undefined completed · undefined pending');
    await expect(page.locator('#anKpis .hba-kpi').nth(4)).toContainText('undefined / undefined buyers');
    await expect(page.locator('#anChart')).toContainText('No session data in this date range');

    await page.locator('[data-an-tab="acquisition"]').click();
    await expect(page.locator('#anSourcesTable')).toContainText('E2E Partial Source');
    await expect(page.locator('#anSourcesTable')).toContainText('undefined%');
    await expect(page.locator('#anAiTable')).toContainText('No verified AI referral visits yet');

    await page.locator('[data-an-tab="audience"]').click();
    await expect(page.locator('#anDevices')).toContainText('No data in this period.');
    await expect(page.locator('#anBrowsers')).toContainText('No data in this period.');

    expect(pageErrors).toEqual([]);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('K. HTML/script strings across all analytics sections are escaped and never execute', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installAnalyticsMocks(page, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockInjectionBiAnalyticsResponse()),
      });
    });

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });

    await page.locator('[data-an-tab="acquisition"]').click();
    await expect(page.locator('#anSourcesTable')).toContainText('<img src=x onerror="window.__hblXssHit=true">E2E Src');
    await expect(page.locator('#anAiTable')).toContainText('<script>window.__hblXssHit=true</script>AI Bot');

    await page.locator('[data-an-tab="products"]').click();
    await expect(page.locator('#anProdSalesTable')).toContainText('<b>E2E Prod<img src=x onerror="window.__hblXssHit=true"></b>');
    await expect(page.locator('#anProdViewedTable')).toContainText('<i>Viewed<script>window.__hblXssHit=true</script></i>');
    // renderBars() normalizes '_' to ' ' before A.esc(), so "__hblXssHit" displays as "  hblXssHit"
    await expect(page.locator('#anCategoriesBody')).toContainText('<svg onload="window.  hblXssHit=true">CatX</svg>');

    await page.locator('[data-an-tab="audience"]').click();
    await expect(page.locator('#anDevices')).toContainText('<img src=x onerror="window.  hblXssHit=true">E2E Device');
    await expect(page.locator('#anBrowsers')).toContainText('<script>window.  hblXssHit=true</script>E2E Browser');

    const xssCheck = await page.evaluate(() => ({
      hit: Boolean((window as unknown as Record<string, unknown>).__hblXssHit),
      injectedNodes: document.querySelectorAll(
        '#anSourcesTable img, #anSourcesTable script, #anAiTable script, #anAiTable svg, #anProdSalesTable img, #anProdSalesTable script, #anProdSalesTable b, #anProdViewedTable i, #anProdViewedTable script, #anCategoriesBody svg, #anDevices img, #anBrowsers script',
      ).length,
    }));
    expect(xssCheck.hit).toBe(false);
    expect(xssCheck.injectedNodes).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('L. CSV export escapes quotes/commas/newlines, neutralizes formulas, handles empty data, and makes no requests', async ({
    page,
    safetyGuard,
  }) => {
    let useEmpty = false;
    await seedSyntheticAdminSession(page);
    const mocks = await installAnalyticsMocks(page, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          useEmpty ? mockEmptyBiAnalyticsResponse() : mockCsvSafetyBiAnalyticsResponse(),
        ),
      });
    });

    await page.goto('/admin/analytics', { waitUntil: 'networkidle' });
    await expect(page.locator('#anKpis .hba-kpi')).toHaveCount(6);

    const callsBeforeExport = mocks.analyticsCalls.length;
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#anExportBtn').click(),
    ]);
    expect(download.suggestedFilename()).toBe('honeybee-traffic-attribution.csv');
    const dlPath = await download.path();
    const csv = await fs.readFile(dlPath!, 'utf-8');

    expect(csv.startsWith('Source,Visitors,Views,Orders,Revenue INR,Conversion %\n')).toBe(true);
    expect(csv).toContain('"Direct, Organic",10,20,2,1000,20');
    expect(csv).toContain('"Quoted ""Source""\nLine2",5,8,1,500,20');
    expect(csv).toContain("'=CMD|' /C calc'!A0,1,1,0,0,0");
    expect(csv).toContain("'+1+1,2,3,0,0,0");
    expect(csv).toContain("'-2-3,3,4,0,0,0");
    expect(csv).toContain("'@SUM(A1:A2),4,5,0,0,0");
    expect(mocks.analyticsCalls).toHaveLength(callsBeforeExport);

    // Empty dataset CSV export
    useEmpty = true;
    await page.locator('#anSource').selectOption('Direct');
    await expect(page.locator('#anKpis .hba-kpi').nth(0)).toContainText('₹0');

    const [emptyDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#anExportBtn').click(),
    ]);
    const emptyCsv = await fs.readFile((await emptyDownload.path())!, 'utf-8');
    expect(emptyCsv).toBe('Source,Visitors,Views,Orders,Revenue INR,Conversion %');

    assertZeroEscapedTraffic(safetyGuard);
  });
});
