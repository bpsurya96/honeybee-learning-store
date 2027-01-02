import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_T38_IDS,
  mockAdminAllowlistRows,
  mockAdminBundleRules,
  mockAdminCoupons,
  mockAdminCouponUsages,
  mockAdminReviews,
  mockAdminSession,
  mockEmptyDashboardSummary,
  mockLoyaltyCustomers,
  mockLoyaltyTransactions,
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

interface T38MockOptions {
  isAdmin?: boolean;
  coupons?: Array<Record<string, unknown>>;
  usages?: Array<Record<string, unknown>>;
  combos?: Array<Record<string, unknown>>;
  bpCustomers?: Array<Record<string, unknown>>;
  bpTxs?: Array<Record<string, unknown>>;
  reviews?: Array<Record<string, unknown>>;
  couponsGetHandler?: (route: Route) => Promise<void>;
  couponsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  combosGetHandler?: (route: Route) => Promise<void>;
  combosWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  bpCustGetHandler?: (route: Route) => Promise<void>;
  bpCustWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  bpTxGetHandler?: (route: Route) => Promise<void>;
  reviewsGetHandler?: (route: Route) => Promise<void>;
  reviewsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  rpcHandler?: (name: string, route: Route, call: CapturedCall) => Promise<boolean>;
}

async function installT38Mocks(page: Page, opts: T38MockOptions = {}) {
  const calls = {
    isAdmin: 0,
    couponsGet: 0,
    couponsWrite: [] as CapturedCall[],
    combosGet: 0,
    combosWrite: [] as CapturedCall[],
    bpCustGet: 0,
    bpCustWrite: [] as CapturedCall[],
    bpTxGet: 0,
    reviewsGet: 0,
    reviewsWrite: [] as CapturedCall[],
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
    if (name === 'record_bee_points_transaction') {
      const b = (call.body || {}) as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ customer_id: b.p_customer_id, new_points: 350, delta: b.p_points_delta }),
      });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  await page.route(`${BASE}/rest/v1/coupons*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.couponsGet += 1;
      if (opts.couponsGetHandler) { await opts.couponsGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.coupons ?? mockAdminCoupons()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.couponsWrite.push(call);
    if (opts.couponsWriteHandler) { await opts.couponsWriteHandler(route, call); return; }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/coupon_usages*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.usages ?? mockAdminCouponUsages()) });
  });

  await page.route(`${BASE}/rest/v1/bundle_pricing_rules*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.combosGet += 1;
      if (opts.combosGetHandler) { await opts.combosGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.combos ?? mockAdminBundleRules()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.combosWrite.push(call);
    if (opts.combosWriteHandler) { await opts.combosWriteHandler(route, call); return; }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  for (const emptyTable of ['marketing_campaigns', 'referral_codes', 'abandoned_carts', 'automation_rules', 'automation_logs']) {
    await page.route(`${BASE}/rest/v1/${emptyTable}*`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });
  }

  await page.route(`${BASE}/rest/v1/store_settings*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ key: 'loyalty_rules', value_json: { points_per_100_inr: 10, expiry_enabled: false, redemption_channel: 'Cart Checkout' } }),
    });
  });

  await page.route(`${BASE}/rest/v1/bee_points_customers*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.bpCustGet += 1;
      if (opts.bpCustGetHandler) { await opts.bpCustGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.bpCustomers ?? mockLoyaltyCustomers()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.bpCustWrite.push(call);
    if (opts.bpCustWriteHandler) { await opts.bpCustWriteHandler(route, call); return; }
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: MOCK_T38_IDS.bpCreated }) });
  });

  await page.route(`${BASE}/rest/v1/bee_points_transactions*`, async (route) => {
    calls.bpTxGet += 1;
    if (opts.bpTxGetHandler) { await opts.bpTxGetHandler(route); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.bpTxs ?? mockLoyaltyTransactions()) });
  });

  await page.route(`${BASE}/rest/v1/customer_reviews*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.reviewsGet += 1;
      if (opts.reviewsGetHandler) { await opts.reviewsGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.reviews ?? mockAdminReviews()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.reviewsWrite.push(call);
    if (opts.reviewsWriteHandler) { await opts.reviewsWriteHandler(route, call); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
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

test.describe('T38 — Admin Marketing, Loyalty & Reviews (Mocked)', () => {
  test('A. unauthorized admin is denied across marketing, loyalty, and reviews with zero module reads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT38Mocks(page, { isAdmin: false });

    for (const routePath of ['/admin/marketing', '/admin/loyalty', '/admin/reviews']) {
      await page.goto(routePath, { waitUntil: 'networkidle' });
      await expect(page.locator('#hbaDeniedGate')).toBeVisible();
      await expect(page.locator('#hbaApp')).toBeHidden();
    }
    expect(calls.isAdmin).toBe(3);
    expect(calls.couponsGet).toBe(0);
    expect(calls.combosGet).toBe(0);
    expect(calls.bpCustGet).toBe(0);
    expect(calls.bpTxGet).toBe(0);
    expect(calls.reviewsGet).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. coupon listing renders KPIs (applied discount only), rows, search, and empty match state', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT38Mocks(page);

    await page.goto('/admin/marketing', { waitUntil: 'networkidle' });
    expect(calls.couponsGet).toBe(1);

    const kpis = page.locator('#mktStats .hba-kpi');
    await expect(kpis.nth(0)).toContainText('1'); // 1 active coupon
    await expect(kpis.nth(0)).toContainText('120'); // reverted ₹80 excluded
    await expect(kpis.nth(1)).toContainText('1'); // 1 active combo

    const rows = page.locator('#mktCouponsTable tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('E2ESAVE10');
    await expect(rows.nth(0)).toContainText('5 / 50');
    await expect(rows.nth(1)).toContainText('E2EFLAT50');
    await expect(rows.nth(1)).toContainText('Off');

    await page.locator('#hbaTopSearch').fill('theme_books');
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText('E2ESAVE10');

    await page.locator('#hbaTopSearch').fill('no-such-coupon');
    await expect(page.locator('#mktCouponsTable')).toContainText('No matching coupons');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. coupon create and edit send exact POST/PATCH payloads and guard double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let releasePost!: () => void;
    const postStarted = new Promise<void>((r) => { releasePost = r; });
    let resolvePost!: () => void;

    const calls = await installT38Mocks(page, {
      couponsWriteHandler: async (route, call) => {
        if (call.method === 'POST') {
          releasePost();
          await new Promise<void>((r) => { resolvePost = r; });
          await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      },
    });

    await page.goto('/admin/marketing', { waitUntil: 'networkidle' });
    await page.locator('#mktAddCouponBtn').click();
    await page.locator('#cfCode').fill('  e2enew20  ');
    await page.locator('#cfType').selectOption('percent');
    await page.locator('#cfVal').fill('20');
    await page.locator('#cfMin').fill('500');
    await page.locator('#cfMax').fill('200');
    await page.locator('#cfLim').fill('25');
    await page.locator('#cfCustLim').fill('2');
    await page.locator('#cfExp').fill('2027-06-30');
    await page.locator('#cfCat').selectOption('ocean_kits');
    await page.locator('#cfDesc').fill('Summer E2E promo');
    await page.locator('#cfFirst').check();

    const saveBtn = page.locator('#cpForm button[type="submit"]');
    await saveBtn.click();
    await postStarted;
    await expect(saveBtn).toBeDisabled();
    await page.locator('#cpForm').dispatchEvent('submit');
    resolvePost();

    await expect(page.locator('#hbaToast')).toContainText('Coupon saved!');
    expect(calls.couponsWrite).toHaveLength(1);
    expect(calls.couponsWrite[0].method).toBe('POST');
    expect(calls.couponsWrite[0].body).toEqual({
      code: 'E2ENEW20',
      description: 'Summer E2E promo',
      discount_type: 'percent',
      discount_value: 20,
      min_order_amount: 500,
      max_discount: 200,
      usage_limit: 25,
      per_customer_limit: 2,
      category_slug: 'ocean_kits',
      expires_at: '2027-06-30T23:59:59+05:30',
      is_first_order_only: true,
      is_active: true,
    });

    // Edit existing coupon
    await page.locator('[data-cp-edit="E2ESAVE10"]').click();
    await page.locator('#cfVal').fill('15');
    await page.locator('#cpForm button[type="submit"]').click();
    await expect.poll(() => calls.couponsWrite.length).toBe(2);
    expect(calls.couponsWrite[1].method).toBe('PATCH');
    expect(calls.couponsWrite[1].url).toContain('code=eq.E2ESAVE10');
    expect((calls.couponsWrite[1].body as Record<string, unknown>).discount_value).toBe(15);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. coupon validation rejects whitespace, duplicates, value <= 0, percent > 100, and negative min order', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT38Mocks(page);

    await page.goto('/admin/marketing', { waitUntil: 'networkidle' });
    await page.locator('#mktAddCouponBtn').click();
    await page.evaluate(() => { (document.getElementById('cpForm') as HTMLFormElement).noValidate = true; });
    const submit = page.locator('#cpForm button[type="submit"]');

    await page.locator('#cfCode').fill('   ');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Coupon code is required.');

    await page.locator('#cfCode').fill('e2esave10');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('already exists');

    await page.locator('#cfCode').fill('E2EVALID1');
    await page.locator('#cfVal').fill('0');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Discount value must be greater than zero.');

    await page.locator('#cfVal').fill('120');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('cannot exceed 100%');

    await page.locator('#cfVal').fill('10');
    await page.locator('#cfMin').fill('-5');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Minimum order amount must be 0 or greater.');

    expect(calls.couponsWrite).toHaveLength(0);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. coupon GET 500 error renders alert with Retry recovery and failed save preserves inputs', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failGet = true;
    const calls = await installT38Mocks(page, {
      couponsGetHandler: async (route) => {
        if (failGet) {
          failGet = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Coupons DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminCoupons()) });
      },
      couponsWriteHandler: async (route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Save coupon failed' }) });
      },
    });

    await page.goto('/admin/marketing', { waitUntil: 'networkidle' });
    await expect(page.locator('#mktCouponsTable')).toContainText('Coupons DB down');
    await expect(page.locator('#mktStats .hba-kpi').nth(0)).toContainText('—');

    await page.locator('#mktCouponsTable [data-mkt-retry]').click();
    await expect.poll(() => calls.couponsGet).toBe(2);
    await expect(page.locator('#mktCouponsTable')).toContainText('E2ESAVE10');

    await page.locator('#mktAddCouponBtn').click();
    await page.locator('#cfCode').fill('E2EFAILCP');
    await page.locator('#cfDesc').fill('Keep this text');
    await page.locator('#cpForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Save coupon failed');
    await expect(page.locator('#cfCode')).toHaveValue('E2EFAILCP');
    await expect(page.locator('#cfDesc')).toHaveValue('Keep this text');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. bundle pricing lists tiers, creates/edits exact payloads, and deletes with confirmation', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT38Mocks(page);

    await page.goto('/admin/marketing#combos', { waitUntil: 'networkidle' });
    await expect(page.locator('#mktCombosTable tbody tr')).toHaveCount(2);
    await expect(page.locator('#mktCombosTable')).toContainText('3 Books Standard Combo');

    await page.locator('#mktAddComboBtn').click();
    await page.locator('#cbfLabel').fill('8 Books Standard Combo');
    await page.locator('#cbfCat').selectOption('divine_stories');
    await page.locator('#cbfEd').selectOption('standard');
    await page.locator('#cbfQty').fill('8');
    await page.locator('#cbfPrice').fill('549');
    await page.locator('#cbfSave').fill('51');
    await page.locator('#cbfSort').fill('30');
    await page.locator('#cbfNotes').fill('8 x 75 -> 549');
    await page.locator('#cbForm button[type="submit"]').click();

    await expect.poll(() => calls.combosWrite.length).toBe(1);
    expect(calls.combosWrite[0].method).toBe('POST');
    expect(calls.combosWrite[0].body).toEqual({
      category_slug: 'divine_stories',
      edition_type: 'standard',
      label: '8 Books Standard Combo',
      min_qty: 8,
      combo_price: 549,
      savings_hint: 51,
      notes: '8 x 75 -> 549',
      sort_order: 30,
      is_active: true,
    });

    // Edit combo rule
    await page.locator(`[data-cb-edit="${MOCK_T38_IDS.combo1}"]`).click();
    await page.locator('#cbfPrice').fill('210');
    await page.locator('#cbForm button[type="submit"]').click();
    await expect.poll(() => calls.combosWrite.length).toBe(2);
    expect(calls.combosWrite[1].method).toBe('PATCH');
    expect(calls.combosWrite[1].url).toContain(`id=eq.${MOCK_T38_IDS.combo1}`);

    // Delete combo rule via confirm dialog
    await page.locator(`[data-cb-del="${MOCK_T38_IDS.combo2}"]`).click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.combosWrite.length).toBe(3);
    expect(calls.combosWrite[2].method).toBe('DELETE');
    expect(calls.combosWrite[2].url).toContain(`id=eq.${MOCK_T38_IDS.combo2}`);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. bundle pricing rejects invalid qty/price/duplicate rules and recovers from GET 500', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failGet = true;
    const calls = await installT38Mocks(page, {
      combosGetHandler: async (route) => {
        if (failGet) {
          failGet = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Combos DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminBundleRules()) });
      },
    });

    await page.goto('/admin/marketing#combos', { waitUntil: 'networkidle' });
    await expect(page.locator('#mktCombosTable')).toContainText('Combos DB down');
    await expect(page.locator('#mktStats .hba-kpi').nth(1)).toContainText('—');

    await page.locator('#mktCombosTable [data-mkt-retry]').click();
    await expect.poll(() => calls.combosGet).toBe(2);
    await expect(page.locator('#mktCombosTable')).toContainText('3 Books Standard Combo');

    await page.locator('#mktAddComboBtn').click();
    await page.evaluate(() => { (document.getElementById('cbForm') as HTMLFormElement).noValidate = true; });
    const submit = page.locator('#cbForm button[type="submit"]');

    await page.locator('#cbfLabel').fill('   ');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Rule label is required.');

    await page.locator('#cbfLabel').fill('Bad Qty');
    await page.locator('#cbfQty').fill('1');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('between 2 and 100');

    await page.locator('#cbfQty').fill('4');
    await page.locator('#cbfPrice').fill('-10');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Combo price must be 0 or greater.');

    // Duplicate (divine_stories, standard, 3)
    await page.locator('#cbfPrice').fill('200');
    await page.locator('#cbfQty').fill('3');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('already exists for divine_stories / standard / qty 3');

    expect(calls.combosWrite).toHaveLength(0);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('H. Bee Points renders balances, ledger filter, history drawer, rules tab, and records exact RPC + opening balance', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT38Mocks(page);

    await page.goto('/admin/loyalty', { waitUntil: 'networkidle' });
    const kpis = page.locator('#bpStats .hba-kpi');
    await expect(kpis.nth(0)).toContainText('2');
    await expect(kpis.nth(1)).toContainText('350 pts');
    await expect(kpis.nth(2)).toContainText('350 pts');
    await expect(kpis.nth(3)).toContainText('50 pts');
    await expect(kpis.nth(4)).toContainText('2');

    // History drawer
    await page.locator(`[data-bp-hist="${MOCK_T38_IDS.bpCust1}"]`).click();
    await expect(page.locator('#hbaDrawer')).toContainText('Synthetic order earn');
    await expect(page.locator('#hbaDrawer')).toContainText('Synthetic redemption');
    await page.locator('#hbaDrawerClose').click();

    // Transaction Ledger tab + filter
    await page.locator('[data-bp-tab="transactions"]').click();
    await expect(page).toHaveURL(/#transactions$/);
    await expect(page.locator('#bpTxTable tbody tr')).toHaveCount(2);
    await page.locator('#bpTxTypeFilter').selectOption('redeem');
    await expect(page.locator('#bpTxTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#bpTxTable')).toContainText('-50');

    // Rules tab
    await page.locator('[data-bp-tab="rules"]').click();
    await expect(page.locator('#bpRulesBox')).toContainText('10 Bee Points per');

    // Add Customer with opening points -> insert + earn RPC
    await page.locator('[data-bp-tab="customers"]').click();
    await page.locator('#bpAddCustBtn').click();
    await page.locator('#bcName').fill('E2E New Loyalty');
    await page.locator('#bcMob').fill('9000000499');
    await page.locator('#bcEmail').fill('e2e-newbp@example.test');
    await page.locator('#bcPts').fill('75');
    await page.locator('#bpNewCustForm button[type="submit"]').click();

    await expect(page.locator('#hbaToast')).toContainText('Bee Points customer created');
    expect(calls.bpCustWrite).toHaveLength(1);
    expect(calls.bpCustWrite[0].body).toEqual({
      name: 'E2E New Loyalty',
      mobile: '9000000499',
      email: 'e2e-newbp@example.test',
      points: 0,
    });
    const txRpcs = calls.rpcs.filter((r) => r.name === 'record_bee_points_transaction');
    expect(txRpcs).toHaveLength(1);
    expect(txRpcs[0].body).toEqual({
      p_customer_id: MOCK_T38_IDS.bpCreated,
      p_tx_type: 'earn',
      p_points_delta: 75,
      p_notes: 'Opening balance',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('I. Bee Points validates zero/blank tx, preserves form on insufficient balance, guards double-click, and recovers from GET 500', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failGet = true;
    let failFirstTx = true;
    let releaseSecond!: () => void;
    const secondStarted = new Promise<void>((r) => { releaseSecond = r; });
    let resolveSecond!: () => void;

    const calls = await installT38Mocks(page, {
      bpCustGetHandler: async (route) => {
        if (failGet) {
          failGet = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Loyalty DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockLoyaltyCustomers()) });
      },
      bpTxGetHandler: async (route) => {
        if (failGet) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Tx DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockLoyaltyTransactions()) });
      },
      rpcHandler: async (name, route, call) => {
        if (name !== 'record_bee_points_transaction') return false;
        if (failFirstTx) {
          failFirstTx = false;
          await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Insufficient Bee Points balance' }) });
          return true;
        }
        releaseSecond();
        await new Promise<void>((r) => { resolveSecond = r; });
        const b = (call.body || {}) as Record<string, unknown>;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ customer_id: b.p_customer_id, new_points: 20, delta: b.p_points_delta }) });
        return true;
      },
    });

    await page.goto('/admin/loyalty', { waitUntil: 'networkidle' });
    await expect(page.locator('#bpCustTable')).toContainText('Loyalty DB down');
    await expect(page.locator('#bpStats .hba-kpi').nth(0)).toContainText('—');

    await page.locator('#bpCustTable [data-bp-retry]').click();
    await expect.poll(() => calls.bpCustGet).toBe(2);
    await expect(page.locator('#bpCustTable')).toContainText('E2E Loyalty Parent One');

    await page.locator(`[data-bp-tx="${MOCK_T38_IDS.bpCust2}"]`).click();
    await page.evaluate(() => { (document.getElementById('bpTxForm') as HTMLFormElement).noValidate = true; });
    const submit = page.locator('#bpTxForm button[type="submit"]');

    await page.locator('#txType').selectOption('redeem');
    await page.locator('#txPts').fill('0');
    await page.locator('#txNotes').fill('Zero test');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('non-zero whole number');

    await page.locator('#txPts').fill('100');
    await page.locator('#txNotes').fill('   ');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Reason / notes are required.');
    expect(calls.rpcs.filter((r) => r.name === 'record_bee_points_transaction')).toHaveLength(0);

    // Server insufficient balance error preserves input
    await page.locator('#txNotes').fill('Redeem attempt');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Insufficient Bee Points balance');
    await expect(page.locator('#txPts')).toHaveValue('100');
    await expect(page.locator('#txNotes')).toHaveValue('Redeem attempt');

    // Valid redeem with rapid double-click guard
    await page.locator('#txPts').fill('30');
    await submit.click();
    await secondStarted;
    await expect(submit).toBeDisabled();
    await page.locator('#bpTxForm').dispatchEvent('submit');
    resolveSecond();

    await expect(page.locator('#hbaToast')).toContainText('Transaction recorded');
    const txRpcs = calls.rpcs.filter((r) => r.name === 'record_bee_points_transaction');
    expect(txRpcs).toHaveLength(2);
    expect(txRpcs[1].body).toEqual({
      p_customer_id: MOCK_T38_IDS.bpCust2,
      p_tx_type: 'redeem',
      p_points_delta: 30,
      p_order_amount: 0,
      p_order_ref: null,
      p_notes: 'Redeem attempt',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('J. reviews listing renders KPIs, filters, and approves/rejects/features with exact PATCH payloads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT38Mocks(page);

    await page.goto('/admin/reviews', { waitUntil: 'networkidle' });
    const kpis = page.locator('#revStats .hba-kpi');
    await expect(kpis.nth(0)).toContainText('3');
    await expect(kpis.nth(1)).toContainText('1');
    await expect(kpis.nth(2)).toContainText('1');
    await expect(kpis.nth(3)).toContainText('1');
    await expect(kpis.nth(4)).toContainText('4.00');

    await page.locator('#revStatusFilter').selectOption('pending');
    await expect(page.locator('#revTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#revTable')).toContainText('E2E Pending Parent');

    await page.locator('#revStatusFilter').selectOption('featured');
    await expect(page.locator('#revTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#revTable')).toContainText('E2E Approved Parent');

    await page.locator('#revStatusFilter').selectOption('all');
    await page.locator('#revCatFilter').selectOption('divine');
    await expect(page.locator('#revTable tbody tr')).toHaveCount(1);

    // Approve pending review via row button
    await page.locator(`[data-r-act="approve"][data-r-id="${MOCK_T38_IDS.revPending}"]`).click();
    await expect.poll(() => calls.reviewsWrite.length).toBe(1);
    expect(calls.reviewsWrite[0].method).toBe('PATCH');
    expect(calls.reviewsWrite[0].url).toContain(`id=eq.${MOCK_T38_IDS.revPending}`);
    expect(calls.reviewsWrite[0].body).toMatchObject({
      status: 'approved',
      moderated_by: MOCK_ADMIN_USER.email,
    });

    // Reject via drawer button clears is_featured
    await page.locator(`[data-r-view="${MOCK_T38_IDS.revPending}"]`).click();
    await page.locator('#rdReject').click();
    await expect.poll(() => calls.reviewsWrite.length).toBe(2);
    expect(calls.reviewsWrite[1].body).toMatchObject({
      status: 'rejected',
      is_featured: false,
      moderated_by: MOCK_ADMIN_USER.email,
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('K. review GET 500 recovers via Retry, moderation HTTP 500 surfaces toast, and guards double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failGet = true;
    let failFirstPatch = true;
    let releaseSecond!: () => void;
    const secondStarted = new Promise<void>((r) => { releaseSecond = r; });
    let resolveSecond!: () => void;

    const calls = await installT38Mocks(page, {
      reviewsGetHandler: async (route) => {
        if (failGet) {
          failGet = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Reviews DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminReviews()) });
      },
      reviewsWriteHandler: async (route) => {
        if (failFirstPatch) {
          failFirstPatch = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Moderation update failed' }) });
          return;
        }
        releaseSecond();
        await new Promise<void>((r) => { resolveSecond = r; });
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      },
    });

    await page.goto('/admin/reviews', { waitUntil: 'networkidle' });
    await expect(page.locator('#revTable')).toContainText('Reviews DB down');
    await expect(page.locator('#revStats .hba-kpi')).toHaveCount(0);

    await page.locator('#revRetryBtn').click();
    await expect.poll(() => calls.reviewsGet).toBe(2);
    await expect(page.locator('#revTable')).toContainText('E2E Pending Parent');

    const approveBtn = page.locator(`[data-r-act="approve"][data-r-id="${MOCK_T38_IDS.revPending}"]`);
    await approveBtn.click();
    await expect(page.locator('#hbaToast')).toContainText('Moderation update failed');
    await expect(approveBtn).toBeEnabled();

    await approveBtn.click();
    await secondStarted;
    await expect(approveBtn).toBeDisabled();
    await approveBtn.click({ force: true });
    resolveSecond();

    await expect(page.locator('#hbaToast')).toContainText('Review updated');
    expect(calls.reviewsWrite).toHaveLength(2);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('L. escapes HTML/script injection across T38 modules, blocks javascript: media links, and handles malformed ratings', async ({
    page,
    safetyGuard,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, boolean>).__hblXssHit = false;
    });
    await seedSyntheticAdminSession(page);
    const xss = '<img src="x" onerror="window.__hblXssHit=true"><script>window.__hblXssHit=true</script>';

    await installT38Mocks(page, {
      coupons: [{ ...mockAdminCoupons()[0], description: xss }],
      combos: [{ ...mockAdminBundleRules()[0], label: xss, notes: xss }],
      bpCustomers: [{ ...mockLoyaltyCustomers()[0], name: xss, email: xss }],
      bpTxs: [{ ...mockLoyaltyTransactions()[0], notes: xss }],
      reviews: [
        { ...mockAdminReviews()[0], name: xss, location: xss, parent_quote: xss, open_feedback: xss, overall_rating: 'bad' },
        { ...mockAdminReviews()[1], media_link: 'javascript:window.__hblXssHit=true' },
      ],
    });

    await page.goto('/admin/marketing', { waitUntil: 'networkidle' });
    await expect(page.locator('#mktCouponsTable')).toContainText('<img');
    await page.locator('[data-mkt-tab="combos"]').click();
    await expect(page.locator('#mktCombosTable')).toContainText('<img');
    await expect(page.locator('#mktCouponsTable img, #mktCombosTable img')).toHaveCount(0);

    await page.goto('/admin/loyalty', { waitUntil: 'networkidle' });
    await expect(page.locator('#bpCustTable')).toContainText('<img');
    await page.locator('[data-bp-tab="transactions"]').click();
    await expect(page.locator('#bpTxTable')).toContainText('<img');
    await expect(page.locator('#bpCustTable img, #bpTxTable img')).toHaveCount(0);

    await page.goto('/admin/reviews', { waitUntil: 'networkidle' });
    await expect(page.locator('#revTable')).toContainText('<img');
    await expect(page.locator('#revTable tbody tr').nth(0)).toContainText('— / 5');
    // https:// media link rendered safely; javascript: link omitted!
    await page.locator(`[data-r-view="${MOCK_T38_IDS.revPending}"]`).click();
    const validLink = page.locator('#hbaDrawer a:has-text("View Submitted Media")');
    await expect(validLink).toHaveAttribute('href', 'https://example.test/review-photo.jpg');
    await expect(validLink).toHaveAttribute('rel', 'noopener noreferrer');
    await page.locator('#hbaDrawerClose').click();

    await page.locator(`[data-r-view="${MOCK_T38_IDS.revApproved}"]`).click();
    await expect(page.locator('#hbaDrawer a:has-text("View Submitted Media")')).toHaveCount(0);

    const hit = await page.evaluate(() => (window as unknown as Record<string, boolean>).__hblXssHit);
    expect(hit).toBe(false);
    await expect(page.locator('#revTable img, #hbaDrawer img')).toHaveCount(0);
    await expect(page.locator('#revTable script, #hbaDrawer script')).toHaveCount(0);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
