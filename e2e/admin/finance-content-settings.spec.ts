import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_T39_IDS,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockAllowlistDirectory,
  mockContentCategories,
  mockEmptyDashboardSummary,
  mockFinanceOrderExpenses,
  mockFinanceOrders,
  mockOperatingExpenses,
  mockSiteContentRows,
  mockStoreSettingsRows,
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

interface T39MockOptions {
  isAdmin?: boolean;
  isOwner?: boolean;
  finOrders?: Array<Record<string, unknown>>;
  finOrderExpenses?: Array<Record<string, unknown>>;
  opex?: Array<Record<string, unknown>>;
  siteContent?: Array<Record<string, unknown>>;
  categories?: Array<Record<string, unknown>>;
  storeSettings?: Array<Record<string, unknown>>;
  allowlist?: Array<Record<string, unknown>>;
  finOrdersGetHandler?: (route: Route) => Promise<void>;
  opexGetHandler?: (route: Route) => Promise<void>;
  opexWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  contentGetHandler?: (route: Route) => Promise<void>;
  contentWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  catsGetHandler?: (route: Route) => Promise<void>;
  settingsGetHandler?: (route: Route) => Promise<void>;
  settingsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  storageHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  rpcHandler?: (name: string, route: Route, call: CapturedCall) => Promise<boolean>;
}

