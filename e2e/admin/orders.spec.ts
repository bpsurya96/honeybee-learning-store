import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_ORD_IDS,
  mockAdminAllowlistRows,
  mockAdminOrders,
  mockAdminOrdersMany,
  mockAdminSession,
  mockEmptyDashboardSummary,
  mockManualOrderCreatedResponse,
  mockManualOrderProducts,
  mockOrderExpenses,
  mockOrderStatusHistory,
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

interface OrdersMockOptions {
  isAdmin?: boolean;
  orders?: Array<Record<string, unknown>>;
  expenses?: Array<Record<string, unknown>>;
  ordersGetHandler?: (route: Route) => Promise<void>;
  expensesGetHandler?: (route: Route) => Promise<void>;
  expensesWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  historyHandler?: (orderId: string, route: Route) => Promise<void>;
  rpcHandler?: (name: string, route: Route, call: CapturedCall) => Promise<boolean>;
  orderNotifHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  telegramHandler?: (route: Route, call: CapturedCall) => Promise<void>;
}

async function installOrdersMocks(page: Page, opts: OrdersMockOptions = {}) {
  const calls = {
    isAdmin: 0,
    ordersGet: [] as CapturedCall[],
    expensesGet: 0,
    expensesWrite: [] as CapturedCall[],
    productsGet: 0,
    historyGet: [] as string[],
    rpcs: [] as Array<CapturedCall & { name: string }>,
    orderNotif: [] as CapturedCall[],
    telegram: [] as CapturedCall[],
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_ADMIN_USER) });
  });

  await page.route(`${BASE}/functions/v1/order-notifications`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: parseBody(route) };
    calls.orderNotif.push(call);
    if (opts.orderNotifHandler) {
      await opts.orderNotifHandler(route, call);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  await page.route(`${BASE}/functions/v1/telegram-notify`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: parseBody(route) };
    calls.telegram.push(call);
    if (opts.telegramHandler) {
      await opts.telegramHandler(route, call);
      return;
    }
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
    if (name === 'admin_create_manual_order') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockManualOrderCreatedResponse()) });
      return;
    }
    if (name === 'admin_update_order') {
      const b = (call.body || {}) as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          order_id: b.p_order_id,
          order_status: b.p_order_status,
          payment_status: b.p_payment_status,
        }),
      });
      return;
    }
    if (name === 'admin_update_order_dispatch_meta') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      return;
    }
    if (name === 'admin_bulk_update_order_status') {
      const b = (call.body || {}) as { p_order_ids?: unknown[] };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, updated: (b.p_order_ids || []).length }),
      });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  await page.route(`${BASE}/rest/v1/products*`, async (route) => {
    calls.productsGet += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockManualOrderProducts()) });
  });

  await page.route(`${BASE}/rest/v1/orders*`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: parseBody(route) };
    calls.ordersGet.push(call);
    if (opts.ordersGetHandler) {
      await opts.ordersGetHandler(route);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.orders ?? mockAdminOrders()) });
  });

  await page.route(`${BASE}/rest/v1/order_expenses*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.expensesGet += 1;
      if (opts.expensesGetHandler) {
        await opts.expensesGetHandler(route);
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.expenses ?? mockOrderExpenses()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.expensesWrite.push(call);
    if (opts.expensesWriteHandler) {
      await opts.expensesWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/order_status_history*`, async (route) => {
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
      body: JSON.stringify(mockOrderStatusHistory(oid, `History for ${oid.slice(-4)}`)),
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

test.describe('T35 — Admin Orders Management (Mocked)', () => {
  test('A1. unauthorized admin is denied and makes zero order reads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page, { isAdmin: false });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaApp')).toBeHidden();
    expect(calls.isAdmin).toBe(1);
    expect(calls.ordersGet).toHaveLength(0);
    expect(calls.expensesGet).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('A2. orders listing renders KPIs, rows, tabs, search, filters, reset, and pagination', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page);

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    expect(calls.ordersGet).toHaveLength(1);
    expect(calls.ordersGet[0].url).toContain('order_items');
    expect(calls.ordersGet[0].url).toContain('notification_logs');

    // KPIs: 4 total, 1 pending, 1 active, 1 completed, Paid rev = 925+300 = ₹1,225, 1 failed alert
    const kpis = page.locator('#ordStats .hba-kpi');
    await expect(kpis).toHaveCount(6);
    await expect(kpis.nth(0)).toContainText('4');
    await expect(kpis.nth(1)).toContainText('1');
    await expect(kpis.nth(4)).toContainText('₹1,225');
    await expect(kpis.nth(5)).toContainText('1');

    // Profit inline preview for ord1 (925 - 370 = 555)
    await expect(page.locator('#ordTable')).toContainText('HB-20270102-E001');
    await expect(page.locator('#ordTable')).toContainText('P: ₹555');
    await expect(page.locator('#ordTable')).toContainText('1 failed');

    // Tabs
    await page.locator('[data-ord-tab="pending"]').click();
    await expect(page.locator('#ordTable')).toContainText('HB-20270102-E001');
    await expect(page.locator('#ordTable')).not.toContainText('HB-20270101-E002');
    await page.locator('[data-ord-tab="all"]').click();

    // Payment & Product filters + Reset
    await page.locator('#ordPayFilter').selectOption('unpaid');
    await expect(page.locator('#ordTable')).toContainText('HB-20270101-E002');
    await expect(page.locator('#ordTable')).not.toContainText('HB-20270102-E001');
    await page.locator('#ordClearFilters').click();
    await expect(page.locator('#ordTable')).toContainText('HB-20270102-E001');

    await page.locator('#hbaTopSearch').fill('Aarav');
    await expect(page.locator('#ordTable')).toContainText('HB-20270102-E001');
    await expect(page.locator('#ordTable')).not.toContainText('HB-20270101-E002');

    // Pagination (17 orders, PAGE_SIZE = 15)
    await page.unroute(`${BASE}/rest/v1/orders*`);
    await page.route(`${BASE}/rest/v1/orders*`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminOrdersMany(17)) });
    });
    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await expect(page.locator('#ordPager')).toContainText('1–15 of 17');
    await page.locator('#ordNext').click();
    await expect(page.locator('#ordPager')).toContainText('16–17 of 17');
    await page.locator('#ordPrev').click();
    await expect(page.locator('#ordPager')).toContainText('1–15 of 17');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('A3. empty orders, orders GET 500 with Retry recovery, and expenses GET 500 notice work cleanly', async ({
    page,
    safetyGuard,
  }) => {
    let mode: 'error' | 'empty' | 'exp_error' = 'error';
    await seedSyntheticAdminSession(page);
    await installOrdersMocks(page, {
      ordersGetHandler: async (route) => {
        if (mode === 'error') {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Orders DB offline' }) });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mode === 'empty' ? [] : mockAdminOrders()),
        });
      },
      expensesGetHandler: async (route) => {
        if (mode === 'exp_error') {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Expenses offline' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockOrderExpenses()) });
      },
    });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await expect(page.locator('#ordTable')).toContainText('Could not load orders: Orders DB offline');

    mode = 'empty';
    await page.locator('[data-ord-retry]').click();
    await expect(page.locator('#ordTable')).toContainText('No orders match these filters');

    mode = 'exp_error';
    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await expect(page.locator('#ordTable')).toContainText('HB-20270102-E001');
    await expect(page.locator('#hbaToast')).toContainText('private order costs failed to load: Expenses offline');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. order details drawer shows full breakdown and ignores stale status history when switching orders', async ({
    page,
    safetyGuard,
  }) => {
    let releaseOrd1Hist!: () => void;
    const ord1Gate = new Promise<void>((r) => { releaseOrd1Hist = r; });

    await seedSyntheticAdminSession(page);
    await installOrdersMocks(page, {
      historyHandler: async (oid, route) => {
        if (oid === MOCK_ORD_IDS.ord1) {
          await ord1Gate;
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockOrderStatusHistory(oid, 'STALE_ORD1_HISTORY')) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockOrderStatusHistory(oid, 'FRESH_ORD2_HISTORY')) });
      },
    });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await page.locator(`[data-open-ord="${MOCK_ORD_IDS.ord1}"]`).click();
    await expect(page.locator('#hbaDrawerTitle')).toHaveText('HB-20270102-E001');
    await expect(page.locator('#hbaDrawerBody')).toContainText('E2E Order Parent One');
    await expect(page.locator('#hbaDrawerBody')).toContainText('12 Synthetic Street, Adyar, Chennai 600020');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Combo (−₹100)');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Coupon E2E10 (−₹50)');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Bee Points 25 pts (−₹25)');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Packing (+₹30)');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Shipping (+₹70)');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Aarav');
    await expect(page.locator('#hbaDrawerBody')).toContainText('Pack with ribbon');

    // Switch immediately to Order 2 while Order 1's history is still pending
    await page.locator('#hbaDrawerClose').click();
    await page.locator(`[data-open-ord="${MOCK_ORD_IDS.ord2}"]`).click();
    await expect(page.locator('#hbaDrawerTitle')).toHaveText('HB-20270101-E002');
    await expect(page.locator('#odHistory')).toContainText('FRESH_ORD2_HISTORY');

    // Release delayed Order 1 history — must NOT overwrite Order 2's timeline
    releaseOrd1Hist();
    await page.waitForTimeout(100);
    await expect(page.locator('#odHistory')).toContainText('FRESH_ORD2_HISTORY');
    await expect(page.locator('#odHistory')).not.toContainText('STALE_ORD1_HISTORY');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C1. manual order creation validates fields, computes preview totals, sends exact RPC payload, and isolates order-notifications', async ({
    page,
    safetyGuard,
  }) => {
    let ordersList = mockAdminOrders();
    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page, {
      ordersGetHandler: async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ordersList) });
      },
      rpcHandler: async (name, route) => {
        if (name === 'admin_create_manual_order') {
          const created = mockManualOrderCreatedResponse();
          ordersList = [
            {
              ...mockAdminOrders()[0],
              id: created.order_id,
              order_number: created.order_number,
              customer_name: 'E2E Manual Buyer',
              total_amount: created.total_amount,
            },
            ...ordersList,
          ];
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(created) });
          return true;
        }
        return false;
      },
    });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await page.locator('#ordCreateBtn').click();
    await expect(page.locator('#coForm')).toBeVisible();

    // 1. Whitespace-only name / invalid phone rejected client-side (0 RPCs)
    await page.locator('#coName').fill('   ');
    await page.locator('#coPhone').fill('9000000099');
    await page.locator('#coEmail').fill('e2e-manual@example.test');
    await page.locator('#coAddr').fill('10 Manual St, Chennai');
    await page.locator('[data-co-name="0"]').fill('Manual Item');
    await page.locator('#coSubmitBtn').click();
    await expect(page.locator('#hbaToast')).toContainText('Customer name is required.');
    expect(calls.rpcs.filter((r) => r.name === 'admin_create_manual_order')).toHaveLength(0);

    // 2. Quick-pick product populates discounted effective price ₹349 × 2 = ₹698
    await page.locator('#coName').fill('E2E Manual Buyer');
    await page.locator('#coPhone').fill('9000000099');
    await page.locator('[data-co-pick="0"]').selectOption(MOCK_ORD_IDS.prodPick);
    await page.locator('[data-co-qty="0"]').fill('2');
    await page.locator('#coPacking').fill('20');
    await page.locator('#coShipping').fill('50');
    await page.locator('#coDiscount').fill('48');
    await expect(page.locator('#coSub')).toHaveText('₹698');
    await expect(page.locator('#coTot')).toHaveText('₹720');
    await expect(page.locator('#coWords')).toContainText('Seven Hundred and Twenty Rupees Only');

    await page.locator('#coSubmitBtn').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_create_manual_order').length).toBe(1);
    const rpcBody = calls.rpcs.find((r) => r.name === 'admin_create_manual_order')!.body as {
      p_payload: Record<string, unknown>;
    };
    expect(rpcBody.p_payload).toMatchObject({
      customer_name: 'E2E Manual Buyer',
      customer_email: 'e2e-manual@example.test',
      customer_phone: '9000000099',
      packing_amount: 20,
      shipping_amount: 50,
      manual_discount: 48,
      order_source: 'whatsapp',
    });
    await expect.poll(() => calls.orderNotif.length).toBe(1);
    expect(calls.orderNotif[0].body).toEqual({
      order_number: 'HB-20270102-MAN1',
      idempotency_key: 'admin-e2e-idem-0001',
    });
    await expect(page.locator('#hbaDrawerTitle')).toHaveText('HB-20270102-MAN1');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C2. manual order creation prevents duplicate submit and recovers after HTTP 500', async ({
    page,
    safetyGuard,
  }) => {
    let attempt = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });

    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page, {
      rpcHandler: async (name, route) => {
        if (name !== 'admin_create_manual_order') return false;
        attempt += 1;
        if (attempt === 1) {
          await gate;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Simulated create failure' }) });
          return true;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockManualOrderCreatedResponse()) });
        return true;
      },
    });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await page.locator('#ordCreateBtn').click();
    await page.locator('#coName').fill('E2E Retry Buyer');
    await page.locator('#coPhone').fill('9000000088');
    await page.locator('#coEmail').fill('e2e-retry@example.test');
    await page.locator('#coAddr').fill('20 Retry Lane, Chennai');
    await page.locator('[data-co-name="0"]').fill('Retry Book');
    await page.locator('[data-co-price="0"]').fill('100');

    const submitBtn = page.locator('#coSubmitBtn');
    await submitBtn.click();
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toHaveText('Creating…');
    await submitBtn.click({ force: true });
    await page.waitForTimeout(100);
    expect(calls.rpcs.filter((r) => r.name === 'admin_create_manual_order')).toHaveLength(1);

    release();
    await expect(page.locator('#hbaToast')).toContainText('Simulated create failure');
    await expect(submitBtn).toBeEnabled();

    // Retry succeeds
    await submitBtn.click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_create_manual_order').length).toBe(2);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D & E. order/payment status updates send exact 9-arg RPC, isolate statuses, guard double-click, and preserve dispatch error toast', async ({
    page,
    safetyGuard,
  }) => {
    let failUpdate = true;
    let failMeta = true;
    let release!: () => void;
    let gate: Promise<void> | null = new Promise<void>((r) => { release = r; });

    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page, {
      rpcHandler: async (name, route) => {
        if (name === 'admin_update_order') {
          if (gate) {
            await gate;
            gate = null;
          }
          if (failUpdate) {
            await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Update failed' }) });
            return true;
          }
          return false;
        }
        if (name === 'admin_update_order_dispatch_meta' && failMeta) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Meta save failed' }) });
          return true;
        }
        return false;
      },
    });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await page.locator(`[data-open-ord="${MOCK_ORD_IDS.ord1}"]`).click();

    // Invalid tracking URL rejected client-side
    await page.locator('#odTrackUrl').fill('javascript:alert(1)');
    await page.locator('#ordUpdateForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('must start with https:// or http://');
    expect(calls.rpcs.filter((r) => r.name === 'admin_update_order')).toHaveLength(0);

    // Valid order status change (keeps payment_status = 'paid'), double-click guard, HTTP 500
    await page.locator('#odTrackUrl').fill('https://example.test/track/1');
    await page.locator('#odStatus').selectOption('packed');
    const saveBtn = page.locator('#ordUpdateForm button[type="submit"]');
    await saveBtn.click();
    await expect(saveBtn).toBeDisabled();
    await saveBtn.click({ force: true });
    await page.waitForTimeout(100);
    expect(calls.rpcs.filter((r) => r.name === 'admin_update_order')).toHaveLength(1);
    release();
    await expect(page.locator('#hbaToast')).toContainText('Update failed');
    await expect(saveBtn).toBeEnabled();

    // Now succeed update while dispatch_meta fails — toast must NOT be overwritten with "Order updated"
    failUpdate = false;
    await page.locator('#odEstDispatch').fill('2027-01-05');
    await saveBtn.click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_update_order_dispatch_meta').length).toBe(1);
    const updBody = calls.rpcs.filter((r) => r.name === 'admin_update_order')[1].body as Record<string, unknown>;
    expect(updBody).toMatchObject({
      p_order_id: MOCK_ORD_IDS.ord1,
      p_order_status: 'packed',
      p_payment_status: 'paid',
    });
    await expect(page.locator('#hbaToast')).toContainText('dispatch/cancellation details failed: Meta save failed');
    await expect.poll(() => calls.telegram.length).toBe(1);
    expect(calls.telegram[0].body).toMatchObject({ action: 'event', event_type: 'order_status_changed' });

    // Cancel confirm safeguard sends zero additional RPCs
    failMeta = false;
    const updCountBeforeCancel = calls.rpcs.filter((r) => r.name === 'admin_update_order').length;
    await page.locator('#odStatus').selectOption('cancelled');
    await page.locator('#ordUpdateForm button[type="submit"]').click();
    await expect(page.locator('#hbaConfirmModal')).toBeVisible();
    await page.locator('#hbaConfirmCancel').click();
    expect(calls.rpcs.filter((r) => r.name === 'admin_update_order')).toHaveLength(updCountBeforeCancel);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D2. bulk status update respects confirm cancel, sends exact RPC payload, and blocks double-clicks', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page);

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await page.locator(`[data-sel-ord="${MOCK_ORD_IDS.ord1}"]`).check();
    await page.locator(`[data-sel-ord="${MOCK_ORD_IDS.ord2}"]`).check();
    await page.locator('#ordBulkStatus').selectOption('packed');
    await expect(page.locator('#ordBulkApplyBtn')).toHaveText('Apply (2)');
    await expect(page.locator('#ordBulkApplyBtn')).toBeEnabled();

    await page.locator('#ordBulkApplyBtn').click();
    await page.locator('#hbaConfirmCancel').click();
    expect(calls.rpcs.filter((r) => r.name === 'admin_bulk_update_order_status')).toHaveLength(0);

    await page.locator('#ordBulkApplyBtn').click();
    await page.locator('#hbaConfirmOk').click();
    await expect.poll(() => calls.rpcs.filter((r) => r.name === 'admin_bulk_update_order_status').length).toBe(1);
    expect(calls.rpcs.find((r) => r.name === 'admin_bulk_update_order_status')!.body).toEqual({
      p_order_ids: [MOCK_ORD_IDS.ord1, MOCK_ORD_IDS.ord2],
      p_order_status: 'packed',
      p_note: 'Bulk status update from Orders',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. Bill of Supply invoice and Packing Slip popups render accurate totals, print CSS, and isolate customer data', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    await installOrdersMocks(page);

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await page.locator(`[data-open-ord="${MOCK_ORD_IDS.ord1}"]`).click();

    const [invPopup] = await Promise.all([
      page.waitForEvent('popup'),
      page.locator('#odInvoiceBtn').click(),
    ]);
    await invPopup.waitForLoadState('domcontentloaded');
    const invHtml = await invPopup.content();
    expect(invHtml).toContain('BILL OF');
    expect(invHtml).toContain('HB-20270102-E001');
    expect(invHtml).toContain('E2E Order Parent One');
    expect(invHtml).toContain('12 Synthetic Street, Adyar, Chennai 600020');
    expect(invHtml).toContain('E2E Dino Activity Book');
    expect(invHtml).toContain('Combo Offer');
    expect(invHtml).toContain('Coupon (E2E10)');
    expect(invHtml).toContain('Bee Points (25)');
    expect(invHtml).toContain('₹ 925');
    expect(invHtml).toContain('Nine Hundred and Twenty-five Rupees Only');
    expect(invHtml).toContain('@media print');
    // Must NOT leak unrelated customer info
    expect(invHtml).not.toContain('E2E Order Parent Two');
    await invPopup.close();

    const [packPopup] = await Promise.all([
      page.waitForEvent('popup'),
      page.locator('#odPackBtn').click(),
    ]);
    await packPopup.waitForLoadState('domcontentloaded');
    const packHtml = await packPopup.content();
    expect(packHtml).toContain('Packing Slip');
    expect(packHtml).toContain('HB-20270102-E001');
    expect(packHtml).toContain('Aarav');
    expect(packHtml).toContain('@media print');
    await packPopup.close();

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. HTML/script strings in orders are escaped safely and private costs upsert works', async ({
    page,
    safetyGuard,
  }) => {
    const xssOrders = [
      {
        ...mockAdminOrders()[0],
        customer_name: '<img src=x onerror="window.__hblXssHit=true">Buyer',
        customer_notes: '<script>window.__hblXssHit=true</script>Note',
        order_items: [
          {
            ...mockAdminOrders()[0].order_items[0],
            product_name_snapshot: '<svg onload="window.__hblXssHit=true">Prod</svg>',
          },
        ],
      },
    ];
    await seedSyntheticAdminSession(page);
    const calls = await installOrdersMocks(page, { orders: xssOrders });

    await page.goto('/admin/orders', { waitUntil: 'networkidle' });
    await expect(page.locator('#ordTable')).toContainText('<img src=x onerror="window.__hblXssHit=true">Buyer');

    await page.locator(`[data-open-ord="${MOCK_ORD_IDS.ord1}"]`).click();
    await expect(page.locator('#hbaDrawerBody')).toContainText('<script>window.__hblXssHit=true</script>Note');
    await page.locator('#oePrint').fill('250');
    await page.locator('#ordExpenseForm button[type="submit"]').click();
    await expect.poll(() => calls.expensesWrite.length).toBe(1);
    expect(calls.expensesWrite[0].body).toMatchObject({
      order_id: MOCK_ORD_IDS.ord1,
      printing_cost: 250,
    });

    const check = await page.evaluate(() => ({
      hit: Boolean((window as unknown as Record<string, unknown>).__hblXssHit),
      injected: document.querySelectorAll('#ordTable script, #ordTable svg, #hbaDrawerBody script, #hbaDrawerBody svg').length,
    }));
    expect(check.hit).toBe(false);
    expect(check.injected).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
