import { test, expect, SUPABASE_HOST, SUPABASE_PROJECT_REF } from '../fixtures/safety-guard';
import {
  MOCK_ADMIN_USER,
  MOCK_PRC_IDS,
  mockAdminAllowlistRows,
  mockAdminSession,
  mockEmptyDashboardSummary,
  mockMaterialMovements,
  mockProcurementActiveOrders,
  mockRawMaterials,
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

interface PrcMockOptions {
  isAdmin?: boolean;
  materials?: Array<Record<string, unknown>>;
  movements?: Array<Record<string, unknown>>;
  activeOrders?: Array<Record<string, unknown>>;
  materialsGetHandler?: (route: Route) => Promise<void>;
  materialsWriteHandler?: (route: Route, call: CapturedCall) => Promise<void>;
  movementsGetHandler?: (route: Route) => Promise<void>;
  ordersGetHandler?: (route: Route) => Promise<void>;
  rpcHandler?: (name: string, route: Route, call: CapturedCall) => Promise<boolean>;
  telegramHandler?: (route: Route, call: CapturedCall) => Promise<void>;
}

async function installProcurementMocks(page: Page, opts: PrcMockOptions = {}) {
  const calls = {
    isAdmin: 0,
    materialsGet: 0,
    materialsWrite: [] as CapturedCall[],
    movementsGet: 0,
    ordersGet: 0,
    rpcs: [] as Array<CapturedCall & { name: string }>,
    telegram: [] as CapturedCall[],
  };

  await page.route(`${BASE}/auth/v1/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_ADMIN_USER) });
  });

  await page.route(`${BASE}/functions/v1/telegram-notify`, async (route) => {
    const call: CapturedCall = { method: route.request().method(), url: route.request().url(), body: parseBody(route) };
    calls.telegram.push(call);
    if (opts.telegramHandler) {
      await opts.telegramHandler(route, call);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'sent' }) });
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
    if (name === 'admin_record_material_movement') {
      const b = (call.body || {}) as Record<string, unknown>;
      const qty = Number(b.p_qty || 0);
      const delta = b.p_movement_type === 'consumption' ? -qty : qty;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          material_id: b.p_material_id,
          previous_qty: 500,
          new_qty: 500 + delta,
          delta,
        }),
      });
      return;
    }
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: `Unmocked RPC: ${name}` }) });
  });

  await page.route(`${BASE}/rest/v1/admin_allowlist*`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockAdminAllowlistRows()) });
  });

  await page.route(`${BASE}/rest/v1/raw_materials*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD') {
      calls.materialsGet += 1;
      if (opts.materialsGetHandler) {
        await opts.materialsGetHandler(route);
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.materials ?? mockRawMaterials()) });
      return;
    }
    const call: CapturedCall = { method, url: route.request().url(), body: parseBody(route) };
    calls.materialsWrite.push(call);
    if (opts.materialsWriteHandler) {
      await opts.materialsWriteHandler(route, call);
      return;
    }
    await route.fulfill({ status: method === 'POST' ? 201 : 200, contentType: 'application/json', body: '[]' });
  });

  await page.route(`${BASE}/rest/v1/raw_material_movements*`, async (route) => {
    calls.movementsGet += 1;
    if (opts.movementsGetHandler) {
      await opts.movementsGetHandler(route);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.movements ?? mockMaterialMovements()) });
  });

  await page.route(`${BASE}/rest/v1/orders*`, async (route) => {
    calls.ordersGet += 1;
    if (opts.ordersGetHandler) {
      await opts.ordersGetHandler(route);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.activeOrders ?? mockProcurementActiveOrders()) });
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