async function installT39Mocks(page: Page, opts: T39MockOptions = {}) {
  const calls = {
    isAdmin: 0,
    isOwner: 0,
    finOrdersGet: 0,
    opexGet: 0,
    opexWrite: [] as CapturedCall[],
    contentGet: 0,
    contentWrite: [] as CapturedCall[],
    catsGet: 0,
    catsWrite: [] as CapturedCall[],
    settingsGet: 0,
    settingsWrite: [] as CapturedCall[],
    allowlistGet: 0,
    storage: [] as CapturedCall[],
    rpcs: [] as Array<CapturedCall & { name: string }>,
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_ADMIN_USER) });
  });

  await page.route(`${BASE}/functions/v1/**`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ has_bot_token: true, cron_secret_configured: true, channel_secrets: { orders: true } }),
    });
  });

  await page.route(`${BASE}/storage/v1/**`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: route.request().postData() ? '[binary]' : null };
    calls.storage.push(call);
    if (opts.storageHandler) {
      await opts.storageHandler(route, call);
      return;
    }
    if (call.url.includes('/object/sign/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ signedURL: '/object/sign/expense-receipts/receipts/2027-01-02/e2e-paper.pdf?token=mock-token' }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: 'expense-receipts/mock.pdf' }) });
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
      calls.isOwner += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.isOwner ?? true) });
      return;
    }
    if (name === 'get_v2_dashboard_summary') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockEmptyDashboardSummary(30)) });
      return;
    }
    if (opts.rpcHandler && (await opts.rpcHandler(name, route, call))) return;
    if (name === 'admin_manage_allowlist') {
      const b = (call.body || {}) as Record<string, unknown>;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: b.p_action, email: b.p_email }) });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    calls.allowlistGet += 1;
    const rows = route.request().url().includes('role')
      ? (opts.allowlist ?? mockAllowlistDirectory())
      : mockAdminAllowlistRows();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });

  await page.route(`${BASE}/rest/v1/orders*`, async (route) => {
    calls.finOrdersGet += 1;
    if (opts.finOrdersGetHandler) { await opts.finOrdersGetHandler(route); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.finOrders ?? mockFinanceOrders()) });
  });

  await page.route(`${BASE}/rest/v1/order_expenses*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.finOrderExpenses ?? mockFinanceOrderExpenses()) });
  });

  await page.route(`${BASE}/rest/v1/operating_expenses*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.opexGet += 1;
      if (opts.opexGetHandler) { await opts.opexGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.opex ?? mockOperatingExpenses()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.opexWrite.push(call);
    if (opts.opexWriteHandler) { await opts.opexWriteHandler(route, call); return; }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/site_content*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.contentGet += 1;
      if (opts.contentGetHandler) { await opts.contentGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.siteContent ?? mockSiteContentRows()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.contentWrite.push(call);
    if (opts.contentWriteHandler) { await opts.contentWriteHandler(route, call); return; }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/product_categories*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.catsGet += 1;
      if (opts.catsGetHandler) { await opts.catsGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.categories ?? mockContentCategories()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.catsWrite.push(call);
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/store_settings*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.settingsGet += 1;
      if (opts.settingsGetHandler) { await opts.settingsGetHandler(route); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.storeSettings ?? mockStoreSettingsRows()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.settingsWrite.push(call);
    if (opts.settingsWriteHandler) { await opts.settingsWriteHandler(route, call); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/telegram_notifications*`, async (route) => {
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

test.describe('T39 — Admin Finance, Content & Settings (Mocked)', () => {
  test('A. finance page loads and calculates accurate P&L KPIs across tabs', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    await installT39Mocks(page);

    await page.goto('/admin/finance', { waitUntil: 'networkidle' });
    await page.locator('[data-fin-preset="all"]').click();

    // Gross 1000 - disc 100 + ship 80 + pack 20 = 1000; COGS = 350; Contrib = 650; OpEx = 350; Profit = 300
    const kpis = page.locator('#finStats .hba-kpi');
    await expect(kpis.nth(0)).toContainText('1,000');
    await expect(kpis.nth(1)).toContainText('350');
    await expect(kpis.nth(2)).toContainText('650');
    await expect(kpis.nth(3)).toContainText('350');
    await expect(kpis.nth(4)).toContainText('300');

    await page.locator('[data-fin-tab="orders"]').click();
    await expect(page.locator('#finOrdersTable')).toContainText('HB-20270102-FN01');
    await page.locator('[data-fin-tab="products"]').click();
    await expect(page.locator('#finProductsTable')).toContainText('E2E Finance Book');
    await page.locator('[data-fin-tab="expenses"]').click();
    await expect(page.locator('#finExpTable tbody tr')).toHaveCount(2);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. finance expense search, category filter, and date filtering narrow rows accurately', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    await installT39Mocks(page);

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('[data-fin-preset="all"]').click();
    await expect(page.locator('#finExpTable tbody tr')).toHaveCount(2);

    await page.locator('#finExpCatFilter').selectOption('paper');
    await expect(page.locator('#finExpTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#finExpTable')).toContainText('E2E A4 Paper Bundle');

    await page.locator('#finExpCatFilter').selectOption('all');
    await page.locator('#hbaTopSearch').fill('Instagram');
    await expect(page.locator('#finExpTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#finExpTable')).toContainText('E2E Instagram Ad Spend');

    await page.locator('#hbaTopSearch').fill('');
    await page.locator('#finDateFrom').fill('2027-01-02');
    await page.locator('#finDateTo').fill('2027-01-02');
    await expect(page.locator('#finExpTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#finExpTable')).toContainText('E2E A4 Paper Bundle');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. finance expense create, edit, and delete send exact payloads and clean up receipt', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT39Mocks(page);

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('[data-fin-preset="all"]').click();

    await page.locator('#finAddExpBtn').click();
    await page.locator('#feDate').fill('2027-01-02');
    await page.locator('#feCat').selectOption('ink_toner');
    await page.locator('#feDesc').fill('  E2E Black Ink Bottle  ');
    await page.locator('#feAmt').fill('499.5');
    await page.locator('#fePay').selectOption('bank_transfer');
    await page.locator('#feVendor').fill('E2E Ink Supply');
    await page.locator('#finOpexForm button[type="submit"]').click();

    await expect.poll(() => calls.opexWrite.length).toBe(1);
    expect(calls.opexWrite[0].method).toBe('POST');
    expect(calls.opexWrite[0].body).toMatchObject({
      expense_date: '2027-01-02',
      category: 'ink_toner',
      description: 'E2E Black Ink Bottle',
      amount: 499.5,
      payment_method: 'bank_transfer',
      vendor: 'E2E Ink Supply',
      created_by: MOCK_ADMIN_USER.email,
    });

    // Edit existing expense
    await page.locator(`[data-edit-exp="${MOCK_T39_IDS.opex2}"]`).click();
    await page.locator('#feAmt').fill('150');
    await page.locator('#finOpexForm button[type="submit"]').click();
    await expect.poll(() => calls.opexWrite.length).toBe(2);
    expect(calls.opexWrite[1].method).toBe('PATCH');
    expect(calls.opexWrite[1].url).toContain(`id=eq.${MOCK_T39_IDS.opex2}`);

    // Delete expense with receipt removes DB row and calls mocked Storage remove
    await page.locator(`[data-del-exp="${MOCK_T39_IDS.opex1}"]`).click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.opexWrite.length).toBe(3);
    expect(calls.opexWrite[2].method).toBe('DELETE');
    await expect.poll(() => calls.storage.some((s) => s.method === 'DELETE' && s.url.includes('expense-receipts'))).toBe(true);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. finance expense validation rejects invalid date, whitespace description, and negative amount', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT39Mocks(page);

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('#finAddExpBtn').click();
    await page.evaluate(() => { (document.getElementById('finOpexForm') as HTMLFormElement).noValidate = true; });
    const submit = page.locator('#finOpexForm button[type="submit"]');

    await page.locator('#feDate').fill('');
    await page.locator('#feDesc').fill('Test');
    await page.locator('#feAmt').fill('100');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Enter a valid expense date.');

    await page.locator('#feDate').fill('2027-01-02');
    await page.locator('#feDesc').fill('   ');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Description is required.');

    await page.locator('#feDesc').fill('Valid Desc');
    await page.locator('#feAmt').fill('-25');
    await submit.click();
    await expect(page.locator('#hbaToast')).toContainText('Amount must be 0 or greater.');

    expect(calls.opexWrite).toHaveLength(0);
    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. finance GET 500 error shows placeholder KPIs and recovers on Retry', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    let failOpex = true;
    const calls = await installT39Mocks(page, {
      opexGetHandler: async (route) => {
        if (failOpex) {
          failOpex = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'OpEx DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockOperatingExpenses()) });
      },
    });

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('[data-fin-preset="all"]').click();
    await expect(page.locator('#finExpTable')).toContainText('OpEx DB down');
    await expect(page.locator('#finStats .hba-kpi').nth(3)).toContainText('—');
    await expect(page.locator('#finStats .hba-kpi').nth(4)).toContainText('—');

    await page.locator('#finExpTable [data-fin-retry]').click();
    await expect.poll(() => calls.opexGet).toBe(2);
    await expect(page.locator('#finExpTable')).toContainText('E2E A4 Paper Bundle');
    await expect(page.locator('#finStats .hba-kpi').nth(3)).toContainText('350');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. finance receipt upload validates MIME/size and uploads strictly to mocked private bucket', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT39Mocks(page);

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('#finAddExpBtn').click();
    await page.locator('#feDate').fill('2027-01-02');
    await page.locator('#feDesc').fill('Receipt test expense');
    await page.locator('#feAmt').fill('120');

    // Reject disallowed MIME / extension
    await page.locator('#feReceipt').setInputFiles({
      name: 'evil.exe',
      mimeType: 'application/x-msdownload',
      buffer: Buffer.from('fake-exe'),
    });
    await page.locator('#finOpexForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Only JPEG, PNG, WebP, or PDF receipts are allowed.');
    expect(calls.storage).toHaveLength(0);
    expect(calls.opexWrite).toHaveLength(0);

    // Valid PDF receipt uploads to mocked expense-receipts bucket
    await page.locator('#feReceipt').setInputFiles({
      name: 'e2e-invoice.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 mock'),
    });
    await page.locator('#finOpexForm button[type="submit"]').click();
    await expect.poll(() => calls.storage.length).toBe(1);
    expect(calls.storage[0].method).toBe('POST');
    expect(calls.storage[0].url).toContain('/storage/v1/object/expense-receipts/receipts/2027-01-02/');
    await expect.poll(() => calls.opexWrite.length).toBe(1);
    expect((calls.opexWrite[0].body as Record<string, unknown>).receipt_name).toBe('e2e-invoice.pdf');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. finance receipt preview uses private signed URL and handles signing errors gracefully', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    let failSign = false;
    await page.addInitScript(() => {
      (window as unknown as Record<string, string[]>).__openedUrls = [];
      window.open = ((u?: string | URL) => {
        (window as unknown as Record<string, string[]>).__openedUrls.push(String(u || ''));
        return null;
      }) as typeof window.open;
    });
    await installT39Mocks(page, {
      storageHandler: async (route) => {
        if (failSign) {
          await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Access denied' }) });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ signedURL: '/object/sign/expense-receipts/receipts/2027-01-02/e2e-paper.pdf?token=mock-token' }),
        });
      },
    });

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('[data-fin-preset="all"]').click();

    await page.locator('[data-view-rcpt]').click();
    await expect.poll(async () => page.evaluate(() => (window as unknown as Record<string, string[]>).__openedUrls.length)).toBe(1);
    const opened = await page.evaluate(() => (window as unknown as Record<string, string[]>).__openedUrls[0]);
    expect(opened).toContain('/object/sign/expense-receipts/');
    expect(opened).not.toContain('/object/public/');

    failSign = true;
    await page.locator('[data-view-rcpt]').click();
    await expect(page.locator('#hbaToast')).toContainText('Could not open receipt:');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('H. CMS content lists hero slides, promo banner, section headers, and collection banners', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    await installT39Mocks(page);

    await page.goto('/admin/content', { waitUntil: 'networkidle' });
    await expect(page.locator('#cntHeroList')).toContainText('E2E Hero Learning Books');

    await page.locator('[data-cnt-tab="promo"]').click();
    await expect(page).toHaveURL(/#promo$/);
    await expect(page.locator('#pmText')).toHaveValue('Use E2ESAVE10 for 10% off!');

    await page.locator('[data-cnt-tab="sections"]').click();
    await expect(page.locator('#cntSectionsBody')).toContainText('section_themes');

    await page.locator('[data-cnt-tab="categories"]').click();
    await expect(page.locator('#cntCategoriesBody')).toContainText('Theme Based Books');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('I. CMS content hero create/edit/delete, promo upsert, and section update send exact payloads', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT39Mocks(page);

    await page.goto('/admin/content', { waitUntil: 'networkidle' });
    await page.locator('#cntAddHeroBtn').click();
    await page.locator('#hdTitle').fill('E2E New Slide');
    await page.locator('#hdCtaU').fill('/theme-books.html');
    await page.locator('#hdSave').click();
    await expect.poll(() => calls.contentWrite.length).toBe(1);
    expect(calls.contentWrite[0].method).toBe('POST');
    expect(calls.contentWrite[0].body).toMatchObject({
      content_type: 'hero_slide',
      title: 'E2E New Slide',
      cta_url: '/theme-books.html',
      updated_by: MOCK_ADMIN_USER.email,
    });

    await page.locator(`[data-hero-del="${MOCK_T39_IDS.hero1}"]`).click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.contentWrite.length).toBe(2);
    expect(calls.contentWrite[1].method).toBe('DELETE');

    await page.locator('[data-cnt-tab="promo"]').click();
    await page.locator('#pmText').fill('Updated Promo Copy');
    await page.locator('#promoForm button[type="submit"]').click();
    await expect.poll(() => calls.contentWrite.length).toBe(3);
    expect((calls.contentWrite[2].body as Record<string, unknown>).subtitle).toBe('Updated Promo Copy');

    await page.locator('[data-cnt-tab="sections"]').click();
    await page.locator(`[data-sec-title="${MOCK_T39_IDS.sec1}"]`).fill('Updated Section Title');
    await page.locator(`[data-sec-save="${MOCK_T39_IDS.sec1}"]`).click();
    await expect.poll(() => calls.contentWrite.length).toBe(4);
    expect(calls.contentWrite[3].method).toBe('PATCH');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('J. CMS validates invalid title/CTA URL/card limit and recovers from GET 500 errors', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    let failGet = true;
    const calls = await installT39Mocks(page, {
      contentGetHandler: async (route) => {
        if (failGet) {
          failGet = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'CMS DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockSiteContentRows()) });
      },
    });

    await page.goto('/admin/content', { waitUntil: 'networkidle' });
    await expect(page.locator('#cntHeroList')).toContainText('CMS DB down');
    await page.locator('#cntHeroList [data-cnt-retry]').click();
    await expect.poll(() => calls.contentGet).toBe(2);
    await expect(page.locator('#cntHeroList')).toContainText('E2E Hero Learning Books');

    await page.locator('#cntAddHeroBtn').click();
    await page.locator('#hdTitle').fill('   ');
    await page.locator('#hdSave').click();
    await expect(page.locator('#hbaToast')).toContainText('Title is required.');

    await page.locator('#hdTitle').fill('Bad URL Slide');
    await page.locator('#hdCtaU').fill('javascript:alert(1)');
    await page.locator('#hdSave').click();
    await expect(page.locator('#hbaToast')).toContainText('CTA URL must start with');
    expect(calls.contentWrite).toHaveLength(0);

    await page.locator('#hdCancel').click();
    await page.locator('[data-cnt-tab="sections"]').click();
    await page.locator(`[data-sec-lim="${MOCK_T39_IDS.sec1}"]`).fill('99');
    await page.locator(`[data-sec-save="${MOCK_T39_IDS.sec1}"]`).click();
    await expect(page.locator('#hbaToast')).toContainText('Card limit must be between 1 and 20.');
    expect(calls.contentWrite).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('K. store settings loads config, preserves unrelated notification keys, validates inputs, and disables saves on load failure', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    let failGet = true;
    const calls = await installT39Mocks(page, {
      settingsGetHandler: async (route) => {
        if (failGet) {
          failGet = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Settings DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockStoreSettingsRows()) });
      },
    });

    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaToast')).toContainText('saving disabled to protect existing config');
    await expect(page.locator('#setStoreForm button[type="submit"]')).toBeDisabled();
    await expect(page.locator('#setNotifForm button[type="submit"]')).toBeDisabled();

    // Reload cleanly with mocked settings
    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.locator('#stName')).toHaveValue('E2E HoneyBee Store');

    // Validate Instagram URL
    await page.locator('#stInsta').fill('javascript:alert(1)');
    await page.evaluate(() => { (document.getElementById('setStoreForm') as HTMLFormElement).noValidate = true; });
    await page.locator('#setStoreForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Instagram URL must start with');
    expect(calls.settingsWrite).toHaveLength(0);

    // Save email/loyalty settings and verify telegram_channels & telegram_event_routing are PRESERVED!
    await page.locator('#ntAdminEmail').fill('e2e-new-orders@example.test');
    await page.locator('#setNotifForm button[type="submit"]').click();
    await expect.poll(() => calls.settingsWrite.length).toBe(2);
    const notifCall = calls.settingsWrite.find((c) => (c.body as Record<string, unknown>).key === 'notification_config');
    expect(notifCall).toBeTruthy();
    const val = (notifCall!.body as Record<string, unknown>).value_json as Record<string, unknown>;
    expect(val.admin_order_email).toBe('e2e-new-orders@example.test');
    expect(val.telegram_channels).toEqual({ orders: { label: 'Orders & Sales', enabled: true } });
    expect(val.telegram_event_routing).toEqual({ order_created: 'orders' });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('L1. non-admin is denied access to settings and makes zero settings or allowlist reads', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT39Mocks(page, { isAdmin: false, isOwner: false });
    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    expect(calls.settingsGet).toBe(0);
    expect(calls.allowlistGet).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('L2. ordinary admin cannot access owner-only allowlist controls', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const callsAdmin = await installT39Mocks(page, { isAdmin: true, isOwner: false });
    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.locator('#setAdminsTable')).toContainText('e2e-admin@example.test');
    await expect(page.locator('#admAddBtn')).toBeHidden();
    await expect(page.locator('[data-adm-edit]')).toHaveCount(0);
    expect(callsAdmin.rpcs.filter((r) => r.name === 'admin_manage_allowlist')).toHaveLength(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('M. authorized owner manages admin allowlist via mocked RPC with email validation', async ({ page, safetyGuard }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installT39Mocks(page, { isAdmin: true, isOwner: true });

    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.locator('#admAddBtn')).toBeVisible();
    await page.locator('#admAddBtn').click();

    await page.evaluate(() => { (document.getElementById('admPermForm') as HTMLFormElement).noValidate = true; });
    await page.locator('#apEmail').fill('not-an-email');
    await page.locator('#admPermForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Enter a valid Google account email.');
    expect(calls.rpcs.filter((r) => r.name === 'admin_manage_allowlist')).toHaveLength(0);

    await page.locator('#apEmail').fill('  NEW-ADMIN@EXAMPLE.TEST  ');
    await page.locator('#apName').fill('E2E New Admin');
    await page.locator('#admPermForm button[type="submit"]').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_manage_allowlist').length).toBe(1);
    expect(calls.rpcs.filter((r) => r.name === 'admin_manage_allowlist')[0].body).toEqual({
      p_action: 'upsert',
      p_email: 'new-admin@example.test',
      p_role: 'admin',
      p_display_name: 'E2E New Admin',
      p_is_active: true,
    });

    // Remove another admin (not self)
    await page.locator('[data-adm-edit="e2e-staff@example.test"]').click();
    await page.locator('#apRemove').click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_manage_allowlist').length).toBe(2);
    expect(calls.rpcs.filter((r) => r.name === 'admin_manage_allowlist')[1].body).toEqual({
      p_action: 'remove',
      p_email: 'e2e-staff@example.test',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('N. guards duplicate submissions across Finance, Content, and Settings and escapes HTML/script payloads', async ({ page, safetyGuard }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, boolean>).__hblXssHit = false;
    });
    await seedSyntheticAdminSession(page);
    const xss = '<img src="x" onerror="window.__hblXssHit=true"><script>window.__hblXssHit=true</script>';
    let releaseOpex!: () => void;
    const opexStarted = new Promise<void>((r) => { releaseOpex = r; });
    let resolveOpex!: () => void;

    const calls = await installT39Mocks(page, {
      opex: [{ ...mockOperatingExpenses()[0], description: xss, vendor: xss, notes: xss }],
      siteContent: [{ ...mockSiteContentRows()[0], title: xss, subtitle: xss, eyebrow: xss }],
      allowlist: [{ ...mockAllowlistDirectory()[0], display_name: xss }],
      opexWriteHandler: async (route) => {
        releaseOpex();
        await new Promise<void>((r) => { resolveOpex = r; });
        await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      },
    });

    await page.goto('/admin/finance#expenses', { waitUntil: 'networkidle' });
    await page.locator('[data-fin-preset="all"]').click();
    await expect(page.locator('#finExpTable')).toContainText('<img');
    await page.locator('#finAddExpBtn').click();
    await page.locator('#feDate').fill('2027-01-02');
    await page.locator('#feDesc').fill('Double click test');
    await page.locator('#feAmt').fill('10');
    const saveBtn = page.locator('#finOpexForm button[type="submit"]');
    await saveBtn.click();
    await opexStarted;
    await expect(saveBtn).toBeDisabled();
    await page.locator('#finOpexForm').dispatchEvent('submit');
    resolveOpex();
    await expect(page.locator('#hbaToast')).toContainText('Expense added');
    expect(calls.opexWrite).toHaveLength(1);

    await page.goto('/admin/content', { waitUntil: 'networkidle' });
    await expect(page.locator('#cntHeroList')).toContainText('<img');
    await expect(page.locator('#cntHeroList img')).toHaveCount(0);

    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.locator('#setAdminsTable')).toContainText('<img');
    await expect(page.locator('#setAdminsTable img')).toHaveCount(0);

    const hit = await page.evaluate(() => (window as unknown as Record<string, boolean>).__hblXssHit);
    expect(hit).toBe(false);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