test.describe('T36 — Admin Procurement & Raw Materials (Mocked)', () => {
  test('A. unauthorized admin is denied and makes zero procurement reads', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installProcurementMocks(page, { isAdmin: false });

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });
    await expect(page.locator('#hbaDeniedGate')).toBeVisible();
    await expect(page.locator('#hbaApp')).toBeHidden();
    expect(calls.isAdmin).toBe(1);
    expect(calls.materialsGet).toBe(0);
    expect(calls.movementsGet).toBe(0);
    expect(calls.ordersGet).toBe(0);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('B. initial load renders KPIs, materials, filters, tabs + hash sync, movements, and estimates', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    const calls = await installProcurementMocks(page);

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });
    expect(calls.materialsGet).toBe(1);
    expect(calls.movementsGet).toBe(1);
    expect(calls.ordersGet).toBe(1);

    // KPIs: 4 raw materials; 1 active low stock (inactive item excluded); stock value = 500*4 + 40*5 + 200*2 + 0*100 = 2600; purchases = 2000
    const kpis = page.locator('#prcStats .hba-kpi');
    await expect(kpis).toHaveCount(4);
    await expect(kpis.nth(0)).toContainText('4');
    await expect(kpis.nth(1)).toContainText('1');
    await expect(kpis.nth(2)).toContainText('2,600');
    await expect(kpis.nth(3)).toContainText('2,000');

    // Category filter & search
    await page.locator('#prcCatFilter').selectOption('packaging');
    await expect(page.locator('#prcMaterialsTable tbody tr')).toHaveCount(2);
    await page.locator('#hbaTopSearch').fill('Pouch');
    await expect(page.locator('#prcMaterialsTable tbody tr')).toHaveCount(1);
    await expect(page.locator('#prcMaterialsTable')).toContainText('E2E Lamination Pouch A4');

    // Movements tab + hash sync
    await page.locator('[data-prc-tab="movements"]').click();
    await expect(page).toHaveURL(/#movements$/);
    await expect(page.locator('#prcMovementsTable tbody tr')).toHaveCount(2);
    await expect(page.locator('#prcMovementsTable')).toContainText('E2E A4 250 GSM Art Sheet');
    await expect(page.locator('#prcMovementsTable')).toContainText('+500');
    await expect(page.locator('#prcMovementsTable')).toContainText('-10');

    // Estimates tab: 2 active orders, 2 paper books -> 50 sheets, 3 reusable -> 45 pouches, total = 2+3+4 = 9 sleeves
    await page.locator('[data-prc-tab="estimates"]').click();
    await expect(page).toHaveURL(/#estimates$/);
    const estKpis = page.locator('#prcEstimatesBody .hba-kpi');
    await expect(estKpis.nth(0)).toContainText('2');
    await expect(estKpis.nth(1)).toContainText('50');
    await expect(estKpis.nth(2)).toContainText('45');
    await expect(estKpis.nth(3)).toContainText('9');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('C. independent GET 500 errors render per-tab error states with Retry without hiding healthy tabs', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failMaterials = true;
    let failMovements = true;
    let failOrders = true;

    const calls = await installProcurementMocks(page, {
      materialsGetHandler: async (route) => {
        if (failMaterials) {
          failMaterials = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Materials DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRawMaterials()) });
      },
      movementsGetHandler: async (route) => {
        if (failMovements) {
          failMovements = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Movements DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockMaterialMovements()) });
      },
      ordersGetHandler: async (route) => {
        if (failOrders) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Orders est DB down' }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockProcurementActiveOrders()) });
      },
    });

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });
    await expect(page.locator('#prcMaterialsTable')).toContainText('Materials DB down');
    await expect(page.locator('#prcStats .hba-kpi').nth(0)).toContainText('—');
    await expect(page.locator('#prcStats .hba-kpi').nth(3)).toContainText('—');

    // Movements tab shows explicit error instead of empty state
    await page.locator('[data-prc-tab="movements"]').click();
    await expect(page.locator('#prcMovementsTable')).toContainText('Movements DB down');
    await expect(page.locator('#prcMovementsTable')).not.toContainText('No movements recorded yet');

    // Estimates tab shows explicit error instead of 0s
    await page.locator('[data-prc-tab="estimates"]').click();
    await expect(page.locator('#prcEstimatesBody')).toContainText('Orders est DB down');

    // Retry recovers healthy tables while Orders error remains isolated
    await page.locator('#prcEstimatesBody [data-prc-retry]').click();
    await expect.poll(() => calls.materialsGet).toBe(2);
    await expect(page.locator('#prcStats .hba-kpi').nth(0)).toContainText('4');
    await expect(page.locator('#prcStats .hba-kpi').nth(3)).toContainText('2,000');
    await expect(page.locator('#prcEstimatesBody')).toContainText('Orders est DB down');

    // Retry again after Orders recovers
    failOrders = false;
    await page.locator('#prcEstimatesBody [data-prc-retry]').click();
    await expect.poll(() => calls.ordersGet).toBe(3);
    await expect(page.locator('#prcEstimatesBody .hba-kpi').nth(0)).toContainText('2');

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('D. add and edit raw material validate whitespace, send exact POST/PATCH payloads, preserve form on error, and guard double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failFirstPost = true;
    let releaseSecondPost!: () => void;
    const secondPostStarted = new Promise<void>((r) => {
      releaseSecondPost = r;
    });
    let resolvePost!: () => void;

    const calls = await installProcurementMocks(page, {
      materialsWriteHandler: async (route, call) => {
        if (call.method === 'POST' && failFirstPost) {
          failFirstPost = false;
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Material insert failed' }) });
          return;
        }
        if (call.method === 'POST') {
          releaseSecondPost();
          await new Promise<void>((r) => {
            resolvePost = r;
          });
          await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      },
    });

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });
    await page.locator('#prcAddBtn').click();

    // Whitespace name rejected with zero writes
    await page.locator('#rmName').fill('   ');
    await page.locator('#rmUnit').fill('sheets');
    await page.locator('#rmForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Material name is required.');
    expect(calls.materialsWrite).toHaveLength(0);

    // Valid inputs; first POST fails preserving values
    await page.locator('#rmName').fill('  E2E Kraft Board  ');
    await page.locator('#rmCat').selectOption('binding');
    await page.locator('#rmUnit').fill('  pcs  ');
    await page.locator('#rmMin').fill('25');
    await page.locator('#rmCost').fill('12.5');
    await page.locator('#rmSup').fill('  E2E Bind Co  ');
    await page.locator('#rmSupC').fill('9000000099');
    await page.locator('#rmNotes').fill('  Thick backing board  ');

    const saveBtn = page.locator('#rmForm button[type="submit"]');
    await saveBtn.click();
    await expect(page.locator('#hbaToast')).toContainText('Material insert failed');
    await expect(page.locator('#rmName')).toHaveValue('  E2E Kraft Board  ');
    await expect(saveBtn).toBeEnabled();

    // Second POST with rapid duplicate submit — only one write
    await saveBtn.click();
    await secondPostStarted;
    await expect(saveBtn).toBeDisabled();
    await page.locator('#rmForm').dispatchEvent('submit');
    resolvePost();

    await expect(page.locator('#hbaToast')).toContainText('Material saved!');
    expect(calls.materialsWrite).toHaveLength(2);
    expect(calls.materialsWrite[1].method).toBe('POST');
    expect(calls.materialsWrite[1].body).toEqual({
      name: 'E2E Kraft Board',
      category: 'binding',
      unit: 'pcs',
      min_stock_level: 25,
      unit_cost: 12.5,
      supplier_name: 'E2E Bind Co',
      supplier_contact: '9000000099',
      notes: 'Thick backing board',
    });

    // Edit existing material -> PATCH payload
    await page.locator(`[data-rm-edit="${MOCK_PRC_IDS.matPaper}"]`).click();
    await page.locator('#rmCost').fill('4.5');
    await page.locator('#rmForm button[type="submit"]').click();
    await expect.poll(() => calls.materialsWrite.length).toBe(3);
    expect(calls.materialsWrite[2].method).toBe('PATCH');
    expect(calls.materialsWrite[2].url).toContain(`id=eq.${MOCK_PRC_IDS.matPaper}`);
    expect((calls.materialsWrite[2].body as Record<string, unknown>).unit_cost).toBe(4.5);

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('E. record purchase and consumption validate qty/cost, send exact RPC payloads, handle insufficient stock, and guard double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let failConsumption = true;
    let releasePurchase!: () => void;
    const purchaseStarted = new Promise<void>((r) => {
      releasePurchase = r;
    });
    let resolvePurchase!: () => void;

    const calls = await installProcurementMocks(page, {
      rpcHandler: async (name, route, call) => {
        if (name !== 'admin_record_material_movement') return false;
        const b = (call.body || {}) as Record<string, unknown>;
        if (b.p_movement_type === 'consumption' && failConsumption) {
          failConsumption = false;
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Insufficient raw material stock' }),
          });
          return true;
        }
        if (b.p_movement_type === 'purchase') {
          releasePurchase();
          await new Promise<void>((r) => {
            resolvePurchase = r;
          });
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            material_id: b.p_material_id,
            previous_qty: 500,
            new_qty: 600,
            delta: 100,
          }),
        });
        return true;
      },
    });

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });

    // Consumption Drawer — invalid qty blocked via JS even without browser constraint popup
    await page.locator(`[data-rm-move="consumption"][data-rm-id="${MOCK_PRC_IDS.matPouch}"]`).click();
    await page.evaluate(() => {
      const form = document.getElementById('mvForm') as HTMLFormElement;
      form.noValidate = true;
      (document.getElementById('mvQty') as HTMLInputElement).value = '0';
    });
    await page.locator('#mvForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Quantity must be greater than zero.');
    expect(calls.rpcs.filter((r) => r.name === 'admin_record_material_movement')).toHaveLength(0);

    // Server insufficient stock error preserves inputs
    await page.locator('#mvQty').fill('999');
    await page.locator('#mvRef').fill('HB-ERR-1');
    await page.locator('#mvForm button[type="submit"]').click();
    await expect(page.locator('#hbaToast')).toContainText('Insufficient raw material stock');
    await expect(page.locator('#mvQty')).toHaveValue('999');
    await expect(page.locator('#mvRef')).toHaveValue('HB-ERR-1');

    // Close and open Purchase Drawer — double-click guard + exact RPC payload
    await page.locator('#hbaDrawerClose').click();
    await page.locator(`[data-rm-move="purchase"][data-rm-id="${MOCK_PRC_IDS.matPaper}"]`).click();
    await page.locator('#mvQty').fill('100');
    await page.locator('#mvCost').fill('4.25');
    await page.locator('#mvRef').fill('INV-E2E-202');
    await page.locator('#mvNote').fill('Restock order');

    const mvBtn = page.locator('#mvForm button[type="submit"]');
    await mvBtn.click();
    await purchaseStarted;
    await expect(mvBtn).toBeDisabled();
    await page.locator('#mvForm').dispatchEvent('submit');
    resolvePurchase();

    await expect(page.locator('#hbaToast')).toContainText('Material stock updated!');
    const mvRpcs = calls.rpcs.filter((r) => r.name === 'admin_record_material_movement');
    expect(mvRpcs).toHaveLength(2);
    expect(mvRpcs[1].body).toEqual({
      p_material_id: MOCK_PRC_IDS.matPaper,
      p_movement_type: 'purchase',
      p_qty: 100,
      p_unit_cost: 4.25,
      p_vendor: 'E2E Paper Mill',
      p_reference: 'INV-E2E-202',
      p_note: 'Restock order',
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('F. low-stock Telegram alert intercepts Edge Function, excludes inactive items, and guards double-click', async ({
    page,
    safetyGuard,
  }) => {
    await seedSyntheticAdminSession(page);
    let releaseAlert!: () => void;
    const alertStarted = new Promise<void>((r) => {
      releaseAlert = r;
    });
    let resolveAlert!: () => void;

    const calls = await installProcurementMocks(page, {
      telegramHandler: async (route) => {
        releaseAlert();
        await new Promise<void>((r) => {
          resolveAlert = r;
        });
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'sent' }) });
      },
    });

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });
    const alertBtn = page.locator('#prcAlertBtn');
    await alertBtn.click();
    await alertStarted;
    await expect(alertBtn).toBeDisabled();
    await alertBtn.click({ force: true });
    resolveAlert();

    await expect(page.locator('#hbaToast')).toContainText('Low-stock raw material alert sent!');
    expect(calls.telegram).toHaveLength(1);
    expect(calls.telegram[0].body).toEqual({
      action: 'event',
      event_type: 'low_stock_alert',
      metadata: {
        items: [
          {
            label: '[Raw] E2E Lamination Pouch A4 (pouches)',
            stock_qty: 40,
            threshold: 50,
          },
        ],
      },
    });

    assertZeroEscapedTraffic(safetyGuard);
  });

  test('G. escapes HTML/script injection in material names, units, suppliers, and movement actors', async ({
    page,
    safetyGuard,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, boolean>).__hblXssHit = false;
    });
    await seedSyntheticAdminSession(page);
    const xss = '<img src="x" onerror="window.__hblXssHit=true"><script>window.__hblXssHit=true</script>';
    await installProcurementMocks(page, {
      materials: [
        {
          ...mockRawMaterials()[0],
          name: xss,
          unit: xss,
          supplier_name: xss,
        },
      ],
      movements: [
        {
          ...mockMaterialMovements()[0],
          created_by: xss,
        },
      ],
    });

    await page.goto('/admin/procurement', { waitUntil: 'networkidle' });
    await expect(page.locator('#prcMaterialsTable')).toContainText('<img');
    await page.locator('[data-prc-tab="movements"]').click();
    await expect(page.locator('#prcMovementsTable')).toContainText('<img');

    const hit = await page.evaluate(() => (window as unknown as Record<string, boolean>).__hblXssHit);
    expect(hit).toBe(false);
    await expect(page.locator('#prcMaterialsTable img, #prcMovementsTable img')).toHaveCount(0);
    await expect(page.locator('#prcMaterialsTable script, #prcMovementsTable script')).toHaveCount(0);

    assertZeroEscapedTraffic(safetyGuard);
  });
});
